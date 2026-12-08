import React, { useState, useRef } from 'react';
import { 
  Send, 
  Camera, 
  Image as ImageIcon, 
  Mic, 
  Square, 
  Flame, 
  Trash2, 
  X,
  CornerUpLeft,
  Plus,
} from 'lucide-react';
import { apiUploadMedia } from '../../services/api';

export default function MessageInput({
  onSendMessage,
  onTypingStart,
  onTypingStop,
  onOpenCamera,
  replyingTo,
  onCancelReply,
  theme,
}) {
  const isDark = theme === 'dark';
  const [text, setText] = useState('');
  const [isBurnNote, setIsBurnNote] = useState(false);
  const [burnSeconds, setBurnSeconds] = useState(10);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);

  const fileInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const typingTimerRef = useRef(null);

  const handleTextChange = (e) => {
    setText(e.target.value);
    if (onTypingStart) onTypingStart();

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (onTypingStop) onTypingStop();
    }, 1500);
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!text.trim() || isUploading) return;

    onSendMessage({
      type: isBurnNote ? 'burn_note' : 'text',
      text: text.trim(),
      isBurnNote,
      burnAfterSeconds: burnSeconds,
      ...(replyingTo ? {
        replyTo: {
          messageId: replyingTo._id,
          text: replyingTo.text,
          senderName: replyingTo.senderName,
          mediaUrl: replyingTo.mediaUrl,
          type: replyingTo.type,
        }
      } : {}),
    });

    setText('');
    setIsBurnNote(false);
    if (onCancelReply) onCancelReply();
    if (onTypingStop) onTypingStop();
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileType = file.type.startsWith('video') ? 'video' : 'image';
    setIsUploading(true);

    try {
      const uploadRes = await apiUploadMedia(file, fileType);
      if (uploadRes.success && uploadRes.mediaUrl) {
        onSendMessage({
          type: fileType,
          mediaUrl: uploadRes.mediaUrl,
          mediaPublicId: uploadRes.publicId,
          text: text.trim() || '',
          ...(replyingTo ? {
            replyTo: {
              messageId: replyingTo._id,
              text: replyingTo.text,
              senderName: replyingTo.senderName,
              mediaUrl: replyingTo.mediaUrl,
              type: replyingTo.type,
            }
          } : {}),
        });
        setText('');
        if (onCancelReply) onCancelReply();
      }
    } catch (err) {
      alert(`Media upload failed: ${err.message}`);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Start Voice Recording
  const startRecordingVoice = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size < 500) return;

        setIsUploading(true);
        try {
          const audioFile = new File([audioBlob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
          const uploadRes = await apiUploadMedia(audioFile, 'audio');
          if (uploadRes.success && uploadRes.mediaUrl) {
            onSendMessage({
              type: 'audio',
              mediaUrl: uploadRes.mediaUrl,
              mediaPublicId: uploadRes.publicId,
              mediaDuration: recordingDuration,
              ...(replyingTo ? {
                replyTo: {
                  messageId: replyingTo._id,
                  text: replyingTo.text,
                  senderName: replyingTo.senderName,
                  mediaUrl: replyingTo.mediaUrl,
                  type: replyingTo.type,
                }
              } : {}),
            });
            if (onCancelReply) onCancelReply();
          }
        } catch (err) {
          alert(`Voice upload failed: ${err.message}`);
        } finally {
          setIsUploading(false);
        }
      };

      mediaRecorder.start();
      setIsRecordingAudio(true);
      setRecordingDuration(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      alert(`Could not access microphone: ${err.message}`);
    }
  };

  const stopRecordingVoice = () => {
    if (mediaRecorderRef.current && isRecordingAudio) {
      mediaRecorderRef.current.stop();
      setIsRecordingAudio(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    }
  };

  const cancelRecordingVoice = () => {
    if (mediaRecorderRef.current) {
      audioChunksRef.current = [];
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      setIsRecordingAudio(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    }
  };

  const formatAudioTime = (sec) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom))' }} className={`px-2 pt-2 sm:p-3 border-t z-20 sticky bottom-0 backdrop-blur-md transition-colors select-none ${
      isDark ? 'bg-[#110e2d]/95 border-violet-500/20' : 'bg-white/95 border-slate-200'
    }`}>
      {/* Replying Banner (WhatsApp style floating reply bar) */}
      {replyingTo && (
        <div className={`mb-2 p-2.5 rounded-2xl border flex items-center justify-between text-xs shadow-md animate-slide-up ${
          isDark ? 'border-violet-500/30 bg-[#19153b] text-violet-100' : 'border-violet-200 bg-violet-50 text-slate-700'
        }`}>
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-7 h-7 rounded-full bg-violet-600/40 text-violet-300 flex items-center justify-center flex-shrink-0">
              <CornerUpLeft className="w-3.5 h-3.5" />
            </div>
            <div className="truncate">
              <span className={`font-semibold block text-[11px] ${isDark ? 'text-violet-300' : 'text-violet-700'}`}>
                Replying to {replyingTo.senderName}
              </span>
              <span className="opacity-80 text-xs truncate block">
                {replyingTo.text || (replyingTo.type === 'image' ? '📷 Photo' : '🎵 Voice Note')}
              </span>
            </div>
          </div>
          <button 
            onClick={onCancelReply} 
            className={`p-1 rounded-full transition-colors ${isDark ? 'hover:bg-violet-800/40 text-violet-300 hover:text-white' : 'hover:bg-violet-100 text-violet-600 hover:text-violet-800'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Burn-After-Reading Banner */}
      {isBurnNote && (
        <div className="mb-2 p-2 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-xs text-amber-400">
          <div className="flex items-center gap-1.5 font-medium">
            <Flame className="w-4 h-4 text-amber-400" />
            <span>Self-destruct timer:</span>
            <select
              value={burnSeconds}
              onChange={(e) => setBurnSeconds(Number(e.target.value))}
              className={`rounded-lg px-2 py-0.5 text-xs border border-amber-500/40 focus:outline-none ${
                isDark ? 'bg-[#19153b] text-amber-300' : 'bg-white text-amber-700'
              }`}
            >
              <option value={5}>5s</option>
              <option value={10}>10s</option>
              <option value={30}>30s</option>
              <option value={60}>60s</option>
            </select>
          </div>
          <button onClick={() => setIsBurnNote(false)} className="p-1 text-amber-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Input Row */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileSelect}
          accept="image/*,video/*"
          className="hidden"
        />

        {isRecordingAudio ? (
          <div className="flex-1 flex items-center justify-between bg-rose-500/15 border border-rose-500/30 rounded-2xl px-4 py-2.5 text-xs text-rose-400 animate-pulse">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
              <span className="font-semibold">Recording Voice Note...</span>
              <span className="font-mono ml-1 font-bold">{formatAudioTime(recordingDuration)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelRecordingVoice}
                className="p-1.5 rounded-full hover:bg-rose-500/20 text-rose-400 hover:text-rose-200"
                title="Cancel"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={stopRecordingVoice}
                className="px-3 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded-xl flex items-center gap-1 font-medium shadow-md active:scale-95"
              >
                <Square className="w-3 h-3 fill-white" /> Send
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Camera */}
            <button
              type="button"
              onClick={onOpenCamera}
              className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-300 hover:text-white hover:bg-violet-800/30' : 'text-violet-600 hover:text-violet-800 hover:bg-violet-100'}`}
              title="Camera"
              aria-label="Open camera"
            >
              <Camera className="w-5 h-5" />
            </button>

            {/* Media Upload */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-300 hover:text-white hover:bg-violet-800/30' : 'text-violet-600 hover:text-violet-800 hover:bg-violet-100'}`}
              title="Photos / Videos"
              aria-label="Choose photos or videos"
            >
              <ImageIcon className="w-5 h-5" />
            </button>

            {/* Burn Note */}
            <button
              type="button"
              onClick={() => setIsBurnNote(!isBurnNote)}
              className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-xl transition-all ${
                isBurnNote
                  ? 'bg-amber-500/25 text-amber-400 border border-amber-500/50 shadow-sm'
                  : isDark
                    ? 'text-violet-300 hover:text-amber-400 hover:bg-violet-800/30'
                    : 'text-violet-600 hover:text-amber-600 hover:bg-violet-100'
              }`}
              title="Self-Destruct Burn Note"
              aria-label="Toggle burn-after-reading note"
            >
              <Flame className="w-5 h-5" />
            </button>

            <div className="relative sm:hidden">
              <button
                type="button"
                onClick={() => setShowAttachmentMenu((open) => !open)}
                className={`h-10 w-10 flex items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-300 hover:text-white hover:bg-violet-800/30' : 'text-violet-600 hover:text-violet-800 hover:bg-violet-100'}`}
                title="Attachments and message options"
                aria-label="Attachments and message options"
                aria-expanded={showAttachmentMenu}
                aria-controls="mobile-message-actions"
              >
                <Plus className="h-5 w-5" />
              </button>
              {showAttachmentMenu && (
                <div
                  id="mobile-message-actions"
                  className={`absolute bottom-full left-0 z-30 mb-2 w-56 rounded-2xl border p-2 shadow-xl ${isDark ? 'border-violet-500/30 bg-[#16123a]' : 'border-slate-200 bg-white'}`}
                >
                  <button
                    type="button"
                    onClick={() => { onOpenCamera(); setShowAttachmentMenu(false); }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
                  >
                    <Camera className="h-4 w-4" />
                    Take a photo
                  </button>
                  <button
                    type="button"
                    onClick={() => { fileInputRef.current?.click(); setShowAttachmentMenu(false); }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
                  >
                    <ImageIcon className="h-4 w-4" />
                    Photos and videos
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsBurnNote((enabled) => !enabled); setShowAttachmentMenu(false); }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'}`}
                  >
                    <Flame className="h-4 w-4 text-amber-400" />
                    {isBurnNote ? 'Turn burn note off' : 'Burn-after-reading note'}
                  </button>
                </div>
              )}
            </div>

            {/* Text Input */}
            <form onSubmit={handleSubmit} className="flex-1 flex items-center">
              <input
                type="text"
                value={text}
                onChange={handleTextChange}
                placeholder="Message your partner..."
                aria-label="Type a message"
                className={`w-full min-w-0 border border-violet-500/30 rounded-2xl px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus:border-violet-400 shadow-inner transition-colors ${
                  isDark
                    ? 'bg-[#181438] text-white placeholder-violet-300/40'
                    : 'bg-slate-50 text-slate-900 placeholder-slate-400'
                }`}
              />
            </form>

            {/* Send or Mic Button */}
            {text.trim() ? (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isUploading}
                className="h-10 w-10 flex-shrink-0 flex items-center justify-center bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl shadow-md shadow-violet-950/50 active:scale-95 transition-all disabled:opacity-50"
                title="Send"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecordingVoice}
                className={`h-10 w-10 flex-shrink-0 flex items-center justify-center rounded-xl active:scale-95 transition-all ${isDark ? 'text-violet-300 hover:text-rose-400 hover:bg-violet-800/30' : 'text-violet-600 hover:text-rose-500 hover:bg-violet-100'}`}
                title="Record Voice Note"
                aria-label="Record a voice note"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
