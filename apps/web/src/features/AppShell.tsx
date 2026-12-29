import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bot as BotIcon,
  Brain,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  Hand,
  Inbox,
  Layers,
  ListFilter,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  Video,
} from 'lucide-react';
import type { Bot, ChatSummary, ColorMode, ThemeName } from '../api/types.ts';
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
  const createMenuRef = useRef<HTMLDivElement | null>(null);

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

  const disabledSet = new Set((disabledFeatures ?? []).map((f) => f.toLowerCase()));
  const visibleLibraryItems = LIBRARY_ITEMS.filter((item) => !disabledSet.has(item.id));
  const orderedChats = chats;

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

          {orderedChats.map((chat) => {
            const bot = bots.find((b) => b.id === chat.targetId);
            const isSelected = section === 'chats' && selectedChatId === chat.id;
            return (
              <button
                key={chat.id}
                type="button"
                className={`chat-row ${isSelected ? 'active' : ''}`}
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
                  onRendererMode={chat.id === orderedChats[0]?.id ? setRendererMode : undefined}
                />
                <div className="chat-row-meta">
                  <div className="chat-row-title">
                    <span className="chat-row-name">{chat.title}</span>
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
            );
          })}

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
