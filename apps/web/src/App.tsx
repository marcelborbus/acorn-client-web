import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AcornClient, buildChatSummaries, reconcileThreadItem } from './api/client.ts';
import type {
  AgentStatus,
  ApprovalDecision,
  AudioDevice,
  Bot,
  Brain,
  ChatList,
  ChatSummary,
  ColorMode,
  FileEntry,
  Group,
  Item,
  Meeting,
  MemoryItem,
  Page,
  QueuedMessage,
  Routine,
  Skill,
  ThemeName,
  WsEvent,
} from './api/types.ts';
import { AcornWebSocket, type WsConnectionState } from './api/ws.ts';
import { AppShell, type NavSection, type SettingsTabKey } from './features/AppShell.tsx';
import { BotFormModal } from './features/BotFormModal.tsx';
import { BotInspector } from './features/BotInspector.tsx';
import { BrainPickerModal } from './features/BrainPickerModal.tsx';
import { CommandPalette } from './features/CommandPalette.tsx';
import { GroupFormModal } from './features/GroupFormModal.tsx';
import { PairingView } from './features/PairingView.tsx';
import type { SettingsSectionKey } from './features/SettingsView.tsx';
import { SideChatDrawer } from './features/SideChatDrawer.tsx';
import { ThreadView } from './features/ThreadView.tsx';
import {
  DEMO_AGENT_STATUS,
  DEMO_AUDIO_DEVICES,
  DEMO_BOTS,
  DEMO_BRAINS,
  DEMO_CHATS,
  DEMO_GROUPS,
  DEMO_ITEMS,
  DEMO_MEETINGS,
  DEMO_MEMORIES,
  DEMO_PAGES,
  DEMO_QUEUE,
  DEMO_ROUTINES,
  DEMO_SKILLS,
} from './store/demoData.ts';

const InboxView = lazy(() =>
  import('./features/InboxView.tsx').then((m) => ({ default: m.InboxView })),
);
const TasksView = lazy(() =>
  import('./features/TasksView.tsx').then((m) => ({ default: m.TasksView })),
);
const FilesView = lazy(() =>
  import('./features/FilesView.tsx').then((m) => ({ default: m.FilesView })),
);
const RoutinesView = lazy(() =>
  import('./features/RoutinesView.tsx').then((m) => ({ default: m.RoutinesView })),
);
const SkillsView = lazy(() =>
  import('./features/SkillsView.tsx').then((m) => ({ default: m.SkillsView })),
);
const MemoryView = lazy(() =>
  import('./features/MemoryView.tsx').then((m) => ({ default: m.MemoryView })),
);
const UsageView = lazy(() =>
  import('./features/UsageView.tsx').then((m) => ({ default: m.UsageView })),
);
const MeetingsView = lazy(() =>
  import('./features/MeetingsView.tsx').then((m) => ({ default: m.MeetingsView })),
);
const PagesView = lazy(() =>
  import('./features/PagesView.tsx').then((m) => ({ default: m.PagesView })),
);
const SettingsView = lazy(() =>
  import('./features/SettingsView.tsx').then((m) => ({ default: m.SettingsView })),
);
const VoiceModeModal = lazy(() =>
  import('./features/VoiceModeModal.tsx').then((m) => ({ default: m.VoiceModeModal })),
);

const STORAGE_THEME = 'acorn.theme';
const STORAGE_MODE = 'acorn.colorMode';
const STORAGE_TOKEN = 'acorn.deviceToken';
const STORAGE_SERVER = 'acorn.serverUrl';
const STORAGE_DEMO = 'acorn.demoMode';

function readTheme(): ThemeName {
  const v = localStorage.getItem(STORAGE_THEME);
  return v === 'quiet' || v === 'glass' || v === 'acorn' ? v : 'acorn';
}

function readMode(): ColorMode {
  const v = localStorage.getItem(STORAGE_MODE);
  if (v === 'dark' || v === 'light') return v;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function mapTabToSection(tab: SettingsTabKey): { section: NavSection; settings?: SettingsSectionKey } {
  switch (tab) {
    case 'brains':
      return { section: 'settings', settings: 'brains' };
    case 'doctor':
      return { section: 'settings', settings: 'server' };
    case 'memory':
      return { section: 'memory' };
    case 'routines':
      return { section: 'routines' };
    case 'skills':
      return { section: 'skills' };
    case 'usage':
      return { section: 'usage' };
    case 'safety':
    default:
      return { section: 'settings', settings: 'safety' };
  }
}

export function App() {
  const [theme, setTheme] = useState<ThemeName>(readTheme);
  const [mode, setMode] = useState<ColorMode>(readMode);
  const [serverUrl, setServerUrl] = useState<string>(() => localStorage.getItem(STORAGE_SERVER) ?? '');
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(STORAGE_TOKEN));
  const [demoMode, setDemoMode] = useState<boolean>(() => localStorage.getItem(STORAGE_DEMO) === 'true');
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>('chats');
  const [settingsSection, setSettingsSection] = useState<SettingsSectionKey>('brains');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [wsState, setWsState] = useState<WsConnectionState>('disconnected');

  // Modals
  const [botModalOpen, setBotModalOpen] = useState(false);
  const [editingBot, setEditingBot] = useState<Bot | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [brainPickerOpen, setBrainPickerOpen] = useState(false);
  const [sideChatOpen, setSideChatOpen] = useState(false);
  const [chatList, setChatList] = useState<ChatList | undefined>(undefined);

  const [bots, setBots] = useState<Bot[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_BOTS : []));
  const [groups, setGroups] = useState<Group[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_GROUPS : []));
  const [chats, setChats] = useState<ChatSummary[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_CHATS : []));
  const [selectedChatId, setSelectedChatId] = useState<string>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? 'thread-pip' : ''));
  const [itemsByThread, setItemsByThread] = useState<Record<string, Item[]>>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_ITEMS : {}));
  const [queueByThread, setQueueByThread] = useState<Record<string, QueuedMessage[]>>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_QUEUE : {}));
  const [streamingThreadId, setStreamingThreadId] = useState<string | null>(null);

  const [brains, setBrains] = useState<Brain[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_BRAINS : []));
  const [memories, setMemories] = useState<MemoryItem[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_MEMORIES : []));
  const [routines, setRoutines] = useState<Routine[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_ROUTINES : []));
  const [skills, setSkills] = useState<Skill[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_SKILLS : []));
  const [filesByBot, setFilesByBot] = useState<Record<string, FileEntry[]>>({});
  const [pages, setPages] = useState<Page[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_PAGES : []));
  const [meetings, setMeetings] = useState<Meeting[]>(() => (localStorage.getItem(STORAGE_DEMO) === 'true' ? DEMO_MEETINGS : []));
  const [agentStatus, setAgentStatus] = useState<AgentStatus>(DEMO_AGENT_STATUS);
  const [audioDevices, setAudioDevices] = useState<AudioDevice[]>(DEMO_AUDIO_DEVICES);
  const [disabledFeatures, setDisabledFeatures] = useState<string[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);

  const clientRef = useRef<AcornClient>(
    new AcornClient({
      baseUrl: serverUrl,
      token,
      onUnauthorized: () => {
        localStorage.removeItem(STORAGE_TOKEN);
        setToken(null);
      },
    }),
  );

  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.setAttribute('data-mode', mode);
    html.classList.toggle('sl-theme-dark', mode === 'dark');
    html.classList.toggle('sl-theme-light', mode === 'light');
    localStorage.setItem(STORAGE_THEME, theme);
    localStorage.setItem(STORAGE_MODE, mode);
  }, [theme, mode]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const refreshInboxCounts = useCallback(async (client: AcornClient) => {
    const [notifs, aprs] = await Promise.allSettled([
      client.getNotifications(),
      client.getPendingApprovals(),
    ]);
    if (notifs.status === 'fulfilled') {
      setUnreadNotifications(notifs.value.filter((n) => !n.read).length);
    }
    if (aprs.status === 'fulfilled') {
      setPendingApprovalsCount(aprs.value.length);
    }
  }, []);

  const refreshFeatures = useCallback(async (client: AcornClient) => {
    try {
      const f = await client.getFeatures();
      setDisabledFeatures(f.off ?? []);
    } catch {
      // Older server without /api/features
    }
  }, []);

  const refreshBotsAndChats = useCallback(async (client: AcornClient) => {
    const [b, gr, cl] = await Promise.allSettled([
      client.getBots(),
      client.getGroups(),
      client.getChatList(),
    ]);
    const liveBots = b.status === 'fulfilled' ? b.value : [];
    const liveGroups = gr.status === 'fulfilled' ? gr.value : [];
    const liveChatList = cl.status === 'fulfilled' ? cl.value : undefined;
    if (cl.status === 'fulfilled') setChatList(cl.value);
    if (b.status === 'fulfilled') setBots(liveBots);
    if (gr.status === 'fulfilled') setGroups(liveGroups);
    if (b.status === 'fulfilled' || gr.status === 'fulfilled') {
      const summaries = buildChatSummaries(liveBots, liveGroups, liveChatList);
      setChats(summaries);
      if (summaries[0]) {
        setSelectedChatId((curr) => (summaries.some((s) => s.id === curr) ? curr : summaries[0].id));
      }
    }
  }, []);

  const refreshBrains = useCallback(async (client: AcornClient) => {
    try {
      setBrains(await client.getBrains());
    } catch {
      // keep previous list on transient failure
    }
  }, []);

  const refreshMemories = useCallback(async (client: AcornClient) => {
    try {
      setMemories(await client.getMemories());
    } catch {
      // keep previous list
    }
  }, []);

  const refreshRoutines = useCallback(async (client: AcornClient) => {
    try {
      setRoutines(await client.getRoutines());
    } catch {
      // keep previous list
    }
  }, []);

  const refreshSkills = useCallback(async (client: AcornClient) => {
    try {
      setSkills(await client.getSkills());
    } catch {
      // keep previous list
    }
  }, []);

  const refreshPages = useCallback(async (client: AcornClient) => {
    try {
      setPages(await client.getPages());
    } catch {
      // keep previous list
    }
  }, []);

  const refreshMeetings = useCallback(async (client: AcornClient) => {
    try {
      setMeetings(await client.getMeetings());
    } catch {
      // keep previous list
    }
  }, []);

  const hydrateLiveServer = useCallback(async (client: AcornClient) => {
    const [, br, mem, rt, sk, pg, mt, ag, ad] = await Promise.allSettled([
      refreshBotsAndChats(client),
      client.getBrains(),
      client.getMemories(),
      client.getRoutines(),
      client.getSkills(),
      client.getPages(),
      client.getMeetings(),
      client.getAgentStatus(),
      client.getAudioDevices(),
      refreshInboxCounts(client),
      refreshFeatures(client),
    ]);

    if (br.status === 'fulfilled') setBrains(br.value);
    if (mem.status === 'fulfilled') setMemories(mem.value);
    if (rt.status === 'fulfilled') setRoutines(rt.value);
    if (sk.status === 'fulfilled') setSkills(sk.value);
    if (pg.status === 'fulfilled') setPages(pg.value);
    if (mt.status === 'fulfilled') setMeetings(mt.value);
    if (ag.status === 'fulfilled') setAgentStatus(ag.value);
    if (ad.status === 'fulfilled') setAudioDevices(ad.value);
  }, [refreshBotsAndChats, refreshInboxCounts, refreshFeatures]);

  const handleWsEvent = useCallback((ev: WsEvent) => {
    switch (ev.type) {
      case 'item.delta':
        setItemsByThread((prev) => {
          const list = prev[ev.threadId] ?? [];
          const updated = list.map((it) => {
            if (it.id !== ev.itemId) return it;
            if (ev.field === 'thinking') {
              return { ...it, thinking: (it.thinking ?? '') + ev.delta };
            }
            return { ...it, text: it.text + ev.delta, status: 'streaming' as const };
          });
          return { ...prev, [ev.threadId]: updated };
        });
        break;
      case 'item.upsert':
        setItemsByThread((prev) => {
          const list = prev[ev.item.threadId] ?? [];
          return { ...prev, [ev.item.threadId]: reconcileThreadItem(list, ev.item) };
        });
        if (ev.item.status !== 'streaming') {
          setStreamingThreadId((curr) => (curr === ev.item.threadId ? null : curr));
        }
        break;
      case 'approval.upsert':
        void refreshInboxCounts(clientRef.current);
        break;
      case 'bot.state':
        setBots((prev) => prev.map((b) => (b.id === ev.botId ? { ...b, state: ev.state } : b)));
        setChats((prev) =>
          prev.map((c) =>
            c.targetId === ev.botId
              ? { ...c, activeState: ev.state, awaitingApproval: ev.state === 'waiting_approval' }
              : c,
          ),
        );
        break;
      case 'bot.updated':
        setBots((prev) => {
          const exists = prev.some((b) => b.id === ev.bot.id);
          return exists ? prev.map((b) => (b.id === ev.bot.id ? ev.bot : b)) : [...prev, ev.bot];
        });
        break;
      case 'routine.updated':
        setRoutines((prev) => {
          const exists = prev.some((r) => r.id === ev.routine.id);
          return exists ? prev.map((r) => (r.id === ev.routine.id ? ev.routine : r)) : [ev.routine, ...prev];
        });
        break;
      case 'routine.deleted':
        setRoutines((prev) => prev.filter((r) => r.id !== ev.id));
        break;
      case 'notification':
      case 'notification.updated':
      case 'notification.deleted':
        void refreshInboxCounts(clientRef.current);
        break;
      case 'page.updated':
        setPages((prev) => {
          const exists = prev.some((p) => p.id === ev.page.id);
          return exists ? prev.map((p) => (p.id === ev.page.id ? ev.page : p)) : [ev.page, ...prev];
        });
        break;
      case 'page.deleted':
        setPages((prev) => prev.filter((p) => p.id !== ev.id));
        break;
      case 'meeting.updated':
        setMeetings((prev) => {
          const exists = prev.some((m) => m.id === ev.meeting.id);
          return exists ? prev.map((m) => (m.id === ev.meeting.id ? ev.meeting : m)) : [ev.meeting, ...prev];
        });
        break;
      case 'features.updated':
        setDisabledFeatures(ev.off ?? []);
        break;
      case 'chat_list.updated':
        void refreshBotsAndChats(clientRef.current);
        break;
      default:
        break;
    }
  }, [refreshInboxCounts, refreshBotsAndChats]);

  useEffect(() => {
    if (!token || demoMode) {
      setWsState('disconnected');
      return;
    }
    const client = clientRef.current;
    client.setBaseUrl(serverUrl);
    client.setToken(token);
    void hydrateLiveServer(client);

    const ws = new AcornWebSocket({
      baseUrl: serverUrl,
      token,
      onEvent: handleWsEvent,
      onResync: () => {
        void hydrateLiveServer(client);
      },
      onStateChange: setWsState,
    });
    ws.connect();
    return () => ws.disconnect();
  }, [token, serverUrl, demoMode, hydrateLiveServer, handleWsEvent]);

  useEffect(() => {
    if (agentStatus.cooldownRemainingMs <= 0) return;
    const t = window.setInterval(() => {
      setAgentStatus((prev) => ({
        ...prev,
        cooldownRemainingMs: Math.max(0, prev.cooldownRemainingMs - 1000),
      }));
    }, 1000);
    return () => window.clearInterval(t);
  }, [agentStatus.cooldownRemainingMs > 0]);

  const handlePair = async (url: string, code: string, deviceName: string) => {
    setPairBusy(true);
    setPairError(null);
    try {
      const client = clientRef.current;
      client.setBaseUrl(url);
      const res = await client.pair(code, deviceName);
      if (res.device?.id && res.token) {
        try {
          await client.proveServer(res.device.id, res.token);
        } catch {
          // Older servers may omit /api/prove; proceed if pairing succeeded.
        }
      }
      localStorage.setItem(STORAGE_SERVER, url);
      localStorage.setItem(STORAGE_TOKEN, res.token);
      localStorage.setItem(STORAGE_DEMO, 'false');
      setServerUrl(url);
      setToken(res.token);
      setDemoMode(false);
    } catch (err) {
      setPairError(err instanceof Error ? err.message : 'Pairing failed.');
    } finally {
      setPairBusy(false);
    }
  };

  const handleEnterDemo = () => {
    localStorage.setItem(STORAGE_DEMO, 'true');
    setDemoMode(true);
    setSection('chats');
    setBots(DEMO_BOTS);
    setGroups(DEMO_GROUPS);
    setChats(DEMO_CHATS);
    setSelectedChatId('thread-pip');
    setItemsByThread(DEMO_ITEMS);
    setQueueByThread(DEMO_QUEUE);
    setBrains(DEMO_BRAINS);
    setMemories(DEMO_MEMORIES);
    setRoutines(DEMO_ROUTINES);
    setSkills(DEMO_SKILLS);
    setPages(DEMO_PAGES);
    setMeetings(DEMO_MEETINGS);
    setAgentStatus(DEMO_AGENT_STATUS);
    setAudioDevices(DEMO_AUDIO_DEVICES);
    setDisabledFeatures([]);
    setUnreadNotifications(1);
    setPendingApprovalsCount(1);
  };

  const handleSignOut = () => {
    localStorage.removeItem(STORAGE_TOKEN);
    localStorage.removeItem(STORAGE_DEMO);
    clientRef.current.setToken(null);
    setToken(null);
    setDemoMode(false);
    setSection('chats');
  };

  const selectedChat = useMemo(
    () => chats.find((c) => c.id === selectedChatId) ?? null,
    [chats, selectedChatId],
  );
  const selectedBot = useMemo(() => {
    if (!selectedChat) return bots[0] ?? null;
    if (selectedChat.kind === 'bot') {
      return bots.find((b) => b.id === selectedChat.targetId) ?? null;
    }
    return bots[0] ?? null;
  }, [bots, selectedChat]);

  const inboxCount = useMemo(() => {
    if (demoMode) {
      return chats.reduce((acc, c) => acc + (c.unreadCount ?? 0) + (c.awaitingApproval ? 1 : 0), 0);
    }
    return unreadNotifications + pendingApprovalsCount;
  }, [demoMode, chats, unreadNotifications, pendingApprovalsCount]);

  const handleOpenSettingsTab = (tab: SettingsTabKey) => {
    const target = mapTabToSection(tab);
    if (target.settings) setSettingsSection(target.settings);
    setSection(target.section);
  };

  const handleSelectChat = useCallback((id: string) => {
    setSelectedChatId(id);
    setSection('chats');
    if (!demoMode) {
      void clientRef.current
        .getThreadItems(id)
        .then((items) => setItemsByThread((prev) => ({ ...prev, [id]: items })))
        .catch(() => undefined);
      const targetBot = chats.find((c) => c.id === id)?.targetId;
      if (targetBot) {
        void clientRef.current
          .getBotFiles(targetBot)
          .then((list) => setFilesByBot((prev) => ({ ...prev, [targetBot]: list })))
          .catch(() => undefined);
      }
    }
  }, [demoMode, chats]);

  const handleSendMessage = async (
    text: string,
    files: File[],
    replyTo?: { itemId: string; quote?: string },
  ) => {
    if (!selectedChat) return;
    const threadId = selectedChat.id;
    const clientId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const userItem: Item = {
      id: `optimistic-${clientId}`,
      clientId,
      threadId,
      role: 'user',
      text: files.length > 0 ? `${text}\n\n_(Attached: ${files.map((f) => f.name).join(', ')})_` : text,
      replyTo: replyTo ? { itemId: replyTo.itemId, excerpt: replyTo.quote } : undefined,
      createdAt: new Date().toISOString(),
      status: 'completed',
    };

    setItemsByThread((prev) => ({
      ...prev,
      [threadId]: [...(prev[threadId] ?? []), userItem],
    }));

    if (demoMode) {
      const replyId = `asst-${Date.now()}`;
      const replyText = `Received your message in **Demo Mode**:\n\n> ${text || '(attachment only)'}\n\n\`\`\`ts\n// Pure TS core runs in both browser & Node 24\nconsole.log("Tangram avatar ready!");\n\`\`\``;
      setStreamingThreadId(threadId);
      setItemsByThread((prev) => ({
        ...prev,
        [threadId]: [
          ...(prev[threadId] ?? []),
          {
            id: replyId,
            threadId,
            role: 'assistant',
            botId: selectedBot?.id,
            text: '',
            createdAt: new Date().toISOString(),
            status: 'streaming',
          },
        ],
      }));
      let idx = 0;
      const timer = window.setInterval(() => {
        idx += 10;
        const slice = replyText.slice(0, idx);
        const done = idx >= replyText.length;
        setItemsByThread((prev) => ({
          ...prev,
          [threadId]: (prev[threadId] ?? []).map((it) =>
            it.id === replyId
              ? { ...it, text: slice, status: done ? 'completed' : 'streaming' }
              : it,
          ),
        }));
        if (done) {
          window.clearInterval(timer);
          setStreamingThreadId(null);
        }
      }, 28);
      return;
    }

    try {
      setStreamingThreadId(threadId);
      const uploaded: { id: string }[] = [];
      for (const f of files) {
        const att = await clientRef.current.uploadFile(f);
        uploaded.push({ id: att.id });
      }
      const created = await clientRef.current.sendMessage(threadId, text, {
        attachments: uploaded,
        replyTo,
        clientId,
      });
      setItemsByThread((prev) => {
        const list = prev[threadId] ?? [];
        return {
          ...prev,
          [threadId]: reconcileThreadItem(list, { ...created, clientId: created.clientId ?? clientId }),
        };
      });
    } catch {
      setStreamingThreadId(null);
    }
  };

  if (!token && !demoMode) {
    return (
      <PairingView
        initialServerUrl={serverUrl}
        busy={pairBusy}
        error={pairError}
        onPair={handlePair}
        onEnterDemo={handleEnterDemo}
      />
    );
  }

  return (
    <>
      <AppShell
        section={section}
        chats={chats}
        bots={bots}
        selectedChatId={selectedChatId}
        theme={theme}
        mode={mode}
        demoMode={demoMode}
        wsState={wsState}
        inboxCount={inboxCount}
        disabledFeatures={disabledFeatures}
        chatList={chatList}
        client={clientRef.current}
        onChatListChanged={() => {
          if (!demoMode) void refreshBotsAndChats(clientRef.current);
        }}
        onMarkUnread={(tid) => {
          if (!demoMode) {
            void clientRef.current
              .markUnread(tid)
              .then(() => refreshBotsAndChats(clientRef.current))
              .catch(() => undefined);
          }
        }}
        onSelectSection={setSection}
        onSelectSettingsTab={handleOpenSettingsTab}
        onSelectChat={handleSelectChat}
        onSetTheme={setTheme}
        onToggleMode={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))}
        onOpenPalette={() => setPaletteOpen(true)}
        onNewBot={() => {
          setEditingBot(null);
          setBotModalOpen(true);
        }}
        onNewGroup={() => {
          setEditingGroup(null);
          setGroupModalOpen(true);
        }}
      >
        {section === 'chats' ? (
          <div className={`chat-workspace ${inspectorOpen && selectedBot ? 'with-inspector' : ''}`}>
            <ThreadView
              chat={selectedChat}
              bot={selectedBot}
              bots={bots}
              skills={skills}
              client={clientRef.current}
              demoMode={demoMode}
              items={itemsByThread[selectedChatId] ?? []}
              queue={queueByThread[selectedChatId] ?? []}
              isStreaming={streamingThreadId === selectedChatId}
              inspectorOpen={inspectorOpen}
              onToggleInspector={() => setInspectorOpen((o) => !o)}
              onSendMessage={handleSendMessage}
              onSuggestNext={async () => {
                if (!selectedChat) return null;
                if (demoMode) return 'Sounds great — go ahead and confirm it.';
                const res = await clientRef.current.suggestNext(selectedChat.id);
                return res.text || null;
              }}
              onReorderQueue={(itemIds) => {
                if (!selectedChat) return;
                if (!demoMode) {
                  void clientRef.current.reorderQueue(selectedChat.id, itemIds).catch(() => undefined);
                }
                setQueueByThread((prev) => {
                  const list = prev[selectedChat.id] ?? [];
                  const byId = new Map(list.map((m) => [m.id, m]));
                  const reordered = itemIds.map((id) => byId.get(id)).filter((m): m is QueuedMessage => Boolean(m));
                  return { ...prev, [selectedChat.id]: reordered.length === list.length ? reordered : list };
                });
              }}
              onActRoutineSuggestion={(itemId, action) => {
                if (!demoMode) {
                  void clientRef.current
                    .actRoutineSuggestion(itemId, action)
                    .then(() => {
                      if (action === 'add') void refreshRoutines(clientRef.current);
                    })
                    .catch(() => undefined);
                }
              }}
              onDismissSignIn={(itemId) => {
                if (!demoMode) {
                  void clientRef.current.dismissSignInItem(itemId).catch(() => undefined);
                }
              }}
              onCancelTurn={() => {
                if (!demoMode && selectedChat) {
                  void clientRef.current.cancelTurn(selectedChat.id);
                }
                setStreamingThreadId(null);
              }}
              onQueueOp={(op, messageId) => {
                if (!selectedChat || !messageId) return;
                if (!demoMode) {
                  void clientRef.current.queueOps(selectedChat.id, op, messageId);
                }
                setQueueByThread((prev) => {
                  const list = prev[selectedChat.id] ?? [];
                  const target = list.find((m) => m.id === messageId);
                  const rest = list.filter((m) => m.id !== messageId);
                  if ((op === 'steer' || op === 'send_now') && target) {
                    void handleSendMessage(target.text, []);
                  }
                  return { ...prev, [selectedChat.id]: rest };
                });
              }}
              onDecideApproval={(approvalId, decision: ApprovalDecision) => {
                if (!demoMode) {
                  void clientRef.current
                    .decideApproval(approvalId, decision)
                    .then(() => refreshInboxCounts(clientRef.current))
                    .catch(() => undefined);
                }
                const approved = decision === 'allow_once' || decision === 'allow_always';
                setItemsByThread((prev) => {
                  const updated: Record<string, Item[]> = {};
                  for (const [tid, list] of Object.entries(prev)) {
                    updated[tid] = list.map((it) =>
                      it.approval?.id === approvalId
                        ? {
                            ...it,
                            approval: {
                              ...it.approval,
                              status: approved ? 'allowed' : 'denied',
                            },
                          }
                        : it,
                    );
                  }
                  return updated;
                });
              }}
              onSubmitSecret={(approvalId, value) => {
                if (!demoMode) {
                  void clientRef.current
                    .submitApprovalSecret(approvalId, value)
                    .then(() => refreshInboxCounts(clientRef.current))
                    .catch(() => undefined);
                }
                setItemsByThread((prev) => {
                  const updated: Record<string, Item[]> = {};
                  for (const [tid, list] of Object.entries(prev)) {
                    updated[tid] = list.map((it) =>
                      it.approval?.id === approvalId
                        ? { ...it, approval: { ...it.approval, status: 'submitted' } }
                        : it,
                    );
                  }
                  return updated;
                });
              }}
              onTranscribeAudio={async (blob) => {
                if (demoMode) return 'Transcribed voice note (Demo Mode).';
                const res = await clientRef.current.transcribeAudio(blob);
                return res.text;
              }}
              onOpenVoice={() => setVoiceOpen(true)}
              onOpenBrains={() => {
                if (selectedBot) {
                  setBrainPickerOpen(true);
                } else {
                  setSettingsSection('brains');
                  setSection('settings');
                }
              }}
              onReactItem={(itemId, emoji) => {
                if (!demoMode) {
                  void clientRef.current
                    .reactItem(itemId, emoji)
                    .then((updated) => {
                      setItemsByThread((prev) => ({
                        ...prev,
                        [updated.threadId]: (prev[updated.threadId] ?? []).map((it) =>
                          it.id === updated.id ? updated : it,
                        ),
                      }));
                    })
                    .catch(() => undefined);
                }
              }}
              onStopItem={(itemId) => {
                if (!demoMode) void clientRef.current.stopItem(itemId).catch(() => undefined);
              }}
              onRetryItem={(itemId) => {
                if (!demoMode) {
                  void clientRef.current
                    .retryErrorItem(itemId)
                    .then((updated) => {
                      setItemsByThread((prev) => ({
                        ...prev,
                        [updated.threadId]: (prev[updated.threadId] ?? []).map((it) =>
                          it.id === updated.id ? updated : it,
                        ),
                      }));
                    })
                    .catch(() => undefined);
                }
              }}
              onExportThread={() => {
                if (!selectedChat) return;
                if (demoMode) {
                  const content = (itemsByThread[selectedChat.id] ?? [])
                    .map((it) => `[${it.role}] ${it.text}`)
                    .join('\n\n');
                  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${selectedChat.title.toLowerCase().replace(/\s+/g, '-')}.txt`;
                  a.click();
                  URL.revokeObjectURL(url);
                  return;
                }
                window.open(clientRef.current.exportThreadUrl(selectedChat.id), '_blank', 'noopener');
              }}
            />
            {inspectorOpen && selectedBot ? (
              <BotInspector
                bot={selectedBot}
                brains={brains}
                memories={memories}
                routines={routines}
                files={filesByBot[selectedBot.id] ?? []}
                isStreaming={streamingThreadId === selectedChatId}
                onOpenSettingsTab={handleOpenSettingsTab}
                onEditBot={() => {
                  setEditingBot(selectedBot);
                  setBotModalOpen(true);
                }}
                onOpenBrainPicker={() => setBrainPickerOpen(true)}
                onOpenSection={(target) => setSection(target)}
                onCompactSession={() => {
                  if (!demoMode) void clientRef.current.compactSession(selectedBot.id);
                }}
                onFreshSession={() => {
                  if (!demoMode) void clientRef.current.freshSession(selectedBot.id);
                }}
                onUndoFresh={() => {
                  if (!demoMode) void clientRef.current.undoFreshSession(selectedBot.id);
                }}
                onAskSide={() => setSideChatOpen(true)}
              />
            ) : null}
          </div>
        ) : null}

        <Suspense fallback={<div className="empty-thread">Loading view…</div>}>
          {section === 'inbox' ? (
            <InboxView
              client={clientRef.current}
              bots={bots}
              demoMode={demoMode}
              onOpenThread={handleSelectChat}
              onInboxChanged={() => {
                if (!demoMode) void refreshInboxCounts(clientRef.current);
              }}
            />
          ) : null}

          {section === 'tasks' ? (
            <TasksView
              client={clientRef.current}
              bots={bots}
              demoMode={demoMode}
              onOpenThread={handleSelectChat}
            />
          ) : null}

          {section === 'files' ? (
            <FilesView client={clientRef.current} bots={bots} demoMode={demoMode} />
          ) : null}

          {section === 'routines' ? (
            <RoutinesView
              client={clientRef.current}
              bots={bots}
              routines={routines}
              demoMode={demoMode}
              onRoutinesChanged={() => {
                if (!demoMode) void refreshRoutines(clientRef.current);
              }}
            />
          ) : null}

          {section === 'skills' ? (
            <SkillsView
              client={clientRef.current}
              skills={skills}
              demoMode={demoMode}
              onSkillsChanged={() => {
                if (!demoMode) void refreshSkills(clientRef.current);
              }}
            />
          ) : null}

          {section === 'memory' ? (
            <MemoryView
              client={clientRef.current}
              bots={bots}
              memories={memories}
              demoMode={demoMode}
              onMemoriesChanged={() => {
                if (!demoMode) void refreshMemories(clientRef.current);
              }}
            />
          ) : null}

          {section === 'usage' ? (
            <UsageView client={clientRef.current} bots={bots} demoMode={demoMode} />
          ) : null}

          {section === 'meetings' ? (
            <MeetingsView
              meetings={meetings}
              bots={bots}
              demoMode={demoMode}
              client={clientRef.current}
              onMeetingCreated={(mtg) => setMeetings((prev) => [mtg, ...prev])}
              onMeetingsChanged={() => {
                if (!demoMode) void refreshMeetings(clientRef.current);
              }}
              onToggleAction={(meetingId, actionId) => {
                setMeetings((prev) =>
                  prev.map((m) =>
                    m.id === meetingId
                      ? {
                          ...m,
                          actions: m.actions.map((a) =>
                            a.id === actionId ? { ...a, done: !a.done } : a,
                          ),
                        }
                      : m,
                  ),
                );
              }}
            />
          ) : null}

          {section === 'pages' ? (
            <PagesView
              client={clientRef.current}
              pages={pages}
              bots={bots}
              demoMode={demoMode}
              onPagesChanged={() => {
                if (!demoMode) void refreshPages(clientRef.current);
              }}
            />
          ) : null}

          {section === 'settings' ? (
            <SettingsView
              client={clientRef.current}
              bots={bots}
              agentStatus={agentStatus}
              audioDevices={audioDevices}
              demoMode={demoMode}
              initialSection={settingsSection}
              onBrainsChanged={() => {
                if (!demoMode) void refreshBrains(clientRef.current);
              }}
              onFeaturesChanged={() => {
                if (!demoMode) void refreshFeatures(clientRef.current);
              }}
              onToggleAgentEnabled={(enabled) => {
                setAgentStatus((prev) => ({ ...prev, isEnabled: enabled }));
                if (!demoMode) {
                  void clientRef.current
                    .setAgentSafety({ enabled })
                    .then(setAgentStatus)
                    .catch(() => undefined);
                }
              }}
              onToggleAllowedAction={(action) => {
                setAgentStatus((prev) => {
                  const exists = prev.allowedActions.includes(action);
                  const next = exists
                    ? prev.allowedActions.filter((a) => a !== action)
                    : [...prev.allowedActions, action];
                  if (!demoMode) {
                    void clientRef.current
                      .setAgentSafety({ allowedActions: next })
                      .then(setAgentStatus)
                      .catch(() => undefined);
                  }
                  return { ...prev, allowedActions: next };
                });
              }}
              onStopAgent={() => {
                if (!demoMode) {
                  void clientRef.current.stopAgent().then(setAgentStatus).catch(() => undefined);
                } else {
                  setAgentStatus((prev) => ({
                    ...prev,
                    cooldownRemainingMs: 30_000,
                    recentLog: [
                      {
                        id: `log-${Date.now()}`,
                        timestamp: new Date().toISOString(),
                        action: 'stop_all',
                        summary: 'Emergency stop triggered — 30 s cooldown active',
                        outcome: 'blocked',
                      },
                      ...prev.recentLog.slice(0, 299),
                    ],
                  }));
                }
              }}
              onResumeAgent={() => {
                if (!demoMode) {
                  void clientRef.current.resumeAgent().then(setAgentStatus).catch(() => undefined);
                } else {
                  setAgentStatus((prev) => ({ ...prev, cooldownRemainingMs: 0 }));
                }
              }}
              onSignOut={handleSignOut}
            />
          ) : null}
        </Suspense>
      </AppShell>

      <CommandPalette
        open={paletteOpen}
        chats={chats}
        bots={bots}
        client={clientRef.current}
        demoMode={demoMode}
        onClose={() => setPaletteOpen(false)}
        onSelectChat={handleSelectChat}
        onSelectSection={setSection}
        onSetTheme={setTheme}
        onToggleMode={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))}
        onOpenVoice={() => setVoiceOpen(true)}
        onNewBot={() => {
          setEditingBot(null);
          setBotModalOpen(true);
        }}
        onOpenBrains={() => {
          setSettingsSection('brains');
          setSection('settings');
        }}
      />

      <BotFormModal
        open={botModalOpen}
        bot={editingBot}
        client={clientRef.current}
        demoMode={demoMode}
        onClose={() => setBotModalOpen(false)}
        onSaved={(saved) => {
          setBots((prev) => {
            const exists = prev.some((b) => b.id === saved.id);
            const next = exists ? prev.map((b) => (b.id === saved.id ? saved : b)) : [...prev, saved];
            setChats(buildChatSummaries(next, groups));
            return next;
          });
          if (!demoMode) void refreshBotsAndChats(clientRef.current);
          setBotModalOpen(false);
        }}
        onDeleted={(botId) => {
          setBots((prev) => {
            const next = prev.filter((b) => b.id !== botId);
            setChats(buildChatSummaries(next, groups));
            return next;
          });
          if (!demoMode) void refreshBotsAndChats(clientRef.current);
          setBotModalOpen(false);
        }}
      />

      <GroupFormModal
        open={groupModalOpen}
        group={editingGroup}
        bots={bots}
        client={clientRef.current}
        demoMode={demoMode}
        onClose={() => setGroupModalOpen(false)}
        onSaved={(saved) => {
          setGroups((prev) => {
            const exists = prev.some((g) => g.id === saved.id);
            const next = exists ? prev.map((g) => (g.id === saved.id ? saved : g)) : [...prev, saved];
            setChats(buildChatSummaries(bots, next));
            return next;
          });
          if (!demoMode) void refreshBotsAndChats(clientRef.current);
          setGroupModalOpen(false);
        }}
        onDeleted={(groupId) => {
          setGroups((prev) => {
            const next = prev.filter((g) => g.id !== groupId);
            setChats(buildChatSummaries(bots, next));
            return next;
          });
          if (!demoMode) void refreshBotsAndChats(clientRef.current);
          setGroupModalOpen(false);
        }}
      />

      <BrainPickerModal
        open={brainPickerOpen}
        bot={selectedBot}
        client={clientRef.current}
        demoMode={demoMode}
        onClose={() => setBrainPickerOpen(false)}
        onSwitched={(updated) => {
          setBots((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
          if (!demoMode) void refreshBotsAndChats(clientRef.current);
          setBrainPickerOpen(false);
        }}
        onOpenSetup={() => {
          setBrainPickerOpen(false);
          setSettingsSection('brains');
          setSection('settings');
        }}
      />

      <SideChatDrawer
        open={sideChatOpen}
        bot={selectedBot}
        client={clientRef.current}
        demoMode={demoMode}
        onClose={() => setSideChatOpen(false)}
        onMoved={() => {
          setSideChatOpen(false);
          if (!demoMode && selectedChatId) {
            void clientRef.current
              .getThreadItems(selectedChatId)
              .then((items) => setItemsByThread((prev) => ({ ...prev, [selectedChatId]: items })))
              .catch(() => undefined);
          }
        }}
      />

      {voiceOpen ? (
        <Suspense fallback={null}>
          <VoiceModeModal
            open={voiceOpen}
            bot={selectedBot}
            threadId={selectedChatId || null}
            demoMode={demoMode}
            onClose={() => setVoiceOpen(false)}
            onStartVoice={(tid) => clientRef.current.startVoice(tid)}
          />
        </Suspense>
      ) : null}
    </>
  );
}

export default App;
