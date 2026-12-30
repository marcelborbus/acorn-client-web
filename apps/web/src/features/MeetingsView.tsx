import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Bot as BotIcon,
  Calendar,
  Check,
  CheckCircle2,
  CircleDot,
  Download,
  FileAudio,
  HardDrive,
  KeyRound,
  Link2,
  LogOut,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  Unlink,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, CalendarAccount, Meeting, MeetingSetup, UpcomingMeeting } from '../api/types.ts';
import { MarkdownView } from '../components/MarkdownView.tsx';

export interface MeetingsViewProps {
  meetings: Meeting[];
  bots: Bot[];
  demoMode: boolean;
  client: AcornClient;
  onMeetingCreated: (meeting: Meeting) => void;
  onToggleAction: (meetingId: string, actionId: string) => void;
  onMeetingsChanged?: () => void;
}

type MeetingsTab = 'meetings' | 'upcoming' | 'setup';
type ExportFormat = 'md' | 'txt' | 'srt' | 'vtt' | 'json';

const EXPORT_FORMATS: ExportFormat[] = ['md', 'txt', 'srt', 'vtt', 'json'];
const ACTIVE_CALL_STATES = new Set(['joining', 'in_call', 'recording', 'live', 'waiting', 'active', 'paused']);
const PAUSED_STATES = new Set(['paused']);

interface TranscriptLine {
  id?: string;
  speaker: string;
  speakerId?: string;
  time: string;
  text: string;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function buildDemoExport(meeting: Meeting, lines: TranscriptLine[], format: ExportFormat): string {
  if (format === 'json') {
    return JSON.stringify({ ...meeting, transcript: lines }, null, 2);
  }
  if (format === 'srt') {
    return lines
      .map((l, i) => `${i + 1}\n00:${l.time},000 --> 00:${l.time},900\n${l.speaker}: ${l.text}`)
      .join('\n\n');
  }
  if (format === 'vtt') {
    return `WEBVTT\n\n${lines
      .map((l) => `00:${l.time}.000 --> 00:${l.time}.900\n<v ${l.speaker}>${l.text}`)
      .join('\n\n')}`;
  }
  if (format === 'txt') {
    return `${meeting.title}\n\n${meeting.notes}\n\nTranscript:\n${lines
      .map((l) => `[${l.time}] ${l.speaker}: ${l.text}`)
      .join('\n')}`;
  }
  return `# ${meeting.title}\n\n## Notes\n\n${meeting.notes}\n\n## Action Items\n${meeting.actions
    .map((a) => `- [${a.done ? 'x' : ' '}] ${a.text}${a.owner ? ` (${a.owner})` : ''}`)
    .join('\n')}\n\n## Transcript\n${lines.map((l) => `- **${l.speaker}** \`${l.time}\`: ${l.text}`).join('\n')}`;
}

export function MeetingsView({
  meetings,
  bots,
  demoMode,
  client,
  onMeetingCreated,
  onToggleAction,
  onMeetingsChanged,
}: MeetingsViewProps) {
  const [tab, setTab] = useState<MeetingsTab>('meetings');
  const [selectedId, setSelectedId] = useState<string>(meetings[0]?.id ?? '');
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [title, setTitle] = useState('');

  // Join call by URL
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [joinUrl, setJoinUrl] = useState('');
  const [joinTitle, setJoinTitle] = useState('');
  const [joinBotId, setJoinBotId] = useState<string>(bots[0]?.id ?? '');

  // Meeting detail state
  const [detailMeeting, setDetailMeeting] = useState<Meeting | null>(null);
  const [transcriptLines, setTranscriptLines] = useState<TranscriptLine[]>([]);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [notesInstructions, setNotesInstructions] = useState('');
  const [newActionText, setNewActionText] = useState('');
  const [giveBotId, setGiveBotId] = useState<string>(bots[0]?.id ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Upcoming calls tab state
  const [upcoming, setUpcoming] = useState<UpcomingMeeting[]>([]);
  const [loadingUpcoming, setLoadingUpcoming] = useState(false);

  // Transcript & speaker editing state
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editingSegText, setEditingSegText] = useState('');
  const [editingSegSpeakerId, setEditingSegSpeakerId] = useState('');
  const [editingSpeakerId, setEditingSpeakerId] = useState<string | null>(null);
  const [editingSpeakerName, setEditingSpeakerName] = useState('');
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});

  // Setup tab state
  const [setup, setSetup] = useState<MeetingSetup | null>(null);
  const [loadingSetup, setLoadingSetup] = useState(false);
  const [settingsJoinName, setSettingsJoinName] = useState('');
  const [settingsAutoJoin, setSettingsAutoJoin] = useState(false);
  const [settingsWriteNotes, setSettingsWriteNotes] = useState(true);
  const [settingsLanguage, setSettingsLanguage] = useState('');
  const [settingsBotId, setSettingsBotId] = useState('');
  const [joinerUrl, setJoinerUrl] = useState('');
  const [joinerKey, setJoinerKey] = useState('');
  const [zoomClientId, setZoomClientId] = useState('');
  const [zoomClientSecret, setZoomClientSecret] = useState('');
  const [calendarAccounts, setCalendarAccounts] = useState<CalendarAccount[]>([]);
  const [calAccountId, setCalAccountId] = useState('');
  const [calCalendarId, setCalCalendarId] = useState('');
  const [calUrl, setCalUrl] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [feedName, setFeedName] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const meetingIdRef = useRef<string | null>(null);
  const offsetRef = useRef(0);
  const startTimeRef = useRef(0);

  const selectedSummary = useMemo(
    () => meetings.find((m) => m.id === selectedId) ?? meetings[0] ?? null,
    [meetings, selectedId],
  );

  const selected = useMemo(() => {
    if (!selectedSummary) return null;
    if (!demoMode && detailMeeting && detailMeeting.id === selectedSummary.id) {
      return detailMeeting;
    }
    return selectedSummary;
  }, [demoMode, detailMeeting, selectedSummary]);

  const effectiveTranscript = useMemo(() => {
    if (!selected) return [];
    if (transcriptLines.length > 0) return transcriptLines;
    return selected.transcript;
  }, [selected, transcriptLines]);

  const isActiveCall = Boolean(selected?.state && ACTIVE_CALL_STATES.has(selected.state.toLowerCase()));
  const isPausedCall = Boolean(selected?.state && PAUSED_STATES.has(selected.state.toLowerCase()));
  const isFailedCall = Boolean(selected?.state && (selected.state === 'failed' || selected.state === 'error'));
  const selectedSpeakers = selected?.speakers ?? [];
  const selectedCalAccount = calendarAccounts.find((a) => a.id === calAccountId);

  const applySetup = useCallback((next: MeetingSetup) => {
    setSetup(next);
    setSettingsJoinName(next.settings?.joinName ?? '');
    setSettingsAutoJoin(Boolean(next.settings?.autoJoin));
    setSettingsWriteNotes(next.settings?.writeNotes !== false);
    setSettingsLanguage(next.settings?.language ?? '');
    setSettingsBotId(next.settings?.botId ?? '');
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      void audioCtxRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!joinBotId && bots[0]?.id) setJoinBotId(bots[0].id);
    if (!giveBotId && bots[0]?.id) setGiveBotId(bots[0].id);
  }, [bots, giveBotId, joinBotId]);

  const refreshMeeting = useCallback(
    async (meetingId: string): Promise<Meeting | null> => {
      if (demoMode || !meetingId) return null;
      try {
        const refreshed = await client.getMeeting(meetingId);
        setDetailMeeting(refreshed);
        return refreshed;
      } catch {
        // Keep current view if refresh fails
        return null;
      }
    },
    [client, demoMode],
  );

  const loadTranscript = useCallback(
    async (meeting: Meeting) => {
      if (demoMode) {
        setTranscriptLines(meeting.transcript);
        return;
      }
      setLoadingTranscript(true);
      try {
        const res = await client.getMeetingTranscript(meeting.id);
        const speakerMap = new Map<string, string>();
        for (const sp of meeting.speakers ?? []) {
          speakerMap.set(sp.id, sp.name || (sp.isMe ? 'You' : sp.id));
        }
        const mapped = (res.segments ?? []).map((seg) => ({
          id: seg.id,
          speaker: speakerMap.get(seg.speakerId) ?? seg.speakerId ?? 'Speaker',
          speakerId: seg.speakerId,
          time: formatMs(seg.startMs),
          text: seg.text,
        }));
        setTranscriptLines(mapped);
      } catch {
        setTranscriptLines([]);
      } finally {
        setLoadingTranscript(false);
      }
    },
    [client, demoMode],
  );

  useEffect(() => {
    setConfirmDelete(false);
    setNotesInstructions('');
    setNewActionText('');
    setEditingSegId(null);
    setEditingSegText('');
    setEditingSegSpeakerId('');
    setEditingSpeakerId(null);
    setEditingSpeakerName('');
    setMergeTargets({});

    if (!selectedSummary) {
      setDetailMeeting(null);
      setTranscriptLines([]);
      return;
    }

    if (demoMode) {
      setDetailMeeting(null);
      setTranscriptLines(selectedSummary.transcript);
      return;
    }

    let cancelled = false;
    void client
      .getMeeting(selectedSummary.id)
      .then((mtg) => {
        if (cancelled) return;
        setDetailMeeting(mtg);
        void loadTranscript(mtg);
      })
      .catch(() => {
        if (!cancelled) void loadTranscript(selectedSummary);
      });

    return () => {
      cancelled = true;
    };
  }, [client, demoMode, loadTranscript, selectedSummary?.id]);

  // Load meeting audio with Bearer token when available
  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    if (demoMode || !selected?.id || !selected.hasAudio) {
      setAudioUrl(null);
      return;
    }

    const baseUrl = client.getBaseUrl();
    const token = client.getToken();
    const directUrl = `${baseUrl}/api/meetings/${encodeURIComponent(selected.id)}/audio`;

    if (!token) {
      setAudioUrl(directUrl);
      return;
    }

    void fetch(directUrl, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (!res.ok) throw new Error('Audio unavailable');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        revokedUrl = URL.createObjectURL(blob);
        setAudioUrl(revokedUrl);
      })
      .catch(() => {
        if (!cancelled) setAudioUrl(null);
      });

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [client, demoMode, selected?.hasAudio, selected?.id]);

  const loadUpcoming = useCallback(async () => {
    if (demoMode) return;
    setLoadingUpcoming(true);
    try {
      const res = await client.getUpcomingMeetings();
      setUpcoming(res.events ?? []);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to load upcoming calls.');
    } finally {
      setLoadingUpcoming(false);
    }
  }, [client, demoMode]);

  const loadSetup = useCallback(async () => {
    if (demoMode) return;
    setLoadingSetup(true);
    try {
      const [res, calOv] = await Promise.all([
        client.getMeetingSetup(),
        client.getCalendarsOverview().catch(() => null),
      ]);
      applySetup(res);
      if (calOv?.accounts) setCalendarAccounts(calOv.accounts);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to load meeting setup.');
    } finally {
      setLoadingSetup(false);
    }
  }, [applySetup, client, demoMode]);

  useEffect(() => {
    if (tab === 'upcoming' && !demoMode) void loadUpcoming();
    if (tab === 'setup' && !demoMode) void loadSetup();
  }, [demoMode, loadSetup, loadUpcoming, tab]);

  const stopRecording = async () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current?.stop();
    recorderRef.current = null;
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    await audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    setRecording(false);

    const mtgId = meetingIdRef.current;
    if (demoMode) {
      const created: Meeting = {
        id: `mtg-${Date.now()}`,
        title: title.trim() || 'Demo Dual-Capture Recording',
        startedAt: new Date().toISOString(),
        durationSec: Math.max(1, elapsedSec),
        notes: 'Recorded locally via browser dual-capture (mic + display audio mixed through Web Audio API).',
        transcript: [
          { speaker: 'You', time: '00:01', text: 'Started dual-capture test recording.' },
        ],
        actions: [{ id: `act-${Date.now()}`, text: 'Review mixed audio upload on server', done: false }],
      };
      onMeetingCreated(created);
      setSelectedId(created.id);
      setStatusMsg('Demo recording saved locally.');
    } else if (mtgId) {
      try {
        const durationMs = Math.max(1000, Date.now() - startTimeRef.current);
        const finalized = await client.finishMeetingRecording(
          mtgId,
          durationMs,
          offsetRef.current,
        );
        onMeetingCreated(finalized);
        setSelectedId(finalized.id);
        setStatusMsg('Recording uploaded and finalized on server.');
        onMeetingsChanged?.();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to finalize recording.');
      }
    }
    meetingIdRef.current = null;
    offsetRef.current = 0;
    setElapsedSec(0);
    setTitle('');
  };

  const startRecording = async () => {
    setStatusMsg(null);
    const recTitle = title.trim() || `Meeting ${new Date().toLocaleTimeString()}`;

    if (demoMode) {
      setRecording(true);
      setElapsedSec(0);
      setStatusMsg('Demo recording active (no upload sent).');
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
      return;
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      let sysStream: MediaStream | null = null;
      try {
        sysStream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
      } catch {
        setStatusMsg('System audio capture skipped — recording microphone only.');
      }

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const dest = audioCtx.createMediaStreamDestination();
      audioCtx.createMediaStreamSource(micStream).connect(dest);
      if (sysStream && sysStream.getAudioTracks().length > 0) {
        audioCtx.createMediaStreamSource(sysStream).connect(dest);
      }

      streamsRef.current = sysStream ? [micStream, sysStream] : [micStream];

      const { id } = await client.createMeetingRecording(recTitle);
      meetingIdRef.current = id;
      offsetRef.current = 0;
      startTimeRef.current = Date.now();

      const recorder = new MediaRecorder(dest.stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0 && meetingIdRef.current) {
          const offset = offsetRef.current;
          const total = offset + ev.data.size;
          offsetRef.current = total;
          void client.uploadMeetingAudioChunk(meetingIdRef.current, 'mix', ev.data, offset, total);
        }
      };
      recorder.start(5000);
      recorderRef.current = recorder;

      setRecording(true);
      setElapsedSec(0);
      setStatusMsg('Dual-capture recording started (uploading 5 s chunks to /audio/mix).');
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not start meeting recording.');
    }
  };

  const handleJoinMeeting = async () => {
    const trimmed = joinUrl.trim();
    if (!trimmed) return;
    if (demoMode) {
      setStatusMsg('Join by URL requires a live server connection.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const joined = await client.joinMeeting(
        trimmed,
        joinTitle.trim() || undefined,
        joinBotId || undefined,
      );
      onMeetingCreated(joined);
      setSelectedId(joined.id);
      setDetailMeeting(joined);
      setJoinUrl('');
      setJoinTitle('');
      setShowJoinForm(false);
      setStatusMsg(`Bot joining "${joined.title}".`);
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to join meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handlePauseMeeting = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.pauseMeeting(selected.id);
      setDetailMeeting(updated);
      setStatusMsg('Meeting paused.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to pause meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handleResumeMeeting = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.resumeMeeting(selected.id);
      setDetailMeeting(updated);
      setStatusMsg('Meeting resumed.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to resume meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handleAbandonMeeting = async () => {
    if (!selected || demoMode) return;
    if (!window.confirm(`Abandon meeting "${selected.title}"? Active capture will stop without finalizing.`)) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.abandonMeeting(selected.id);
      setDetailMeeting(updated);
      setStatusMsg('Meeting abandoned.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to abandon meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveMeeting = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.leaveMeeting(selected.id);
      setDetailMeeting(updated);
      setStatusMsg('Requested bot to leave the call.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to leave meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMeeting = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const deletedId = selected.id;
      await client.deleteMeeting(deletedId);
      setConfirmDelete(false);
      const next = meetings.find((m) => m.id !== deletedId);
      setSelectedId(next?.id ?? '');
      setDetailMeeting(null);
      setTranscriptLines([]);
      setStatusMsg(`Deleted meeting "${selected.title}".`);
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to delete meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryMeeting = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.retryMeeting(selected.id);
      setDetailMeeting(updated);
      setStatusMsg('Retry queued.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to retry meeting.');
    } finally {
      setBusy(false);
    }
  };

  const handleTranscribe = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.transcribeMeeting(selected.id);
      setStatusMsg('Re-transcription started.');
      await refreshMeeting(selected.id);
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to start transcription.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateNotes = async () => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.regenerateMeetingNotes(selected.id, notesInstructions.trim() || undefined);
      setNotesInstructions('');
      setStatusMsg('Regenerating meeting notes.');
      await refreshMeeting(selected.id);
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to regenerate notes.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActionItem = async (actionId: string, currentDone: boolean) => {
    if (!selected) return;
    onToggleAction(selected.id, actionId);
    if (!demoMode) {
      try {
        await client.patchMeetingAction(selected.id, actionId, { done: !currentDone });
        await refreshMeeting(selected.id);
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to update action item.');
      }
    }
  };

  const handleAddAction = async () => {
    if (!selected || !newActionText.trim()) return;
    if (demoMode) {
      setStatusMsg('Adding action items requires a live server connection.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.addMeetingAction(selected.id, newActionText.trim());
      setNewActionText('');
      await refreshMeeting(selected.id);
      setStatusMsg('Action item added.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to add action item.');
    } finally {
      setBusy(false);
    }
  };

  const handleGiveAction = async (actionId: string) => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.giveMeetingAction(
        selected.id,
        actionId,
        giveBotId || selected.botId || undefined,
      );
      await refreshMeeting(selected.id);
      setStatusMsg('Action item handed to bot.');
      onMeetingsChanged?.();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to give action item to bot.');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (!selected) return;
    const safeName = (selected.title || selected.id).replace(/[^a-z0-9-_]+/gi, '_').slice(0, 48);
    const filename = `${safeName}.${format}`;

    if (demoMode) {
      const content = buildDemoExport(selected, effectiveTranscript, format);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    try {
      const blob = await client.exportMeeting(selected.id, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const startEditSegment = (line: TranscriptLine) => {
    if (!line.id) return;
    setEditingSegId(line.id);
    setEditingSegText(line.text);
    setEditingSegSpeakerId(line.speakerId ?? '');
  };

  const cancelEditSegment = () => {
    setEditingSegId(null);
    setEditingSegText('');
    setEditingSegSpeakerId('');
  };

  const handleSaveSegment = async (segId: string) => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const patch: { text?: string; speakerId?: string } = { text: editingSegText };
      if (editingSegSpeakerId) patch.speakerId = editingSegSpeakerId;
      await client.editMeetingSegment(selected.id, segId, patch);
      cancelEditSegment();
      await loadTranscript(selected);
      setStatusMsg('Transcript segment updated.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update transcript segment.');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameSpeaker = async (speakerId: string) => {
    if (!selected || demoMode || !editingSpeakerName.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.editMeetingSpeaker(selected.id, speakerId, { name: editingSpeakerName.trim() });
      setEditingSpeakerId(null);
      setEditingSpeakerName('');
      const refreshed = await refreshMeeting(selected.id);
      await loadTranscript(refreshed ?? selected);
      setStatusMsg('Speaker renamed.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to rename speaker.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSpeakerIsMe = async (speakerId: string, nextIsMe: boolean) => {
    if (!selected || demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.editMeetingSpeaker(selected.id, speakerId, { isMe: nextIsMe });
      const refreshed = await refreshMeeting(selected.id);
      await loadTranscript(refreshed ?? selected);
      setStatusMsg(nextIsMe ? 'Speaker marked as you.' : 'Speaker unmarked as you.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update speaker.');
    } finally {
      setBusy(false);
    }
  };

  const handleMergeSpeaker = async (speakerId: string, mergeInto: string) => {
    if (!selected || demoMode || !mergeInto) return;
    const targetName = selectedSpeakers.find((s) => s.id === mergeInto)?.name || mergeInto;
    if (!window.confirm(`Merge this speaker into "${targetName}"?`)) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.editMeetingSpeaker(selected.id, speakerId, { mergeInto });
      setMergeTargets((prev) => {
        const next = { ...prev };
        delete next[speakerId];
        return next;
      });
      const refreshed = await refreshMeeting(selected.id);
      await loadTranscript(refreshed ?? selected);
      setStatusMsg(`Speaker merged into "${targetName}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to merge speaker.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlanUpcoming = async (ev: UpcomingMeeting, plan: 'send' | 'skip') => {
    if (demoMode) return;
    const nextPlan: 'send' | 'skip' | '' = ev.plan === plan ? '' : plan;
    setBusy(true);
    setStatusMsg(null);
    try {
      await client.planUpcomingMeeting(ev.id, nextPlan);
      await loadUpcoming();
      setStatusMsg(
        nextPlan === 'send'
          ? `Scheduled bot for "${ev.title}".`
          : nextPlan === 'skip'
            ? `Skipped "${ev.title}".`
            : `Cleared plan for "${ev.title}".`,
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update call plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleInstallJoiner = async () => {
    if (demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.installMeetingJoiner();
      applySetup(updated);
      setStatusMsg('Meeting joiner installation started.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to install joiner.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnectJoiner = async () => {
    if (demoMode || !joinerUrl.trim() || !joinerKey.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.connectMeetingJoiner(joinerUrl.trim(), joinerKey.trim());
      applySetup(updated);
      setJoinerUrl('');
      setJoinerKey('');
      setStatusMsg('Connected Attendee joiner.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to connect joiner.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoMode) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.patchMeetingSettings({
        joinName: settingsJoinName.trim(),
        autoJoin: settingsAutoJoin,
        writeNotes: settingsWriteNotes,
        language: settingsLanguage.trim(),
        botId: settingsBotId || undefined,
      });
      applySetup(updated);
      setStatusMsg('Meeting settings saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save meeting settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoMode) return;
    const payload: Record<string, unknown> = {};
    if (calAccountId.trim()) payload.accountId = calAccountId.trim();
    if (calCalendarId.trim()) payload.calendarId = calCalendarId.trim();
    if (calUrl.trim()) payload.url = calUrl.trim();
    if (Object.keys(payload).length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.putMeetingCalendar(payload);
      applySetup(updated);
      setCalUrl('');
      setStatusMsg('Calendar linked for meetings.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to link calendar.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkCalendar = async () => {
    if (demoMode) return;
    if (!window.confirm('Unlink the connected meeting calendar?')) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.deleteMeetingCalendar();
      applySetup(updated);
      setStatusMsg('Calendar unlinked.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to unlink calendar.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfigureZoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoMode || !zoomClientId.trim() || !zoomClientSecret.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.configureMeetingZoom({
        clientId: zoomClientId.trim(),
        clientSecret: zoomClientSecret.trim(),
      });
      applySetup(updated);
      setZoomClientId('');
      setZoomClientSecret('');
      setStatusMsg('Zoom joiner credentials saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save Zoom credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFeed = async () => {
    if (demoMode || !feedUrl.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.addCalendarFeed(feedUrl.trim(), feedName.trim() || undefined);
      applySetup(updated);
      setFeedUrl('');
      setFeedName('');
      setStatusMsg('Calendar feed added.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to add calendar feed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFeed = async (feedId: string, name: string) => {
    if (demoMode) return;
    if (!window.confirm(`Delete calendar feed "${name}"?`)) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await client.deleteCalendarFeed(feedId);
      applySetup(updated);
      setStatusMsg(`Deleted calendar feed "${name}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to delete calendar feed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="stage-title-group">
          <Video size={20} color="var(--accent)" />
          <div>
            <h2>Meetings</h2>
            <div className="stage-subtitle">
              Notes, transcripts, action items &amp; dual-capture recorder
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="theme-chips">
            <button
              type="button"
              className={`chip ${tab === 'meetings' ? 'active' : ''}`}
              onClick={() => setTab('meetings')}
            >
              <Video size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
              Meetings
            </button>
            <button
              type="button"
              className={`chip ${tab === 'upcoming' ? 'active' : ''}`}
              onClick={() => setTab('upcoming')}
            >
              <Calendar size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
              Upcoming Calls
            </button>
            <button
              type="button"
              className={`chip ${tab === 'setup' ? 'active' : ''}`}
              onClick={() => setTab('setup')}
            >
              <Settings size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
              Setup
            </button>
          </div>

          {tab === 'meetings' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${showJoinForm ? 'btn-primary' : ''}`}
                onClick={() => setShowJoinForm((v) => !v)}
              >
                <Link2 size={13} /> Join Call
              </button>
              <input
                className="text-input"
                style={{ width: 170, padding: '5px 10px', fontSize: 12.5 }}
                placeholder="Recording title…"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={recording}
              />
              {recording ? (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => void stopRecording()}>
                  <Square size={13} /> Stop ({formatDuration(elapsedSec)})
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void startRecording()}>
                  <CircleDot size={14} /> Record
                </button>
              )}
            </div>
          ) : null}
        </div>
      </header>

      {tab === 'meetings' && showJoinForm ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            padding: '10px 20px',
            background: 'var(--bg-subtle)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <input
            className="text-input"
            style={{ flex: 2, minWidth: 220, padding: '6px 10px', fontSize: 13 }}
            placeholder="Meeting URL (Google Meet, Zoom, Teams…)"
            value={joinUrl}
            onChange={(e) => setJoinUrl(e.target.value)}
          />
          <input
            className="text-input"
            style={{ flex: 1, minWidth: 140, padding: '6px 10px', fontSize: 13 }}
            placeholder="Optional title"
            value={joinTitle}
            onChange={(e) => setJoinTitle(e.target.value)}
          />
          {bots.length > 0 ? (
            <select
              className="text-input"
              style={{ width: 150, padding: '6px 8px', fontSize: 13 }}
              value={joinBotId}
              onChange={(e) => setJoinBotId(e.target.value)}
            >
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : null}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || !joinUrl.trim()}
            onClick={() => void handleJoinMeeting()}
          >
            <Send size={12} /> Join
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowJoinForm(false)}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}

      {statusMsg ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 20px',
            fontSize: 12.5,
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span>{statusMsg}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: 2 }}
            onClick={() => setStatusMsg(null)}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}

      {tab === 'meetings' ? (
        <div className="split-view">
          <div className="split-list">
            {meetings.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chat-row ${selectedSummary?.id === m.id ? 'active' : ''}`}
                onClick={() => setSelectedId(m.id)}
              >
                <div className="chat-row-meta">
                  <div className="chat-row-title">
                    <span className="chat-row-name">{m.title}</span>
                    {m.state ? (
                      <span className="chat-row-time">{m.state}</span>
                    ) : null}
                  </div>
                  <div className="chat-row-preview">
                    {formatDuration(m.durationSec)} • {m.actions.filter((a) => !a.done).length} open actions
                    {m.platform ? ` • ${m.platform}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="split-detail">
            {selected ? (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{selected.title}</h2>
                    <div className="stage-subtitle" style={{ marginTop: 3 }}>
                      {new Date(selected.startedAt).toLocaleString()} • {formatDuration(selected.durationSec)}
                      {selected.platform ? ` • ${selected.platform}` : ''}
                      {selected.source ? ` • ${selected.source}` : ''}
                    </div>
                    {selected.detail ? (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        {selected.detail}
                      </div>
                    ) : null}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    {selected.state ? (
                      <sl-badge
                        variant={
                          isFailedCall ? 'danger' : isActiveCall ? 'primary' : 'neutral'
                        }
                      >
                        {selected.state}
                      </sl-badge>
                    ) : null}
                    {isActiveCall && !demoMode ? (
                      <>
                        {isPausedCall ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => void handleResumeMeeting()}
                          >
                            <Play size={12} /> Resume
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={() => void handlePauseMeeting()}
                          >
                            <Pause size={12} /> Pause
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busy}
                          onClick={() => void handleLeaveMeeting()}
                        >
                          <LogOut size={12} /> Leave Call
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busy}
                          onClick={() => void handleAbandonMeeting()}
                        >
                          <Ban size={12} /> Abandon
                        </button>
                      </>
                    ) : null}
                    {isFailedCall && !demoMode ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => void handleRetryMeeting()}
                      >
                        <RefreshCw size={12} /> Retry
                      </button>
                    ) : null}
                    {!demoMode ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => void handleTranscribe()}
                      >
                        <FileAudio size={12} /> Re-transcribe
                      </button>
                    ) : null}
                    {!demoMode ? (
                      confirmDelete ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busy}
                            onClick={() => void handleDeleteMeeting()}
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmDelete(false)}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => setConfirmDelete(true)}
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      )
                    ) : null}
                  </div>
                </div>

                {audioUrl ? (
                  <div className="panel-card" style={{ padding: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                      Recording Audio
                    </div>
                    <audio controls src={audioUrl} style={{ width: '100%' }} />
                  </div>
                ) : null}

                <div className="panel-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 14px' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Download size={13} /> Export
                  </span>
                  <div className="badge-row">
                    {EXPORT_FORMATS.map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        className="btn btn-sm"
                        style={{ textTransform: 'uppercase' }}
                        onClick={() => void handleExport(fmt)}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="panel-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                    <h3 style={{ margin: 0 }}>Summary Notes</h3>
                    {!demoMode ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <input
                          className="text-input"
                          style={{ width: 200, padding: '4px 8px', fontSize: 12 }}
                          placeholder="Custom instructions (optional)"
                          value={notesInstructions}
                          onChange={(e) => setNotesInstructions(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => void handleRegenerateNotes()}
                        >
                          <Sparkles size={12} /> Regenerate Notes
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <MarkdownView content={selected.notes || '_No summary notes yet._'} />
                </div>

                <div className="panel-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                    <h3 style={{ margin: 0 }}>Action Items</h3>
                    {bots.length > 0 && !demoMode ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                        <span>Assign target:</span>
                        <select
                          className="text-input"
                          style={{ width: 'auto', padding: '3px 8px', fontSize: 12 }}
                          value={giveBotId}
                          onChange={(e) => setGiveBotId(e.target.value)}
                        >
                          {bots.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                  </div>

                  {selected.actions.map((act) => (
                    <div
                      key={act.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 0',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flex: 1,
                          cursor: 'pointer',
                          textDecoration: act.done ? 'line-through' : 'none',
                          color: act.done ? 'var(--text-muted)' : 'var(--text)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={act.done}
                          onChange={() => void handleToggleActionItem(act.id, act.done)}
                        />
                        <span style={{ flex: 1, fontSize: 13.5 }}>{act.text}</span>
                      </label>
                      {act.owner ? <sl-badge variant="neutral">{act.owner}</sl-badge> : null}
                      {act.due ? <sl-badge variant="neutral">{act.due}</sl-badge> : null}
                      {act.given ? (
                        <sl-badge variant="success">Given</sl-badge>
                      ) : !demoMode ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => void handleGiveAction(act.id)}
                        >
                          <BotIcon size={12} /> Give to Bot
                        </button>
                      ) : null}
                    </div>
                  ))}

                  <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                    <input
                      className="text-input"
                      style={{ flex: 1, padding: '6px 10px', fontSize: 13 }}
                      placeholder="Add new action item…"
                      value={newActionText}
                      onChange={(e) => setNewActionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddAction();
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy || !newActionText.trim()}
                      onClick={() => void handleAddAction()}
                    >
                      <Plus size={12} /> Add Action
                    </button>
                  </div>
                </div>

                <div className="panel-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <h3 style={{ margin: 0 }}>Transcript</h3>
                    {!demoMode ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={loadingTranscript}
                        onClick={() => void loadTranscript(selected)}
                      >
                        <RefreshCw size={12} /> {loadingTranscript ? 'Loading…' : 'Reload'}
                      </button>
                    ) : null}
                  </div>
                  {selectedSpeakers.length > 0 ? (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                      }}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                        <Users size={12} /> Speakers ({selectedSpeakers.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {selectedSpeakers.map((sp) => {
                          const others = selectedSpeakers.filter((o) => o.id !== sp.id);
                          const isEditingSp = editingSpeakerId === sp.id;
                          return (
                            <div
                              key={sp.id}
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 12.5,
                              }}
                            >
                              {isEditingSp ? (
                                <>
                                  <input
                                    className="text-input"
                                    style={{ width: 150, padding: '3px 7px', fontSize: 12 }}
                                    value={editingSpeakerName}
                                    onChange={(e) => setEditingSpeakerName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void handleRenameSpeaker(sp.id);
                                      if (e.key === 'Escape') {
                                        setEditingSpeakerId(null);
                                        setEditingSpeakerName('');
                                      }
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={busy || !editingSpeakerName.trim()}
                                    onClick={() => void handleRenameSpeaker(sp.id)}
                                  >
                                    <Check size={11} /> Save
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      setEditingSpeakerId(null);
                                      setEditingSpeakerName('');
                                    }}
                                  >
                                    <X size={11} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <strong style={{ color: 'var(--accent)' }}>
                                    {sp.name || sp.id}
                                  </strong>
                                  {sp.isMe ? <sl-badge variant="success">You</sl-badge> : null}
                                  {!demoMode ? (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn-sm"
                                        style={{ padding: '2px 7px', fontSize: 11.5 }}
                                        disabled={busy}
                                        onClick={() => {
                                          setEditingSpeakerId(sp.id);
                                          setEditingSpeakerName(sp.name || sp.id);
                                        }}
                                      >
                                        <Pencil size={11} /> Rename
                                      </button>
                                      <button
                                        type="button"
                                        className={`btn btn-sm ${sp.isMe ? 'btn-primary' : ''}`}
                                        style={{ padding: '2px 7px', fontSize: 11.5 }}
                                        disabled={busy}
                                        onClick={() => void handleToggleSpeakerIsMe(sp.id, !sp.isMe)}
                                      >
                                        {sp.isMe ? 'Unmark Me' : 'Mark as Me'}
                                      </button>
                                      {others.length > 0 ? (
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                          <select
                                            className="text-input"
                                            style={{ width: 'auto', padding: '2px 6px', fontSize: 11.5 }}
                                            value={mergeTargets[sp.id] ?? ''}
                                            onChange={(e) =>
                                              setMergeTargets((prev) => ({
                                                ...prev,
                                                [sp.id]: e.target.value,
                                              }))
                                            }
                                          >
                                            <option value="">Merge into…</option>
                                            {others.map((o) => (
                                              <option key={o.id} value={o.id}>
                                                {o.name || o.id}
                                              </option>
                                            ))}
                                          </select>
                                          <button
                                            type="button"
                                            className="btn btn-sm"
                                            style={{ padding: '2px 7px', fontSize: 11.5 }}
                                            disabled={busy || !mergeTargets[sp.id]}
                                            onClick={() => void handleMergeSpeaker(sp.id, mergeTargets[sp.id] ?? '')}
                                          >
                                            Merge
                                          </button>
                                        </div>
                                      ) : null}
                                    </>
                                  ) : null}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  {effectiveTranscript.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {loadingTranscript ? 'Loading transcript…' : 'No transcript segments available yet.'}
                    </div>
                  ) : (
                    effectiveTranscript.map((line, i) => {
                      const isEditingSeg = Boolean(line.id && editingSegId === line.id);
                      return (
                        <div
                          key={line.id ?? i}
                          style={{
                            padding: '6px 0',
                            borderBottom: '1px solid var(--border)',
                            fontSize: 13.5,
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          {isEditingSeg && line.id ? (
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                {selectedSpeakers.length > 0 ? (
                                  <select
                                    className="text-input"
                                    style={{ width: 'auto', padding: '3px 8px', fontSize: 12 }}
                                    value={editingSegSpeakerId}
                                    onChange={(e) => setEditingSegSpeakerId(e.target.value)}
                                  >
                                    {selectedSpeakers.map((sp) => (
                                      <option key={sp.id} value={sp.id}>
                                        {sp.name || sp.id}
                                      </option>
                                    ))}
                                  </select>
                                ) : null}
                                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                  {line.time}
                                </span>
                              </div>
                              <textarea
                                className="text-input"
                                rows={2}
                                style={{ width: '100%', padding: '5px 8px', fontSize: 13, resize: 'vertical' }}
                                value={editingSegText}
                                onChange={(e) => setEditingSegText(e.target.value)}
                              />
                              <div className="badge-row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={busy || !editingSegText.trim()}
                                  onClick={() => void handleSaveSegment(line.id!)}
                                >
                                  <Check size={12} /> Save
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={cancelEditSegment}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div style={{ flex: 1 }}>
                                <strong style={{ color: 'var(--accent)' }}>{line.speaker}</strong>{' '}
                                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginRight: 8 }}>
                                  {line.time}
                                </span>
                                <span>{line.text}</span>
                              </div>
                              {!demoMode && line.id ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '2px 6px', fontSize: 11.5, flexShrink: 0 }}
                                  disabled={busy}
                                  title="Edit segment"
                                  onClick={() => startEditSegment(line)}
                                >
                                  <Pencil size={11} /> Edit
                                </button>
                              ) : null}
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-muted)' }}>No meetings yet.</div>
            )}
          </div>
        </div>
      ) : tab === 'upcoming' ? (
        <div className="split-detail" style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0 }}>Upcoming Calls</h2>
              <div className="stage-subtitle">
                Choose which scheduled calendar meetings your bot should join or skip
              </div>
            </div>
            {!demoMode ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={loadingUpcoming}
                onClick={() => void loadUpcoming()}
              >
                <RefreshCw size={12} /> {loadingUpcoming ? 'Refreshing…' : 'Refresh'}
              </button>
            ) : null}
          </div>

          {demoMode ? (
            <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Connect to a live Acorn server to sync upcoming calendar calls.
            </div>
          ) : upcoming.length === 0 ? (
            <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              {loadingUpcoming ? 'Loading upcoming calls…' : 'No upcoming calls found.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {upcoming.map((ev) => (
                <div
                  key={ev.id}
                  className="panel-card"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>{ev.title}</div>
                    <div className="stage-subtitle" style={{ marginTop: 3 }}>
                      {new Date(ev.start).toLocaleString()} – {new Date(ev.end).toLocaleTimeString()}
                      {ev.platform ? ` • ${ev.platform}` : ''}
                    </div>
                    {ev.url ? (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: 12, color: 'var(--accent)' }}
                      >
                        {ev.url}
                      </a>
                    ) : null}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {ev.plan === 'send' ? <sl-badge variant="success">Bot Scheduled</sl-badge> : null}
                    {ev.plan === 'skip' ? <sl-badge variant="neutral">Skipped</sl-badge> : null}
                    <button
                      type="button"
                      className={`btn btn-sm ${ev.plan === 'send' ? 'btn-primary' : ''}`}
                      disabled={busy || !ev.canJoin}
                      title={!ev.canJoin ? 'Cannot auto-join this call' : undefined}
                      onClick={() => void handlePlanUpcoming(ev, 'send')}
                    >
                      <Send size={12} /> Send Bot
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${ev.plan === 'skip' ? 'btn-danger' : ''}`}
                      disabled={busy}
                      onClick={() => void handlePlanUpcoming(ev, 'skip')}
                    >
                      <SkipForward size={12} /> Skip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="split-detail" style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0 }}>Meeting Setup</h2>
              <div className="stage-subtitle">
                Attendee bot joiner, transcriber engine, storage &amp; ICS calendar feeds
              </div>
            </div>
            {!demoMode ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={loadingSetup}
                onClick={() => void loadSetup()}
              >
                <RefreshCw size={12} /> {loadingSetup ? 'Refreshing…' : 'Refresh'}
              </button>
            ) : null}
          </div>

          {demoMode ? (
            <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Connect to a live Acorn server to manage the Attendee joiner, transcriber, and calendar feeds.
            </div>
          ) : loadingSetup && !setup ? (
            <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Loading setup status…
            </div>
          ) : setup ? (
            <>
              <div className="kv-grid">
                <div className="kv-tile">
                  <div className="k">Attendee Joiner</div>
                  <div className="v" style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className={`status-dot ${
                        setup.joiner.state === 'ok' || setup.joiner.state === 'ready'
                          ? ''
                          : setup.joiner.state === 'error'
                            ? 'fail'
                            : 'warn'
                      }`}
                    />
                    {setup.joiner.state}
                  </div>
                </div>
                <div className="kv-tile">
                  <div className="k">Transcriber</div>
                  <div className="v" style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className={`status-dot ${
                        setup.transcriber.state === 'ok' || setup.transcriber.state === 'ready'
                          ? ''
                          : setup.transcriber.state === 'error'
                            ? 'fail'
                            : 'warn'
                      }`}
                    />
                    {setup.transcriber.state}
                  </div>
                </div>
                <div className="kv-tile">
                  <div className="k">Calendar Sync</div>
                  <div className="v" style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {setup.cal.connected ? (
                      <>
                        <CheckCircle2 size={15} color="var(--success)" /> Connected
                      </>
                    ) : (
                      <>
                        <AlertCircle size={15} color="var(--warn)" /> Not connected
                      </>
                    )}
                  </div>
                </div>
                <div className="kv-tile">
                  <div className="k">Storage</div>
                  <div className="v" style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <HardDrive size={15} color="var(--accent)" /> {formatBytes(setup.storage.bytes)} ({setup.storage.meetings})
                  </div>
                </div>
              </div>

              <div className="panel-card">
                <h3>Meeting Settings</h3>
                <form
                  onSubmit={handleSaveSettings}
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 10,
                      alignItems: 'end',
                    }}
                  >
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="mtg-join-name">Bot Join Name</label>
                      <input
                        id="mtg-join-name"
                        className="text-input"
                        placeholder="Acorn Notetaker"
                        value={settingsJoinName}
                        onChange={(e) => setSettingsJoinName(e.target.value)}
                      />
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="mtg-language">Language</label>
                      <input
                        id="mtg-language"
                        className="text-input"
                        placeholder="e.g. en, de, auto"
                        value={settingsLanguage}
                        onChange={(e) => setSettingsLanguage(e.target.value)}
                      />
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="mtg-bot-id">Default Bot</label>
                      <select
                        id="mtg-bot-id"
                        className="text-input"
                        value={settingsBotId}
                        onChange={(e) => setSettingsBotId(e.target.value)}
                      >
                        <option value="">Server default</option>
                        {bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 13 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={settingsAutoJoin}
                        onChange={(e) => setSettingsAutoJoin(e.target.checked)}
                      />
                      Auto-join scheduled meetings
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={settingsWriteNotes}
                        onChange={(e) => setSettingsWriteNotes(e.target.checked)}
                      />
                      Automatically write summary notes
                    </label>
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                    >
                      <Save size={12} /> Save Settings
                    </button>
                  </div>
                </form>
              </div>

              <div className="panel-card">
                <h3>Attendee Joiner</h3>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
                  {setup.joiner.message ?? 'Status reported by server.'}
                  {setup.joiner.version ? ` • v${setup.joiner.version}` : ''}
                  {setup.joiner.url ? ` • ${setup.joiner.url}` : ''}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {setup.joiner.canInstall ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => void handleInstallJoiner()}
                    >
                      Install Meeting Joiner
                    </button>
                  ) : null}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
                  <input
                    className="text-input"
                    style={{ flex: 2, minWidth: 200, padding: '6px 10px', fontSize: 13 }}
                    placeholder="Attendee URL (e.g. https://attendee.example.com)"
                    value={joinerUrl}
                    onChange={(e) => setJoinerUrl(e.target.value)}
                  />
                  <input
                    type="password"
                    className="text-input"
                    style={{ flex: 1, minWidth: 160, padding: '6px 10px', fontSize: 13 }}
                    placeholder="API Key"
                    value={joinerKey}
                    onChange={(e) => setJoinerKey(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy || !joinerUrl.trim() || !joinerKey.trim()}
                    onClick={() => void handleConnectJoiner()}
                  >
                    Connect Joiner
                  </button>
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <KeyRound size={13} color="var(--accent)" /> Zoom Joiner Credentials
                  </div>
                  <form
                    onSubmit={handleConfigureZoom}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                  >
                    <input
                      className="text-input"
                      style={{ flex: 1, minWidth: 180, padding: '6px 10px', fontSize: 13 }}
                      placeholder="Zoom Client ID"
                      value={zoomClientId}
                      onChange={(e) => setZoomClientId(e.target.value)}
                    />
                    <input
                      type="password"
                      className="text-input"
                      style={{ flex: 1, minWidth: 180, padding: '6px 10px', fontSize: 13 }}
                      placeholder="Zoom Client Secret"
                      value={zoomClientSecret}
                      onChange={(e) => setZoomClientSecret(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn btn-sm"
                      disabled={busy || !zoomClientId.trim() || !zoomClientSecret.trim()}
                    >
                      Save Zoom Credentials
                    </button>
                  </form>
                </div>
              </div>

              <div className="panel-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  <h3 style={{ margin: 0 }}>Calendar Link</h3>
                  {setup.cal.connected ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => void handleUnlinkCalendar()}
                    >
                      <Unlink size={12} /> Unlink Calendar
                    </button>
                  ) : null}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
                  {setup.cal.connected ? 'Calendar is linked for upcoming calls.' : 'No calendar linked yet.'}
                </div>
                {setup.cal.problem ? (
                  <div style={{ fontSize: 12.5, color: 'var(--danger)', marginBottom: 10 }}>
                    Calendar issue: {setup.cal.problem}
                  </div>
                ) : null}
                <form
                  onSubmit={handleLinkCalendar}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                >
                  {calendarAccounts.length > 0 ? (
                    <>
                      <select
                        className="text-input"
                        style={{ flex: 1, minWidth: 180, padding: '6px 8px', fontSize: 13 }}
                        value={calAccountId}
                        onChange={(e) => {
                          setCalAccountId(e.target.value);
                          setCalCalendarId('');
                        }}
                      >
                        <option value="">Select calendar account…</option>
                        {calendarAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.provider})
                          </option>
                        ))}
                      </select>
                      {selectedCalAccount && selectedCalAccount.calendars.length > 0 ? (
                        <select
                          className="text-input"
                          style={{ flex: 1, minWidth: 160, padding: '6px 8px', fontSize: 13 }}
                          value={calCalendarId}
                          onChange={(e) => setCalCalendarId(e.target.value)}
                        >
                          <option value="">All calendars</option>
                          {selectedCalAccount.calendars.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <input
                        className="text-input"
                        style={{ flex: 1, minWidth: 150, padding: '6px 10px', fontSize: 13 }}
                        placeholder="Account ID (optional)"
                        value={calAccountId}
                        onChange={(e) => setCalAccountId(e.target.value)}
                      />
                      <input
                        className="text-input"
                        style={{ flex: 1, minWidth: 150, padding: '6px 10px', fontSize: 13 }}
                        placeholder="Calendar ID (optional)"
                        value={calCalendarId}
                        onChange={(e) => setCalCalendarId(e.target.value)}
                      />
                    </>
                  )}
                  <input
                    className="text-input"
                    style={{ flex: 1, minWidth: 200, padding: '6px 10px', fontSize: 13 }}
                    placeholder="Calendar URL (optional)"
                    value={calUrl}
                    onChange={(e) => setCalUrl(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={busy || (!calAccountId.trim() && !calCalendarId.trim() && !calUrl.trim())}
                  >
                    <Link2 size={12} /> Link Calendar
                  </button>
                </form>
              </div>

              <div className="panel-card">
                <h3>Transcriber</h3>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  State: <strong style={{ color: 'var(--text)' }}>{setup.transcriber.state}</strong>
                  {setup.transcriber.message ? ` — ${setup.transcriber.message}` : ''}
                </div>
              </div>

              <div className="panel-card">
                <h3>ICS Calendar Feeds</h3>
                {setup.feeds.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
                    No ICS feeds configured yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                    {setup.feeds.map((feed) => (
                      <div
                        key={feed.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border)',
                          background: 'var(--bg-subtle)',
                          fontSize: 13,
                        }}
                      >
                        <div>
                          <strong>{feed.name}</strong>
                          {feed.readAt ? (
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 8 }}>
                              Last read {new Date(feed.readAt).toLocaleString()}
                            </span>
                          ) : null}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {feed.problem ? (
                            <span style={{ fontSize: 11.5, color: 'var(--danger)' }}>{feed.problem}</span>
                          ) : (
                            <sl-badge variant="success">OK</sl-badge>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ padding: '3px 7px' }}
                            disabled={busy}
                            title={`Delete ${feed.name}`}
                            onClick={() => void handleDeleteFeed(feed.id, feed.name)}
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <input
                    className="text-input"
                    style={{ flex: 2, minWidth: 220, padding: '6px 10px', fontSize: 13 }}
                    placeholder="ICS feed URL (https://…/calendar.ics)"
                    value={feedUrl}
                    onChange={(e) => setFeedUrl(e.target.value)}
                  />
                  <input
                    className="text-input"
                    style={{ flex: 1, minWidth: 140, padding: '6px 10px', fontSize: 13 }}
                    placeholder="Feed name (optional)"
                    value={feedName}
                    onChange={(e) => setFeedName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy || !feedUrl.trim()}
                    onClick={() => void handleAddFeed()}
                  >
                    <Plus size={12} /> Add Feed
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Setup status unavailable.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
