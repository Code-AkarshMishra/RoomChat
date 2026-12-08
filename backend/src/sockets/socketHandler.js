const mongoose = require('mongoose');
const { verifySocketToken } = require('../middleware/auth');
const Message = require('../models/Message');
const Call = require('../models/Call');
const User = require('../models/User');
const { memoryStore } = require('../controllers/authController');
const { sendPushNotification } = require('../utils/webPush');

const sanitizeMessageForClient = (message) => ({
  ...message,
  ...(message.replyTo ? { replyTo: { ...message.replyTo, mediaUrl: null } } : {}),
  ...(message.isViewOnce
    ? {
      mediaUrl: null,
      mediaPublicId: null,
      isViewOnceViewed: Boolean(message.viewOnceViewedAt),
    }
    : {}),
});

// Map of online connected sockets: userId (lowercase) -> Set of socket IDs
const onlineUsers = new Map();
const callTimeouts = new Map();
const callPushCooldowns = new Map();

const createCallRecord = async ({ caller, receiver, callType, status = 'ringing' }) => {
  const record = {
    caller,
    receiver,
    callType: callType === 'audio' ? 'audio' : 'video',
    status,
    startedAt: new Date(),
    answeredAt: null,
    endedAt: status === 'missed' ? new Date() : null,
    durationSeconds: 0,
  };
  if (mongoose.connection.readyState === 1) {
    try {
      return (await Call.create(record)).toObject();
    } catch (error) {
      console.warn('[Calls] Could not persist call record; using memory fallback:', error.message);
    }
  }
  const memoryRecord = { _id: `mem_call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...record };
  memoryStore.calls.unshift(memoryRecord);
  return memoryRecord;
};

const findCallRecord = async (callId, userId, partnerId) => {
  if (!callId) return null;
  if (mongoose.connection.readyState === 1) {
    try {
      const call = await Call.findOne({
        _id: callId,
        $or: [
          { caller: userId, receiver: partnerId },
          { caller: partnerId, receiver: userId },
        ],
      }).lean();
      if (call) return call;
    } catch (error) {
      console.warn('[Calls] Could not load call record:', error.message);
    }
  }
  return memoryStore.calls.find((call) =>
    String(call._id) === String(callId)
    && ((call.caller === userId && call.receiver === partnerId)
      || (call.caller === partnerId && call.receiver === userId))
  ) || null;
};

const updateCallRecord = async (callId, userId, partnerId, updates, expectedStatus) => {
  if (!callId) return null;
  const filter = {
    _id: callId,
    $or: [
      { caller: userId, receiver: partnerId },
      { caller: partnerId, receiver: userId },
    ],
    ...(expectedStatus ? { status: expectedStatus } : {}),
  };
  if (mongoose.connection.readyState === 1) {
    try {
      const call = await Call.findOneAndUpdate(filter, { $set: updates }, { new: true }).lean();
      if (call) return call;
    } catch (error) {
      console.warn('[Calls] Could not update call record:', error.message);
    }
  }
  const call = memoryStore.calls.find((item) =>
    String(item._id) === String(callId)
    && ((item.caller === userId && item.receiver === partnerId)
      || (item.caller === partnerId && item.receiver === userId))
    && (!expectedStatus || item.status === expectedStatus)
  );
  if (!call) return null;
  Object.assign(call, updates);
  return call;
};

const sendMissedCallPush = async ({ caller, receiver, callerName, callType, callId }) => {
  const now = Date.now();
  const cooldownKey = `${caller}:${receiver}`;
  const lastSentAt = callPushCooldowns.get(cooldownKey) || 0;
  if (now - lastSentAt < 30000) return;
  callPushCooldowns.set(cooldownKey, now);

  let showCallDetails = false;
  if (mongoose.connection.readyState === 1) {
    try {
      const user = await User.findOne({ userId: receiver })
        .select('notificationPreferences.showCallDetails')
        .lean();
      showCallDetails = Boolean(user?.notificationPreferences?.showCallDetails);
    } catch (error) {
      console.warn('[Calls] Could not load call notification preference:', error.message);
    }
  } else {
    showCallDetails = Boolean(
      memoryStore.users.get(receiver)?.notificationPreferences?.showCallDetails
    );
  }

  const callLabel = callType === 'audio' ? 'voice' : 'video';
  sendPushNotification(receiver, {
    title: 'RoomChat',
    body: showCallDetails
      ? `Missed ${callLabel} call from ${callerName || 'your partner'}`
      : `You have a missed ${callLabel} call`,
    icon: '/roomchat-notification.svg',
    badge: '/roomchat-notification.svg',
    tag: `roomchat_missed_call_${callId}`,
    data: { url: '/', kind: 'missed_call', callId },
    actions: [
      { action: 'open', title: 'Open RoomChat' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  }).catch((error) => console.warn('[Calls] Missed-call push failed:', error.message));
};

const getCoupleRoomId = (userA, userB) => {
  return [userA.toLowerCase(), userB.toLowerCase()].sort().join('___');
};

const setupSocketHandlers = (io) => {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
    if (!token) {
      return next(new Error('Authentication failed: Missing token.'));
    }

    const decoded = verifySocketToken(token);
    if (!decoded) {
      return next(new Error('Authentication failed: Invalid session.'));
    }

    // Normalize user IDs to lowercase
    socket.user = {
      ...decoded,
      userId: decoded.userId?.toLowerCase(),
      partnerId: decoded.partnerId?.toLowerCase(),
    };
    next();
  });

  io.on('connection', async (socket) => {
    const { userId, displayName, partnerId } = socket.user;
    const roomId = getCoupleRoomId(userId, partnerId);

    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    socket.join(roomId);

    // Dynamic check: is partner online right now?
    const isPartnerOnline = onlineUsers.has(partnerId) && onlineUsers.get(partnerId).size > 0;

    // Fetch partner's actual last seen and last login
    let partnerLastSeen = null;
    let partnerLastLogin = null;
    if (mongoose.connection.readyState === 1) {
      try {
        const pDoc = await User.findOne({ userId: partnerId }).select('lastSeen lastLogin');
        if (pDoc?.lastSeen) partnerLastSeen = pDoc.lastSeen;
        if (pDoc?.lastLogin) partnerLastLogin = pDoc.lastLogin;
      } catch {}
    } else if (memoryStore.users.has(partnerId)) {
      const p = memoryStore.users.get(partnerId);
      partnerLastSeen = p.lastSeen || null;
      partnerLastLogin = p.lastLogin || null;
    }

    // 1. Send current partner presence to connecting socket
    socket.emit('presence_status', {
      userId: partnerId,
      isOnline: isPartnerOnline,
      lastSeen: partnerLastSeen,
      lastLogin: partnerLastLogin,
      partnerOnline: isPartnerOnline,
      partnerLastSeen: partnerLastSeen,
    });

    // 2. Broadcast to partner that this user has connected and is now online
    socket.to(roomId).emit('presence_status', {
      userId: userId,
      isOnline: true,
      lastSeen: null,
      partnerOnline: true,
      partnerLastSeen: null,
    });

    // 3. AUTOMATIC DELIVERY: When userId connects, all pending 'sent' messages addressed to userId become 'delivered'
    // IMPORTANT: Only update DB and notify if the PARTNER (original sender) is currently online,
    // so the sender's UI can update from single grey tick -> double grey tick.
    const now = new Date();
    try {
      let deliveredCount = 0;
      if (mongoose.connection.readyState === 1) {
        const result = await Message.updateMany(
          { receiver: userId, sender: partnerId, status: 'sent' },
          { status: 'delivered', deliveredAt: now }
        );
        deliveredCount = result.modifiedCount || 0;
      }
      memoryStore.messages.forEach((m) => {
        if (m.receiver === userId && m.sender === partnerId && m.status === 'sent') {
          m.status = 'delivered';
          m.deliveredAt = now;
          deliveredCount++;
        }
      });

      // Only notify partner (the SENDER) if they are currently online
      // so their UI updates single tick -> double grey tick
      if (deliveredCount > 0 && isPartnerOnline) {
        // Send only to the partner's sockets (not to this user's own socket)
        const partnerSocketIds = onlineUsers.get(partnerId);
        if (partnerSocketIds) {
          partnerSocketIds.forEach((sId) => {
            io.to(sId).emit('messages_status_bulk_update', {
              receiver: userId,
              status: 'delivered',
              deliveredAt: now,
            });
          });
        }
      }
    } catch (e) {
      console.warn('Auto delivery update error:', e.message);
    }

    // Latency Ping
    socket.on('ping_latency', (clientTimestamp, callback) => {
      if (typeof callback === 'function') {
        callback({
          serverTime: Date.now(),
          clientTime: clientTimestamp,
        });
      }
    });

    // 1. Send Message
    socket.on('send_message', async (messageData, ackCallback) => {
      try {
        const {
          type,
          text,
          mediaUrl,
          mediaPublicId,
          mediaDuration,
          replyTo,
          isBurnNote,
          isViewOnce,
          burnAfterSeconds,
          clientTempId,
        } = messageData;

        if (typeof clientTempId === 'string') {
          let previousMessage = null;
          if (mongoose.connection.readyState === 1) {
            try {
              previousMessage = await Message.findOne({ sender: userId, clientTempId }).lean();
            } catch (lookupError) {
              console.error('Could not check duplicate message retry:', lookupError);
            }
          }
          if (!previousMessage) {
            previousMessage = memoryStore.messages.find(
              (message) => message.sender === userId && message.clientTempId === clientTempId
            );
          }
          if (previousMessage) {
            const safePreviousMessage = sanitizeMessageForClient(previousMessage);
                io.to(roomId).emit('receive_message', safePreviousMessage);
            if (typeof ackCallback === 'function') {
                  ackCallback({ success: true, message: safePreviousMessage });
            }
            return;
          }
        }

        // Dynamic online check at the moment message is sent
        const partnerIsOnlineNow = onlineUsers.has(partnerId) && onlineUsers.get(partnerId).size > 0;
        const msgTime = new Date();

        const newMsgPayload = {
          sender: userId,
          receiver: partnerId,
          clientTempId: typeof clientTempId === 'string' ? clientTempId : undefined,
          type: type || 'text',
          text: text || '',
          mediaUrl: mediaUrl || null,
          mediaPublicId: mediaPublicId || null,
          mediaDuration: mediaDuration || null,
          replyTo: replyTo && typeof replyTo === 'object'
            ? {
              messageId: typeof replyTo.messageId === 'string' ? replyTo.messageId : null,
              text: typeof replyTo.text === 'string' ? replyTo.text.slice(0, 1000) : null,
              senderName: typeof replyTo.senderName === 'string' ? replyTo.senderName.slice(0, 80) : null,
              type: typeof replyTo.type === 'string' ? replyTo.type : null,
            }
            : null,
          reactions: [],
          status: partnerIsOnlineNow ? 'delivered' : 'sent',
          deliveredAt: partnerIsOnlineNow ? msgTime : null,
          readAt: null,
          isBurnNote: Boolean(isBurnNote),
          isViewOnce: Boolean(isViewOnce && ['image', 'gif'].includes(type)),
          viewOnceViewedAt: null,
          burnAfterSeconds: burnAfterSeconds || 10,
          viewedAt: null,
          isBurned: false,
          isDeleted: false,
          createdAt: msgTime,
        };

        let savedMessage = null;
        if (mongoose.connection.readyState === 1) {
          try {
            const doc = await Message.create(newMsgPayload);
            savedMessage = doc.toObject();
          } catch (dbErr) {
            console.warn('DB write error, using memory fallback:', dbErr.message);
          }
        }

        if (!savedMessage) {
          savedMessage = {
            _id: `mem_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            ...newMsgPayload,
          };
          memoryStore.messages.push(savedMessage);
          if (memoryStore.messages.length > 300) memoryStore.messages.shift();
        }

        if (clientTempId) {
          savedMessage.clientTempId = clientTempId;
        }

        // Broadcast to couple room
        const clientMessage = sanitizeMessageForClient(savedMessage);
        io.to(roomId).emit('receive_message', clientMessage);

        // 🔔 Web Push: If partner is offline, send a push notification so they know even with tab closed
        if (!partnerIsOnlineNow) {
          let showMessagePreview = false;
          if (mongoose.connection.readyState === 1) {
            try {
              const receiver = await User.findOne({ userId: partnerId })
                .select('notificationPreferences.showMessagePreview')
                .lean();
              showMessagePreview = Boolean(receiver?.notificationPreferences?.showMessagePreview);
            } catch (preferenceError) {
              console.warn('[Push] Could not load preview preference:', preferenceError.message);
            }
          } else {
            showMessagePreview = Boolean(
              memoryStore.users.get(partnerId)?.notificationPreferences?.showMessagePreview
            );
          }
          const previewText = showMessagePreview
            ? (newMsgPayload.text
              ? (newMsgPayload.text.length > 60 ? newMsgPayload.text.slice(0, 57) + '...' : newMsgPayload.text)
              : (['image', 'gif'].includes(newMsgPayload.type) ? '📷 Sent a photo' : newMsgPayload.type === 'audio' ? '🎵 Sent a voice note' : 'New message'))
            : 'New message';

          // Fetch sender's display name for notification title
          let senderName = displayName || userId;
          sendPushNotification(partnerId, {
            title: senderName,
            body: previewText,
            icon: '/roomchat-notification.svg',
            badge: '/roomchat-notification.svg',
            tag: `msg_${roomId}`,
            data: { url: '/' },
          }).catch(() => {}); // Fire and forget
        }

        if (typeof ackCallback === 'function') {
          ackCallback({ success: true, message: clientMessage });
        }
      } catch (err) {
        console.error('Socket send_message error:', err);
        if (typeof ackCallback === 'function') {
          ackCallback({ success: false, error: err.message });
        }
      }
    });

    // 2. Mark All Messages as Read (Turns delivered double ticks -> blue ticks)
    socket.on('mark_all_read', async () => {
      const readTime = new Date();
      try {
        if (mongoose.connection.readyState === 1) {
          await Message.updateMany(
            { receiver: userId, sender: partnerId, status: { $ne: 'read' } },
            [
              {
                $set: {
                  status: 'read',
                  readAt: { $ifNull: ['$readAt', readTime] },
                  deliveredAt: { $ifNull: ['$deliveredAt', readTime] },
                },
              },
            ]
          );
        }
        memoryStore.messages.forEach((m) => {
          if (m.receiver === userId && m.sender === partnerId && m.status !== 'read') {
            m.status = 'read';
            if (!m.readAt) m.readAt = readTime;
            if (!m.deliveredAt) m.deliveredAt = readTime;
          }
        });

        // Broadcast to sender that messages were read -> turn blue ticks!
        io.to(roomId).emit('messages_status_bulk_update', {
          receiver: userId,
          status: 'read',
          readAt: readTime,
        });
      } catch (e) {
        console.warn('Mark all read error:', e.message);
      }
    });

    // 3. Individual Message Delivery & Read Ticks
    socket.on('message_delivered', async ({ messageId }) => {
      try {
        const dTime = new Date();
        let changed = false;
        if (mongoose.connection.readyState === 1) {
          const result = await Message.updateOne(
            { _id: messageId, sender: partnerId, receiver: userId, status: 'sent' },
            { $set: { status: 'delivered', deliveredAt: dTime } }
          );
          changed = result.modifiedCount > 0;
        }
        const m = memoryStore.messages.find((item) =>
          item._id?.toString() === messageId
          && item.sender === partnerId
          && item.receiver === userId
        );
        if (m?.status === 'sent') {
          m.status = 'delivered';
          m.deliveredAt = dTime;
          changed = true;
        }
        if (changed) {
          io.to(roomId).emit('message_status_updated', { messageId, status: 'delivered', deliveredAt: dTime });
        }
      } catch (err) {
        console.warn('Message delivery update failed:', err.message);
      }
    });

    socket.on('message_read', async ({ messageId }) => {
      try {
        const rTime = new Date();
        let changed = false;
        if (mongoose.connection.readyState === 1) {
          const result = await Message.updateOne(
            { _id: messageId, sender: partnerId, receiver: userId },
            [
              {
                $set: {
                  status: 'read',
                  readAt: { $ifNull: ['$readAt', rTime] },
                  deliveredAt: { $ifNull: ['$deliveredAt', rTime] },
                },
              },
            ]
          );
          changed = result.matchedCount > 0;
        }
        const m = memoryStore.messages.find((item) =>
          item._id?.toString() === messageId
          && item.sender === partnerId
          && item.receiver === userId
        );
        if (m) {
          m.status = 'read';
          if (!m.readAt) m.readAt = rTime;
          if (!m.deliveredAt) m.deliveredAt = rTime;
          changed = true;
        }
        if (changed) {
          io.to(roomId).emit('message_status_updated', { messageId, status: 'read', readAt: rTime });
        }
      } catch (err) {
        console.warn('Message read update failed:', err.message);
      }
    });

    // 4. Delete Message for Everyone
    socket.on('delete_message', async ({ messageId }) => {
      try {
        let isAuthorized = false;
        if (mongoose.connection.readyState === 1) {
          const deleted = await Message.findOneAndUpdate(
            { _id: messageId, sender: userId, receiver: partnerId },
            { isDeleted: true, text: 'This message was deleted', mediaUrl: null }
          );
          isAuthorized = Boolean(deleted);
        }

        const m = memoryStore.messages.find(
          (item) => item._id?.toString() === messageId && item.sender === userId && item.receiver === partnerId
        );
        if (m) {
          m.isDeleted = true;
          m.text = 'This message was deleted';
          m.mediaUrl = null;
          isAuthorized = true;
        }

        if (!isAuthorized) return;
        io.to(roomId).emit('message_deleted', { messageId });
      } catch (err) {
        console.error('Socket delete_message error:', err);
      }
    });

    socket.on('broadcast_message_edited', async ({ messageId }) => {
      try {
        let editedMessage = null;
        if (mongoose.connection.readyState === 1) {
          editedMessage = await Message.findOne({
            _id: messageId,
            sender: userId,
            receiver: partnerId,
          }).select('text editedAt');
        } else {
          editedMessage = memoryStore.messages.find(
            (item) => item._id?.toString() === messageId
              && item.sender === userId
              && item.receiver === partnerId
          );
        }
        if (editedMessage?.editedAt) {
          io.to(roomId).emit('message_edited', {
            messageId,
            text: editedMessage.text,
            editedAt: editedMessage.editedAt,
          });
        }
      } catch (error) {
        console.error('Socket broadcast_message_edited error:', error);
      }
    });

    // 5. Clear Entire Chat
    socket.on('clear_chat', async () => {
      try {
        if (mongoose.connection.readyState === 1) {
          try {
            await Message.deleteMany({
              $or: [
                { sender: userId, receiver: partnerId },
                { sender: partnerId, receiver: userId },
              ],
            });
          } catch {}
        }
        memoryStore.messages = [];
        io.to(roomId).emit('chat_cleared');
      } catch (err) {
        console.error('Socket clear_chat error:', err);
      }
    });

    // 6. Message Reactions
    socket.on('react_message', async ({ messageId, emoji }) => {
      try {
        let reactions = [];
        if (mongoose.connection.readyState === 1) {
          try {
            const msg = await Message.findById(messageId);
            if (msg) {
              const existingIdx = msg.reactions.findIndex((r) => r.userId === userId);
              if (existingIdx !== -1) {
                if (msg.reactions[existingIdx].emoji === emoji) {
                  msg.reactions.splice(existingIdx, 1);
                } else {
                  msg.reactions[existingIdx].emoji = emoji;
                }
              } else {
                msg.reactions.push({ userId, emoji });
              }
              await msg.save();
              reactions = msg.reactions;
            }
          } catch {}
        }

        const memMsg = memoryStore.messages.find((item) => item._id?.toString() === messageId);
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
          reactions = memMsg.reactions;
        }

        io.to(roomId).emit('message_reaction_updated', { messageId, reactions });
      } catch (err) {
        console.error('Socket react_message error:', err);
      }
    });

    // 7. Typing Indicators
    socket.on('typing_start', () => {
      socket.to(roomId).emit('partner_typing', { userId, isTyping: true });
    });

    socket.on('typing_stop', () => {
      socket.to(roomId).emit('partner_typing', { userId, isTyping: false });
    });

    // 8. Burn note expired and view-once state updates
    socket.on('burn_note_expired', async ({ messageId }) => {
      try {
        if (mongoose.connection.readyState === 1) {
          try {
            await Message.findByIdAndUpdate(messageId, {
              isBurned: true,
              text: '🔥 This secret note has self-destructed.',
            });
          } catch {}
        }
        const m = memoryStore.messages.find((item) => item._id?.toString() === messageId);
        if (m) {
          m.isBurned = true;
          m.text = '🔥 This secret note has self-destructed.';
        }
        io.to(roomId).emit('burn_note_incinerated', { messageId });
      } catch (err) {}
    });

    socket.on('view_once_opened', async ({ messageId }) => {
      if (typeof messageId !== 'string' || messageId.length > 80) return;
      try {
        let openedMessage = null;
        if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(messageId)) {
          openedMessage = await Message.findOne({
            _id: messageId,
            sender: partnerId,
            receiver: userId,
            isViewOnce: true,
            viewOnceViewedAt: { $ne: null },
          }).select('_id').lean();
        } else {
          openedMessage = memoryStore.messages.find((message) =>
            String(message._id) === messageId
            && message.sender === partnerId
            && message.receiver === userId
            && message.isViewOnce
            && message.viewOnceViewedAt
          );
        }
        if (openedMessage) io.to(roomId).emit('view_once_opened', { messageId, viewedBy: userId });
      } catch (error) {
        console.warn('[Messages] Could not verify view-once state update:', error.message);
      }
    });

    // 9. WebRTC calling, call-history recording, and missed-call alerts.
    socket.on('request_offline_call', async (payload, ackCallback) => {
      try {
        const partnerSockets = onlineUsers.get(partnerId);
        if (partnerSockets?.size) {
          if (typeof ackCallback === 'function') ackCallback({ success: false, reason: 'partner_online' });
          return;
        }

        const call = await createCallRecord({
          caller: userId,
          receiver: partnerId,
          callType: payload?.callType,
          status: 'missed',
        });
        await sendMissedCallPush({
          caller: userId,
          receiver: partnerId,
          callerName: displayName,
          callType: call.callType,
          callId: call._id,
        });
        const result = { success: true, call };
        if (typeof ackCallback === 'function') ackCallback(result);
        socket.emit('call_attempt_logged', result);
      } catch (error) {
        console.error('[Calls] Could not record offline call attempt:', error);
        if (typeof ackCallback === 'function') ackCallback({ success: false });
      }
    });

    socket.on('call_user', async (payload) => {
      const partnerSockets = onlineUsers.get(partnerId);
      const isPartnerInRoom = partnerSockets && partnerSockets.size > 0;
      if (!isPartnerInRoom) {
        try {
          const call = await createCallRecord({
            caller: userId,
            receiver: partnerId,
            callType: payload?.callType,
            status: 'missed',
          });
          await sendMissedCallPush({
            caller: userId,
            receiver: partnerId,
            callerName: displayName,
            callType: call.callType,
            callId: call._id,
          });
          socket.emit('call_failed', { reason: 'partner_offline', callId: call._id });
        } catch (error) {
          console.error('[Calls] Could not record failed call:', error);
          socket.emit('call_failed', { reason: 'partner_offline' });
        }
        return;
      }

      console.log(`[WebRTC] ${userId} calling ${partnerId} (${payload.callType || 'video'})`);
      const call = await createCallRecord({
        caller: userId,
        receiver: partnerId,
        callType: payload.callType,
        status: 'ringing',
      });
      const callId = String(call._id);
      const callData = {
        callId,
        callerId: userId,
        callerName: displayName,
        callType: call.callType,
        offer: payload.offer,
      };

      socket.emit('call_started', { callId, startedAt: call.startedAt });
      // Deliver once to the partner's active sockets. Room + direct delivery
      // duplicated every signaling event and could open multiple incoming calls.
      partnerSockets.forEach((sId) => {
        io.to(sId).emit('incoming_call', callData);
      });

      const timeout = setTimeout(async () => {
        const endedAt = new Date();
        const missedCall = await updateCallRecord(
          callId,
          userId,
          partnerId,
          { status: 'missed', endedAt },
          'ringing'
        );
        callTimeouts.delete(callId);
        if (!missedCall) return;
        await sendMissedCallPush({
          caller: userId,
          receiver: partnerId,
          callerName: displayName,
          callType: call.callType,
          callId,
        });
        io.to(roomId).emit('call_ended', { callId, by: userId, reason: 'no_answer' });
      }, 40000);
      callTimeouts.set(callId, timeout);
    });

    socket.on('answer_call', async (payload) => {
      console.log(`[WebRTC] ${userId} answered call from ${partnerId}`);
      const answeredAt = new Date();
      const call = await updateCallRecord(
        payload?.callId,
        userId,
        partnerId,
        { status: 'ongoing', answeredAt },
        'ringing'
      );
      if (call?.status === 'ongoing' && callTimeouts.has(String(payload.callId))) {
        clearTimeout(callTimeouts.get(String(payload.callId)));
        callTimeouts.delete(String(payload.callId));
      }
      const answerData = {
        callId: payload?.callId,
        responderId: userId,
        answer: payload.answer,
      };

      const partnerSockets = onlineUsers.get(partnerId);
      if (partnerSockets) {
        partnerSockets.forEach((sId) => io.to(sId).emit('call_answered', answerData));
      }
    });

    socket.on('ice_candidate', (payload) => {
      const candidateData = {
        senderId: userId,
        candidate: payload.candidate,
      };

      const partnerSockets = onlineUsers.get(partnerId);
      if (partnerSockets) {
        partnerSockets.forEach((sId) => io.to(sId).emit('ice_candidate', candidateData));
      }
    });

    socket.on('reject_call', async (payload) => {
      console.log(`[WebRTC] ${userId} rejected call from ${partnerId}`);
      const endedAt = new Date();
      const call = await updateCallRecord(
        payload?.callId,
        userId,
        partnerId,
        { status: 'declined', endedAt },
        'ringing'
      );
      if (callTimeouts.has(String(payload?.callId))) {
        clearTimeout(callTimeouts.get(String(payload.callId)));
        callTimeouts.delete(String(payload.callId));
      }
      const rejectData = {
        callId: payload?.callId,
        by: userId,
        reason: payload?.reason || 'declined',
      };

      const partnerSockets = onlineUsers.get(partnerId);
      if (partnerSockets) {
        partnerSockets.forEach((sId) => io.to(sId).emit('call_rejected', rejectData));
      }
    });

    socket.on('end_call', async (payload) => {
      console.log(`[WebRTC] ${userId} ended call with ${partnerId}`);
      const callId = payload?.callId;
      const currentCall = await findCallRecord(callId, userId, partnerId);
      if (currentCall && ['ringing', 'ongoing'].includes(currentCall.status)) {
        const endedAt = new Date();
        const missed = currentCall.status === 'ringing' && payload?.reason === 'no_answer';
        const status = currentCall.status === 'ongoing'
          ? 'completed'
          : missed ? 'missed' : 'cancelled';
        const durationSeconds = currentCall.answeredAt
          ? Math.max(0, Math.floor((endedAt.getTime() - new Date(currentCall.answeredAt).getTime()) / 1000))
          : 0;
        const updatedCall = await updateCallRecord(
          callId,
          userId,
          partnerId,
          { status, endedAt, durationSeconds },
          currentCall.status
        );
        if (updatedCall?.status === 'missed') {
          await sendMissedCallPush({
            caller: currentCall.caller,
            receiver: currentCall.receiver,
            callerName: displayName,
            callType: currentCall.callType,
            callId,
          });
        }
      }
      if (callTimeouts.has(String(callId))) {
        clearTimeout(callTimeouts.get(String(callId)));
        callTimeouts.delete(String(callId));
      }
      const endData = {
        callId,
        by: userId,
        reason: payload?.reason || 'ended',
      };

      const partnerSockets = onlineUsers.get(partnerId);
      if (partnerSockets) {
        partnerSockets.forEach((sId) => io.to(sId).emit('call_ended', endData));
      }
    });

    // 10. Disconnect Handler (Record Last Seen accurately)
    socket.on('disconnect', async () => {
      const disconnectTime = new Date();
      if (onlineUsers.has(userId)) {
        const userSockets = onlineUsers.get(userId);
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId);

          // Update lastSeen in DB / memory
          if (mongoose.connection.readyState === 1) {
            try {
              await User.findOneAndUpdate({ userId }, { lastSeen: disconnectTime, lastActive: disconnectTime });
            } catch {}
          }
          if (memoryStore.users.has(userId)) {
            memoryStore.users.get(userId).lastSeen = disconnectTime;
            memoryStore.users.get(userId).lastActive = disconnectTime;
          }

          // Emit to partner in roomId
          socket.to(roomId).emit('presence_status', {
            userId,
            isOnline: false,
            partnerOnline: false,
            lastSeen: disconnectTime,
            partnerLastSeen: disconnectTime,
          });
        }
      }
    });
  });
};

module.exports = setupSocketHandlers;
