const mongoose = require('mongoose');
const Message = require('../models/Message');
const Call = require('../models/Call');
const User = require('../models/User');
const { uploadToCloudinary } = require('../config/cloudinary');
const { memoryStore } = require('./authController');

const readImageResponse = async (response) => {
  const maxBytes = 50 * 1024 * 1024;
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel();
    throw new Error('View-once image exceeds the upload limit.');
  }
  if (!response.body) throw new Error('View-once media response was empty.');

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new Error('View-once image exceeds the upload limit.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, totalBytes);
};

const getViewOnceImage = async (mediaUrl, mediaType) => {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
  if (typeof mediaUrl !== 'string' || mediaUrl.length > 70 * 1024 * 1024) {
    throw new Error('View-once image exceeds the upload limit or is invalid.');
  }
  const dataUrlMatch = /^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(mediaUrl);
  if (dataUrlMatch) {
    const buffer = Buffer.from(dataUrlMatch[2], 'base64');
    if (buffer.length > 50 * 1024 * 1024) throw new Error('View-once image exceeds the upload limit.');
    return { buffer, contentType: mediaType === 'gif' ? 'image/gif' : dataUrlMatch[1] };
  }

  let sourceUrl;
  try {
    sourceUrl = new URL(mediaUrl);
  } catch {
    throw new Error('View-once media URL is invalid.');
  }
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const expectedPath = `/${cloudName}/image/upload/`;
  if (
    !cloudName
    || sourceUrl.protocol !== 'https:'
    || sourceUrl.hostname !== 'res.cloudinary.com'
    || sourceUrl.port
    || sourceUrl.username
    || sourceUrl.password
    || !sourceUrl.pathname.startsWith(expectedPath)
  ) {
    throw new Error('View-once media must be hosted by the configured image service.');
  }

  const upstream = await fetch(sourceUrl, { redirect: 'error' });
  if (!upstream.ok) throw new Error(`Could not retrieve view-once media (${upstream.status}).`);
  const contentType = upstream.headers.get('content-type')?.split(';')[0].toLowerCase();
  if (!allowedTypes.has(contentType)) throw new Error('View-once media is not a supported image format.');
  const buffer = await readImageResponse(upstream);
  if (!buffer.length || buffer.length > 50 * 1024 * 1024) {
    throw new Error('View-once image exceeds the upload limit or is empty.');
  }
  return { buffer, contentType: mediaType === 'gif' ? 'image/gif' : contentType };
};

/**
 * Fetch chat history between the 2 partners
 */
const getMessages = async (req, res) => {
  try {
    const { userId, partnerId } = req.user;
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 1000) : 100;
    const searchTerm = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const escapedSearchTerm = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hasCursor = req.query.before !== undefined || req.query.beforeId !== undefined;
    const beforeDate = typeof req.query.before === 'string' ? new Date(req.query.before) : null;
    const beforeId = typeof req.query.beforeId === 'string' ? req.query.beforeId : '';
    if (hasCursor && (!beforeDate || Number.isNaN(beforeDate.getTime()) || !beforeId || beforeId.length > 80)) {
      return res.status(400).json({ success: false, message: 'A valid message cursor is required.' });
    }

    const filters = [
      {
        $or: [
          { sender: userId, receiver: partnerId },
          { sender: partnerId, receiver: userId },
        ],
      },
    ];
    if (escapedSearchTerm) {
      filters.push({
        $or: [
          { text: { $regex: escapedSearchTerm, $options: 'i' } },
          { mediaUrl: { $regex: escapedSearchTerm, $options: 'i' } },
        ],
      });
    }
    if (hasCursor) {
      filters.push({
        $or: [
          { createdAt: { $lt: beforeDate } },
          { createdAt: beforeDate, _id: { $lt: beforeId } },
        ],
      });
    }
    const messageFilter = filters.length > 1 ? { $and: filters } : filters[0];

    let messages = [];
    let hasMore = false;
    if (mongoose.connection.readyState === 1) {
      if (hasCursor && !mongoose.Types.ObjectId.isValid(beforeId)) {
        return res.status(400).json({ success: false, message: 'The message cursor ID is invalid.' });
      }
      const page = await Message.find(messageFilter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .lean();
      hasMore = page.length > limit;
      messages = page.slice(0, limit).reverse();
    } else {
      const allMatches = memoryStore.messages
        .filter((message) =>
          (message.sender === userId && message.receiver === partnerId)
          || (message.sender === partnerId && message.receiver === userId)
        )
        .filter((message) => !escapedSearchTerm || new RegExp(escapedSearchTerm, 'i').test(message.text || ''))
        .filter((message) => {
          if (!hasCursor) return true;
          const createdAt = new Date(message.createdAt).getTime();
          const cursorTime = beforeDate.getTime();
          return createdAt < cursorTime
            || (createdAt === cursorTime && String(message._id).localeCompare(beforeId) < 0);
        })
        .sort((left, right) => {
          const timeDifference = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
          return timeDifference || String(right._id).localeCompare(String(left._id));
        });
      const page = allMatches.slice(0, limit + 1);
      hasMore = page.length > limit;
      messages = page.slice(0, limit).reverse();
    }

    // Auto mark received messages as delivered/read
    const fetchNow = new Date();
    if (mongoose.connection.readyState === 1) {
      try {
        await Message.updateMany(
          { receiver: userId, sender: partnerId, status: 'sent' },
          { status: 'delivered', deliveredAt: fetchNow }
        );
      } catch {}
    }
    memoryStore.messages.forEach((m) => {
      if (m.receiver === userId && m.sender === partnerId && m.status === 'sent') {
        m.status = 'delivered';
        m.deliveredAt = fetchNow;
      }
    });

    const safeMessages = messages.map((m) => {
      if (m.receiver === userId && m.sender === partnerId && m.status === 'sent') {
        m.status = 'delivered';
        m.deliveredAt = m.deliveredAt || fetchNow;
        m.deliveredAt = fetchNow;
      }
      const safeMessage = m.replyTo
        ? { ...m, replyTo: { ...m.replyTo, mediaUrl: null } }
        : m;
      if (m.isBurnNote && m.isBurned) {
        return {
          ...safeMessage,
          text: '🔥 This secret note has self-destructed.',
        };
      }
      if (m.isViewOnce) {
        return {
          ...safeMessage,
          mediaUrl: null,
          mediaPublicId: null,
          isViewOnceViewed: Boolean(m.viewOnceViewedAt),
        };
      }
      return safeMessage;
    });

    return res.json({
      success: true,
      messages: safeMessages,
      hasMore,
    });
  } catch (error) {
    console.error('getMessages error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

const viewOnceMedia = async (req, res) => {
  try {
    const { messageId } = req.body || {};
    const { userId, partnerId } = req.user;
    if (!messageId) {
      return res.status(400).json({ success: false, message: 'A message ID is required.' });
    }
    const useDatabase = mongoose.connection.readyState === 1
      && mongoose.Types.ObjectId.isValid(messageId);

    const filter = {
      _id: messageId,
      sender: partnerId,
      receiver: userId,
      type: { $in: ['image', 'gif'] },
      isViewOnce: true,
      viewOnceViewedAt: null,
      mediaUrl: { $ne: null },
    };
    let message = null;
    if (useDatabase) {
      message = await Message.findOne(filter).select('mediaUrl type').lean();
    } else {
      message = memoryStore.messages.find((item) =>
        String(item._id) === String(messageId)
        && item.sender === partnerId
        && item.receiver === userId
        && ['image', 'gif'].includes(item.type)
        && item.isViewOnce
        && !item.viewOnceViewedAt
        && item.mediaUrl
      );
    }

    if (!message?.mediaUrl) {
      return res.status(410).json({ success: false, message: 'This image was already opened or is no longer available.' });
    }
    let image;
    try {
      image = await getViewOnceImage(message.mediaUrl, message.type);
    } catch (error) {
      console.error('viewOnceMedia source error:', error.message);
      return res.status(422).json({ success: false, message: 'Could not load this one-view image.' });
    }
    if (useDatabase) {
      const claimed = await Message.findOneAndUpdate(
        filter,
        { $set: { viewOnceViewedAt: new Date(), mediaUrl: null, mediaPublicId: null } },
        { new: false }
      ).select('_id').lean();
      if (!claimed) {
        return res.status(410).json({ success: false, message: 'This image was already opened or is no longer available.' });
      }
    } else {
      const storedMessage = memoryStore.messages.find((item) =>
        String(item._id) === String(messageId)
        && item.sender === partnerId
        && item.receiver === userId
        && item.isViewOnce
        && !item.viewOnceViewedAt
        && item.mediaUrl === message.mediaUrl
      );
      if (!storedMessage) {
        return res.status(410).json({ success: false, message: 'This image was already opened or is no longer available.' });
      }
      storedMessage.viewOnceViewedAt = new Date();
      storedMessage.mediaUrl = null;
      storedMessage.mediaPublicId = null;
    }

    res.set({
      'Cache-Control': 'private, no-store, max-age=0',
      'Content-Type': image.contentType,
      'Content-Length': String(image.buffer.length),
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(image.buffer);
  } catch (error) {
    console.error('viewOnceMedia error:', error);
    return res.status(500).json({ success: false, message: 'Could not open this one-view image.' });
  }
};

const getCallHistory = async (req, res) => {
  try {
    const { userId, partnerId } = req.user;
    let calls = [];
    if (mongoose.connection.readyState === 1) {
      calls = await Call.find({
        $or: [
          { caller: userId, receiver: partnerId },
          { caller: partnerId, receiver: userId },
        ],
      })
        .sort({ startedAt: -1, _id: -1 })
        .limit(100)
        .lean();
    }
    const seenCallIds = new Set(calls.map((call) => String(call._id)));
    const memoryCalls = memoryStore.calls.filter((call) =>
      !seenCallIds.has(String(call._id))
      && ((call.caller === userId && call.receiver === partnerId)
        || (call.caller === partnerId && call.receiver === userId))
    );
    calls = [...calls, ...memoryCalls]
      .sort((left, right) => new Date(right.startedAt) - new Date(left.startedAt))
      .slice(0, 100);

    return res.json({ success: true, calls });
  } catch (error) {
    console.error('getCallHistory error:', error);
    return res.status(500).json({ success: false, message: 'Could not load call history.' });
  }
};

/**
 * Clear Chat History (Deletes all messages from both sides and database)
 */
const clearChatHistory = async (req, res) => {
  try {
    const { userId, partnerId } = req.user;

    if (mongoose.connection.readyState === 1) {
      try {
        await Message.deleteMany({
          $or: [
            { sender: userId, receiver: partnerId },
            { sender: partnerId, receiver: userId },
          ],
        });
      } catch (dbErr) {
        console.warn('DB clear error:', dbErr.message);
      }
    }

    // Clear memory store messages
    memoryStore.messages = [];

    return res.json({
      success: true,
      message: 'Chat history cleared completely from both sides.',
    });
  } catch (error) {
    console.error('Clear chat error:', error);
    return res.status(500).json({ success: false, message: 'Could not clear chat history.' });
  }
};

/**
 * Delete Individual Message
 */
const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { userId, partnerId } = req.user;

    if (mongoose.connection.readyState === 1) {
      const deleted = await Message.findOneAndUpdate(
        { _id: messageId, sender: userId, receiver: partnerId },
        { isDeleted: true, text: 'This message was deleted', mediaUrl: null },
        { new: true }
      );
      if (!deleted) return res.status(404).json({ success: false, message: 'Message not found.' });
    }

    const msg = memoryStore.messages.find(
      (m) => m._id?.toString() === messageId && m.sender === userId && m.receiver === partnerId
    );
    if (msg) {
      msg.isDeleted = true;
      msg.text = 'This message was deleted';
      msg.mediaUrl = null;
    }
    if (mongoose.connection.readyState !== 1 && !msg) {
      return res.status(404).json({ success: false, message: 'Message not found.' });
    }

    return res.json({
      success: true,
      message: 'Message deleted.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const editMessage = async (req, res) => {
  try {
    const { userId, partnerId } = req.user;
    const { messageId } = req.params;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 5000) {
      return res.status(400).json({ success: false, message: 'Message text must be between 1 and 5000 characters.' });
    }

    const conversationMessage = { _id: messageId, sender: userId, receiver: partnerId };
    let message = null;
    if (mongoose.connection.readyState === 1) {
      message = await Message.findOne(conversationMessage);
    } else {
      message = memoryStore.messages.find(
        (item) => item._id?.toString() === messageId && item.sender === userId && item.receiver === partnerId
      );
    }
    if (!message) return res.status(404).json({ success: false, message: 'Message not found.' });
    if (message.type !== 'text' || message.isDeleted || message.isBurnNote) {
      return res.status(400).json({ success: false, message: 'This message cannot be edited.' });
    }
    if (Date.now() - new Date(message.createdAt).getTime() > 15 * 60 * 1000) {
      return res.status(400).json({ success: false, message: 'Messages can only be edited for 15 minutes.' });
    }

    const editedAt = new Date();
    if (mongoose.connection.readyState === 1) {
      message = await Message.findOneAndUpdate(
        conversationMessage,
        { text, editedAt },
        { new: true }
      ).lean();
    } else {
      message.text = text;
      message.editedAt = editedAt;
    }
    return res.json({ success: true, message: { _id: messageId, text, editedAt } });
  } catch (error) {
    console.error('editMessage error:', error);
    return res.status(500).json({ success: false, message: 'Could not edit message.' });
  }
};

/**
 * React to a message
 */
const reactMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;
    const { userId } = req.user;

    if (!emoji) {
      return res.status(400).json({ success: false, message: 'Emoji required.' });
    }

    let updatedMsg = null;
    if (mongoose.connection.readyState === 1) {
      try {
        const msg = await Message.findById(messageId);
        if (msg) {
          const existingIdx = msg.reactions.findIndex((r) => r.userId === userId);
          if (existingIdx !== -1) {
            if (msg.reactions[existingIdx].emoji === emoji) {
              msg.reactions.splice(existingIdx, 1); // Toggle off if clicked same emoji
            } else {
              msg.reactions[existingIdx].emoji = emoji;
            }
          } else {
            msg.reactions.push({ userId, emoji });
          }
          await msg.save();
          updatedMsg = msg.toObject();
        }
      } catch (dbErr) {
        console.warn('DB react error:', dbErr.message);
      }
    }

    const memMsg = memoryStore.messages.find((m) => m._id?.toString() === messageId);
    if (memMsg) {
      if (!memMsg.reactions) memMsg.reactions = [];
      const existingIdx = memMsg.reactions.findIndex((r) => r.userId === userId);
      if (existingIdx !== -1) {
        if (memMsg.reactions[existingIdx].emoji === emoji) {
          memMsg.reactions.splice(existingIdx, 1);
        } else {
          memMsg.reactions[existingIdx].emoji = emoji;
        }
      } else {
        memMsg.reactions.push({ userId, emoji });
      }
      if (!updatedMsg) updatedMsg = memMsg;
    }

    return res.json({
      success: true,
      reactions: updatedMsg?.reactions || [],
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const toggleStarMessage = async (req, res) => {
  try {
    const { userId, partnerId } = req.user;
    const { messageId } = req.params;
    const conversation = {
      $or: [
        { sender: userId, receiver: partnerId },
        { sender: partnerId, receiver: userId },
      ],
    };
    let message = null;
    if (mongoose.connection.readyState === 1) {
      message = await Message.findOne({ _id: messageId, ...conversation });
    } else {
      message = memoryStore.messages.find((item) =>
        item._id?.toString() === messageId
        && ((item.sender === userId && item.receiver === partnerId)
          || (item.sender === partnerId && item.receiver === userId))
      );
    }
    if (!message) return res.status(404).json({ success: false, message: 'Message not found.' });

    const starredBy = message.starredBy || [];
    const isStarred = starredBy.includes(userId);
    if (mongoose.connection.readyState === 1) {
      message = await Message.findOneAndUpdate(
        { _id: messageId, ...conversation },
        isStarred ? { $pull: { starredBy: userId } } : { $addToSet: { starredBy: userId } },
        { new: true }
      );
    } else if (isStarred) {
      message.starredBy = starredBy.filter((id) => id !== userId);
    } else {
      message.starredBy = [...starredBy, userId];
    }
    return res.json({ success: true, isStarred: !isStarred, starredBy: message.starredBy });
  } catch (error) {
    console.error('toggleStarMessage error:', error);
    return res.status(500).json({ success: false, message: 'Could not update starred message.' });
  }
};

const togglePinnedMessage = async (req, res) => {
  try {
    const { userId, partnerId } = req.user;
    const { messageId } = req.params;
    const conversation = {
      $or: [
        { sender: userId, receiver: partnerId },
        { sender: partnerId, receiver: userId },
      ],
    };
    let message = null;
    if (mongoose.connection.readyState === 1) {
      message = await Message.findOne({ _id: messageId, ...conversation });
    } else {
      message = memoryStore.messages.find((item) =>
        item._id?.toString() === messageId
        && ((item.sender === userId && item.receiver === partnerId)
          || (item.sender === partnerId && item.receiver === userId))
      );
    }
    if (!message) return res.status(404).json({ success: false, message: 'Message not found.' });

    const isPinned = !message.isPinned;
    if (mongoose.connection.readyState === 1) {
      await Message.updateMany(conversation, { isPinned: false });
      message = await Message.findOneAndUpdate(
        { _id: messageId, ...conversation },
        { isPinned },
        { new: true }
      );
    } else {
      memoryStore.messages.forEach((item) => {
        if (
          (item.sender === userId && item.receiver === partnerId)
          || (item.sender === partnerId && item.receiver === userId)
        ) item.isPinned = false;
      });
      message.isPinned = isPinned;
    }
    return res.json({ success: true, isPinned });
  } catch (error) {
    console.error('togglePinnedMessage error:', error);
    return res.status(500).json({ success: false, message: 'Could not update pinned message.' });
  }
};

/**
 * Upload Rich Media (Live Camera, Gallery, Audio Voice Notes)
 */
const uploadMedia = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No media file provided.',
      });
    }

    const { type } = req.body;
    let resourceType = 'auto';
    if (type === 'image') resourceType = 'image';
    if (type === 'video') resourceType = 'video';
    if (type === 'audio') resourceType = 'video';

    const uploadResult = await uploadToCloudinary(
      req.file.buffer,
      'roomchat_media',
      resourceType
    );

    return res.json({
      success: true,
      mediaUrl: uploadResult.url,
      publicId: uploadResult.public_id,
      resourceType: uploadResult.resource_type,
      duration: uploadResult.duration,
    });
  } catch (error) {
    console.error('uploadMedia error:', error);
    return res.status(500).json({
      success: false,
      message: 'Media upload failed.',
      error: error.message,
    });
  }
};

/**
 * Burn-after-reading note
 */
const burnNoteAction = async (req, res) => {
  try {
    const { messageId, action } = req.body;

    let message = null;
    if (mongoose.connection.readyState === 1) {
      try {
        message = await Message.findById(messageId);
      } catch {
        message = null;
      }
    }
    if (!message) {
      message = memoryStore.messages.find((m) => m._id?.toString() === messageId);
    }

    if (!message) {
      return res.status(404).json({ success: false, message: 'Note not found.' });
    }

    if (action === 'view') {
      if (!message.viewedAt) {
        message.viewedAt = new Date();
        if (typeof message.save === 'function') await message.save();
      }
      return res.json({
        success: true,
        viewedAt: message.viewedAt,
        burnAfterSeconds: message.burnAfterSeconds || 10,
        text: message.isBurned ? '🔥 This secret note has self-destructed.' : message.text,
      });
    }

    if (action === 'destruct') {
      message.isBurned = true;
      message.text = '🔥 This secret note has self-destructed.';
      if (typeof message.save === 'function') await message.save();
      return res.json({ success: true });
    }

    return res.status(400).json({ success: false, message: 'Invalid action' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update Vibe Status
 */
const updateVibe = async (req, res) => {
  try {
    const { emoji, text } = req.body;
    const { userId } = req.user;

    const newVibe = {
      emoji: emoji || '💖',
      text: text || 'Thinking of you',
      updatedAt: new Date(),
    };

    if (mongoose.connection.readyState === 1) {
      try {
        await User.findOneAndUpdate(
          { userId },
          { vibeStatus: newVibe },
          { new: true }
        );
      } catch (err) {
        console.warn('DB update vibe error:', err.message);
      }
    }

    if (memoryStore.users.has(userId)) {
      const u = memoryStore.users.get(userId);
      u.vibeStatus = newVibe;
    }

    return res.json({
      success: true,
      vibeStatus: newVibe,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateNotificationPreferences = async (req, res) => {
  try {
    const updates = {};
    if (typeof req.body?.showMessagePreview === 'boolean') {
      updates.showMessagePreview = req.body.showMessagePreview;
    }
    if (typeof req.body?.showCallDetails === 'boolean') {
      updates.showCallDetails = req.body.showCallDetails;
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ success: false, message: 'No valid notification preference was provided.' });
    }
    const { userId } = req.user;

    let preferences = {};
    if (mongoose.connection.readyState === 1) {
      const fields = Object.fromEntries(
        Object.entries(updates).map(([key, value]) => [`notificationPreferences.${key}`, value])
      );
      const updatedUser = await User.findOneAndUpdate(
        { userId },
        { $set: fields },
        { new: true }
      ).select('notificationPreferences').lean();
      preferences = updatedUser?.notificationPreferences || {};
    } else if (memoryStore.users.has(userId)) {
      const user = memoryStore.users.get(userId);
      user.notificationPreferences = { ...user.notificationPreferences, ...updates };
      preferences = user.notificationPreferences;
    }

    return res.json({
      success: true,
      notificationPreferences: {
        showMessagePreview: Boolean(preferences.showMessagePreview),
        showCallDetails: Boolean(preferences.showCallDetails),
      },
    });
  } catch (error) {
    console.error('updateNotificationPreferences error:', error);
    return res.status(500).json({ success: false, message: 'Could not save notification preferences.' });
  }
};

module.exports = {
  getMessages,
  getCallHistory,
  viewOnceMedia,
  clearChatHistory,
  deleteMessage,
  editMessage,
  reactMessage,
  toggleStarMessage,
  togglePinnedMessage,
  uploadMedia,
  burnNoteAction,
  updateVibe,
  updateNotificationPreferences,
};
