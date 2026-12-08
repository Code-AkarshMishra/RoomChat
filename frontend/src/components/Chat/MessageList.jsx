import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';
import { WALLPAPERS } from '../../utils/wallpapers';

const areSameMessageGroup = (first, second) => {
  if (!first || !second || first.sender !== second.sender) return false;
  const firstTime = new Date(first.createdAt).getTime();
  const secondTime = new Date(second.createdAt).getTime();
  return Number.isFinite(firstTime) && Number.isFinite(secondTime) && secondTime - firstTime < 2 * 60 * 1000;
};

function MessageList({
  messages,
  searchResults,
  pinnedMessage,
  currentUser,
  partner,
  isPartnerTyping,
  activeWallpaper,
  theme,
  onReply,
  onDelete,
  onEdit,
  onReact,
  onBurnNoteView,
  onViewOnce,
  onImageClick,
  onOpenInfo,
  onCopy,
  onJumpToMessage,
  onRetry,
  onToggleStar,
  onTogglePin,
  hasMoreMessages,
  isLoadingOlderMessages,
  historyLoadError,
  onLoadOlderMessages,
}) {
  const bottomRef = useRef(null);
  const containerRef = useRef(null);
  const displayedMessages = searchResults ?? messages;
  const firstMessageId = messages[0]?._id;
  const shouldStickToBottomRef = useRef(true);
  const previousMessageCountRef = useRef(messages.length);
  const pendingPrependRef = useRef(null);
  const loadingOlderRef = useRef(false);
  const [newMessageCount, setNewMessageCount] = useState(0);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const isSecureTransport = window.location.protocol === 'https:';

  const selectedWp = WALLPAPERS.find((w) => w.id === activeWallpaper) || WALLPAPERS[0];
  const getDateKey = (dateStr) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return null;
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  };
  const formatDateSeparator = (dateStr) => {
    const date = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    });
  };

  useLayoutEffect(() => {
    const snapshot = pendingPrependRef.current;
    const container = containerRef.current;
    if (!snapshot || !container) return;
    if (messages.length > snapshot.messageCount && messages[0]?._id !== snapshot.firstMessageId) {
      container.scrollTop = snapshot.scrollTop + (container.scrollHeight - snapshot.scrollHeight);
      shouldStickToBottomRef.current = false;
      previousMessageCountRef.current = messages.length;
      pendingPrependRef.current = null;
    }
  }, [messages]);

  useEffect(() => {
    const newMessages = messages.slice(previousMessageCountRef.current);
    previousMessageCountRef.current = messages.length;
    const hasOwnMessage = newMessages.some(
      (message) => message.sender?.toLowerCase() === currentUser?.userId?.toLowerCase()
    );

    if (shouldStickToBottomRef.current || hasOwnMessage) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      setNewMessageCount(0);
    } else if (newMessages.length > 0) {
      setNewMessageCount((count) => count + newMessages.length);
    }
  }, [messages, isPartnerTyping, currentUser?.userId]);

  const loadOlderMessages = useCallback(async () => {
    const container = containerRef.current;
    if (
      !container
      || searchResults !== null
      || !hasMoreMessages
      || isLoadingOlderMessages
      || loadingOlderRef.current
      || !onLoadOlderMessages
    ) return;

    loadingOlderRef.current = true;
    pendingPrependRef.current = {
      scrollHeight: container.scrollHeight,
      scrollTop: container.scrollTop,
      messageCount: messages.length,
      firstMessageId,
    };
    try {
      const loaded = await onLoadOlderMessages();
      if (!loaded) pendingPrependRef.current = null;
    } finally {
      loadingOlderRef.current = false;
    }
  }, [firstMessageId, hasMoreMessages, isLoadingOlderMessages, messages.length, onLoadOlderMessages, searchResults]);

  const handleScroll = () => {
    const container = containerRef.current;
    if (!container) return;
    shouldStickToBottomRef.current =
      container.scrollHeight - container.scrollTop - container.clientHeight < 100;
    if (shouldStickToBottomRef.current) setNewMessageCount(0);
    if (container.scrollTop < 32) loadOlderMessages();
  };

  const jumpToLatest = () => {
    shouldStickToBottomRef.current = true;
    setNewMessageCount(0);
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  const jumpToMessage = useCallback((messageId) => {
    const target = document.getElementById(`message-${messageId}`);
    if (!target) {
      onJumpToMessage?.(messageId);
      return;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMessageId(messageId);
    window.setTimeout(() => setHighlightedMessageId(null), 1400);
  }, [onJumpToMessage]);

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      style={theme === 'dark' ? selectedWp.patternStyle : undefined}
      className={`chat-message-scroll flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-4 py-4 space-y-1 relative transition-colors ${
        theme === 'dark' ? selectedWp.className : 'bg-slate-100'
      }`}
    >
      {searchResults === null && (hasMoreMessages || isLoadingOlderMessages) && (
        <div className="flex justify-center pb-3">
          <button
            type="button"
            onClick={loadOlderMessages}
            disabled={isLoadingOlderMessages}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              theme === 'dark'
                ? 'border-violet-500/20 bg-[#17133b]/90 text-violet-200 hover:bg-violet-900/60'
                : 'border-slate-200 bg-white/90 text-slate-600 hover:bg-violet-50'
            }`}
          >
            {isLoadingOlderMessages ? 'Loading earlier messages...' : 'Load earlier messages'}
          </button>
        </div>
      )}
      {searchResults === null && historyLoadError && (
        <p role="alert" className={`pb-3 text-center text-xs ${theme === 'dark' ? 'text-rose-300' : 'text-rose-600'}`}>
          {historyLoadError}
        </p>
      )}
      {pinnedMessage && (
        <button
          type="button"
          onClick={() => jumpToMessage(pinnedMessage._id)}
          className={`sticky top-0 z-10 mb-3 flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs shadow-md ${
            theme === 'dark'
              ? 'border-violet-500/30 bg-[#17133b]/95 text-violet-100'
              : 'border-violet-200 bg-white/95 text-slate-700'
          }`}
          aria-label="Jump to pinned message"
        >
          <span aria-hidden="true">📌</span>
          <span className="font-semibold">Pinned</span>
          <span className="min-w-0 flex-1 truncate">{pinnedMessage.text || 'Shared media'}</span>
        </button>
      )}
      {searchResults !== null && searchResults?.length === 0 && (
        <div className={`py-10 text-center text-sm ${theme === 'dark' ? 'text-violet-300' : 'text-slate-500'}`}>
          No messages matched this search.
        </div>
      )}

      {displayedMessages.length === 0 && searchResults === null && (
        <div className="h-full flex flex-col items-center justify-center text-center py-16 px-4">
          <div className="w-16 h-16 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center mb-3 text-violet-300 text-2xl shadow-lg">
            💬
          </div>
          <p className={`text-sm font-medium ${theme === 'dark' ? 'text-violet-200' : 'text-slate-700'}`}>
            Private 1-on-1 Room
          </p>
          <p className={`text-xs max-w-xs mt-1 ${theme === 'dark' ? 'text-violet-400/60' : 'text-slate-500'}`}>
            {isSecureTransport
              ? 'Connection is protected in transit by HTTPS/WSS. Messages are not end-to-end encrypted.'
              : 'This connection is not encrypted in transit. Messages are not end-to-end encrypted.'}
            {' '}Swipe right on any message to reply.
          </p>
        </div>
      )}

      {displayedMessages.map((msg, index) => {
        const isOwn = msg.sender === currentUser?.userId;
        const previousMessage = displayedMessages[index - 1];
        const nextMessage = displayedMessages[index + 1];
        const isGroupedWithPrevious = areSameMessageGroup(previousMessage, msg);
        const isGroupedWithNext = areSameMessageGroup(msg, nextMessage);
        const dateKey = getDateKey(msg.createdAt);
        const previousDateKey = previousMessage ? getDateKey(previousMessage.createdAt) : null;
        return (
          <React.Fragment key={msg._id || index}>
            {dateKey && dateKey !== previousDateKey && (
              <div className="flex justify-center py-3" aria-label={`Messages from ${formatDateSeparator(msg.createdAt)}`}>
                <span className={`rounded-lg px-3 py-1 text-[11px] font-medium shadow-sm ${
                  theme === 'dark'
                    ? 'bg-[#242044]/90 text-violet-200'
                    : 'bg-white/90 text-slate-600'
                }`}>
                  {formatDateSeparator(msg.createdAt)}
                </span>
              </div>
            )}
            <MessageBubble
              message={msg}
              isOwn={isOwn}
              theme={theme}
              onReply={onReply}
              onDelete={onDelete}
              onEdit={onEdit}
              onReact={onReact}
              onBurnNoteView={onBurnNoteView}
              onViewOnce={onViewOnce}
              onImageClick={onImageClick}
              onOpenInfo={onOpenInfo}
              onCopy={onCopy}
              onJumpToMessage={jumpToMessage}
              onRetry={onRetry}
              onToggleStar={onToggleStar}
              onTogglePin={onTogglePin}
              currentUserId={currentUser?.userId}
              isHighlighted={highlightedMessageId === msg._id}
              isGroupedWithPrevious={isGroupedWithPrevious}
              isGroupedWithNext={isGroupedWithNext}
            />
          </React.Fragment>
        );
      })}

      {/* Partner Typing Indicator */}
      {isPartnerTyping && (
        <div className="flex items-center gap-2 mb-2 animate-fade-in">
          <div className={`rounded-2xl rounded-bl-xs px-3.5 py-2 text-xs flex items-center gap-2 shadow-md border backdrop-blur-xs ${
            theme === 'dark'
              ? 'border-violet-500/30 bg-[#181438]/90 text-violet-200'
              : 'border-slate-200 bg-white/95 text-slate-700'
          }`}>
            <span className="font-medium">{partner?.displayName || 'Partner'} is typing</span>
            <div className="flex gap-1 items-center ml-0.5">
              <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
              <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
              <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce" />
            </div>
          </div>
        </div>
      )}

      <div ref={bottomRef} className="h-1" />
      {newMessageCount > 0 && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="sticky bottom-3 float-right z-20 mr-2 rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-lg hover:bg-violet-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
          aria-live="polite"
          aria-label={`${newMessageCount} new message${newMessageCount === 1 ? '' : 's'}. Jump to latest.`}
        >
          {newMessageCount} new {newMessageCount === 1 ? 'message' : 'messages'} ↓
        </button>
      )}
    </div>
  );
}

export default React.memo(MessageList);
