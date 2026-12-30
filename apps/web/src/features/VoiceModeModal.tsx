import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Room,
  RoomEvent,
  Track,
  createLocalAudioTrack,
  type LocalAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client';
import { Hand, Mic, MicOff, PhoneOff, Radio, RotateCcw, Volume2, X } from 'lucide-react';
import type { Bot, VoiceSession } from '../api/types.ts';
import { TangramAvatar } from '../components/TangramAvatar.tsx';

export type VoiceMode = 'hands-free' | 'name-only' | 'push-to-talk';

export interface VoiceModeModalProps {
  open: boolean;
  bot: Bot | null;
  threadId: string | null;
  demoMode: boolean;
  onClose: () => void;
  onStartVoice: (threadId: string) => Promise<VoiceSession>;
}

interface CaptionLine {
  id: string;
  speaker: string;
  text: string;
}

function resolveLiveKitUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    const isLocalHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (isLocalHost && parsed.pathname.startsWith('/rtc')) {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${window.location.host}${parsed.pathname}${parsed.search}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function VoiceModeModal({
  open,
  bot,
  threadId,
  demoMode,
  onClose,
  onStartVoice,
}: VoiceModeModalProps) {
  const [connected, setConnected] = useState(false);
  const [isDemoSim, setIsDemoSim] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mode, setMode] = useState<VoiceMode>('hands-free');
  const [pttHeld, setPttHeld] = useState(false);
  const [agentState, setAgentState] = useState<string>('listening');
  const [activity, setActivity] = useState<string>('idle');
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [connectAttempt, setConnectAttempt] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const localTrackRef = useRef<LocalAudioTrack | null>(null);
  const agentIdentityRef = useRef<string | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<VoiceMode>(mode);
  modeRef.current = mode;

  const sendRpc = useCallback(
    async (method: string, payload: Record<string, unknown> = {}) => {
      const room = roomRef.current;
      const target = agentIdentityRef.current;
      if (!room || !target) return;
      try {
        await room.localParticipant.performRpc({
          destinationIdentity: target,
          method,
          payload: JSON.stringify(payload),
        });
      } catch {
        // RPC may not be registered on older agents; ignore gracefully.
      }
    },
    [],
  );

  const clearAttachedAudio = useCallback(() => {
    const container = audioContainerRef.current;
    if (!container) return;
    for (const child of Array.from(container.children)) {
      child.remove();
    }
  }, []);

  const disconnect = useCallback(async () => {
    clearAttachedAudio();
    try {
      localTrackRef.current?.stop();
      localTrackRef.current = null;
      await roomRef.current?.disconnect();
    } catch {
      // ignore
    }
    roomRef.current = null;
    agentIdentityRef.current = null;
    setConnected(false);
    setPttHeld(false);
    setAudioBlocked(false);
  }, [clearAttachedAudio]);

  const appendCaption = useCallback((speaker: string, text: string) => {
    setCaptions((prev) => [
      ...prev.slice(-18),
      { id: `${Date.now()}-${Math.random().toString(16).slice(2)}`, speaker, text },
    ]);
  }, []);

  const enableAudioPlayback = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      setAudioBlocked(!room.canPlaybackAudio);
    } catch {
      setAudioBlocked(true);
    }
  }, []);

  useEffect(() => {
    if (!open || !bot) {
      void disconnect();
      return;
    }

    let cancelled = false;
    setError(null);
    setCaptions([]);
    setAudioBlocked(false);
    setIsDemoSim(false);
    setAgentState('connecting');
    setActivity('joining');

    const start = async () => {
      if (demoMode) {
        setIsDemoSim(true);
        setConnected(true);
        setAgentState('listening');
        setActivity('ready (demo simulation)');
        appendCaption(
          bot.name,
          'Hi! Voice Mode is running in Demo simulation. Hold Space for PTT, press M to mute, or Esc to exit.',
        );
        return;
      }

      try {
        if (!threadId) {
          throw new Error('No active thread selected.');
        }
        const session = await onStartVoice(threadId);
        if (cancelled) return;
        const room = new Room();
        roomRef.current = room;

        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Audio) {
            const el = track.attach();
            el.autoplay = true;
            audioContainerRef.current?.appendChild(el);
          }
        });

        room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          for (const el of track.detach()) {
            el.remove();
          }
        });

        room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          setAudioBlocked(!room.canPlaybackAudio);
        });

        room.on(RoomEvent.ParticipantAttributesChanged, (changed, participant) => {
          if (changed['lk.agent.state']) {
            setAgentState(changed['lk.agent.state']);
            agentIdentityRef.current = participant.identity;
          }
          if (changed['acorn.activity']) {
            setActivity(changed['acorn.activity']);
          }
        });

        room.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
          if (p.attributes['lk.agent.state']) {
            agentIdentityRef.current = p.identity;
            setAgentState(p.attributes['lk.agent.state']);
          }
        });

        room.on(RoomEvent.TranscriptionReceived, (segments, participant) => {
          const text = segments.map((s) => s.text).join(' ').trim();
          if (text) {
            appendCaption(participant?.name || participant?.identity || bot.name, text);
          }
        });

        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) {
            clearAttachedAudio();
            setConnected(false);
            setActivity('disconnected');
          }
        });

        const connectUrl = resolveLiveKitUrl(session.url);
        await room.connect(connectUrl, session.token);

        // Attach any audio tracks already published before listeners finished.
        for (const p of room.remoteParticipants.values()) {
          for (const pub of p.audioTrackPublications.values()) {
            if (pub.track && pub.track.kind === Track.Kind.Audio) {
              const el = pub.track.attach();
              el.autoplay = true;
              audioContainerRef.current?.appendChild(el);
            }
          }
        }

        try {
          await room.startAudio();
        } catch {
          // browser autoplay may block until user gesture
        }
        setAudioBlocked(!room.canPlaybackAudio);

        const track = await createLocalAudioTrack({
          echoCancellation: true,
          noiseSuppression: true,
        });
        localTrackRef.current = track;
        await room.localParticipant.publishTrack(track);

        if (!cancelled) {
          setIsDemoSim(false);
          setConnected(true);
          setAgentState('listening');
          setActivity('connected');
          await sendRpc('acorn.mode', { mode: modeRef.current });
        }
      } catch (err) {
        if (!cancelled) {
          await disconnect();
          setError(err instanceof Error ? err.message : 'Unable to connect to LiveKit voice room.');
          setIsDemoSim(false);
          setConnected(false);
          setAgentState('error');
          setActivity('connection failed');
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      void disconnect();
    };
  }, [open, bot, threadId, demoMode, connectAttempt, onStartVoice, disconnect, clearAttachedAudio, appendCaption, sendRpc]);

  const toggleMute = useCallback(async () => {
    const next = !muted;
    setMuted(next);
    if (localTrackRef.current) {
      if (next) await localTrackRef.current.mute();
      else await localTrackRef.current.unmute();
    }
  }, [muted]);

  const changeMode = useCallback(
    async (next: VoiceMode) => {
      setMode(next);
      modeRef.current = next;
      if (isDemoSim) {
        setActivity(`mode: ${next}`);
      } else {
        await sendRpc('acorn.mode', { mode: next });
      }
    },
    [isDemoSim, sendRpc],
  );

  const handlePttStart = useCallback(() => {
    if (pttHeld || (!connected && !isDemoSim)) return;
    setPttHeld(true);
    setAgentState('listening');
    setActivity('push-to-talk active');
    if (!isDemoSim) {
      void sendRpc('acorn.ptt.start');
    }
  }, [pttHeld, connected, isDemoSim, sendRpc]);

  const handlePttEnd = useCallback(() => {
    if (!pttHeld) return;
    setPttHeld(false);
    setActivity('processing');
    if (isDemoSim && bot) {
      setAgentState('thinking');
      window.setTimeout(() => {
        setAgentState('speaking');
        appendCaption(bot.name, 'Got your push-to-talk utterance in Demo Mode.');
        window.setTimeout(() => setAgentState('listening'), 1200);
      }, 450);
    } else {
      void sendRpc('acorn.ptt.end');
    }
  }, [pttHeld, isDemoSim, bot, sendRpc, appendCaption]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void toggleMute();
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handlePttStart();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handlePttEnd();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [open, onClose, toggleMute, handlePttStart, handlePttEnd]);

  if (!open || !bot) return null;

  const avatarState =
    agentState === 'speaking'
      ? 'speaking'
      : agentState === 'thinking'
        ? 'thinking'
        : pttHeld
          ? 'working'
          : 'idle';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div ref={audioContainerRef} style={{ display: 'none' }} aria-hidden="true" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Radio size={16} color="var(--accent)" />
            Voice Mode — {bot.name}
          </strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {error ? (
          <div className="error-banner" style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span>{error}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConnectAttempt((n) => n + 1)}
            >
              <RotateCcw size={13} /> Retry
            </button>
          </div>
        ) : null}

        {audioBlocked && connected ? (
          <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void enableAudioPlayback()}>
              <Volume2 size={14} /> Enable Audio Playback
            </button>
          </div>
        ) : null}

        <div className="voice-center">
          <TangramAvatar
            shape={bot.shape}
            colors={bot.colors}
            seed={bot.seed}
            state={avatarState}
            size={128}
          />
          <div className="badge-row" style={{ justifyContent: 'center' }}>
            <span className={`risk-badge ${error ? 'risk-high' : connected ? 'risk-low' : 'risk-medium'}`}>
              {isDemoSim
                ? 'LiveKit Demo Simulation'
                : error
                  ? 'Connection Failed'
                  : connected
                    ? 'LiveKit Connected'
                    : 'Connecting…'}
            </span>
            <span className="approval-status-pill">lk.agent.state: {agentState}</span>
            <span className="approval-status-pill">acorn.activity: {activity}</span>
          </div>

          <div className="theme-chips" style={{ marginTop: 4 }}>
            {(['hands-free', 'name-only', 'push-to-talk'] as VoiceMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${mode === m ? 'active' : ''}`}
                onClick={() => void changeMode(m)}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="voice-captions">
            {captions.length === 0 ? (
              <span style={{ color: 'var(--text-muted)' }}>
                {error ? 'Voice connection failed — click Retry to try again.' : 'Waiting for transcription…'}
              </span>
            ) : (
              captions.map((line) => (
                <div key={line.id} style={{ marginBottom: 4 }}>
                  <strong>{line.speaker}:</strong> {line.text}
                </div>
              ))
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            <button
              type="button"
              className={`btn ${muted ? 'btn-danger' : ''}`}
              disabled={!connected}
              onClick={() => void toggleMute()}
            >
              {muted ? <MicOff size={15} /> : <Mic size={15} />}
              {muted ? 'Unmute (M)' : 'Mute (M)'}
            </button>

            <button
              type="button"
              className={`btn ${pttHeld ? 'btn-primary' : ''}`}
              disabled={!connected}
              onMouseDown={handlePttStart}
              onMouseUp={handlePttEnd}
              onMouseLeave={handlePttEnd}
            >
              <Hand size={15} />
              Hold to Talk (Space)
            </button>

            <button
              type="button"
              className="btn"
              disabled={!connected}
              onClick={() => {
                setAgentState('listening');
                setActivity('interrupted');
                if (!isDemoSim) void sendRpc('acorn.interrupt');
              }}
            >
              Interrupt
            </button>

            <button type="button" className="btn btn-danger" onClick={onClose}>
              <PhoneOff size={15} /> Hang up (Esc)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
