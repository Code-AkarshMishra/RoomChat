import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ExternalLink,
  Maximize,
  Minimize,
  MoreHorizontal,
  PhoneCall,
  Phone,
  Search,
  Settings,
  ShieldAlert,
  Video,
  X,
} from 'lucide-react';
import { WALLPAPERS } from '../../utils/wallpapers';

const formatLastSeen = (dateStr) => {
  if (!dateStr) return 'Offline';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Offline';

  const now = new Date();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return `Last seen today at ${time}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Last seen yesterday at ${time}`;

  return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${time}`;
};

export default function ChatHeader({
  partner,
  isPartnerOnline,
  isPartnerPresenceKnown,
  isPartnerTyping,
  onStartCall,
  notificationsEnabled,
  onToggleNotifications,
  activeWallpaper,
  onSelectWallpaper,
  onPanicExit,
  onOpenSettings,
  onOpenCallHistory,
  onSearchMessages,
  theme,
}) {
  const [showMenu, setShowMenu] = useState(false);
  const [showWallpaperMenu, setShowWallpaperMenu] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const menuRef = useRef(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!showMenu) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setShowMenu(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [showMenu]);

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === 'Escape') {
        setSearchOpen(false);
        setShowMenu(false);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else {
        await document.documentElement.requestFullscreen?.();
      }
    } catch (error) {
      console.error('Could not change fullscreen mode:', error);
    }
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchText('');
    onSearchMessages?.('');
  };

  const menuItemClass = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
    isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'
  }`;

  return (
    <header
      style={{ minHeight: 'calc(3.75rem + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' }}
      className={`relative z-30 flex items-center justify-between border-b px-3 sm:px-5 backdrop-blur-md ${
        isDark ? 'border-violet-500/15 bg-[#110e2d]/95 text-white' : 'border-slate-200 bg-white/95 text-slate-900'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-violet-100">
          {partner?.avatarUrl ? (
            <img src={partner.avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-violet-600 text-sm font-semibold text-white">
              {partner?.displayName?.charAt(0) || 'P'}
            </span>
          )}
          <span
            className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 ${
              isDark ? 'border-[#110e2d]' : 'border-white'
            } ${isPartnerOnline ? 'bg-emerald-500' : 'bg-slate-400'}`}
            aria-label={isPartnerOnline ? 'Online' : 'Offline'}
          />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold tracking-tight sm:text-[15px]">
            {partner?.displayName || 'Partner'}
          </h1>
          <p className={`truncate text-xs ${isDark ? 'text-violet-300/75' : 'text-slate-500'}`}>
            {isPartnerTyping ? (
              <span className="font-medium text-violet-500">Typing...</span>
            ) : !isPartnerPresenceKnown ? (
              'Checking status…'
            ) : isPartnerOnline ? (
              <span className="text-emerald-600">Online</span>
            ) : (
              formatLastSeen(partner?.lastSeen)
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => setSearchOpen((open) => !open)}
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            isDark ? 'text-violet-200 hover:bg-white/10' : 'text-slate-600 hover:bg-violet-50'
          }`}
          aria-label="Search this conversation"
          title="Search (Ctrl/⌘ + F)"
        >
          <Search className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => onStartCall('audio')}
          className={`hidden h-10 w-10 items-center justify-center rounded-xl transition-colors sm:flex ${
            isDark ? 'text-violet-200 hover:bg-white/10' : 'text-slate-600 hover:bg-violet-50'
          }`}
          aria-label="Start voice call"
          title="Voice call"
        >
          <Phone className="h-[18px] w-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => onStartCall('video')}
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            isDark ? 'text-violet-200 hover:bg-white/10' : 'text-slate-600 hover:bg-violet-50'
          }`}
          aria-label="Start video call"
          title="Video call"
        >
          <Video className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onPanicExit}
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            isDark ? 'text-rose-300 hover:bg-rose-500/15' : 'text-rose-600 hover:bg-rose-50'
          }`}
          aria-label="Emergency exit"
          title="Quick exit"
        >
          <ShieldAlert className="h-5 w-5" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setShowMenu((open) => !open)}
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
              isDark ? 'text-violet-200 hover:bg-white/10' : 'text-slate-600 hover:bg-violet-50'
            }`}
            aria-label="Conversation settings and actions"
            aria-expanded={showMenu}
            aria-haspopup="menu"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>

          {showMenu && (
            <div
              role="menu"
              className={`absolute right-0 top-full z-50 mt-2 max-h-[min(70dvh,32rem)] w-64 overflow-y-auto rounded-2xl border p-2 shadow-xl ${
                isDark ? 'border-violet-500/20 bg-[#17133b]' : 'border-slate-200 bg-white'
              }`}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => { onStartCall('audio'); setShowMenu(false); }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                  isDark ? 'text-violet-100 hover:bg-violet-800/40 sm:hidden' : 'text-slate-700 hover:bg-violet-50 sm:hidden'
                }`}
              >
                <Phone className="h-4 w-4" />
                Start voice call
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { onOpenCallHistory?.(); setShowMenu(false); }}
                className={menuItemClass}
              >
                <PhoneCall className="h-4 w-4" />
                Call history
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { onToggleNotifications(); setShowMenu(false); }}
                className={menuItemClass}
              >
                {notificationsEnabled ? <Bell className="h-4 w-4 text-amber-500" /> : <BellOff className="h-4 w-4" />}
                {notificationsEnabled ? 'Turn notifications off' : 'Turn notifications on'}
              </button>
              <a
                role="menuitem"
                href="https://meet.google.com/new"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowMenu(false)}
                className={menuItemClass}
              >
                <ExternalLink className="h-4 w-4" />
                Open Google Meet
              </a>
              <button
                type="button"
                role="menuitem"
                onClick={() => setShowWallpaperMenu((open) => !open)}
                className={menuItemClass}
                aria-expanded={showWallpaperMenu}
              >
                <span className="h-4 w-4 rounded-full border border-violet-400 bg-violet-500" />
                Chat appearance
              </button>
              {showWallpaperMenu && (
                <div className="space-y-1 px-2 pb-2">
                  {WALLPAPERS.map((wallpaper) => (
                    <button
                      key={wallpaper.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={activeWallpaper === wallpaper.id}
                      onClick={() => {
                        onSelectWallpaper(wallpaper.id);
                        setShowWallpaperMenu(false);
                        setShowMenu(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                        activeWallpaper === wallpaper.id
                          ? 'bg-violet-600 text-white'
                          : isDark
                            ? 'text-violet-200 hover:bg-violet-800/30'
                            : 'text-slate-700 hover:bg-violet-50'
                      }`}
                    >
                      <span className="h-3.5 w-3.5 rounded-full border border-violet-400/40" style={{ backgroundColor: wallpaper.previewColor }} />
                      {wallpaper.name}
                      {activeWallpaper === wallpaper.id && <Check className="ml-auto h-3.5 w-3.5" />}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" role="menuitem" onClick={toggleFullscreen} className={menuItemClass}>
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                {isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              </button>
              <button type="button" role="menuitem" onClick={() => { onOpenSettings(); setShowMenu(false); }} className={menuItemClass}>
                <Settings className="h-4 w-4" />
                Settings
              </button>
            </div>
          )}
        </div>
      </div>

      {searchOpen && (
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearchMessages?.(searchText);
          }}
          className={`absolute right-2 top-[calc(100%+0.5rem)] z-50 flex w-[calc(100vw-1rem)] max-w-sm gap-2 rounded-2xl border p-2 shadow-xl sm:right-5 ${
            isDark ? 'border-violet-500/20 bg-[#17133b]' : 'border-slate-200 bg-white'
          }`}
        >
          <input
            type="search"
            autoFocus
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search this conversation"
            aria-label="Search this conversation"
            className={`min-w-0 flex-1 rounded-xl px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-violet-500 sm:text-sm ${
              isDark ? 'bg-[#0e0c24] text-white placeholder:text-violet-400/60' : 'bg-slate-100 text-slate-900'
            }`}
          />
          <button type="submit" className="rounded-xl bg-violet-600 px-3 text-xs font-semibold text-white">
            Search
          </button>
          <button
            type="button"
            onClick={closeSearch}
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${isDark ? 'text-violet-200 hover:bg-violet-800/40' : 'text-slate-600 hover:bg-slate-100'}`}
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      )}
    </header>
  );
}
