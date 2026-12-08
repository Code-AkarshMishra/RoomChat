const mongoose = require('mongoose');
const Message = require('../models/Message');
const User = require('../models/User');
const { uploadToCloudinary } = require('../config/cloudinary');
const { memoryStore } = require('./authController');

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
      if (m.isBurnNote && m.isBurned) {
        return {
          ...m,
          text: '🔥 This secret note has self-destructed.',
        };
      }
      return m;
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
    const showMessagePreview = Boolean(req.body?.showMessagePreview);
    const { userId } = req.user;

    if (mongoose.connection.readyState === 1) {
      await User.findOneAndUpdate(
        { userId },
        { 'notificationPreferences.showMessagePreview': showMessagePreview }
      );
    } else if (memoryStore.users.has(userId)) {
      const user = memoryStore.users.get(userId);
      user.notificationPreferences = { showMessagePreview };
    }

    return res.json({ success: true, notificationPreferences: { showMessagePreview } });
  } catch (error) {
    console.error('updateNotificationPreferences error:', error);
    return res.status(500).json({ success: false, message: 'Could not save notification preferences.' });
  }
};

module.exports = {
  getMessages,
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
