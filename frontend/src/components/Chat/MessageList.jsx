import React, { useEffect, useRef } from 'react';
import MessageBubble from './MessageBubble';
import { WALLPAPERS } from '../../utils/wallpapers';

export default function MessageList({
  messages,
  currentUser,
  partner,
  isPartnerTyping,
  activeWallpaper,
  theme,
  onReply,
  onDelete,
  onReact,
  onBurnNoteView,
  onImageClick,
  onOpenInfo,
}) {
  const bottomRef = useRef(null);
  const containerRef = useRef(null);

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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isPartnerTyping]);

  return (
    <div
      ref={containerRef}
      style={theme === 'dark' ? selectedWp.patternStyle : undefined}
      className={`flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-4 py-4 space-y-1 relative transition-colors ${
        theme === 'dark' ? selectedWp.className : 'bg-slate-100'
      }`}
    >
      {messages.length === 0 && (
        <div className="h-full flex flex-col items-center justify-center text-center py-16 px-4">
          <div className="w-16 h-16 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center mb-3 text-violet-300 text-2xl shadow-lg">
            💬
          </div>
          <p className={`text-sm font-medium ${theme === 'dark' ? 'text-violet-200' : 'text-slate-700'}`}>
            End-to-end encrypted 1-on-1 Room
          </p>
          <p className={`text-xs max-w-xs mt-1 ${theme === 'dark' ? 'text-violet-400/60' : 'text-slate-500'}`}>
            Messages, voice notes, and live WebRTC calls are secure. Swipe right on any message to reply.
          </p>
        </div>
      )}

      {messages.map((msg, index) => {
        const isOwn = msg.sender === currentUser?.userId;
        const dateKey = getDateKey(msg.createdAt);
        const previousDateKey = index > 0 ? getDateKey(messages[index - 1].createdAt) : null;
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
              onReact={onReact}
              onBurnNoteView={onBurnNoteView}
              onImageClick={onImageClick}
              onOpenInfo={onOpenInfo}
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
    </div>
  );
}
