import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  Flame,
  Image as ImageIcon,
  LoaderCircle,
  Mic,
  Plus,
  Send,
  Sparkles,
  Square,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { apiUploadMedia } from '../../services/api';

const EMOJI_OPTIONS = ['😀', '🥰', '😂', '😊', '😍', '😘', '😢', '😮', '👏', '👍', '❤️', '🔥'];
const STICKER_OPTIONS = ['🫶', '🥰', '💖', '🐱', '🐻', '🎉', '😻', '💌'];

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
  const [uploadError, setUploadError] = useState('');
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [isViewOnce, setIsViewOnce] = useState(false);

  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingDurationRef = useRef(0);
  const discardRecordingRef = useRef(false);
  const typingTimerRef = useRef(null);

  useEffect(() => () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    const recorder = mediaRecorderRef.current;
    if (recorder?.state !== 'inactive') recorder?.stop();
    recorder?.stream.getTracks().forEach((track) => track.stop());
  }, []);

  const handleTextChange = (event) => {
    const nextText = event.target.value;
    setText(nextText);
    setUploadError('');
    onTypingStart?.();
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => onTypingStop?.(), 1200);

    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
    }
  };

  const replyPayload = () => replyingTo ? {
    messageId: replyingTo._id,
    text: replyingTo.text,
    senderName: replyingTo.senderName,
    type: replyingTo.type,
  } : undefined;

  const handleSubmit = (event) => {
    event?.preventDefault();
    if (!text.trim() || isUploading) return;

    onSendMessage({
      type: isBurnNote ? 'burn_note' : 'text',
      text: text.trim(),
      isBurnNote,
      burnAfterSeconds: burnSeconds,
      ...(replyingTo ? { replyTo: replyPayload() } : {}),
    });

    setText('');
    setIsBurnNote(false);
    setUploadError('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    onCancelReply?.();
    onTypingStop?.();
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
  };

  const handleKeyDown = (event) => {
    if (
      event.key === 'Enter'
      && !event.shiftKey
      && !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      handleSubmit(event);
    }
  };

  const addEmoji = (emoji) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? text.length;
    const end = textarea?.selectionEnd ?? text.length;
    const nextText = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    setText(nextText);
    setShowEmojiPicker(false);
    onTypingStart?.();

    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(start + emoji.length, start + emoji.length);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
      }
    });
  };

  const sendUploadedMedia = (uploadRes, fileType, viewOnce = false) => {
    if (!uploadRes.success || !uploadRes.mediaUrl) {
      throw new Error(uploadRes.message || 'The upload completed without a media link.');
    }
    onSendMessage({
      type: fileType,
      mediaUrl: uploadRes.mediaUrl,
      mediaPublicId: uploadRes.publicId,
      text: text.trim(),
      isViewOnce: viewOnce,
      ...(replyingTo ? { replyTo: replyPayload() } : {}),
    });
    setText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    onCancelReply?.();
    if (viewOnce) setIsViewOnce(false);
  };

  const processMediaFile = async (file) => {
    if (!file) return;
    const fileType = file.type === 'image/gif'
      ? 'gif'
      : file.type.startsWith('video/') ? 'video' : 'image';
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setUploadError('Choose an image or video. Other document types are not supported yet.');
      return;
    }
    if (isViewOnce && !['image', 'gif'].includes(fileType)) {
      setUploadError('View once is available for photos and GIFs, not videos.');
      return;
    }

    setIsUploading(true);
    setUploadError('');
    try {
      const uploadRes = await apiUploadMedia(file, fileType);
      sendUploadedMedia(uploadRes, fileType, isViewOnce);
    } catch (error) {
      console.error('Media upload failed:', error);
      setUploadError(error.message || 'Media upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileSelect = async (event) => {
    await processMediaFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const handlePasteImage = async (event) => {
    const imageItem = [...(event.clipboardData?.items || [])]
      .find((item) => item.kind === 'file' && item.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (!file) return;
    event.preventDefault();
    const namedFile = file.name ? file : new File(
      [file],
      `pasted-image-${Date.now()}.${file.type.split('/')[1] || 'png'}`,
      { type: file.type }
    );
    await processMediaFile(namedFile);
  };

  const sendSticker = (sticker) => {
    onSendMessage({ type: 'sticker', text: sticker });
    setShowStickerPicker(false);
    setShowAttachmentMenu(false);
  };

  const startRecordingVoice = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setUploadError('Voice recording is not supported by this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      recordingDurationRef.current = 0;
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (discardRecordingRef.current) return;
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size < 500) {
          setUploadError('The voice note was too short to send.');
          return;
        }

        setIsUploading(true);
        setUploadError('');
        try {
          const audioFile = new File([audioBlob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
          const uploadRes = await apiUploadMedia(audioFile, 'audio');
          if (!uploadRes.success || !uploadRes.mediaUrl) {
            throw new Error(uploadRes.message || 'The upload completed without a media link.');
          }
          onSendMessage({
            type: 'audio',
            mediaUrl: uploadRes.mediaUrl,
            mediaPublicId: uploadRes.publicId,
            mediaDuration: recordingDurationRef.current,
            ...(replyingTo ? { replyTo: replyPayload() } : {}),
          });
          onCancelReply?.();
        } catch (error) {
          console.error('Voice upload failed:', error);
          setUploadError(error.message || 'Voice upload failed. Please try again.');
        } finally {
          setIsUploading(false);
        }
      };

      mediaRecorder.start();
      setIsRecordingAudio(true);
      setRecordingDuration(0);
      recordingTimerRef.current = setInterval(() => {
        recordingDurationRef.current += 1;
        setRecordingDuration(recordingDurationRef.current);
      }, 1000);
    } catch (error) {
      console.error('Could not access microphone:', error);
      setUploadError(error.message || 'Could not access the microphone.');
    }
  };

  const stopRecordingVoice = () => {
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    setIsRecordingAudio(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
  };

  const cancelRecordingVoice = () => {
    discardRecordingRef.current = true;
    audioChunksRef.current = [];
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    mediaRecorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    setIsRecordingAudio(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
  };

  const formatAudioTime = (seconds) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes < 10 ? '0' : ''}${minutes}:${remainingSeconds < 10 ? '0' : ''}${remainingSeconds}`;
  };

  const actionButtonClass = `flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full transition-colors ${
    isDark ? 'text-violet-200 hover:bg-white/10' : 'text-slate-500 hover:bg-violet-50'
  }`;

  return (
    <div
      style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom))' }}
      className={`sticky bottom-0 z-20 border-t px-3 pt-2 backdrop-blur-md sm:px-5 sm:pt-3 ${
        isDark ? 'border-violet-500/15 bg-[#110e2d]/95' : 'border-slate-200 bg-white/95'
      }`}
    >
      {replyingTo && (
        <div className={`mb-2 flex items-center justify-between rounded-xl border-l-2 border-violet-500 px-3 py-2 text-sm ${
          isDark ? 'bg-white/5 text-violet-100' : 'bg-violet-50 text-slate-700'
        }`}>
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-violet-600">Replying to {replyingTo.senderName}</span>
            <span className="block truncate text-xs opacity-80">
              {replyingTo.text || (replyingTo.type === 'image' ? 'Photo' : replyingTo.type === 'video' ? 'Video' : 'Voice note')}
            </span>
          </div>
          <button type="button" onClick={onCancelReply} className={actionButtonClass} aria-label="Cancel reply">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isBurnNote && (
        <div className={`mb-2 flex items-center justify-between rounded-xl border border-amber-400/30 px-3 py-2 text-xs ${
          isDark ? 'bg-amber-400/10 text-amber-200' : 'bg-amber-50 text-amber-800'
        }`}>
          <span className="flex items-center gap-2 font-medium"><Flame className="h-4 w-4" /> Burn after reading</span>
          <div className="flex items-center gap-2">
            <select
              value={burnSeconds}
              onChange={(event) => setBurnSeconds(Number(event.target.value))}
              className={`rounded-lg border border-amber-400/40 px-2 py-1 ${isDark ? 'bg-[#19153b]' : 'bg-white'}`}
              aria-label="Burn note timer"
            >
              <option value={5}>5 seconds</option>
              <option value={10}>10 seconds</option>
              <option value={30}>30 seconds</option>
              <option value={60}>60 seconds</option>
            </select>
            <button type="button" onClick={() => setIsBurnNote(false)} aria-label="Disable burn note">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {isViewOnce && (
        <div className={`mb-2 flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
          isDark ? 'border-violet-400/30 bg-violet-400/10 text-violet-200' : 'border-violet-200 bg-violet-50 text-violet-700'
        }`}>
          <span className="flex items-center gap-2"><Eye className="h-4 w-4" /> Next photo or GIF can be opened once</span>
          <button type="button" onClick={() => setIsViewOnce(false)} aria-label="Turn off view once">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {uploadError && <p role="alert" className="mb-2 text-xs text-rose-500">{uploadError}</p>}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleFileSelect}
        className="hidden"
      />

      {isRecordingAudio ? (
        <div className={`mb-1 flex min-h-12 items-center justify-between rounded-2xl border px-3 py-1.5 ${
          isDark ? 'border-rose-400/30 bg-rose-400/10 text-rose-200' : 'border-rose-200 bg-rose-50 text-rose-700'
        }`}>
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
            Recording {formatAudioTime(recordingDuration)}
          </span>
          <span className="flex items-center gap-1">
            <button type="button" onClick={cancelRecordingVoice} className={actionButtonClass} aria-label="Discard voice note">
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={stopRecordingVoice}
              className="flex h-10 items-center gap-2 rounded-full bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-500"
            >
              <Square className="h-3 w-3 fill-current" />
              Send
            </button>
          </span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex items-end gap-1.5 sm:gap-2">
          <div className="relative flex-shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowAttachmentMenu((open) => !open);
                setShowEmojiPicker(false);
              }}
              className={actionButtonClass}
              aria-label="Add attachment or special message"
              aria-expanded={showAttachmentMenu}
              aria-haspopup="menu"
            >
              <Plus className={`h-5 w-5 transition-transform ${showAttachmentMenu ? 'rotate-45' : ''}`} />
            </button>
            {showAttachmentMenu && (
              <div className={`absolute bottom-full left-0 z-30 mb-2 w-56 rounded-2xl border p-2 shadow-xl ${
                isDark ? 'border-violet-500/20 bg-[#17133b]' : 'border-slate-200 bg-white'
              }`}>
                <button
                  type="button"
                  onClick={() => { onOpenCamera(); setShowAttachmentMenu(false); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${
                    isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'
                  }`}
                >
                  <Camera className="h-4 w-4" /> Take a photo
                </button>
                <button
                  type="button"
                  onClick={() => { fileInputRef.current?.click(); setShowAttachmentMenu(false); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${
                    isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'
                  }`}
                >
                  <ImageIcon className="h-4 w-4" /> Photo, GIF or video
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowStickerPicker((open) => !open);
                    setShowAttachmentMenu(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${
                    isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'
                  }`}
                >
                  <Sparkles className="h-4 w-4" /> Send a sticker
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsViewOnce((enabled) => !enabled);
                    setIsBurnNote(false);
                    setShowAttachmentMenu(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${
                    isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'
                  }`}
                >
                  <Eye className="h-4 w-4" /> {isViewOnce ? 'Turn view once off' : 'Send photo/GIF once'}
                </button>
                <button
                  type="button"
                  onClick={() => { setIsBurnNote((enabled) => !enabled); setIsViewOnce(false); setShowAttachmentMenu(false); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${
                    isDark ? 'text-violet-100 hover:bg-violet-800/40' : 'text-slate-700 hover:bg-violet-50'
                  }`}
                >
                  <Flame className="h-4 w-4 text-amber-500" />
                  {isBurnNote ? 'Turn burn note off' : 'Burn-after-reading note'}
                </button>
              </div>
            )}
            {showStickerPicker && (
              <div className={`absolute bottom-full left-0 z-30 mb-2 grid w-52 grid-cols-4 gap-1 rounded-2xl border p-2 shadow-xl ${
                isDark ? 'border-violet-500/20 bg-[#17133b]' : 'border-slate-200 bg-white'
              }`}>
                {STICKER_OPTIONS.map((sticker) => (
                  <button
                    key={sticker}
                    type="button"
                    onClick={() => sendSticker(sticker)}
                    className="flex h-11 items-center justify-center rounded-xl text-2xl transition-transform hover:scale-110 hover:bg-violet-500/10"
                    aria-label={`Send ${sticker} sticker`}
                  >
                    {sticker}
                  </button>
                ))}
                <p className={`col-span-4 px-1 pb-1 text-center text-[10px] ${isDark ? 'text-violet-300/60' : 'text-slate-400'}`}>
                  Stickers are shared as animated chat reactions
                </p>
              </div>
            )}
          </div>

          <div className={`flex min-h-11 min-w-0 flex-1 items-end rounded-3xl border px-2 ${
            isDark ? 'border-violet-500/20 bg-[#181438]' : 'border-slate-200 bg-slate-50'
          } focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-500/15`}>
            <textarea
              ref={textareaRef}
              value={text}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePasteImage}
              rows={1}
              maxLength={5000}
              placeholder="Message your person..."
              aria-label="Write a message"
              className={`max-h-[7.5rem] min-h-10 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-2 py-2.5 text-base leading-5 outline-none sm:text-sm ${
                isDark ? 'text-white placeholder:text-violet-300/50' : 'text-slate-900 placeholder:text-slate-400'
              }`}
            />
            <div className="relative flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowEmojiPicker((open) => !open);
                  setShowAttachmentMenu(false);
                }}
                className={actionButtonClass}
                aria-label="Insert emoji"
                aria-expanded={showEmojiPicker}
              >
                <Smile className="h-5 w-5" />
              </button>
              {showEmojiPicker && (
                <div className={`absolute bottom-full right-0 z-30 mb-2 grid w-52 grid-cols-6 gap-1 rounded-2xl border p-2 shadow-xl ${
                  isDark ? 'border-violet-500/20 bg-[#17133b]' : 'border-slate-200 bg-white'
                }`}>
                  {EMOJI_OPTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => addEmoji(emoji)}
                      className="flex h-9 w-8 items-center justify-center rounded-lg text-lg hover:bg-violet-100"
                      aria-label={`Insert ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {text.trim() ? (
            <button
              type="submit"
              disabled={isUploading}
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-violet-600 text-white shadow-sm transition-colors hover:bg-violet-500 disabled:cursor-wait disabled:opacity-60"
              aria-label="Send message"
              title="Send (Enter)"
            >
              {isUploading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          ) : isUploading ? (
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-violet-500" role="status" aria-label="Uploading">
              <LoaderCircle className="h-5 w-5 animate-spin" />
            </span>
          ) : (
            <button
              type="button"
              onClick={startRecordingVoice}
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-violet-600 transition-colors hover:bg-violet-50"
              aria-label="Record a voice message"
              title="Voice message"
            >
              <Mic className="h-5 w-5" />
            </button>
          )}
        </form>
      )}
      <p className={`hidden pb-1 pt-1.5 text-center text-[10px] sm:block ${isDark ? 'text-violet-300/45' : 'text-slate-400'}`}>
        Enter to send · Shift + Enter for a new line
      </p>
    </div>
  );
}
