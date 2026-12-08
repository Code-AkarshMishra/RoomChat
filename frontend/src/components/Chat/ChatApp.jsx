import React, { useState, useEffect, useCallback, useRef } from 'react';
import ChatHeader from './ChatHeader';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import LiveCameraModal from '../Modals/LiveCameraModal';
import ImageLightboxModal from '../Modals/ImageLightboxModal';
import SettingsModal from '../Modals/SettingsModal';
import CallModal from '../Modals/CallModal';
import CallHistoryModal from '../Modals/CallHistoryModal';
import MessageInfoModal from '../Modals/MessageInfoModal';
import { 
  apiGetMessages, 
  apiBurnNoteAction, 
  apiViewOnceMedia,
  apiDeleteMessage,
  apiEditMessage,
  apiReactMessage,
  apiToggleStarMessage,
  apiTogglePinnedMessage,
  getAuthToken,
  apiUpdateNotificationPreferences,
} from '../../services/api';
import { initSocket, getSocket, disconnectSocket } from '../../services/socket';
import { showMessageNotification, subscribeToPush, unsubscribeFromPush } from '../../utils/pushNotifications';

const MESSAGE_PAGE_SIZE = 50;

const mergeMessagePages = (olderMessages, currentMessages) => {
  const seen = new Set();
  return [...olderMessages, ...currentMessages].filter((message) => {
    const keys = [message.clientTempId, message._id].filter(Boolean);
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
};

const messageStatusRank = { sent: 0, delivered: 1, read: 2 };

const mergeMessageStatus = (currentMessage, incomingMessage) => {
  const status = (messageStatusRank[incomingMessage.status] ?? -1) >= (messageStatusRank[currentMessage.status] ?? -1)
    ? incomingMessage.status
    : currentMessage.status;
  const readAt = incomingMessage.readAt || currentMessage.readAt || null;
  const deliveredAt = incomingMessage.deliveredAt
    || currentMessage.deliveredAt
    || (status === 'read' ? readAt : null);

  return {
    ...currentMessage,
    ...incomingMessage,
    status,
    ...(readAt ? { readAt } : {}),
    ...(deliveredAt ? { deliveredAt } : {}),
  };
};

const mergeMessageCollections = (baseMessages, currentMessages) => {
  const currentByKey = new Map();
  currentMessages.forEach((message) => {
    [message.clientTempId, message._id].filter(Boolean).forEach((key) => currentByKey.set(key, message));
  });
  const mergedBase = baseMessages.map((message) => {
    const currentMessage = [message.clientTempId, message._id]
      .filter(Boolean)
      .map((key) => currentByKey.get(key))
      .find(Boolean);
    return currentMessage ? mergeMessageStatus(message, currentMessage) : message;
  });
  return mergeMessagePages(mergedBase, currentMessages);
};

export default function ChatApp({ sessionUser, initialPartner, onPanicExit, theme, onToggleTheme }) {
  const [currentUser, setCurrentUser] = useState(sessionUser);
  const [partner, setPartner] = useState(initialPartner);
  const [isPartnerOnline, setIsPartnerOnline] = useState(false);
  const [isPartnerPresenceKnown, setIsPartnerPresenceKnown] = useState(false);
  const [isPartnerTyping, setIsPartnerTyping] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [lastSyncAt, setLastSyncAt] = useState(null);

  const [messages, setMessages] = useState([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  const [historyLoadError, setHistoryLoadError] = useState('');
  const loadingOlderMessagesRef = useRef(false);
  const messagesRef = useRef(messages);
  const hasMoreMessagesRef = useRef(hasMoreMessages);
  const [searchResults, setSearchResults] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [infoModalMessageId, setInfoModalMessageId] = useState(null);

  // Multi-theme wallpaper
  const [activeWallpaper, setActiveWallpaper] = useState(() => {
    return localStorage.getItem('roomchat_wallpaper') || 'midnight-violet';
  });

  // Browser Notifications toggle
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    return localStorage.getItem('roomchat_notifications') === 'true'
      && typeof Notification !== 'undefined'
      && Notification.permission === 'granted';
  });
  const [backgroundNotificationsEnabled, setBackgroundNotificationsEnabled] = useState(false);
  const [isUpdatingNotifications, setIsUpdatingNotifications] = useState(false);
  const [notificationPreviewEnabled, setNotificationPreviewEnabled] = useState(() => {
    return sessionUser.notificationPreferences?.showMessagePreview
      ?? localStorage.getItem('roomchat_notification_preview') === 'true';
  });
  const [showCallDetails, setShowCallDetails] = useState(
    Boolean(sessionUser.notificationPreferences?.showCallDetails)
  );

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    hasMoreMessagesRef.current = hasMoreMessages;
  }, [hasMoreMessages]);

  // WebRTC Call state
  const [callState, setCallState] = useState(null);
  const [activeSocket, setActiveSocket] = useState(null);

  // Ref always pointing to latest partner info (for use inside stable socket listeners)
  const partnerRef = useRef(initialPartner);
  useEffect(() => {
    partnerRef.current = partner;
  }, [partner]);

  // Ref always pointing to latest currentUser info
  const currentUserRef = useRef(sessionUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Ref to track live partner online state (used in handleSendMessage for optimistic tick)
  const isPartnerOnlineRef = useRef(false);
  useEffect(() => {
    isPartnerOnlineRef.current = isPartnerOnline;
  }, [isPartnerOnline]);

  // Modals state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [callHistoryOpen, setCallHistoryOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState(null);
  const [lightboxMediaType, setLightboxMediaType] = useState('image');
  const [isLightboxViewOnce, setIsLightboxViewOnce] = useState(false);
  useEffect(() => () => {
    if (lightboxImageUrl?.startsWith('blob:')) URL.revokeObjectURL(lightboxImageUrl);
  }, [lightboxImageUrl]);
  const infoModalMessage = infoModalMessageId
    ? messages.find((message) => String(message._id) === String(infoModalMessageId))
      || searchResults?.find((message) => String(message._id) === String(infoModalMessageId))
    : null;

  // Wallpaper change handler
  const handleSelectWallpaper = (wpId) => {
    setActiveWallpaper(wpId);
    localStorage.setItem('roomchat_wallpaper', wpId);
  };

  const handleToggleNotificationPreview = async () => {
    const nextValue = !notificationPreviewEnabled;
    setNotificationPreviewEnabled(nextValue);
    localStorage.setItem('roomchat_notification_preview', String(nextValue));
    try {
      await apiUpdateNotificationPreferences({ showMessagePreview: nextValue });
    } catch (error) {
      console.error('Could not save notification preview preference:', error);
      setNotificationPreviewEnabled(!nextValue);
      localStorage.setItem('roomchat_notification_preview', String(!nextValue));
      alert('Could not save notification preview preference. Please try again.');
    }
  };

  const handleToggleCallDetails = async () => {
    const nextValue = !showCallDetails;
    setShowCallDetails(nextValue);
    try {
      const result = await apiUpdateNotificationPreferences({ showCallDetails: nextValue });
      setShowCallDetails(Boolean(result.notificationPreferences?.showCallDetails));
    } catch (error) {
      console.error('Could not save call notification preference:', error);
      setShowCallDetails(!nextValue);
      alert('Could not save call alert privacy settings. Please try again.');
    }
  };

  // Toggle browser push notifications (tab + background via Service Worker)
  const handleToggleNotifications = async () => {
    if (isUpdatingNotifications) return;
    setIsUpdatingNotifications(true);
    try {
      if (!('Notification' in window)) {
        alert('This browser does not support desktop notifications.');
        return;
      }

      if (notificationsEnabled) {
        setNotificationsEnabled(false);
        setBackgroundNotificationsEnabled(false);
        localStorage.setItem('roomchat_notifications', 'false');
        const token = getAuthToken();
        if (token) await unsubscribeFromPush(token);
        return;
      }

      const permission = Notification.permission !== 'granted'
        ? await Notification.requestPermission()
        : 'granted';
      if (permission !== 'granted') {
        alert('Notification permission was denied. Allow notifications for this site in your browser settings.');
        return;
      }

      setNotificationsEnabled(true);
      localStorage.setItem('roomchat_notifications', 'true');

      const token = getAuthToken();
      const pushReady = token ? await subscribeToPush(token) : false;
      setBackgroundNotificationsEnabled(pushReady);
      await showMessageNotification({
        title: 'RoomChat',
        body: pushReady
          ? 'Notifications enabled, including background alerts.'
          : 'Notifications enabled while RoomChat is open. Background alerts are unavailable.',
        icon: partner?.avatarUrl || '/favicon.svg',
      });
      if (!pushReady) {
        alert('RoomChat alerts are enabled while it is open. Background alerts need HTTPS and configured server push keys.');
      }
    } catch (error) {
      console.error('Could not update notification settings:', error);
      alert('Could not update notification settings. Check your browser permissions and try again.');
    } finally {
      setIsUpdatingNotifications(false);
    }
  };

  // Load chat history
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const msgRes = await apiGetMessages(MESSAGE_PAGE_SIZE);
        if (msgRes.success) {
          setMessages((currentMessages) => mergeMessageCollections(msgRes.messages || [], currentMessages));
          setHasMoreMessages(Boolean(msgRes.hasMore));
        }
      } catch (err) {
        console.error('Error loading chat history:', err);
      }
    };
    fetchInitialData();
  }, []);

  // Socket Connection & Real-Time Listeners
  // ⚠️ IMPORTANT: This useEffect has EMPTY deps [] so the socket connects ONCE and NEVER reconnects.
  // All partner/currentUser access inside uses refs (partnerRef, currentUserRef) to avoid stale closures.
  useEffect(() => {
    const socket = initSocket();
    if (!socket) return;
    setActiveSocket(socket);
    setConnectionStatus(socket.connected ? 'connected' : 'connecting');

    const handleSocketConnect = () => {
      setConnectionStatus('connected');
      setLastSyncAt(new Date());
      socket.emit('mark_all_read');
    };
    const handleSocketDisconnect = () => setConnectionStatus('disconnected');
    const handleSocketError = (error) => {
      console.error('Chat connection error:', error);
      setConnectionStatus('error');
    };
    socket.on('connect', handleSocketConnect);
    socket.on('disconnect', handleSocketDisconnect);
    socket.on('connect_error', handleSocketError);

    // Presence & Last Seen updates
    socket.on('presence_status', (data) => {
      if (data.userId?.toLowerCase() === partnerRef.current?.userId?.toLowerCase()) {
        setIsPartnerPresenceKnown(true);
        setIsPartnerOnline(Boolean(data.isOnline));
        if (data.lastSeen !== undefined) {
          setPartner((prev) => ({ ...prev, lastSeen: data.lastSeen }));
        }
      }
      if (data.partnerOnline !== undefined) {
        setIsPartnerPresenceKnown(true);
        setIsPartnerOnline(Boolean(data.partnerOnline));
      }
      if (data.partnerLastSeen !== undefined) {
        setPartner((prev) => ({ ...prev, lastSeen: data.partnerLastSeen }));
      }
    });

    // Incoming new message
    socket.on('receive_message', (newMsg) => {
      setLastSyncAt(new Date());
      const receivedMessage = newMsg.sender?.toLowerCase() === currentUserRef.current?.userId?.toLowerCase()
        ? { ...newMsg, sendState: 'sent' }
        : newMsg;
      setMessages((prev) => {
        if (newMsg.clientTempId) {
          const matchIndex = prev.findIndex(
            (m) => m.clientTempId === newMsg.clientTempId || m._id === newMsg.clientTempId
          );
          if (matchIndex !== -1) {
            const next = [...prev];
            next[matchIndex] = mergeMessageStatus(prev[matchIndex], receivedMessage);
            return next;
          }
        }
        const existingIndex = prev.findIndex((message) => message._id === newMsg._id);
        if (existingIndex !== -1) {
          const next = [...prev];
          next[existingIndex] = mergeMessageStatus(prev[existingIndex], receivedMessage);
          return next;
        }
        return [...prev, receivedMessage];
      });

      // If message is received from partner (I am the receiver)
      if (newMsg.sender?.toLowerCase() !== currentUserRef.current?.userId?.toLowerCase()) {
        socket.emit('message_delivered', { messageId: newMsg._id });
        socket.emit('message_read', { messageId: newMsg._id });

        // Trigger browser notification if enabled
        if (localStorage.getItem('roomchat_notifications') === 'true') {
          const previewText = localStorage.getItem('roomchat_notification_preview') === 'true'
            ? newMsg.text || (newMsg.type === 'image' ? '📷 Photo' : newMsg.type === 'audio' ? '🎵 Voice note' : 'New message')
            : 'New message';
          showMessageNotification({
            title: partnerRef.current?.displayName || 'Partner',
            body: previewText,
            icon: partnerRef.current?.avatarUrl || '/favicon.svg',
          });
        }
      }
    });

    // ✅ WebRTC Incoming Call — right here in the main effect for reliability
    socket.on('incoming_call', (data) => {
      console.log('[CallDebug] incoming_call received:', data);
      setCallState({
        mode: 'incoming',
        callId: data.callId,
        callType: data.callType || 'video',
        callerName: data.callerName || partnerRef.current?.displayName || 'Partner',
        callerAvatar: partnerRef.current?.avatarUrl || null,
        callerId: data.callerId,
        offer: data.offer,
      });
    });

    // Message Deleted for Everyone
    socket.on('message_deleted', ({ messageId }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m._id === messageId
            ? { ...m, isDeleted: true, text: 'This message was deleted', mediaUrl: null }
            : m
        )
      );
    });

    socket.on('message_edited', ({ messageId, text, editedAt }) => {
      const update = (items) => items.map((message) =>
        message._id === messageId ? { ...message, text, editedAt } : message
      );
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
    });

    // Entire Chat Cleared
    socket.on('chat_cleared', () => {
      setMessages([]);
      setHasMoreMessages(false);
      setSearchResults(null);
      setInfoModalMessageId(null);
    });

    // Message Reaction Updated
    socket.on('message_reaction_updated', ({ messageId, reactions }) => {
      setMessages((prev) =>
        prev.map((m) => (m._id === messageId ? { ...m, reactions } : m))
      );
    });

    // Partner Profile Updated
    socket.on('partner_profile_updated', (profile) => {
      setPartner((prev) => ({
        ...prev,
        displayName: profile.displayName || prev.displayName,
        avatarUrl: profile.avatarUrl !== undefined ? profile.avatarUrl : prev.avatarUrl,
      }));
    });

    // Single message status tick update (sent -> delivered -> read)
    socket.on('message_status_updated', ({ messageId, status, readAt, deliveredAt }) => {
      const update = (items) => items.map((message) => (
        message._id === messageId || message.clientTempId === messageId
          ? mergeMessageStatus(message, { status, readAt, deliveredAt })
          : message
      ));
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
    });

    // Bulk status update (e.g. partner comes online -> all delivered; partner reads chat -> all read)
    socket.on('messages_status_bulk_update', ({ receiver, status, readAt, deliveredAt }) => {
      const update = (items) => items.map((message) => (
        message.receiver?.toLowerCase() === receiver?.toLowerCase()
          ? mergeMessageStatus(message, { status, readAt, deliveredAt })
          : message
      ));
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
    });

    // Typing
    socket.on('partner_typing', ({ isTyping }) => {
      setIsPartnerTyping(isTyping);
    });

    // Burn note incinerated
    socket.on('burn_note_incinerated', ({ messageId }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m._id === messageId
            ? { ...m, isBurned: true, text: '🔥 This secret note has self-destructed.' }
            : m
        )
      );
    });

    socket.on('view_once_opened', ({ messageId }) => {
      const update = (items) => items.map((message) => (
        String(message._id) === String(messageId)
          ? { ...message, isViewOnceViewed: true, mediaUrl: null, mediaPublicId: null }
          : message
      ));
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
    });

    if (socket.connected) socket.emit('mark_all_read');

    return () => {
      socket.off('connect', handleSocketConnect);
      socket.off('disconnect', handleSocketDisconnect);
      socket.off('connect_error', handleSocketError);
      disconnectSocket();
    };
  }, []); // ← EMPTY deps: socket connects ONCE, uses refs for fresh data

  // Actions
  const handleSendMessage = useCallback((messagePayload) => {
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const optimisticMessage = {
      _id: tempId,
      clientTempId: tempId,
      sender: currentUser.userId,
      receiver: partner?.userId,
      type: messagePayload.type || 'text',
      text: messagePayload.text || '',
      mediaUrl: messagePayload.mediaUrl || null,
      mediaPublicId: messagePayload.mediaPublicId || null,
      mediaDuration: messagePayload.mediaDuration || null,
      replyTo: messagePayload.replyTo || null,
      reactions: [],
      status: isPartnerOnlineRef.current ? 'delivered' : 'sent',
      isBurnNote: Boolean(messagePayload.isBurnNote),
      isViewOnce: Boolean(messagePayload.isViewOnce),
      burnAfterSeconds: messagePayload.burnAfterSeconds || 10,
      createdAt: new Date().toISOString(),
      isOptimistic: true,
      sendState: 'sending',
    };

    setMessages((prev) => [...prev, optimisticMessage]);

    const socket = getSocket();
    if (!socket?.connected) {
      setMessages((prev) => prev.map((message) =>
        message.clientTempId === tempId ? { ...message, sendState: 'failed' } : message
      ));
      return;
    }

    socket.timeout(10000).emit('send_message', {
      ...messagePayload,
      clientTempId: tempId,
    }, (error, response) => {
      if (error || !response?.success) {
        console.error('Message send was not acknowledged:', error || response);
        setMessages((prev) => prev.map((message) =>
          message.clientTempId === tempId ? { ...message, sendState: 'failed' } : message
        ));
        return;
      }
      setMessages((prev) => prev.map((message) =>
        message.clientTempId === tempId
          ? mergeMessageStatus(message, {
              ...response.message,
              clientTempId: tempId,
              sendState: 'sent',
              isOptimistic: false,
            })
          : message
      ));
    });
  }, [currentUser.userId, partner?.userId]);

  const handleRetryMessage = useCallback((message) => {
    const socket = getSocket();
    if (!socket?.connected) {
      alert('Still offline. Reconnect before retrying this message.');
      return;
    }

    setMessages((prev) => prev.map((item) =>
      item.clientTempId === message.clientTempId ? { ...item, sendState: 'sending' } : item
    ));
    socket.timeout(10000).emit('send_message', {
      type: message.type,
      text: message.text,
      mediaUrl: message.mediaUrl,
      mediaPublicId: message.mediaPublicId,
      mediaDuration: message.mediaDuration,
      replyTo: message.replyTo,
      isBurnNote: message.isBurnNote,
      isViewOnce: message.isViewOnce,
      burnAfterSeconds: message.burnAfterSeconds,
      clientTempId: message.clientTempId,
    }, (error, response) => {
      if (error || !response?.success) {
        console.error('Message retry was not acknowledged:', error || response);
        setMessages((prev) => prev.map((item) =>
          item.clientTempId === message.clientTempId ? { ...item, sendState: 'failed' } : item
        ));
        return;
      }
      setMessages((prev) => prev.map((item) =>
        item.clientTempId === message.clientTempId
          ? mergeMessageStatus(item, {
              ...response.message,
              clientTempId: message.clientTempId,
              sendState: 'sent',
              isOptimistic: false,
            })
          : item
      ));
    });
  }, []);

  const handleReplyMessage = useCallback((message) => {
    const senderName = message.sender === currentUser.userId ? 'You' : (partner?.displayName || 'Partner');
    setReplyingTo({
      _id: message._id,
      text: message.text,
      senderName,
      mediaUrl: message.mediaUrl,
      type: message.type,
    });
  }, [currentUser.userId, partner?.displayName]);

  const handleDeleteMessage = useCallback(async (messageId) => {
    if (!window.confirm('Delete this message for everyone?')) return;

    try {
      await apiDeleteMessage(messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m._id === messageId
            ? { ...m, isDeleted: true, text: 'This message was deleted', mediaUrl: null }
            : m
        )
      );
      getSocket()?.emit('delete_message', { messageId });
    } catch (error) {
      console.error('Could not delete message:', error);
      alert(error.message || 'Could not delete message.');
    }
  }, []);

  const handleEditMessage = useCallback(async (messageId, text) => {
    try {
      const result = await apiEditMessage(messageId, text);
      const update = (items) => items.map((message) =>
        message._id === messageId ? { ...message, text, editedAt: result.message.editedAt } : message
      );
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
      getSocket()?.emit('broadcast_message_edited', { messageId });
      return true;
    } catch (error) {
      console.error('Could not edit message:', error);
      alert(error.message || 'Could not edit message.');
      return false;
    }
  }, []);

  const handleReactMessage = useCallback(async (messageId, emoji) => {
    const socket = getSocket();
    if (socket) {
      socket.emit('react_message', { messageId, emoji });
    }
    try {
      await apiReactMessage(messageId, emoji);
    } catch (error) {
      console.error('Could not update message reaction:', error);
      alert('Could not update this reaction. Please try again.');
    }
  }, []);

  const handleToggleStarMessage = useCallback(async (messageId) => {
    try {
      const result = await apiToggleStarMessage(messageId);
      const update = (items) => items.map((message) =>
        message._id === messageId
          ? {
              ...message,
              starredBy: result.isStarred
                ? [...new Set([...(message.starredBy || []), currentUser.userId])]
                : (message.starredBy || []).filter((id) => id !== currentUser.userId),
            }
          : message
      );
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
    } catch (error) {
      console.error('Could not update starred message:', error);
      alert('Could not update starred message. Please try again.');
    }
  }, [currentUser.userId]);

  const handleTogglePinnedMessage = useCallback(async (messageId) => {
    try {
      const result = await apiTogglePinnedMessage(messageId);
      const update = (items) => items.map((message) => ({
        ...message,
        isPinned: message._id === messageId && result.isPinned,
      }));
      setMessages(update);
      setSearchResults((items) => items ? update(items) : items);
    } catch (error) {
      console.error('Could not update pinned message:', error);
      alert('Could not update pinned message. Please try again.');
    }
  }, []);

  const handleBurnNoteView = useCallback(async (messageId) => {
    try {
      await apiBurnNoteAction(messageId, 'view');
    } catch (error) {
      console.error('Could not record burn-note view:', error);
    }
  }, []);

  const handleCopyMessage = useCallback(async (message) => {
    const textToCopy = message.text || message.mediaUrl;
    if (!textToCopy) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const temporaryInput = document.createElement('textarea');
        temporaryInput.value = textToCopy;
        temporaryInput.setAttribute('readonly', '');
        temporaryInput.style.position = 'fixed';
        temporaryInput.style.opacity = '0';
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(temporaryInput);
        if (!copied) throw new Error('Clipboard copy was rejected by the browser.');
      }
    } catch (error) {
      console.error('Could not copy message:', error);
      alert('Could not copy this message. Check browser clipboard permissions.');
    }
  }, []);

  const handleJumpToMessage = useCallback(async (messageId) => {
    try {
      setSearchResults(null);
      let loadedMessages = messagesRef.current;
      let hasOlderMessages = hasMoreMessagesRef.current;

      while (!loadedMessages.some((message) => message._id === messageId) && hasOlderMessages && loadedMessages.length) {
        const oldestMessage = loadedMessages[0];
        const history = await apiGetMessages(MESSAGE_PAGE_SIZE, '', {
          createdAt: oldestMessage.createdAt,
          id: oldestMessage._id,
        });
        if (!history.success) throw new Error(history.message || 'Could not load older messages.');

        const mergedMessages = mergeMessagePages(history.messages || [], messagesRef.current);
        hasOlderMessages = Boolean(history.hasMore) && mergedMessages.length > loadedMessages.length;
        loadedMessages = mergedMessages;
        messagesRef.current = mergedMessages;
        hasMoreMessagesRef.current = hasOlderMessages;
        setMessages(mergedMessages);
        setHasMoreMessages(hasOlderMessages);
      }

      if (!loadedMessages.some((message) => message._id === messageId)) {
        alert('This message is no longer available in the conversation.');
        return;
      }

      window.setTimeout(() => {
        document.getElementById(`message-${messageId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 100);
    } catch (error) {
      console.error('Could not load message history for reply navigation:', error);
      alert('Could not load older messages. Please check your connection and try again.');
    }
  }, []);

  const handleSearchMessages = useCallback(async (query) => {
    if (!query.trim()) {
      setSearchResults(null);
      return;
    }
    try {
      const result = await apiGetMessages(1000, query);
      if (!result.success) throw new Error(result.message || 'Could not search chat history.');
      setSearchResults(result.messages || []);
    } catch (error) {
      console.error('Could not search chat history:', error);
      alert('Could not search chat history. Please check your connection and try again.');
    }
  }, []);

  const handleProfileUpdated = useCallback((updatedUser) => {
    setCurrentUser((prev) => ({ ...prev, ...updatedUser }));
    const socket = getSocket();
    if (socket) {
      socket.emit('broadcast_profile_updated', updatedUser);
    }
  }, []);

  const handleClearChat = useCallback(() => {
    setMessages([]);
    setHasMoreMessages(false);
    setSearchResults(null);
    const socket = getSocket();
    if (socket) {
      socket.emit('clear_chat');
    }
  }, []);

  // Start outgoing call
  const handleStartCall = useCallback((callType) => {
    if (isPartnerPresenceKnown && !isPartnerOnline) {
      const socket = getSocket();
      if (!socket?.connected) {
        alert('RoomChat is reconnecting. Wait until it is connected, then try again.');
        return;
      }
      socket.timeout(8000).emit('request_offline_call', { callType }, (error, response) => {
        if (error || !response?.success) {
          if (response?.reason === 'partner_online') {
            setCallState({
              mode: 'outgoing',
              callType: callType || 'video',
              callerName: partner?.displayName || 'Partner',
              callerAvatar: partner?.avatarUrl || null,
              callerId: partner?.userId,
            });
            return;
          }
          alert('Could not send the missed-call alert. Check your connection and try again.');
          return;
        }
        alert(`Missed ${callType === 'audio' ? 'voice' : 'video'} call saved. Your partner will get a push alert if they enabled notifications.`);
      });
      return;
    }

    setCallState({
      mode: 'outgoing',
      callType: callType || 'video',
      callerName: partner?.displayName || 'Partner',
      callerAvatar: partner?.avatarUrl || null,
      callerId: partner?.userId,
    });
  }, [isPartnerPresenceKnown, isPartnerOnline, partner]);

  const handleCloseCall = useCallback(() => setCallState(null), []);

  const handleLoadOlderMessages = useCallback(async () => {
    const currentMessages = messagesRef.current;
    if (loadingOlderMessagesRef.current || !hasMoreMessagesRef.current || !currentMessages.length) return false;
    loadingOlderMessagesRef.current = true;
    setIsLoadingOlderMessages(true);
    setHistoryLoadError('');

    try {
      const oldestMessage = currentMessages[0];
      const result = await apiGetMessages(MESSAGE_PAGE_SIZE, '', {
        createdAt: oldestMessage.createdAt,
        id: oldestMessage._id,
      });
      if (!result.success) throw new Error(result.message || 'Could not load older messages.');

      const olderMessages = result.messages || [];
      const latestMessages = messagesRef.current;
      const mergedMessages = mergeMessagePages(olderMessages, latestMessages);
      const addedMessages = mergedMessages.length - latestMessages.length;
      const hasOlderMessages = Boolean(result.hasMore) && addedMessages > 0;
      messagesRef.current = mergedMessages;
      hasMoreMessagesRef.current = hasOlderMessages;
      setMessages((currentMessages) => mergeMessagePages(olderMessages, currentMessages));
      setHasMoreMessages(hasOlderMessages);
      return addedMessages > 0;
    } catch (error) {
      console.error('Could not load older messages:', error);
      setHistoryLoadError('Could not load older messages. Please try again.');
      return false;
    } finally {
      loadingOlderMessagesRef.current = false;
      setIsLoadingOlderMessages(false);
    }
  }, []);

  const handleImageClick = useCallback((url, mediaType = 'image') => {
    setLightboxMediaType(mediaType);
    setIsLightboxViewOnce(false);
    setLightboxImageUrl(url);
  }, []);
  const handleOpenViewOnce = useCallback(async (message) => {
    try {
      const result = await apiViewOnceMedia(message._id);
      if (!result.success || !result.mediaUrl) {
        throw new Error(result.message || 'This image is no longer available.');
      }
      const markOpened = (items) => items.map((item) => (
        String(item._id) === String(message._id)
          ? { ...item, isViewOnceViewed: true, mediaUrl: null, mediaPublicId: null }
          : item
      ));
      setMessages(markOpened);
      setSearchResults((items) => items ? markOpened(items) : items);
      getSocket()?.emit('view_once_opened', { messageId: message._id });
      setLightboxMediaType('image');
      setIsLightboxViewOnce(true);
      setLightboxImageUrl(result.mediaUrl);
    } catch (error) {
      console.error('Could not open view-once image:', error);
      alert(error.message || 'Could not open this image.');
    }
  }, []);
  const handleOpenInfo = useCallback((message) => setInfoModalMessageId(message._id), []);

  return (
    <div className={`fixed inset-0 h-[100dvh] max-h-[100dvh] w-full flex flex-col justify-between overflow-hidden transition-colors ${
      theme === 'dark' ? 'bg-[#0a081a] text-white' : 'bg-slate-50 text-slate-900'
    }`}>
      {/* Fixed Top Header */}
      <ChatHeader
        partner={partner}
        isPartnerOnline={isPartnerOnline}
        isPartnerPresenceKnown={isPartnerPresenceKnown}
        isPartnerTyping={isPartnerTyping}
        onStartCall={handleStartCall}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
        activeWallpaper={activeWallpaper}
        onSelectWallpaper={handleSelectWallpaper}
        onPanicExit={onPanicExit}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenCallHistory={() => setCallHistoryOpen(true)}
        onSearchMessages={handleSearchMessages}
        theme={theme}
      />

      {connectionStatus !== 'connected' && (
        <div
          role="status"
          className={`px-3 py-1 text-center text-xs ${
            connectionStatus === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-amber-500 text-slate-950'
          }`}
        >
          {connectionStatus === 'error' ? 'Connection problem. Retrying…' : 'Reconnecting…'}
          {lastSyncAt && ` Last synced ${lastSyncAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
        </div>
      )}

      {/* Scrollable Message List with Multi-Theme Wallpaper */}
      <MessageList
        messages={messages}
        searchResults={searchResults}
        pinnedMessage={messages.find((message) => message.isPinned)}
        currentUser={currentUser}
        partner={partner}
        isPartnerTyping={isPartnerTyping}
        activeWallpaper={activeWallpaper}
        theme={theme}
        onReply={handleReplyMessage}
        onDelete={handleDeleteMessage}
        onEdit={handleEditMessage}
        onReact={handleReactMessage}
        onBurnNoteView={handleBurnNoteView}
        onViewOnce={handleOpenViewOnce}
        onImageClick={handleImageClick}
        onOpenInfo={handleOpenInfo}
        onCopy={handleCopyMessage}
        onJumpToMessage={handleJumpToMessage}
        onRetry={handleRetryMessage}
        onToggleStar={handleToggleStarMessage}
        onTogglePin={handleTogglePinnedMessage}
        hasMoreMessages={hasMoreMessages}
        isLoadingOlderMessages={isLoadingOlderMessages}
        historyLoadError={historyLoadError}
        onLoadOlderMessages={handleLoadOlderMessages}
      />

      {/* Fixed Bottom Message Input Toolbar */}
      <MessageInput
        onSendMessage={handleSendMessage}
        onTypingStart={() => getSocket()?.emit('typing_start')}
        onTypingStop={() => getSocket()?.emit('typing_stop')}
        onOpenCamera={() => setCameraOpen(true)}
        replyingTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)}
        theme={theme}
      />

      {/* WebRTC Video & Voice Call Modal */}
      <CallModal
        callState={callState}
        partner={partner}
        currentUser={currentUser}
        socket={activeSocket || getSocket()}
        onClose={handleCloseCall}
        theme={theme}
      />

      <CallHistoryModal
        isOpen={callHistoryOpen}
        onClose={() => setCallHistoryOpen(false)}
        currentUserId={currentUser.userId}
        partner={partner}
        onCallBack={handleStartCall}
        theme={theme}
      />

      {/* Camera Modal */}
      <LiveCameraModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onSendCapturedMedia={handleSendMessage}
        theme={theme}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        currentUser={currentUser}
        onProfileUpdated={handleProfileUpdated}
        onClearChat={handleClearChat}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onPanicExit={onPanicExit}
        notificationsEnabled={notificationsEnabled}
        backgroundNotificationsEnabled={backgroundNotificationsEnabled}
        isUpdatingNotifications={isUpdatingNotifications}
        onToggleNotifications={handleToggleNotifications}
        notificationPreviewEnabled={notificationPreviewEnabled}
        onToggleNotificationPreview={handleToggleNotificationPreview}
        showCallDetails={showCallDetails}
        onToggleCallDetails={handleToggleCallDetails}
      />

      {/* Image Lightbox */}
      <ImageLightboxModal
        imageUrl={lightboxImageUrl}
        allowDownload={!isLightboxViewOnce}
        allowCrop={!isLightboxViewOnce && lightboxMediaType === 'image'}
        onClose={() => {
          setLightboxImageUrl(null);
          setIsLightboxViewOnce(false);
          setLightboxMediaType('image');
        }}
      />

      {/* WhatsApp-Style Message Info Modal */}
      <MessageInfoModal
        isOpen={Boolean(infoModalMessage)}
        message={infoModalMessage}
        onClose={() => setInfoModalMessageId(null)}
        theme={theme}
      />
    </div>
  );
}
