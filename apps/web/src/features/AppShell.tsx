import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bot as BotIcon,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  EyeOff,
  FileText,
  Folder,
  FolderInput,
  Hand,
  Inbox,
  Layers,
  ListFilter,
  MailOpen,
  Moon,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, ChatList, ChatSummary, ColorMode, ThemeName } from '../api/types.ts';
import type { WsConnectionState } from '../api/ws.ts';
import { TangramAvatar } from '../components/TangramAvatar.tsx';
import type { NavSection } from './CommandPalette.tsx';

export type { NavSection };

export type SettingsTabKey = 'safety' | 'brains' | 'memory' | 'routines' | 'skills' | 'usage' | 'doctor';

export interface AppShellProps {
  section: NavSection;
  chats: ChatSummary[];
  bots: Bot[];
  selectedChatId: string;
  theme: ThemeName;
  mode: ColorMode;
  demoMode: boolean;
  wsState: WsConnectionState;
  inboxCount: number;
  disabledFeatures?: string[];
  chatList?: ChatList;
  onChatListChanged?: () => void;
  client?: AcornClient;
  onMarkUnread?: (threadId: string) => void;
  onSelectSection: (section: NavSection) => void;
  onSelectSettingsTab?: (tab: SettingsTabKey) => void;
  onSelectChat: (chatId: string) => void;
  onSetTheme: (theme: ThemeName) => void;
  onToggleMode: () => void;
  onOpenPalette: () => void;
  onNewBot?: () => void;
  onNewGroup?: () => void;
  children: React.ReactNode;
}

interface LibraryItem {
  id: NavSection;
  label: string;
  icon: React.ReactNode;
}

const LIBRARY_ITEMS: LibraryItem[] = [
  { id: 'routines', label: 'Routines', icon: <Clock size={14} className="lib-ico lib-blue" /> },
  { id: 'meetings', label: 'Meetings', icon: <Video size={14} className="lib-ico lib-purple" /> },
  { id: 'tasks', label: 'Tasks', icon: <Layers size={14} className="lib-ico lib-amber" /> },
  { id: 'files', label: 'Files', icon: <Folder size={14} className="lib-ico lib-brown" /> },
  { id: 'pages', label: 'Pages', icon: <FileText size={14} className="lib-ico lib-slate" /> },
  { id: 'skills', label: 'Skills', icon: <Sparkles size={14} className="lib-ico lib-green" /> },
  { id: 'memory', label: 'Memory', icon: <Brain size={14} className="lib-ico lib-purple" /> },
  { id: 'usage', label: 'Usage', icon: <BarChart3 size={14} className="lib-ico lib-orange" /> },
];

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return 'Yesterday';
}

export function AppShell({
  section,
  chats,
  bots,
  selectedChatId,
  theme,
  mode,
  demoMode,
  wsState,
  inboxCount,
  disabledFeatures,
  chatList,
  onChatListChanged,
  client,
  onMarkUnread,
  onSelectSection,
  onSelectChat,
  onSetTheme,
  onToggleMode,
  onOpenPalette,
  onNewBot,
  onNewGroup,
  children,
}: AppShellProps) {
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [rendererMode, setRendererMode] = useState<'webgpu' | 'canvas2d'>('canvas2d');
  const [localChatList, setLocalChatList] = useState<ChatList | undefined>(chatList);
  const [openChatMenuId, setOpenChatMenuId] = useState<string | null>(null);
  const [hoveredChatId, setHoveredChatId] = useState<string | null>(null);
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [renamingSectionId, setRenamingSectionId] = useState<string | null>(null);
  const [renameSectionText, setRenameSectionText] = useState('');
  const [moveSubmenuOpen, setMoveSubmenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const chatMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalChatList(chatList);
  }, [chatList]);

  useEffect(() => {
    if (!createMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [createMenuOpen]);

  useEffect(() => {
    if (!openChatMenuId) {
      setMoveSubmenuOpen(false);
      return;
    }
    const handlePointerDown = (e: MouseEvent) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target as Node)) {
        setOpenChatMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenChatMenuId(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openChatMenuId]);

  const effectiveChatList = localChatList;
  const sections = effectiveChatList?.sections ?? [];
  const disabledSet = new Set((disabledFeatures ?? []).map((f) => f.toLowerCase()));
  const visibleLibraryItems = LIBRARY_ITEMS.filter((item) => !disabledSet.has(item.id));

  const applyChatListUpdate = (next: ChatList | undefined) => {
    if (next) setLocalChatList(next);
    onChatListChanged?.();
  };

  const getChatMeta = (chat: ChatSummary) => {
    const meta = effectiveChatList?.chats?.[chat.targetId];
    const pinned = effectiveChatList ? effectiveChatList.pins.includes(chat.targetId) : Boolean(chat.pinned);
    const muted = meta?.muted ?? Boolean(chat.muted);
    const hidden = Boolean(meta?.hidden);
    const sectionId = meta && 'sectionId' in meta ? meta.sectionId : chat.sectionId;
    return { pinned, muted, hidden, sectionId };
  };

  const visibleChats = chats.filter((c) => !getChatMeta(c).hidden);
  const sortChats = (list: ChatSummary[]) =>
    [...list].sort((a, b) => {
      const ap = getChatMeta(a).pinned;
      const bp = getChatMeta(b).pinned;
      if (ap && !bp) return -1;
      if (!ap && bp) return 1;
      return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
    });

  const sectionIds = new Set(sections.map((s) => s.id));
  const unsectionedChats = sortChats(
    visibleChats.filter((c) => {
      const sid = getChatMeta(c).sectionId;
      return !sid || !sectionIds.has(sid);
    }),
  );

  const handleToggleSectionFold = async (sectionId: string, currentFolded: boolean) => {
    if (client && !demoMode) {
      try {
        const next = await client.updateChatSection(sectionId, { folded: !currentFolded });
        applyChatListUpdate(next);
        return;
      } catch {
        // Ignore error and fall back gracefully
      }
    }
    if (effectiveChatList) {
      applyChatListUpdate({
        ...effectiveChatList,
        sections: effectiveChatList.sections.map((s) =>
          s.id === sectionId ? { ...s, folded: !currentFolded } : s,
        ),
      });
    }
  };

  const handleAddSection = async () => {
    const name = newSectionName.trim();
    if (!name) return;
    setNewSectionName('');
    setAddingSection(false);
    if (client && !demoMode) {
      try {
        const next = await client.addChatSection(name);
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local state update
      }
    }
    const base: ChatList = effectiveChatList ?? { pins: [], sections: [], chats: {} };
    applyChatListUpdate({
      ...base,
      sections: [...base.sections, { id: `sec-${Date.now()}`, name, folded: false }],
    });
  };

  const handleRenameSection = async (sectionId: string) => {
    const name = renameSectionText.trim();
    setRenamingSectionId(null);
    if (!name) return;
    if (client && !demoMode) {
      try {
        const next = await client.updateChatSection(sectionId, { name });
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local state update
      }
    }
    if (effectiveChatList) {
      applyChatListUpdate({
        ...effectiveChatList,
        sections: effectiveChatList.sections.map((s) => (s.id === sectionId ? { ...s, name } : s)),
      });
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (client && !demoMode) {
      try {
        const next = await client.deleteChatSection(sectionId);
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local state update
      }
    }
    if (effectiveChatList) {
      const nextChats = { ...effectiveChatList.chats };
      for (const [key, val] of Object.entries(nextChats)) {
        if (val.sectionId === sectionId) {
          nextChats[key] = { ...val, sectionId: undefined };
        }
      }
      applyChatListUpdate({
        ...effectiveChatList,
        sections: effectiveChatList.sections.filter((s) => s.id !== sectionId),
        chats: nextChats,
      });
    }
  };

  const handleTogglePin = async (chat: ChatSummary) => {
    const { pinned } = getChatMeta(chat);
    const nextPinned = !pinned;
    setOpenChatMenuId(null);
    if (client && !demoMode) {
      try {
        const next = effectiveChatList
          ? await client.putChatPins(
              nextPinned
                ? Array.from(new Set([...effectiveChatList.pins, chat.targetId]))
                : effectiveChatList.pins.filter((id) => id !== chat.targetId),
            )
          : await client.updateChatListChat(chat.targetId, { pinned: nextPinned });
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local update
      }
    }
    const base: ChatList = effectiveChatList ?? { pins: [], sections: [], chats: {} };
    applyChatListUpdate({
      ...base,
      pins: nextPinned
        ? Array.from(new Set([...base.pins, chat.targetId]))
        : base.pins.filter((id) => id !== chat.targetId),
    });
  };

  const handleToggleMute = async (chat: ChatSummary) => {
    const { muted } = getChatMeta(chat);
    const nextMuted = !muted;
    setOpenChatMenuId(null);
    if (client && !demoMode) {
      try {
        const next = await client.updateChatListChat(chat.targetId, { muted: nextMuted });
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local update
      }
    }
    const base: ChatList = effectiveChatList ?? { pins: [], sections: [], chats: {} };
    applyChatListUpdate({
      ...base,
      chats: { ...base.chats, [chat.targetId]: { ...base.chats[chat.targetId], muted: nextMuted } },
    });
  };

  const handleHideChat = async (chat: ChatSummary) => {
    setOpenChatMenuId(null);
    if (client && !demoMode) {
      try {
        const next = await client.updateChatListChat(chat.targetId, { hidden: true });
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local update
      }
    }
    const base: ChatList = effectiveChatList ?? { pins: [], sections: [], chats: {} };
    applyChatListUpdate({
      ...base,
      chats: { ...base.chats, [chat.targetId]: { ...base.chats[chat.targetId], hidden: true } },
    });
  };

  const handleMoveToSection = async (chat: ChatSummary, sectionId: string | null) => {
    setOpenChatMenuId(null);
    setMoveSubmenuOpen(false);
    if (client && !demoMode) {
      try {
        const next = await client.updateChatListChat(chat.targetId, { sectionId });
        applyChatListUpdate(next);
        return;
      } catch {
        // Fall back to local update
      }
    }
    const base: ChatList = effectiveChatList ?? { pins: [], sections: [], chats: {} };
    applyChatListUpdate({
      ...base,
      chats: {
        ...base.chats,
        [chat.targetId]: { ...base.chats[chat.targetId], sectionId: sectionId ?? undefined },
      },
    });
  };

  const handleMarkChatUnread = async (chat: ChatSummary) => {
    setOpenChatMenuId(null);
    if (onMarkUnread) {
      onMarkUnread(chat.id);
      return;
    }
    if (client && !demoMode) {
      try {
        await client.markUnread(chat.id);
        onChatListChanged?.();
      } catch {
        // Ignore
      }
    }
  };

  const firstChatId = unsectionedChats[0]?.id ?? visibleChats[0]?.id;

  const renderChatRow = (chat: ChatSummary) => {
    const bot = bots.find((b) => b.id === chat.targetId);
    const isSelected = section === 'chats' && selectedChatId === chat.id;
    const { pinned, muted, sectionId } = getChatMeta(chat);
    const menuOpen = openChatMenuId === chat.id;
    const isHovered = hoveredChatId === chat.id;

    return (
      <div
        key={chat.id}
        style={{ position: 'relative' }}
        onMouseEnter={() => setHoveredChatId(chat.id)}
        onMouseLeave={() => setHoveredChatId((curr) => (curr === chat.id ? null : curr))}
      >
        <button
          type="button"
          className={`chat-row ${isSelected ? 'active' : ''}`}
          style={{ width: '100%', paddingRight: isHovered || menuOpen ? 30 : undefined }}
          onClick={() => {
            onSelectSection('chats');
            onSelectChat(chat.id);
          }}
        >
          <TangramAvatar
            shape={chat.kind === 'group' ? 'crown' : bot?.shape ?? 'acorn'}
            colors={
              chat.kind === 'group'
                ? ['#C96D33', '#9CB86C', '#6A3F2B']
                : bot?.colors ?? ['#C96D33', '#E3A45B', '#6A3F2B']
            }
            seed={bot?.seed ?? 0}
            state={chat.activeState ?? bot?.state ?? 'idle'}
            size={34}
            onRendererMode={chat.id === firstChatId ? setRendererMode : undefined}
          />
          <div className="chat-row-meta">
            <div className="chat-row-title">
              <span
                className="chat-row-name"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {chat.title}
                </span>
                {pinned ? (
                  <Pin size={10} style={{ color: 'var(--accent)', flexShrink: 0 }} aria-label="Pinned" />
                ) : null}
                {muted ? (
                  <VolumeX size={10} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-label="Muted" />
                ) : null}
              </span>
              <span className="chat-row-time">{formatRelativeTime(chat.updatedAt)}</span>
            </div>
            <div className="chat-row-sub">
              <span className="chat-row-preview">{chat.preview ?? 'No messages yet'}</span>
              {chat.awaitingApproval ? (
                <span className="sidebar-badge-hand" title="Waiting for approval">
                  <Hand size={10} />
                </span>
              ) : chat.unreadCount ? (
                <span className="sidebar-badge-count">{chat.unreadCount}</span>
              ) : null}
            </div>
          </div>
        </button>

        <button
          type="button"
          className="icon-btn"
          aria-label={`Chat options for ${chat.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Chat options"
          onClick={(e) => {
            e.stopPropagation();
            setOpenChatMenuId((curr) => (curr === chat.id ? null : chat.id));
            setMoveSubmenuOpen(false);
          }}
          style={{
            position: 'absolute',
            right: 4,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 22,
            height: 22,
            padding: 0,
            opacity: isHovered || menuOpen ? 1 : 0,
            pointerEvents: isHovered || menuOpen ? 'auto' : 'none',
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
          }}
        >
          <MoreHorizontal size={13} />
        </button>

        {menuOpen ? (
          <div
            ref={chatMenuRef}
            role="menu"
            className="sidebar-create-menu"
            style={{
              position: 'absolute',
              top: 'calc(100% + 2px)',
              right: 4,
              minWidth: 168,
              padding: 4,
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-elevated)',
              boxShadow: 'var(--shadow)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              zIndex: 50,
            }}
          >
            <button
              type="button"
              role="menuitem"
              className="library-row"
              onClick={() => void handleTogglePin(chat)}
            >
              {pinned ? <PinOff size={13} /> : <Pin size={13} />}
              <span>{pinned ? 'Unpin' : 'Pin'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="library-row"
              onClick={() => void handleToggleMute(chat)}
            >
              {muted ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>{muted ? 'Unmute' : 'Mute'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="library-row"
              onClick={() => void handleMarkChatUnread(chat)}
            >
              <MailOpen size={13} />
              <span>Mark Unread</span>
            </button>
            {sections.length > 0 ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="library-row"
                  onClick={() => setMoveSubmenuOpen((o) => !o)}
                >
                  <FolderInput size={13} />
                  <span style={{ flex: 1, textAlign: 'left' }}>Move to section</span>
                  {moveSubmenuOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                {moveSubmenuOpen ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 1,
                      paddingLeft: 14,
                      borderLeft: '1px solid var(--border)',
                      marginLeft: 10,
                      marginBottom: 2,
                    }}
                  >
                    {sectionId ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="library-row"
                        style={{ fontSize: 12 }}
                        onClick={() => void handleMoveToSection(chat, null)}
                      >
                        <span>No section</span>
                      </button>
                    ) : null}
                    {sections.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        role="menuitem"
                        className={`library-row ${sectionId === sec.id ? 'active' : ''}`}
                        style={{ fontSize: 12 }}
                        onClick={() => void handleMoveToSection(chat, sec.id)}
                      >
                        <span>{sec.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
            <div style={{ height: 1, background: 'var(--border)', margin: '2px 4px' }} />
            <button
              type="button"
              role="menuitem"
              className="library-row"
              style={{ color: 'var(--danger)' }}
              onClick={() => void handleHideChat(chat)}
            >
              <EyeOff size={13} />
              <span>Hide</span>
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-top">
          <button
            type="button"
            className={`sidebar-inbox-row ${section === 'inbox' ? 'active' : ''}`}
            onClick={() => onSelectSection('inbox')}
          >
            <span className="sidebar-inbox-left">
              <Inbox size={16} className="sidebar-inbox-icon" />
              <span>Inbox</span>
            </span>
            {inboxCount > 0 ? <span className="sidebar-badge-amber">{inboxCount}</span> : null}
          </button>
        </div>

        <div className="sidebar-list">
          <div className="sidebar-section-header">
            <span>Bots</span>
            <div className="sidebar-section-actions" ref={createMenuRef} style={{ position: 'relative' }}>
              <ListFilter size={13} />
              <button
                type="button"
                className="icon-btn"
                aria-label="New bot or group"
                aria-haspopup="menu"
                aria-expanded={createMenuOpen}
                title="New bot or group"
                onClick={() => setCreateMenuOpen((open) => !open)}
                style={{ width: 20, height: 20, padding: 0 }}
              >
                <Plus size={14} />
              </button>
              {createMenuOpen ? (
                <div
                  role="menu"
                  className="sidebar-create-menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    right: 0,
                    minWidth: 148,
                    padding: 4,
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-elevated)',
                    boxShadow: 'var(--shadow)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    zIndex: 40,
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="library-row"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onNewBot?.();
                    }}
                  >
                    <BotIcon size={14} className="lib-ico lib-orange" />
                    <span>New Bot</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="library-row"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onNewGroup?.();
                    }}
                  >
                    <Users size={14} className="lib-ico lib-blue" />
                    <span>New Group</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {unsectionedChats.map((chat) => renderChatRow(chat))}

          {sections.map((sec) => {
            const secChats = sortChats(visibleChats.filter((c) => getChatMeta(c).sectionId === sec.id));
            const isRenaming = renamingSectionId === sec.id;
            return (
              <div key={sec.id} style={{ marginTop: 6 }}>
                <div
                  className="sidebar-section-header"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}
                >
                  {isRenaming ? (
                    <form
                      style={{ display: 'flex', alignItems: 'center', gap: 3, flex: 1, minWidth: 0 }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameSection(sec.id);
                      }}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameSectionText}
                        onChange={(e) => setRenameSectionText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setRenamingSectionId(null);
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 11.5,
                          padding: '1px 5px',
                          borderRadius: 5,
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--text)',
                        }}
                      />
                      <button
                        type="submit"
                        className="icon-btn"
                        aria-label="Save section name"
                        style={{ width: 18, height: 18, padding: 0 }}
                      >
                        <Check size={11} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Cancel rename"
                        onClick={() => setRenamingSectionId(null)}
                        style={{ width: 18, height: 18, padding: 0 }}
                      >
                        <X size={11} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleToggleSectionFold(sec.id, sec.folded)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          cursor: 'pointer',
                          color: 'inherit',
                          font: 'inherit',
                          textTransform: 'inherit',
                          letterSpacing: 'inherit',
                          minWidth: 0,
                          flex: 1,
                          textAlign: 'left',
                        }}
                        title={sec.folded ? `Expand ${sec.name}` : `Collapse ${sec.name}`}
                      >
                        {sec.folded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sec.name}
                        </span>
                        <span style={{ opacity: 0.6, fontWeight: 500, fontSize: 10.5 }}>
                          {secChats.length}
                        </span>
                      </button>
                      <div className="sidebar-section-actions" style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          title={`Rename ${sec.name}`}
                          aria-label={`Rename section ${sec.name}`}
                          onClick={() => {
                            setRenamingSectionId(sec.id);
                            setRenameSectionText(sec.name);
                          }}
                          style={{ width: 18, height: 18, padding: 0 }}
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title={`Delete ${sec.name}`}
                          aria-label={`Delete section ${sec.name}`}
                          onClick={() => void handleDeleteSection(sec.id)}
                          style={{ width: 18, height: 18, padding: 0 }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {!sec.folded ? (
                  secChats.length > 0 ? (
                    secChats.map((chat) => renderChatRow(chat))
                  ) : (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '3px 10px 6px' }}>
                      Empty section
                    </div>
                  )
                ) : null}
              </div>
            );
          })}

          {addingSection ? (
            <form
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px' }}
              onSubmit={(e) => {
                e.preventDefault();
                void handleAddSection();
              }}
            >
              <input
                type="text"
                autoFocus
                placeholder="Section name…"
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setAddingSection(false);
                    setNewSectionName('');
                  }
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 12,
                  padding: '3px 7px',
                  borderRadius: 6,
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-elevated)',
                  color: 'var(--text)',
                }}
              />
              <button
                type="submit"
                className="icon-btn"
                aria-label="Create section"
                disabled={!newSectionName.trim()}
                style={{ width: 22, height: 22, padding: 0 }}
              >
                <Check size={12} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Cancel new section"
                onClick={() => {
                  setAddingSection(false);
                  setNewSectionName('');
                }}
                style={{ width: 22, height: 22, padding: 0 }}
              >
                <X size={12} />
              </button>
            </form>
          ) : (
            <div style={{ padding: '2px 8px 4px' }}>
              <button
                type="button"
                className="library-row"
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  padding: '3px 6px',
                  gap: 5,
                }}
                onClick={() => {
                  setAddingSection(true);
                  setNewSectionName('');
                }}
              >
                <Plus size={12} />
                <span>Section</span>
              </button>
            </div>
          )}

          {visibleLibraryItems.length > 0 ? (
            <div className="sidebar-library">
              <button
                type="button"
                className="sidebar-library-toggle"
                onClick={() => setLibraryOpen((o) => !o)}
              >
                <span>Library</span>
                {libraryOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>

              {libraryOpen ? (
                <div className="sidebar-library-list">
                  {visibleLibraryItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`library-row ${section === item.id ? 'active' : ''}`}
                      onClick={() => onSelectSection(item.id)}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="sidebar-footer">
          <button type="button" className="jump-pill" onClick={onOpenPalette}>
            <span className="jump-pill-left">
              <Search size={13} />
              Jump to…
            </span>
            <kbd>⌘K</kbd>
          </button>

          <div className="sidebar-status-bar">
            <span className="sidebar-home-status" title={`Tangram renderer: ${rendererMode}`}>
              <span
                className={`status-dot ${
                  demoMode ? '' : wsState === 'connected' ? '' : 'warn'
                }`}
              />
              Home
            </span>

            <div className="sidebar-footer-actions">
              <span className="sidebar-conn-label">
                {demoMode ? 'Demo' : wsState === 'connected' ? 'Live' : wsState}
              </span>
              <button
                type="button"
                className="icon-btn"
                title={`Theme: ${theme} (click to cycle)`}
                onClick={() => {
                  const order: ThemeName[] = ['acorn', 'quiet', 'glass'];
                  onSetTheme(order[(order.indexOf(theme) + 1) % order.length]);
                }}
              >
                <span className="theme-dot-label">{theme[0].toUpperCase()}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={onToggleMode}
                title="Toggle light/dark mode"
              >
                {mode === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
              <button
                type="button"
                className={`icon-btn ${section === 'settings' ? 'active' : ''}`}
                onClick={() => onSelectSection('settings')}
                title="Settings & Safety"
              >
                <Settings size={14} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-stage">{children}</main>
    </div>
  );
}
