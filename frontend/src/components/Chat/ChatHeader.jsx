import React, { useState } from 'react';
import {
  Settings,
  ShieldAlert,
  Phone,
  Video,
  Bell,
  BellOff,
  Palette,
  Maximize,
  Minimize,
  Check,
  Search,
  X,
  MoreHorizontal,
  ExternalLink,
} from 'lucide-react';
import { WALLPAPERS } from '../../utils/wallpapers';

export default function ChatHeader({
  partner,
  isPartnerOnline,
  onStartCall, // (callType: 'video' | 'audio') => void
  notificationsEnabled,
  onToggleNotifications,
  activeWallpaper,
  onSelectWallpaper,
  onPanicExit,
  onOpenSettings,
  onSearchMessages,
  theme,
}) {
  const [showWallpaperMenu, setShowWallpaperMenu] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  const isDark = theme === 'dark';

  // Toggle true Fullscreen on mobile & desktop
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => { });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => { });
      setIsFullscreen(false);
    }
  };

  // Format last seen timestamp with accurate precision
  const formatLastSeen = (dateStr) => {
    if (!dateStr) return 'Offline';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Offline';

    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();

    // Yesterday check
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();

    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (isToday) {
      return `last seen today at ${timeStr}`;
    }
    if (isYesterday) {
      return `last seen yesterday at ${timeStr}`;
    }
    const dateFormatted = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `last seen ${dateFormatted} at ${timeStr}`;
  };

  return (
    <header style={{ minHeight: 'calc(4rem + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' }} className={`px-2 sm:px-4 border-b flex items-center justify-between z-30 sticky top-0 backdrop-blur-md shadow-sm transition-colors select-none relative ${isDark ? 'bg-[#110e2d]/95 border-violet-500/20 text-white' : 'bg-white/95 border-slate-200 text-slate-900'
      }`}>
      {/* LEFT: Partner Avatar & Presence Status */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="relative flex-shrink-0">
          <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-violet-500/50 flex items-center justify-center bg-gradient-to-tr from-indigo-600 via-violet-600 to-purple-600 text-white font-bold text-sm shadow-md">
            {partner?.avatarUrl ? (
              <img src={partner.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              partner?.displayName?.charAt(0) || 'P'
            )}
          </div>
          {/* Live Online Badge */}
          <span
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 ${isDark ? 'border-[#110e2d]' : 'border-white'
              } ${isPartnerOnline ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-500'
              }`}
          />
        </div>

        <div className="min-w-0">
          <h2 className={`text-sm font-semibold tracking-tight truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {partner?.displayName || 'Partner'}
          </h2>
          <p className="text-[11px] truncate leading-tight">
            {isPartnerOnline ? (
              <span className="text-emerald-400 font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                online
              </span>
            ) : (
              <span className={`font-normal ${isDark ? 'text-violet-300/70' : 'text-slate-500'}`}>
                {formatLastSeen(partner?.lastSeen)}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* RIGHT: Controls Toolbar */}
      <div className="flex items-center gap-0.5 sm:gap-1.5">
        <button
          type="button"
          onClick={() => {
            const nextOpen = !searchOpen;
            setSearchOpen(nextOpen);
            if (!nextOpen) {
              setSearchText('');
              onSearchMessages?.('');
            }
          }}
          className={`h-10 w-10 flex-shrink-0 flex items-center justify-center rounded-xl ${isDark ? 'text-violet-200 hover:bg-violet-800/40' : 'text-slate-600 hover:bg-violet-100'}`}
          title="Search chat history"
          aria-label="Search chat history"
        >
          <Search className="w-4.5 h-4.5" />
        </button>

        {/* WebRTC Video Call */}
        <button
          onClick={() => onStartCall('video')}
          className={`h-10 w-10 flex-shrink-0 flex items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-200 hover:text-white hover:bg-violet-800/40' : 'text-slate-600 hover:text-violet-700 hover:bg-violet-100'}`}
          title="Video Call"
          aria-label="Start video call"
        >
          <Video className="w-5 h-5 text-violet-300" />
        </button>

        {/* WebRTC Voice Call */}
        <button
          onClick={() => onStartCall('audio')}
          className={`h-10 w-10 flex-shrink-0 hidden sm:flex items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-200 hover:text-white hover:bg-violet-800/40' : 'text-slate-600 hover:text-violet-700 hover:bg-violet-100'}`}
          title="Voice Call"
          aria-label="Start voice call"
        >
          <Phone className="w-4.5 h-4.5 text-violet-300" />
        </button>

        {/* Notification Alert Toggle */}
        <button
          onClick={onToggleNotifications}
          className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-xl transition-all ${notificationsEnabled
              ? 'text-amber-400 hover:bg-amber-400/10'
              : isDark
                ? 'text-violet-400/60 hover:text-violet-200 hover:bg-violet-800/40'
                : 'text-slate-400 hover:text-violet-700 hover:bg-violet-100'
            }`}
          title={notificationsEnabled ? 'Notifications On' : 'Notifications Off (Click to enable)'}
        >
          {notificationsEnabled ? <Bell className="w-4.5 h-4.5" /> : <BellOff className="w-4.5 h-4.5" />}
        </button>

        {/* Multi-Theme Wallpaper Selector */}
        <div className="relative hidden sm:block">
          <button
            onClick={() => setShowWallpaperMenu(!showWallpaperMenu)}
            className={`h-10 w-10 flex-shrink-0 flex items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-200 hover:text-white hover:bg-violet-800/40' : 'text-slate-600 hover:text-violet-700 hover:bg-violet-100'}`}
            title="Chat Wallpaper Theme"
            aria-label="Choose chat wallpaper"
          >
            <Palette className="w-4.5 h-4.5 text-violet-300" />
          </button>

          {showWallpaperMenu && (
            <div className={`hidden sm:block absolute right-0 top-full mt-2 w-56 border rounded-2xl p-2 shadow-2xl z-50 animate-fade-in backdrop-blur-xl ${isDark ? 'bg-[#16123a] border-violet-500/30' : 'bg-white border-slate-200'
              }`}>
              <div className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-1 ${isDark ? 'text-violet-300/80' : 'text-slate-500'
                }`}>
                Chat Theme Wallpaper
              </div>
              <div className="space-y-1 mt-1">
                {WALLPAPERS.map((wp) => (
                  <button
                    key={wp.id}
                    onClick={() => {
                      onSelectWallpaper(wp.id);
                      setShowWallpaperMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all ${activeWallpaper === wp.id
                        ? 'bg-violet-600 text-white shadow-sm'
                        : isDark
                          ? 'text-violet-200 hover:bg-violet-800/30'
                          : 'text-slate-700 hover:bg-violet-50'
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-violet-400/40 shadow-xs"
                        style={{ backgroundColor: wp.previewColor }}
                      />
                      <span>{wp.name}</span>
                    </div>
                    {activeWallpaper === wp.id && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Fullscreen Toggle (great for mobile) */}
        <button
          onClick={toggleFullscreen}
          className={`h-10 w-10 rounded-xl active:scale-95 transition-all hidden sm:flex items-center justify-center ${isDark ? 'text-violet-200 hover:text-white hover:bg-violet-800/40' : 'text-slate-600 hover:text-violet-700 hover:bg-violet-100'}`}
          title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        >
          {isFullscreen ? <Minimize className="w-4.5 h-4.5" /> : <Maximize className="w-4.5 h-4.5" />}
        </button>

        {/* Settings */}
        <a
          href="https://meet.google.com/new"
          target="_blank"
          rel="noopener noreferrer"
          className={`hidden lg:flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${isDark ? 'text-violet-200 hover:bg-violet-800/40' : 'text-slate-600 hover:bg-violet-100'}`}
          aria-label="Open Google Meet in a new tab"
        >
          <ExternalLink className="h-4 w-4" />
          Meet
        </a>

        <button
          onClick={onOpenSettings}
          className={`hidden sm:flex h-10 w-10 rounded-xl active:scale-95 transition-all items-center justify-center ${isDark ? 'text-violet-200 hover:text-white hover:bg-violet-800/40' : 'text-slate-600 hover:text-violet-700 hover:bg-violet-100'}`}
          title="Settings"
          aria-label="Settings"
        >
          <Settings className="w-4.5 h-4.5" />
        </button>

        {/* Panic / Tasks Exit */}
        <button
          onClick={onPanicExit}
          className="hidden sm:flex h-10 w-10 rounded-xl text-rose-400 hover:bg-rose-500/20 active:scale-95 transition-all items-center justify-center"
          title="Quick Exit"
          aria-label="Quick Exit"
        >
          <ShieldAlert className="w-4.5 h-4.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowMobileMenu((open) => !open)}
          className={`h-10 w-10 flex-shrink-0 flex lg:hidden items-center justify-center rounded-xl ${isDark ? 'text-violet-200 hover:bg-violet-800/40' : 'text-slate-600 hover:bg-violet-100'}`}
          aria-label="More chat options"
          aria-expanded={showMobileMenu}
          aria-controls="mobile-chat-options"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>

        {showMobileMenu && (
          <div
            id="mobile-chat-options"
            className={`absolute right-2 top-[calc(100%+0.5rem)] z-50 max-h-[min(70dvh,32rem)] w-64 overflow-y-auto rounded-2xl border p-2 shadow-2xl backdrop-blur-xl lg:hidden ${isDark ? 'border-violet-500/30 bg-[#16123a]' : 'border-slate-200 bg-white'}`}
          >
            <button
              type="button"
              onClick={() => { onStartCall('audio'); setShowMobileMenu(false); }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
            >
              <Phone className="h-4 w-4" />
              Start voice call
            </button>
            <button
              type="button"
              onClick={() => { onToggleNotifications(); setShowMobileMenu(false); }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
            >
              {notificationsEnabled ? <Bell className="h-4 w-4 text-amber-400" /> : <BellOff className="h-4 w-4" />}
              {notificationsEnabled ? 'Turn notifications off' : 'Turn notifications on'}
            </button>
            <a
              href="https://meet.google.com/new"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setShowMobileMenu(false)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
            >
              <ExternalLink className="h-4 w-4" />
              Open Google Meet
            </a>
            <button
              type="button"
              onClick={() => setShowWallpaperMenu((open) => !open)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
              aria-expanded={showWallpaperMenu}
            >
              <Palette className="h-4 w-4" />
              Chat wallpaper
            </button>
            {showWallpaperMenu && (
              <div className="space-y-1 px-2 pb-2">
                {WALLPAPERS.map((wp) => (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => {
                      onSelectWallpaper(wp.id);
                      setShowWallpaperMenu(false);
                      setShowMobileMenu(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${activeWallpaper === wp.id ? 'bg-violet-600 text-white' : isDark ? 'text-violet-200 hover:bg-violet-800/30' : 'text-slate-700 hover:bg-violet-50'}`}
                  >
                    <span className="h-3.5 w-3.5 rounded-full border border-violet-400/40" style={{ backgroundColor: wp.previewColor }} />
                    {wp.name}
                    {activeWallpaper === wp.id && <Check className="ml-auto h-3.5 w-3.5" />}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => { toggleFullscreen(); setShowMobileMenu(false); }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              {isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            </button>
            <button
              type="button"
              onClick={() => { onOpenSettings(); setShowMobileMenu(false); }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
            >
              <Settings className="h-4 w-4" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => { onPanicExit(); setShowMobileMenu(false); }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-rose-500 hover:bg-rose-500/10"
            >
              <ShieldAlert className="h-4 w-4" />
              Quick exit
            </button>
          </div>
        )}
      </div>

      {searchOpen && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSearchMessages?.(searchText);
          }}
          className={`absolute right-2 top-[calc(100%+0.5rem)] z-50 flex w-[calc(100vw-1rem)] max-w-sm gap-2 rounded-2xl border p-2 shadow-xl ${isDark ? 'border-violet-500/30 bg-[#16123a]' : 'border-slate-200 bg-white'
            }`}
          role="search"
        >
          <input
            type="search"
            autoFocus
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search messages and media links"
            aria-label="Search messages and media links"
            className={`min-w-0 flex-1 rounded-xl px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${isDark ? 'bg-[#0e0c24] text-white placeholder:text-violet-400/60' : 'bg-slate-100 text-slate-900'
              }`}
          />
          <button type="submit" className="rounded-xl bg-violet-600 px-3 text-xs font-semibold text-white">
            Search
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchText('');
              onSearchMessages?.('');
            }}
            className={`rounded-xl p-2 ${isDark ? 'text-violet-200 hover:bg-violet-800/40' : 'text-slate-600 hover:bg-slate-100'}`}
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      )}
    </header>
  );
}
