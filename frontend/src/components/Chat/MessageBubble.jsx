import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Check, 
  CheckCheck, 
  Flame, 
  Play, 
  Pause, 
  Eye, 
  Download, 
  CornerUpLeft, 
  Trash2, 
  Smile, 
  Info,
  Copy,
  Star,
  Pin,
  Edit2,
  MoreHorizontal,
  ExternalLink,
  X,
} from 'lucide-react';

const REACTION_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🔥'];

function MessageLink({ href, children, isDark }) {
  const [menuPosition, setMenuPosition] = useState(null);
  const [showIncognitoHelp, setShowIncognitoHelp] = useState(false);
  const [copyStatus, setCopyStatus] = useState('idle');
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuPosition && !showIncognitoHelp) return undefined;
    const closeOnOutsideClick = (event) => {
      if (menuPosition && !menuRef.current?.contains(event.target)) setMenuPosition(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setMenuPosition(null);
        setShowIncognitoHelp(false);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuPosition, showIncognitoHelp]);

  const handleClick = (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 224;
    const height = 104;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = rect.bottom + height + 8 <= window.innerHeight
      ? rect.bottom + 8
      : Math.max(8, rect.top - height - 8);
    setMenuPosition({ left, top });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(href);
      setCopyStatus('copied');
    } catch (error) {
      console.warn('Could not copy link automatically:', error);
      setCopyStatus('manual');
    }
  };

  const openIncognitoHelp = async () => {
    setMenuPosition(null);
    setShowIncognitoHelp(true);
    setCopyStatus('copying');
    try {
      await navigator.clipboard.writeText(href);
      setCopyStatus('copied');
    } catch (error) {
      console.warn('Could not copy link automatically:', error);
      setCopyStatus('manual');
    }
  };

  return (
    <>
      <a
        href={href}
        onClick={handleClick}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all underline underline-offset-2 decoration-white/40 hover:decoration-current"
      >
        {children}
      </a>
      {menuPosition && createPortal(
        <div
          ref={menuRef}
          role="menu"
          className={`fixed z-[100] w-56 rounded-xl border p-1.5 shadow-2xl ${
            isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-800'
          }`}
          style={{ left: menuPosition.left, top: menuPosition.top }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              window.open(href, '_blank', 'noopener,noreferrer');
              setMenuPosition(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-violet-500/10"
          >
            <ExternalLink className="h-4 w-4" /> Open in new tab
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={openIncognitoHelp}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-violet-500/10"
          >
            <ExternalLink className="h-4 w-4" /> Open in incognito
          </button>
        </div>,
        document.body
      )}
      {showIncognitoHelp && createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowIncognitoHelp(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="incognito-link-title"
            className={`w-full max-w-sm rounded-2xl border p-5 shadow-2xl ${
              isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="incognito-link-title" className="text-sm font-semibold">Open in a private window</h2>
                <p className={`mt-2 text-sm leading-5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Your browser does not let websites launch Incognito or Private windows. Open one from your browser menu, then paste this link.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIncognitoHelp(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-500/10"
                aria-label="Close private window instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className={`mt-3 break-all rounded-lg p-2 text-xs ${
              isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
            }`}>
              {href}
            </p>
            <button
              type="button"
              onClick={copyLink}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500"
            >
              <Copy className="h-4 w-4" />
              {copyStatus === 'copied' ? 'Link copied' : copyStatus === 'copying' ? 'Copying…' : 'Copy link'}
            </button>
            {copyStatus === 'manual' && (
              <p role="status" className="mt-2 text-center text-xs text-amber-700 dark:text-amber-300">
                Copy the link above manually, then paste it in your private window.
              </p>
            )}
          </section>
        </div>,
        document.body
      )}
    </>
  );
}

const renderTextWithLinks = (text, isDark) => text.split(/(https?:\/\/[^\s]+)/gi).map((part, index) => {
  if (!/^https?:\/\//i.test(part)) return part;
  const trailingPunctuation = part.match(/[),.!?;:]+$/)?.[0] || '';
  const href = part.slice(0, part.length - trailingPunctuation.length);
  try {
    const url = new URL(href);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return part;
  } catch {
    return part;
  }
  return (
    <React.Fragment key={`${index}-${href}`}>
      <MessageLink href={href} isDark={isDark}>{href}</MessageLink>
      {trailingPunctuation}
    </React.Fragment>
  );
});

function MessageBubble({
  message,
  isOwn,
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
  currentUserId,
  isHighlighted = false,
  isGroupedWithPrevious = false,
  isGroupedWithNext = false,
}) {
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioPlaybackRate, setAudioPlaybackRate] = useState(1);
  const [audioPlaybackError, setAudioPlaybackError] = useState(false);
  const [showReactPicker, setShowReactPicker] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [actionMenuPosition, setActionMenuPosition] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isOpeningViewOnce, setIsOpeningViewOnce] = useState(false);
  const [editText, setEditText] = useState(message.text || '');
  const audioRef = useRef(null);
  const messageRef = useRef(null);
  const actionButtonRef = useRef(null);
  const actionMenuRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);

  // Swipe to reply states
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchStartRef = useRef({ x: 0, y: 0 });
  const isSwipingRef = useRef(false);

  // Burn Note states
  const [revealed, setRevealed] = useState(!message.isBurnNote || message.isBurned);
  const [countdown, setCountdown] = useState(message.burnAfterSeconds || 10);
  const [isIncinerated, setIsIncinerated] = useState(message.isBurned || false);

  const isDark = theme === 'dark';

  const openActions = () => {
    const messageRect = messageRef.current?.getBoundingClientRect();
    if (!messageRect) return;

    const menuWidth = 208;
    const safeBottom = 88;
    const estimatedMenuHeight = Math.min(340, Math.max(160, window.innerHeight - safeBottom - 16));
    const availableAbove = messageRect.top - 12;
    const availableBelow = window.innerHeight - messageRect.bottom - safeBottom;
    const placeAbove = availableBelow < Math.min(280, estimatedMenuHeight) && availableAbove > availableBelow;
    const maxHeight = Math.max(140, Math.min(estimatedMenuHeight, placeAbove ? availableAbove : availableBelow));
    const preferredLeft = isOwn ? messageRect.right - menuWidth : messageRect.left;
    const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - menuWidth - 8));
    const top = placeAbove
      ? Math.max(8, messageRect.top - maxHeight - 8)
      : Math.min(messageRect.bottom + 8, window.innerHeight - safeBottom - maxHeight);

    setActionMenuPosition({ left, top, maxHeight });
    setShowActions(true);
  };

  // --- SWIPE TO REPLY HANDLERS (Mobile touch swipe) ---
  const handleTouchStart = (e) => {
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
    isSwipingRef.current = false;
    longPressTriggeredRef.current = false;
    if (e.target.closest('button, input, video, audio, a, select')) return;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      openActions();
      if (navigator.vibrate) navigator.vibrate(18);
    }, 500);
  };

  const handleTouchMove = (e) => {
    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartRef.current.x;
    const deltaY = currentY - touchStartRef.current.y;
    if (Math.abs(deltaX) > 8 || Math.abs(deltaY) > 8) {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    }

    if (longPressTriggeredRef.current) return;

    // Check if primarily horizontal right-swipe
    if (!isSwipingRef.current) {
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        return; // normal vertical scroll
      }
      if (deltaX > 8) {
        isSwipingRef.current = true;
      }
    }

    if (isSwipingRef.current && deltaX > 0) {
      // Resistance curve up to 70px
      const damped = Math.min(70, deltaX * 0.45);
      setSwipeOffset(damped);
    }
  };

  const handleTouchEnd = (event) => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    if (longPressTriggeredRef.current) {
      event?.preventDefault();
      event?.stopPropagation();
    }
    if (swipeOffset >= 42) {
      if (navigator.vibrate) navigator.vibrate(25);
      onReply(message);
    }
    setSwipeOffset(0);
    isSwipingRef.current = false;
  };

  useEffect(() => {
    if (!showActions) return undefined;
    const closeOnOutsideClick = (event) => {
      if (
        !actionMenuRef.current?.contains(event.target)
        && !actionButtonRef.current?.contains(event.target)
      ) {
        setShowActions(false);
        setShowReactPicker(false);
      }
    };
    const closeOnScroll = (event) => {
      if (!actionMenuRef.current?.contains(event.target)) setShowActions(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setShowActions(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('scroll', closeOnScroll, true);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('scroll', closeOnScroll, true);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [showActions]);

  useLayoutEffect(() => {
    if (!showActions || !actionMenuRef.current || !actionMenuPosition) return;
    const menuRect = actionMenuRef.current.getBoundingClientRect();
    const safeBottom = 88;
    const top = Math.min(menuRect.top, window.innerHeight - safeBottom - menuRect.height);
    if (Math.abs(top - actionMenuPosition.top) > 1) {
      setActionMenuPosition((position) => ({ ...position, top: Math.max(8, top) }));
    }
  }, [showActions, actionMenuPosition]);

  useEffect(() => () => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
  }, []);

  const toggleAudio = async () => {
    if (!audioRef.current) return;
    if (isPlayingAudio) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      try {
        await audioRef.current.play();
        setAudioPlaybackError(false);
        setIsPlayingAudio(true);
      } catch (error) {
        console.error('Could not play voice note:', error);
        setAudioPlaybackError(true);
      }
    }
  };

  const handleAudioTimeUpdate = () => {
    if (audioRef.current && audioRef.current.duration) {
      setAudioProgress((audioRef.current.currentTime / audioRef.current.duration) * 100);
    }
  };

  const handleAudioEnded = () => {
    setIsPlayingAudio(false);
    setAudioProgress(0);
  };

  const handleRevealBurnNote = () => {
    if (isIncinerated || revealed) return;
    setRevealed(true);
    if (onBurnNoteView) onBurnNoteView(message._id);
  };

  const handleSaveEdit = async () => {
    const saved = await onEdit?.(message._id, editText);
    if (saved) setIsEditing(false);
  };

  useEffect(() => {
    let timer = null;
    if (message.isBurnNote && revealed && !isIncinerated && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            setIsIncinerated(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [message.isBurnNote, revealed, isIncinerated, countdown]);

  useEffect(() => {
    if (message.isBurned) {
      setIsIncinerated(true);
    }
  }, [message.isBurned]);

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Direct download / save to gallery
  const handleSaveToDevice = async (e, url, defaultName) => {
    e.stopPropagation();
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = defaultName || `media_${Date.now()}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, '_blank');
    }
  };

  const actionItemClass = `flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${
    isDark ? 'text-violet-100 hover:bg-white/10' : 'text-slate-700 hover:bg-violet-50'
  }`;

  const finishAction = (action) => {
    action?.();
    setShowActions(false);
    setShowReactPicker(false);
  };

  if (message.isDeleted) {
    return (
      <div className={`flex flex-col mb-2 ${isOwn ? 'items-end' : 'items-start'}`}>
        <div className={`text-xs italic py-2 px-3.5 rounded-2xl border ${
          isDark ? 'bg-[#151230]/60 text-violet-300/60 border-violet-500/20' : 'bg-slate-100 text-slate-500 border-slate-200'
        }`}>
          This message was deleted
        </div>
      </div>
    );
  }

  return (
    <div
      ref={messageRef}
      id={`message-${message._id}`}
      className={`group relative flex flex-col ${isGroupedWithNext ? 'mb-0.5' : 'mb-3'} ${
        isOwn ? 'items-end' : 'items-start'
      } select-none touch-pan-y`}
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onContextMenu={(event) => {
        event.preventDefault();
        openActions();
      }}
    >
      {/* Swipe Reply indicator behind bubble on swipe right */}
      {swipeOffset > 0 && (
        <div 
          className="absolute left-2 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none z-10 transition-transform"
          style={{ transform: `translateY(-50%) scale(${Math.min(1.2, swipeOffset / 35)})`, opacity: swipeOffset / 40 }}
        >
          <div className="w-8 h-8 rounded-full bg-violet-600/90 text-white flex items-center justify-center shadow-lg border border-violet-400">
            <CornerUpLeft className="w-4 h-4" />
          </div>
        </div>
      )}

      <div
        className={`absolute -top-9 z-20 ${isOwn ? 'right-0' : 'left-0'} transition-opacity ${
          showActions
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 sm:pointer-events-auto sm:group-hover:opacity-100'
        }`}
      >
        <button
          ref={actionButtonRef}
          type="button"
          onClick={() => {
            if (showActions) setShowActions(false);
            else openActions();
          }}
          className={`flex h-8 w-8 items-center justify-center rounded-full border shadow-sm ${
            isDark ? 'border-violet-500/20 bg-[#17133b] text-violet-200' : 'border-slate-200 bg-white text-slate-600'
          }`}
          aria-label="Message actions"
          aria-haspopup="menu"
          aria-expanded={showActions}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
        {showActions && actionMenuPosition && createPortal(
          <div
            ref={actionMenuRef}
            role="menu"
            style={{
              position: 'fixed',
              left: `${actionMenuPosition.left}px`,
              top: `${actionMenuPosition.top}px`,
              width: 'min(13rem, calc(100vw - 1rem))',
              maxHeight: `${actionMenuPosition.maxHeight}px`,
            }}
            className={`z-[100] overflow-y-auto overscroll-contain rounded-xl border p-1.5 shadow-xl ${
              isDark ? 'border-violet-500/20 bg-[#17133b]' : 'border-slate-200 bg-white'
            }`}
          >
            <button type="button" role="menuitem" onClick={() => finishAction(() => onReply?.(message))} className={actionItemClass}>
              <CornerUpLeft className="h-4 w-4" /> Reply
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => setShowReactPicker((open) => !open)}
              className={actionItemClass}
              aria-expanded={showReactPicker}
            >
              <Smile className="h-4 w-4" /> React
            </button>
            {showReactPicker && (
              <div className="grid grid-cols-6 gap-1 px-2 pb-2">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => finishAction(() => onReact?.(message._id, emoji))}
                    className="flex h-8 items-center justify-center rounded-md text-lg hover:bg-violet-100"
                    aria-label={`React with ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
            {(message.text || (message.mediaUrl && !message.isViewOnce)) && (
              <button type="button" role="menuitem" onClick={() => finishAction(() => onCopy?.(message))} className={actionItemClass}>
                <Copy className="h-4 w-4" /> Copy
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => finishAction(() => onToggleStar?.(message._id))}
              className={actionItemClass}
            >
              <Star className={`h-4 w-4 ${message.starredBy?.includes(currentUserId) ? 'fill-amber-400 text-amber-400' : ''}`} />
              {message.starredBy?.includes(currentUserId) ? 'Remove star' : 'Star message'}
            </button>
            <button type="button" role="menuitem" onClick={() => finishAction(() => onTogglePin?.(message._id))} className={actionItemClass}>
              <Pin className={`h-4 w-4 ${message.isPinned ? 'fill-current' : ''}`} />
              {message.isPinned ? 'Unpin message' : 'Pin message'}
            </button>
            {isOwn && message.type === 'text' && !message.isBurnNote && !message.isViewOnce && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setEditText(message.text || '');
                  setIsEditing(true);
                  setShowActions(false);
                }}
                className={actionItemClass}
              >
                <Edit2 className="h-4 w-4" /> Edit message
              </button>
            )}
            {isOwn && onOpenInfo && (
              <button type="button" role="menuitem" onClick={() => finishAction(() => onOpenInfo(message))} className={actionItemClass}>
                <Info className="h-4 w-4" /> Message info
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                role="menuitem"
                onClick={() => finishAction(() => onDelete?.(message._id))}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" /> Delete message
              </button>
            )}
          </div>,
          document.body
        )}
      </div>

      {/* Main Bubble Container with Swipe Translate */}
      <div
        style={{
          transform: `translateX(${swipeOffset}px)`,
          transition: swipeOffset === 0 ? 'transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1)' : 'none',
        }}
        className={`relative max-w-[88%] rounded-2xl p-3 shadow-sm transition-shadow sm:max-w-[70%] xl:max-w-[64%] ${
          isHighlighted ? 'ring-2 ring-violet-400 ring-offset-2 ring-offset-transparent' : ''
        } ${
          isOwn
            ? isDark
              ? 'rounded-br-sm border border-violet-400/15 bg-[#5b4acb] text-white shadow-violet-950/20'
              : 'rounded-br-sm border border-violet-600/10 bg-violet-600 text-white shadow-violet-600/10'
            : isDark
              ? 'rounded-bl-sm border border-violet-500/15 bg-[#19162f] text-slate-100 shadow-black/10'
              : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800 shadow-slate-900/5'
        } ${
          isGroupedWithPrevious ? (isOwn ? 'rounded-tr-md' : 'rounded-tl-md') : ''
        } ${
          isGroupedWithNext ? (isOwn ? 'rounded-br-md' : 'rounded-bl-md') : ''
        }`}
      >
        {/* Quoted Reply Header */}
        {message.replyTo && (
          <button
            type="button"
            onClick={() => message.replyTo.messageId && onJumpToMessage?.(message.replyTo.messageId)}
            disabled={!message.replyTo.messageId}
            className={`mb-2 w-full text-left pl-2.5 py-1 text-xs border-l-2 rounded-r-lg disabled:cursor-default ${
            isOwn
              ? 'border-violet-200 bg-black/25 text-violet-100'
              : isDark
                ? 'border-violet-500 bg-[#0e0c24]/80 text-violet-200'
                : 'border-violet-500 bg-violet-50 text-slate-700'
          }`}>
            <span className={`font-semibold block text-[11px] ${isDark ? 'text-violet-300' : 'text-violet-700'}`}>
              {message.replyTo.senderName || 'Reply'}
            </span>
            <span className="line-clamp-1 opacity-80 text-[11px]">
              {message.replyTo.text || (
                ['image', 'gif'].includes(message.replyTo.type)
                  ? '📷 Photo'
                  : message.replyTo.type === 'sticker' ? '✨ Sticker' : '🎵 Voice Note'
              )}
            </span>
          </button>
        )}

        {isEditing ? (
          <div className="space-y-2">
            <textarea
              value={editText}
              onChange={(event) => setEditText(event.target.value)}
              maxLength={5000}
              rows={Math.min(5, Math.max(2, editText.split('\n').length))}
              className="w-full min-w-48 select-text rounded-lg bg-black/10 p-2 text-sm text-current outline-none ring-1 ring-violet-300"
              style={{ WebkitUserSelect: 'text' }}
              aria-label="Edit message text"
              autoFocus
            />
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setIsEditing(false)} className="rounded px-2 py-1 underline">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={!editText.trim()}
                className="rounded bg-violet-600 px-2 py-1 font-semibold text-white disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
        {/* Burn Note Feature */}
        {message.isBurnNote ? (
          <div className="space-y-2 min-w-[190px]">
            <div className="flex items-center justify-between text-xs font-semibold pb-1 border-b border-white/10">
              <span className="flex items-center gap-1 text-amber-300">
                <Flame className={`w-4 h-4 ${isIncinerated ? 'text-slate-400' : 'text-amber-400 animate-pulse'}`} />
                Secret Note
              </span>
              {revealed && !isIncinerated && (
                <span className="bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full text-[10px] font-mono">
                  🔥 {countdown}s
                </span>
              )}
            </div>

            {isIncinerated ? (
              <div className="py-2 text-xs italic opacity-70 flex items-center gap-2">
                This secret note has self-destructed.
              </div>
            ) : !revealed ? (
              <button
                onClick={handleRevealBurnNote}
                className="w-full py-2 px-3 bg-black/40 hover:bg-black/60 border border-amber-500/30 rounded-xl text-xs font-medium text-amber-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Tap to reveal ({message.burnAfterSeconds || 10}s)
              </button>
            ) : (
              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words font-medium py-1 select-text">
                {message.text}
              </p>
            )}
          </div>
        ) : (
          <>
            {message.type === 'sticker' && (
              <span
                className="roomchat-sticker"
                role="img"
                aria-label="Sticker"
              >
                {message.text || '✨'}
              </span>
            )}

            {message.isViewOnce && (
              <div className={`mb-2 flex min-w-48 items-center gap-3 rounded-xl border px-3 py-3 ${
                isDark ? 'border-violet-300/20 bg-black/10' : 'border-white/20 bg-black/5'
              }`}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/10">
                  <Eye className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {message.isViewOnceViewed ? 'Photo opened' : isOwn ? 'View-once photo sent' : 'Photo — view once'}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-70">
                    {message.isViewOnceViewed ? 'This photo can’t be opened again.' : isOwn ? 'It disappears after your partner opens it.' : 'Opens once, then disappears from chat.'}
                  </p>
                  <p className="mt-1 text-[10px] opacity-60">Screenshots can’t be blocked.</p>
                </div>
                {!isOwn && !message.isViewOnceViewed && (
                  <button
                    type="button"
                    disabled={isOpeningViewOnce}
                    onClick={async () => {
                      setIsOpeningViewOnce(true);
                      try {
                        await onViewOnce?.(message);
                      } finally {
                        setIsOpeningViewOnce(false);
                      }
                    }}
                    className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {isOpeningViewOnce ? 'Opening…' : 'Open'}
                  </button>
                )}
              </div>
            )}

            {/* Image and animated GIF media */}
            {['image', 'gif'].includes(message.type) && message.mediaUrl && !message.isViewOnce && (
              <div className="group/img relative mb-2 overflow-hidden rounded-xl">
                <img
                  src={message.mediaUrl}
                  alt={message.type === 'gif' ? 'Animated GIF' : isOwn ? 'Photo you shared' : 'Photo shared by your partner'}
                  onClick={() => onImageClick && onImageClick(message.mediaUrl, message.type)}
                  className="max-h-72 w-full cursor-pointer rounded-xl object-cover transition-opacity hover:opacity-95"
                  loading="lazy"
                  decoding="async"
                />
                <button
                  type="button"
                  onClick={(e) => handleSaveToDevice(e, message.mediaUrl, `${message.type === 'gif' ? 'animation' : 'photo'}_${Date.now()}.${message.type === 'gif' ? 'gif' : 'jpg'}`)}
                  className="absolute bottom-2 right-2 p-1.5 bg-black/70 hover:bg-black/90 text-white rounded-lg backdrop-blur-xs opacity-90 hover:opacity-100 transition-all flex items-center gap-1 text-[11px]"
                  title="Save to Gallery"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Save</span>
                </button>
              </div>
            )}

            {/* Video media with save-to-gallery */}
            {message.type === 'video' && message.mediaUrl && (
              <div className="relative mb-2 max-h-72 overflow-hidden rounded-xl">
                <video src={message.mediaUrl} controls preload="metadata" className="max-h-72 w-full rounded-xl bg-black" />
                <button
                  type="button"
                  onClick={(e) => handleSaveToDevice(e, message.mediaUrl, `video_${Date.now()}.mp4`)}
                  className="absolute top-2 right-2 p-1.5 bg-black/70 text-white rounded-lg text-xs"
                  title="Save video"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Voice Note with waveform & Save to Device */}
            {message.type === 'audio' && message.mediaUrl && (
              <div className="flex w-full min-w-0 items-center gap-2 py-1">
                <audio
                  ref={audioRef}
                  src={message.mediaUrl}
                  onTimeUpdate={handleAudioTimeUpdate}
                  onEnded={handleAudioEnded}
                  className="hidden"
                  preload="none"
                />
                <button
                  onClick={toggleAudio}
                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm transition-transform active:scale-90 ${
                    isOwn ? 'bg-white text-indigo-700' : 'bg-violet-600 text-white'
                  }`}
                >
                  {isPlayingAudio ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </button>

                <div className="flex-1">
                  {audioPlaybackError && (
                    <span className="text-[10px] text-rose-200" role="alert">
                      Playback unavailable
                    </span>
                  )}
                  <div className="flex items-center gap-1 h-5" role="img" aria-label="Voice note waveform">
                    {[10, 20, 12, 24, 16, 22, 10, 24, 14, 18, 8, 20].map((h, i) => (
                      <span
                        key={i}
                        style={{ height: isPlayingAudio ? `${h}px` : '5px' }}
                        className={`w-1 rounded-full transition-all duration-150 ${
                          isPlayingAudio
                            ? 'bg-amber-300'
                            : (isOwn ? 'bg-violet-200' : 'bg-violet-400/50')
                        }`}
                      />
                    ))}
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={audioProgress}
                    onChange={(event) => {
                      if (audioRef.current?.duration) {
                        const progress = Number(event.target.value);
                        audioRef.current.currentTime = (progress / 100) * audioRef.current.duration;
                        setAudioProgress(progress);
                      }
                    }}
                    className="mt-1 h-1 w-full cursor-pointer accent-violet-500"
                    aria-label="Seek voice note"
                  />
                </div>

                <button
                  onClick={(e) => handleSaveToDevice(e, message.mediaUrl, `voice_${Date.now()}.webm`)}
                  className="p-1 rounded-lg hover:bg-black/20 opacity-70 hover:opacity-100 transition-opacity"
                  title="Save voice note"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <label className="sr-only" htmlFor={`voice-speed-${message._id}`}>Voice note playback speed</label>
                <select
                  id={`voice-speed-${message._id}`}
                  value={audioPlaybackRate}
                  onChange={(event) => {
                    const rate = Number(event.target.value);
                    setAudioPlaybackRate(rate);
                    if (audioRef.current) audioRef.current.playbackRate = rate;
                  }}
                  className={`rounded-md px-1 py-1 text-[10px] ${
                    isOwn ? 'bg-white/15 text-white' : isDark ? 'bg-black/20 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                  aria-label="Voice note playback speed"
                >
                  <option value={1}>1x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2x</option>
                </select>
              </div>
            )}

            {/* Message Text */}
            {message.text && message.type !== 'sticker' && (
              <p className="select-text whitespace-pre-wrap break-words text-[15px] leading-6 [overflow-wrap:anywhere]">
                {renderTextWithLinks(message.text, isDark)}
              </p>
            )}
          </>
        )}
          </>
        )}

        {/* Footer: Time & Status Ticks */}
        <div className="mt-1 flex select-none items-center justify-end gap-1.5 text-[10px] opacity-80">
          {isOwn && message.sendState === 'sending' && (
            <span className="text-violet-200/80" role="status">Sending…</span>
          )}
          {isOwn && message.sendState === 'failed' && (
            <button
              type="button"
              onClick={() => onRetry?.(message)}
              className="font-semibold text-rose-200 underline underline-offset-2"
              aria-label="Message failed to send. Retry."
            >
              Failed · Retry
            </button>
          )}
          {message.editedAt && <span className="italic">Edited</span>}
          <span className={isOwn || isDark ? 'text-violet-200/90' : 'text-slate-500'}>
            {formatTime(message.createdAt)}
          </span>
          {isOwn && (
            <span className="ml-0.5" title={`Message ${message.status || 'sent'}`}>
              {message.status === 'sent' && <Check className="h-3.5 w-3.5 text-slate-200/75" aria-label="Sent" />}
              {message.status === 'delivered' && <CheckCheck className="h-3.5 w-3.5 text-slate-100" aria-label="Delivered" />}
              {message.status === 'read' && <CheckCheck className="h-3.5 w-3.5 text-sky-300 drop-shadow-[0_0_3px_#38bdf8]" aria-label="Read" />}
            </span>
          )}
        </div>
      </div>

      {/* Message Reactions Bar Under Bubble */}
      {message.reactions && message.reactions.length > 0 && (
        <div className={`flex items-center gap-1 mt-0.5 ${isOwn ? 'justify-end pr-1' : 'justify-start pl-1'}`}>
          {Array.from(new Set(message.reactions.map((r) => r.emoji))).map((emoji) => {
            const count = message.reactions.filter((r) => r.emoji === emoji).length;
            return (
              <span
                key={emoji}
                onClick={() => onReact(message._id, emoji)}
                className={`text-[11px] px-1.5 py-0.5 rounded-full border shadow-sm cursor-pointer select-none active:scale-95 ${
                  isDark ? 'border-violet-500/30 bg-[#16123a] text-slate-100' : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {emoji} {count > 1 ? count : ''}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default React.memo(MessageBubble);
