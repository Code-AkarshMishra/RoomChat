import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Phone, PhoneCall, Video, X } from 'lucide-react';
import { apiGetCallHistory } from '../../services/api';

const formatDuration = (seconds) => {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`;
};

const formatCallTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export default function CallHistoryModal({ isOpen, onClose, currentUserId, partner, onCallBack, theme }) {
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const isDark = theme === 'dark';

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    apiGetCallHistory()
      .then((result) => {
        if (active) setCalls(result.calls || []);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Could not load call history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-history-title"
        className={`flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border shadow-2xl ${
          isDark ? 'border-violet-500/20 bg-[#120f2e] text-white' : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <header className={`flex items-center justify-between border-b px-5 py-4 ${
          isDark ? 'border-violet-500/20' : 'border-slate-200'
        }`}>
          <div>
            <h2 id="call-history-title" className="text-base font-semibold">Call history</h2>
            <p className={`mt-0.5 text-xs ${isDark ? 'text-violet-300/70' : 'text-slate-500'}`}>
              Recent calls with {partner?.displayName || 'your partner'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-500/10" aria-label="Close call history">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-32 overflow-y-auto p-2">
          {loading && <p className="p-6 text-center text-sm">Loading calls…</p>}
          {!loading && error && <p role="alert" className="p-6 text-center text-sm text-rose-500">{error}</p>}
          {!loading && !error && calls.length === 0 && (
            <p className={`p-8 text-center text-sm ${isDark ? 'text-violet-300/70' : 'text-slate-500'}`}>
              Calls you make or receive will appear here.
            </p>
          )}
          {!loading && !error && calls.map((call) => {
            const outgoing = call.caller === currentUserId;
            const missed = call.status === 'missed';
            const Icon = call.callType === 'video' ? Video : Phone;
            return (
              <article key={call._id} className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${
                isDark ? 'hover:bg-white/5' : 'hover:bg-slate-50'
              }`}>
                <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ${
                  missed ? 'bg-rose-500/10 text-rose-500' : 'bg-violet-500/10 text-violet-500'
                }`}>
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    {outgoing ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownLeft className="h-3.5 w-3.5" />}
                    <span className={missed ? 'text-rose-500' : ''}>
                      {missed
                        ? 'Missed'
                        : call.status === 'declined'
                          ? 'Declined'
                          : call.status === 'cancelled'
                            ? 'Cancelled'
                            : outgoing ? 'Outgoing' : 'Incoming'} {call.callType === 'video' ? 'video' : 'voice'} call
                    </span>
                  </p>
                  <p className={`mt-1 truncate text-xs ${isDark ? 'text-violet-300/65' : 'text-slate-500'}`}>
                    {formatCallTime(call.startedAt)}
                    {call.status === 'completed' && ` · ${formatDuration(call.durationSeconds || 0)}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { onClose(); onCallBack?.(call.callType); }}
                  className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ${
                    isDark ? 'text-violet-200 hover:bg-white/10' : 'text-violet-600 hover:bg-violet-50'
                  }`}
                  aria-label={`Call back using ${call.callType || 'video'}`}
                  title="Call back"
                >
                  {call.callType === 'video' ? <Video className="h-4 w-4" /> : <PhoneCall className="h-4 w-4" />}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
