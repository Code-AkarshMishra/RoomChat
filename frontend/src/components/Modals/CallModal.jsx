import React, { useState, useEffect, useRef } from 'react';
import { 
  Phone, 
  PhoneOff, 
  Video, 
  VideoOff, 
  Mic, 
  MicOff, 
  SwitchCamera, 
  Minimize2,
  Maximize2,
} from 'lucide-react';
import { sounds } from '../../utils/soundEffects';

const ICE_SERVERS = {
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
};

// STUN discovers a direct route; TURN relays media when NAT/firewalls prevent one.
// Supply comma-separated VITE_TURN_URLS plus VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL
// for deployments where direct ICE connectivity is unavailable.
if (import.meta.env.VITE_TURN_URLS) {
  ICE_SERVERS.iceServers.push({
    urls: import.meta.env.VITE_TURN_URLS.split(',').map((url) => url.trim()).filter(Boolean),
    username: import.meta.env.VITE_TURN_USERNAME,
    credential: import.meta.env.VITE_TURN_CREDENTIAL,
  });
}

export default function CallModal({
  callState, // null | { mode: 'outgoing' | 'incoming' | 'connected', callType: 'video' | 'audio', callerName, callerAvatar, callerId, offer }
  partner,
  currentUser,
  socket,
  onClose,
  theme,
}) {
  const [callMode, setCallMode] = useState(callState?.mode || 'idle');
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [facingMode, setFacingMode] = useState('user');
  const [callDuration, setCallDuration] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [audioOutputDevices, setAudioOutputDevices] = useState([]);
  const [selectedAudioOutput, setSelectedAudioOutput] = useState('default');
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [minimizedCallState, setMinimizedCallState] = useState(null);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const remoteStreamRef = useRef(new MediaStream());
  const durationTimerRef = useRef(null);
  const timeoutTimerRef = useRef(null);
  const callIdRef = useRef(callState?.callId || null);
  const mediaConnectionTimerRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const pendingLocalCandidatesRef = useRef([]);
  const localSignalingReadyRef = useRef(false);
  const isAcceptingCallRef = useRef(false);
  const callAcceptedRef = useRef(false);

  const isVideo = callState?.callType === 'video';
  const isCompact = minimizedCallState === callState && callMode === 'connected';
  const isDark = theme === 'dark';
  const supportsAudioOutputSelection = typeof HTMLMediaElement !== 'undefined'
    && 'setSinkId' in HTMLMediaElement.prototype;
  const partnerName = callState?.callerName || partner?.displayName || 'Partner';
  const partnerAvatar = callState?.callerAvatar || partner?.avatarUrl;

  const refreshAudioOutputDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioOutputDevices(devices.filter((device) => device.kind === 'audiooutput'));
    } catch (error) {
      console.warn('Could not enumerate audio output devices:', error);
    }
  };

  const flushLocalCandidates = () => {
    localSignalingReadyRef.current = true;
    while (pendingLocalCandidatesRef.current.length > 0) {
      socket?.emit('ice_candidate', {
        candidate: pendingLocalCandidatesRef.current.shift(),
      });
    }
  };

  const handleAudioOutputChange = async (event) => {
    const audioElement = remoteAudioRef.current;
    setSelectedAudioOutput(event.target.value);
    if (!audioElement || typeof audioElement.setSinkId !== 'function') {
      setStatusText('Choose the output device in your phone or browser settings.');
      return;
    }
    try {
      await audioElement.setSinkId(event.target.value);
    } catch (error) {
      console.error('Could not change audio output:', error);
      setStatusText('Could not switch audio output. Check your device settings.');
    }
  };

  // Keep the modal idle when closed so it never starts a ringtone without a call.
  useEffect(() => {
    isAcceptingCallRef.current = false;
    callAcceptedRef.current = false;
    callIdRef.current = callState?.callId || null;
    setCallMode(callState?.mode || 'idle');
  }, [callState?.mode, callState?.callId]);

  // Clean up all resources
  const cleanUpCall = () => {
    sounds.stopAll();
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (timeoutTimerRef.current) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
    if (mediaConnectionTimerRef.current) {
      clearTimeout(mediaConnectionTimerRef.current);
      mediaConnectionTimerRef.current = null;
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    remoteStreamRef.current = new MediaStream();
    setLocalStream(null);
    setRemoteStream(null);
    setCallDuration(0);
    pendingCandidatesRef.current = [];
    isAcceptingCallRef.current = false;
    callAcceptedRef.current = false;
  };

  // Sound effects & ringtone management
  useEffect(() => {
    if (!callState || callMode === 'idle') {
      sounds.stopAll();
    } else if (callMode === 'incoming') {
      setStatusText(`Incoming ${isVideo ? 'Video' : 'Voice'} Call`);
      sounds.startIncomingRingtone();
    } else if (callMode === 'outgoing') {
      setStatusText('Ringing...');
      sounds.startOutgoingTone();

      // 35s timeout if no answer
      timeoutTimerRef.current = setTimeout(() => {
        sounds.stopAll();
        setStatusText('No answer');
        setTimeout(() => {
          handleEndCall('no_answer');
        }, 1500);
      }, 35000);
    } else if (callMode === 'connected') {
      sounds.stopAll();
      setStatusText('Connected');
      if (timeoutTimerRef.current) {
        clearTimeout(timeoutTimerRef.current);
        timeoutTimerRef.current = null;
      }
      if (!durationTimerRef.current) {
        durationTimerRef.current = setInterval(() => {
          setCallDuration((prev) => prev + 1);
        }, 1000);
      }
    }

    return () => {
      sounds.stopAll();
    };
  }, [callMode, isVideo, callState]);

  // Initialize Peer Connection & Local Stream
  const initPeerConnection = async (type) => {
    try {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      peerConnectionRef.current = pc;
      localSignalingReadyRef.current = false;
      pendingLocalCandidatesRef.current = [];
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const candidate = event.candidate.toJSON();
        if (localSignalingReadyRef.current) {
          socket?.emit('ice_candidate', { candidate });
        } else {
          pendingLocalCandidatesRef.current.push(candidate);
        }
      };
      pc.onconnectionstatechange = () => {
        if (!callAcceptedRef.current) return;
        if (pc.connectionState === 'connected') {
          if (mediaConnectionTimerRef.current) {
            clearTimeout(mediaConnectionTimerRef.current);
            mediaConnectionTimerRef.current = null;
          }
          setCallMode('connected');
        } else if (pc.connectionState === 'failed') {
          if (mediaConnectionTimerRef.current) {
            clearTimeout(mediaConnectionTimerRef.current);
            mediaConnectionTimerRef.current = null;
          }
          setStatusText('Could not connect. This network may require TURN relay.');
        } else if (pc.connectionState === 'connecting' && callAcceptedRef.current) {
          setStatusText('Connecting media...');
        } else if (pc.connectionState === 'disconnected') {
          if (callAcceptedRef.current) {
            setStatusText('Connection interrupted. Trying to reconnect…');
          }
        }
      };
      pc.oniceconnectionstatechange = () => {
        if (callAcceptedRef.current && pc.iceConnectionState === 'failed') {
          if (mediaConnectionTimerRef.current) {
            clearTimeout(mediaConnectionTimerRef.current);
            mediaConnectionTimerRef.current = null;
          }
          setStatusText('Network path failed. This network may require TURN relay.');
        }
      };

      // Remote track listener
      pc.ontrack = (event) => {
        if (event.track) {
          remoteStreamRef.current.addTrack(event.track);
          setRemoteStream(remoteStreamRef.current);

          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStreamRef.current;
            remoteVideoRef.current.play().catch(() => {});
          }
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = remoteStreamRef.current;
            remoteAudioRef.current.play()
              .then(() => setAudioPlaybackBlocked(false))
              .catch(() => setAudioPlaybackBlocked(true));
          }
        }
      };

      // Get user media with fallback
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: type === 'video' ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
      } catch (mediaErr) {
        // If video fails (no camera on device), try audio only
        if (type === 'video') {
          console.warn('Video access failed, falling back to audio only:', mediaErr);
          stream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
        } else {
          throw mediaErr;
        }
      }

      setLocalStream(stream);
      refreshAudioOutputDevices();

      if (localVideoRef.current && stream.getVideoTracks().length > 0) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      return { pc, stream };
    } catch (err) {
      console.error('Peer connection init error:', err);
      alert('Could not access microphone or camera. Please check permissions.');
      cleanUpCall();
      onClose();
      return null;
    }
  };

  // Caller: create offer and emit call_user
  useEffect(() => {
    if (callState?.mode !== 'outgoing' || !socket) return;

    let isMounted = true;
    const startCall = async () => {
      const result = await initPeerConnection(callState.callType);
      if (!result) return;
      if (!isMounted) {
        result.stream.getTracks().forEach((track) => track.stop());
        result.pc.close();
        return;
      }
      const { pc } = result;

      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: isVideo,
        });
        await pc.setLocalDescription(offer);
        if (!isMounted || pc.signalingState === 'closed') return;

        socket.emit('call_user', {
          callType: callState.callType,
          offer: pc.localDescription,
        });
        flushLocalCandidates();
      } catch (err) {
        console.error('Offer creation error:', err);
      }
    };

    startCall();

    return () => {
      isMounted = false;
    };
  }, [callState?.mode, socket]);

  // Socket event listeners for WebRTC signaling
  useEffect(() => {
    if (!socket) return;

    // Caller receives answer
    const handleCallStarted = ({ callId }) => {
      callIdRef.current = callId;
    };

    const handleAnswer = async ({ answer, callId }) => {
      if (callId) callIdRef.current = callId;
      const pc = peerConnectionRef.current;
      if (pc && pc.signalingState !== 'stable') {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          callAcceptedRef.current = true;
          setStatusText('Connecting media...');
          mediaConnectionTimerRef.current = setTimeout(() => {
            if (peerConnectionRef.current?.connectionState !== 'connected') {
              setStatusText('Still connecting. This network may require TURN relay.');
            }
          }, 20000);

          // Process queued ICE candidates
          while (pendingCandidatesRef.current.length > 0) {
            const candidate = pendingCandidatesRef.current.shift();
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {}
          }
        } catch (err) {
          console.error('Error setting remote description on answer:', err);
        }
      }
    };

    // Receive ICE candidate
    const handleIceCandidate = async ({ candidate }) => {
      const pc = peerConnectionRef.current;
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {}
      } else {
        pendingCandidatesRef.current.push(candidate);
      }
    };

    // Remote rejected
    const handleCallRejected = () => {
      sounds.stopAll();
      setStatusText('Call Declined');
      setTimeout(() => {
        cleanUpCall();
        onClose();
      }, 1200);
    };

    // Remote ended
    const handleCallEnded = () => {
      sounds.stopAll();
      setStatusText('Call Ended');
      setTimeout(() => {
        cleanUpCall();
        onClose();
      }, 1000);
    };

    // Call failed (e.g. partner is offline)
    const handleCallFailed = ({ reason }) => {
      sounds.stopAll();
      if (reason === 'partner_offline') {
        setStatusText('Partner is currently offline');
      } else {
        setStatusText('Call Failed');
      }
      setTimeout(() => {
        cleanUpCall();
        onClose();
      }, 1500);
    };

    socket.on('call_answered', handleAnswer);
    socket.on('call_started', handleCallStarted);
    socket.on('ice_candidate', handleIceCandidate);
    socket.on('call_rejected', handleCallRejected);
    socket.on('call_ended', handleCallEnded);
    socket.on('call_failed', handleCallFailed);

    return () => {
      socket.off('call_answered', handleAnswer);
      socket.off('call_started', handleCallStarted);
      socket.off('ice_candidate', handleIceCandidate);
      socket.off('call_rejected', handleCallRejected);
      socket.off('call_ended', handleCallEnded);
      socket.off('call_failed', handleCallFailed);
    };
  }, [socket, onClose]);

  // Re-attach video/audio streams when DOM updates
  useEffect(() => {
    if (callMode === 'connected') {
      if (remoteVideoRef.current && remoteStreamRef.current.getTracks().length > 0) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        remoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current && remoteStreamRef.current.getTracks().length > 0) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
        remoteAudioRef.current.play()
          .then(() => setAudioPlaybackBlocked(false))
          .catch(() => setAudioPlaybackBlocked(true));
      }
      if (localVideoRef.current && localStream) {
        localVideoRef.current.srcObject = localStream;
        localVideoRef.current.play().catch(() => {});
      }
    }
  }, [callMode, remoteStream, localStream]);

  // Receiver: Accept incoming call
  const handleAcceptCall = async () => {
    if (isAcceptingCallRef.current) return;
    isAcceptingCallRef.current = true;
    callAcceptedRef.current = true;
    sounds.stopAll();
    setCallMode('connecting');
    setStatusText('Preparing call...');
    const result = await initPeerConnection(callState.callType);
    if (!result) return;
    const { pc } = result;

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(callState.offer));

      // Process queued candidates
      while (pendingCandidatesRef.current.length > 0) {
        const candidate = pendingCandidatesRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {}
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (socket) {
        socket.emit('answer_call', { callId: callIdRef.current, answer: pc.localDescription });
      }
      flushLocalCandidates();

      setStatusText('Connecting media...');
      mediaConnectionTimerRef.current = setTimeout(() => {
        if (peerConnectionRef.current?.connectionState !== 'connected') {
          setStatusText('Still connecting. This network may require TURN relay.');
        }
      }, 20000);
    } catch (err) {
      console.error('Accept call error:', err);
      handleEndCall();
    }
  };

  // Decline incoming call
  const handleRejectCall = () => {
    sounds.stopAll();
    if (socket) {
      socket.emit('reject_call', { callId: callIdRef.current, reason: 'declined' });
    }
    cleanUpCall();
    onClose();
  };

  // Hang up / End active call
  const handleEndCall = (reason = 'user_ended') => {
    sounds.stopAll();
    if (socket) {
      socket.emit('end_call', { callId: callIdRef.current, reason });
    }
    cleanUpCall();
    onClose();
  };

  // Toggle Mute
  const toggleMute = () => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  // Toggle Video
  const toggleVideo = () => {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  // Flip Camera on mobile
  const flipCamera = async () => {
    if (!isVideo || !localStream) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
        audio: false,
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      const oldVideoTrack = localStream.getVideoTracks()[0];

      if (peerConnectionRef.current && oldVideoTrack) {
        const sender = peerConnectionRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(newVideoTrack);
        }
      }

      localStream.removeTrack(oldVideoTrack);
      oldVideoTrack.stop();
      localStream.addTrack(newVideoTrack);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStream;
      }
    } catch (err) {
      console.error('Camera switch error:', err);
    }
  };

  const formatDuration = (sec) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  if (!callState) return null;

  return (
    <div
      style={isCompact
        ? { top: 'calc(4.25rem + env(safe-area-inset-top))', maxHeight: '45dvh' }
        : { paddingTop: 'calc(1rem + env(safe-area-inset-top))', paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      className={`fixed z-50 flex flex-col items-center overflow-hidden animate-fade-in select-none ${
        isCompact
          ? `right-2 w-[min(20rem,calc(100vw-1rem))] rounded-2xl border p-2 shadow-2xl ${isDark ? 'border-violet-500/30 bg-[#090717]/95 text-white' : 'border-slate-200 bg-white/95 text-slate-900'}`
          : `inset-0 justify-between backdrop-blur-xl p-4 sm:p-6 ${isDark ? 'bg-[#090717]/98 text-white' : 'bg-slate-50/98 text-slate-900'}`
      }`}
    >
      {/* Hidden audio element for remote stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline aria-hidden="true" className="absolute w-px h-px opacity-0 pointer-events-none" />

      {/* TOP STATUS BAR */}
      <div className={`w-full flex items-center justify-between z-20 max-w-lg ${isCompact ? '' : 'pt-2 sm:pt-4'}`}>
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-violet-400 animate-ping" />
          <span className={`text-xs font-semibold tracking-wider uppercase ${isDark ? 'text-violet-300' : 'text-violet-700'}`}>
            {isVideo ? 'WebRTC Video Call' : 'WebRTC Voice Call'}
          </span>
        </div>
        <div className="flex items-center gap-2">
        {callMode === 'connected' ? (
          <span className={`text-xs font-mono border px-3 py-1 rounded-full shadow-sm ${
            isDark ? 'bg-violet-950/80 border-violet-500/30 text-violet-200' : 'bg-white border-slate-200 text-slate-700'
          }`}>
            {formatDuration(callDuration)}
          </span>
        ) : (
          <span className={`text-xs font-medium animate-pulse ${isDark ? 'text-violet-400' : 'text-violet-700'}`}>
            {statusText}
          </span>
        )}
        {callMode === 'connected' && (
          <button
            type="button"
            onClick={() => setMinimizedCallState(isCompact ? null : callState)}
            className={`h-9 w-9 flex items-center justify-center rounded-xl ${isDark ? 'bg-white/10 text-violet-100 hover:bg-white/20' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            title={isCompact ? 'Return to call' : 'Keep call running and return to chat'}
            aria-label={isCompact ? 'Expand call' : 'Minimize call and return to chat'}
          >
            {isCompact ? <Maximize2 className="h-4 w-4" /> : <Minimize2 className="h-4 w-4" />}
          </button>
        )}
        </div>
      </div>

      {/* CENTER CALL VIEW */}
      <div className={`w-full max-w-lg flex flex-col items-center justify-center relative ${isCompact ? 'my-2 flex-none' : 'flex-1 my-auto'}`}>
        {/* If Connected and Video Call: Full Screen Video View */}
        {callMode === 'connected' && isVideo ? (
          <div className={`relative w-full ${isCompact ? 'h-36 rounded-xl' : 'h-[min(58dvh,34rem)] sm:h-[min(65dvh,42rem)] max-h-[calc(100dvh-14rem)] rounded-3xl'} overflow-hidden bg-black/80 border border-violet-500/30 shadow-2xl flex items-center justify-center`}>
            {/* Remote Partner Video */}
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* If remote has no video or camera turned off */}
            {(!remoteStream || remoteStream.getVideoTracks().length === 0) && (
              <div className={`absolute inset-0 flex flex-col items-center justify-center ${
                isDark ? 'bg-[#130f30]/90' : 'bg-white/90'
              }`}>
                <div className="w-24 h-24 rounded-full bg-violet-600/40 border border-violet-400/40 flex items-center justify-center text-3xl font-bold mb-3 shadow-lg">
                  {partnerName?.charAt(0) || 'P'}
                </div>
                <p className={`text-sm font-medium ${isDark ? 'text-violet-200' : 'text-slate-800'}`}>{partnerName}</p>
                <p className={`text-xs mt-1 ${isDark ? 'text-violet-400/70' : 'text-slate-500'}`}>Audio Connected</p>
              </div>
            )}

            {/* Local Video Picture-in-Picture (PiP) */}
            <div className={`absolute ${isCompact ? 'top-2 right-2 w-14 h-16 rounded-lg' : 'top-4 right-4 w-28 sm:w-36 h-36 sm:h-44 rounded-2xl'} overflow-hidden border-2 border-violet-400/80 shadow-2xl bg-slate-950 z-10`}>
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover mirror"
              />
              {isVideoOff && (
                <div className="absolute inset-0 bg-[#120f2d] flex items-center justify-center text-[11px] text-violet-400 font-medium">
                  Camera Off
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Avatar + Status Display for Outgoing / Incoming / Voice Calls */
          <div className="flex flex-col items-center text-center">
            <div className={`relative ${isCompact ? 'mb-2' : 'mb-6'}`}>
              <div className="absolute -inset-4 rounded-full bg-violet-600/30 animate-pulse blur-md" />
              <div className={`${isCompact ? 'h-12 w-12 text-lg' : 'w-28 h-28 sm:w-36 sm:h-36 text-4xl sm:text-5xl'} rounded-full overflow-hidden border-4 border-violet-500/80 shadow-2xl bg-gradient-to-tr from-indigo-700 via-violet-600 to-purple-600 flex items-center justify-center font-bold text-white z-10 relative`}>
                {partnerAvatar ? (
                  <img src={partnerAvatar} alt="Partner" className="w-full h-full object-cover" />
                ) : (
                  partnerName?.charAt(0) || 'P'
                )}
              </div>
            </div>

            <h2 className={`${isCompact ? 'text-sm mb-0' : 'text-2xl sm:text-3xl mb-2'} font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {partnerName}
            </h2>

            <p className={`${isCompact ? 'text-[11px]' : 'text-sm'} font-medium ${isDark ? 'text-violet-300' : 'text-violet-700'}`}>
              {statusText}
            </p>
            {callMode === 'connected' && !isCompact && (
              <p className={`mt-2 max-w-xs text-xs ${isDark ? 'text-violet-300/70' : 'text-slate-500'}`}>
                Call audio uses your selected speaker or connected headset. If audio is blocked, tap Enable audio.
              </p>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM CONTROLS TOOLBAR */}
      <div className={`w-full max-w-md flex items-center justify-center z-20 ${isCompact ? 'gap-1 pb-0' : 'gap-4 sm:gap-6 pb-4 sm:pb-8'}`}>
        {/* INCOMING CALL CONTROLS */}
        {callMode === 'incoming' ? (
          <div className="flex items-center justify-around w-full px-6">
            {/* Decline (Red) */}
            <button
              onClick={handleRejectCall}
              className="flex flex-col items-center gap-2 group cursor-pointer"
            >
              <div className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-950/60 active:scale-95 transition-all">
                <PhoneOff className="w-7 h-7" />
              </div>
              <span className="text-xs font-semibold text-rose-300">Decline</span>
            </button>

            {/* Accept (Green) */}
            <button
              onClick={handleAcceptCall}
              className="flex flex-col items-center gap-2 group cursor-pointer"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-950/60 active:scale-95 transition-all animate-bounce">
                <Phone className="w-7 h-7" />
              </div>
              <span className="text-xs font-semibold text-emerald-300">Accept</span>
            </button>
          </div>
        ) : (
          /* ACTIVE OR OUTGOING CONTROLS */
          <div className={`flex items-center gap-3 sm:gap-4 border rounded-3xl ${isCompact ? 'gap-1 rounded-2xl p-1' : 'p-3 sm:p-4'} backdrop-blur-xl shadow-2xl ${
            isDark ? 'bg-[#16123a]/90 border-violet-500/30' : 'bg-white/95 border-slate-200'
          }`}>
            {supportsAudioOutputSelection && audioOutputDevices.length > 0 && (
              <label className="sr-only" htmlFor="call-audio-output">Audio output</label>
            )}
            {supportsAudioOutputSelection && audioOutputDevices.length > 0 && (
              <select
                id="call-audio-output"
                value={selectedAudioOutput}
                onChange={handleAudioOutputChange}
                className={`${isCompact ? 'hidden' : 'max-w-28 sm:max-w-36'} p-2 rounded-xl text-xs ${
                  isDark ? 'bg-[#211c46] text-white' : 'bg-slate-100 text-slate-700'
                }`}
                title="Choose speaker or connected earphones"
              >
                <option value="default">Default audio</option>
                {audioOutputDevices
                  .filter((device) => device.deviceId && device.deviceId !== 'default')
                  .map((device, index) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `Audio output ${index + 1}`}
                    </option>
                  ))}
              </select>
            )}
            {audioPlaybackBlocked && (
              <button
                type="button"
                onClick={() => remoteAudioRef.current?.play()
                  .then(() => setAudioPlaybackBlocked(false))
                  .catch((error) => {
                    console.error('Could not start call audio playback:', error);
                    setStatusText('Tap again or check your device audio permissions.');
                  })}
                className="px-2 py-1 rounded-lg bg-amber-500 text-black text-xs font-semibold"
              >
                Enable audio
              </button>
            )}
            {/* Mute Mic */}
            <button
              onClick={toggleMute}
              className={`${isCompact ? 'p-2' : 'p-3.5'} rounded-2xl transition-all ${
                isMuted ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40' : isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
              title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {/* Video Toggle (if video call) */}
            {isVideo && (
              <>
                <button
                  onClick={toggleVideo}
                  className={`${isCompact ? 'p-2' : 'p-3.5'} rounded-2xl transition-all ${
                    isVideoOff ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40' : isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title={isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
                >
                  {isVideoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>

                {/* Flip Camera */}
                <button
                  onClick={flipCamera}
                  className={`${isCompact ? 'p-2' : 'p-3.5'} rounded-2xl transition-all active:scale-90 ${
                    isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title="Switch Camera"
                >
                  <SwitchCamera className="w-5 h-5" />
                </button>
              </>
            )}

            {/* End Call Button (Red) */}
            <button
              onClick={handleEndCall}
              className={`${isCompact ? 'p-2' : 'p-4'} rounded-2xl bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/60 active:scale-95 transition-all`}
              title="End Call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
