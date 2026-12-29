import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bot as BotIcon,
  Brain,
  Clock,
  Command,
  Cpu,
  FileText,
  Folder,
  Inbox,
  Layers,
  MessageSquare,
  Mic,
  Moon,
  Palette,
  Search,
  Settings,
  Sparkles,
  Video,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, ChatSummary, SearchHit, ThemeName } from '../api/types.ts';

export type NavSection =
  | 'inbox'
  | 'chats'
  | 'routines'
  | 'meetings'
  | 'tasks'
  | 'files'
  | 'pages'
  | 'skills'
  | 'usage'
  | 'memory'
  | 'settings';

export interface CommandPaletteProps {
  open: boolean;
  chats: ChatSummary[];
  bots: Bot[];
  onClose: () => void;
  onSelectChat: (chatId: string) => void;
  onSelectSection: (section: NavSection) => void;
  onSetTheme: (theme: ThemeName) => void;
  onToggleMode: () => void;
  onOpenVoice: () => void;
  onNewBot?: () => void;
  onOpenBrains?: () => void;
  client?: AcornClient | null;
  demoMode?: boolean;
}

interface PaletteAction {
  id: string;
  label: string;
  category: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({
  open,
  chats,
  bots,
  onClose,
  onSelectChat,
  onSelectSection,
  onSetTheme,
  onToggleMode,
  onOpenVoice,
  onNewBot,
  onOpenBrains,
  client,
  demoMode,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setSearchHits([]);
      setSearching(false);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || demoMode || !client || trimmed.length < 2) {
      setSearchHits([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void client
        .searchMessages(trimmed, { limit: 8 })
        .then((res) => {
          if (!cancelled) {
            setSearchHits(res.hits ?? []);
            setSearching(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchHits([]);
            setSearching(false);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [client, demoMode, open, query]);

  const actions = useMemo<PaletteAction[]>(() => {
    const items: PaletteAction[] = [
      ...chats.map((chat) => {
        const bot = bots.find((b) => b.id === chat.targetId);
        return {
          id: `chat-${chat.id}`,
          label: chat.title,
          category: chat.kind === 'group' ? 'Group' : `Bot${bot?.handle ? ` • ${bot.handle}` : ''}`,
          icon: <MessageSquare size={15} />,
          run: () => {
            onSelectSection('chats');
            onSelectChat(chat.id);
          },
        };
      }),
      {
        id: 'action-new-bot',
        label: 'New Bot',
        category: 'Action',
        icon: <BotIcon size={15} />,
        run: () => {
          if (onNewBot) onNewBot();
          else onSelectSection('chats');
        },
      },
      {
        id: 'action-brains',
        label: 'Connect Models / Brains',
        category: 'Action',
        icon: <Cpu size={15} />,
        run: () => {
          if (onOpenBrains) onOpenBrains();
          else onSelectSection('settings');
        },
      },
      {
        id: 'toggle-mode',
        label: 'Toggle Light / Dark',
        category: 'Theme',
        icon: <Moon size={15} />,
        run: onToggleMode,
      },
      {
        id: 'nav-voice',
        label: 'Start Voice Mode',
        category: 'Voice',
        icon: <Mic size={15} />,
        run: onOpenVoice,
      },
      {
        id: 'nav-inbox',
        label: 'Open Inbox',
        category: 'Navigate',
        icon: <Inbox size={15} />,
        run: () => onSelectSection('inbox'),
      },
      {
        id: 'nav-chats',
        label: 'Open Chats',
        category: 'Navigate',
        icon: <MessageSquare size={15} />,
        run: () => onSelectSection('chats'),
      },
      {
        id: 'nav-routines',
        label: 'Open Routines',
        category: 'Navigate',
        icon: <Clock size={15} />,
        run: () => onSelectSection('routines'),
      },
      {
        id: 'nav-meetings',
        label: 'Open Meetings & Dual-Capture Recorder',
        category: 'Navigate',
        icon: <Video size={15} />,
        run: () => onSelectSection('meetings'),
      },
      {
        id: 'nav-tasks',
        label: 'Open Tasks',
        category: 'Navigate',
        icon: <Layers size={15} />,
        run: () => onSelectSection('tasks'),
      },
      {
        id: 'nav-files',
        label: 'Open Files',
        category: 'Navigate',
        icon: <Folder size={15} />,
        run: () => onSelectSection('files'),
      },
      {
        id: 'nav-pages',
        label: 'Open Pages & HTML Sandbox',
        category: 'Navigate',
        icon: <FileText size={15} />,
        run: () => onSelectSection('pages'),
      },
      {
        id: 'nav-skills',
        label: 'Open Skills',
        category: 'Navigate',
        icon: <Sparkles size={15} />,
        run: () => onSelectSection('skills'),
      },
      {
        id: 'nav-memory',
        label: 'Open Memory',
        category: 'Navigate',
        icon: <Brain size={15} />,
        run: () => onSelectSection('memory'),
      },
      {
        id: 'nav-usage',
        label: 'Open Usage',
        category: 'Navigate',
        icon: <BarChart3 size={15} />,
        run: () => onSelectSection('usage'),
      },
      {
        id: 'nav-settings',
        label: 'Open Settings & Safety',
        category: 'Navigate',
        icon: <Settings size={15} />,
        run: () => onSelectSection('settings'),
      },
      ...(['acorn', 'quiet', 'glass'] as ThemeName[]).map((theme) => ({
        id: `theme-${theme}`,
        label: `Switch theme to ${theme}`,
        category: 'Theme',
        icon: <Palette size={15} />,
        run: () => onSetTheme(theme),
      })),
    ];
    return items;
  }, [
    bots,
    chats,
    onNewBot,
    onOpenBrains,
    onOpenVoice,
    onSelectChat,
    onSelectSection,
    onSetTheme,
    onToggleMode,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q),
    );
  }, [actions, query]);

  const messageActions = useMemo<PaletteAction[]>(() => {
    return searchHits.map((hit) => {
      const bot = bots.find((b) => b.id === hit.botId);
      const label = hit.snippet.replace(/\s+/g, ' ').trim() || '(Message match)';
      const source = hit.groupName ?? bot?.name ?? 'Message';
      return {
        id: `msg-${hit.itemId}`,
        label,
        category: `Message • ${source}`,
        icon: <Search size={15} />,
        run: () => {
          onSelectSection('chats');
          onSelectChat(hit.threadId);
        },
      };
    });
  }, [bots, onSelectChat, onSelectSection, searchHits]);

  const combined = useMemo(() => [...filtered, ...messageActions], [filtered, messageActions]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Command size={16} color="var(--accent)" />
          <input
            ref={inputRef}
            className="text-input"
            placeholder="Jump to bot, view, message, voice mode, or theme…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown' && combined.length > 0) {
                e.preventDefault();
                setActiveIndex((i) => (i + 1) % combined.length);
              } else if (e.key === 'ArrowUp' && combined.length > 0) {
                e.preventDefault();
                setActiveIndex((i) => (i - 1 + combined.length) % combined.length);
              } else if (e.key === 'Enter' && combined[activeIndex]) {
                e.preventDefault();
                combined[activeIndex].run();
                onClose();
              }
            }}
          />
        </div>
        <div className="palette-results">
          {filtered.map((action, idx) => (
            <button
              key={action.id}
              type="button"
              className={`chat-row ${idx === activeIndex ? 'active' : ''}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => {
                action.run();
                onClose();
              }}
            >
              <span style={{ color: 'var(--accent)' }}>{action.icon}</span>
              <span style={{ flex: 1, fontSize: 13.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {action.label}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>{action.category}</span>
            </button>
          ))}

          {!demoMode && client && query.trim().length >= 2 ? (
            <>
              <div
                style={{
                  padding: '8px 10px 4px',
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  borderTop: filtered.length > 0 ? '1px solid var(--border)' : undefined,
                  marginTop: filtered.length > 0 ? 4 : 0,
                }}
              >
                {searching ? 'Searching messages…' : `Messages (${messageActions.length})`}
              </div>
              {messageActions.map((action, mIdx) => {
                const idx = filtered.length + mIdx;
                return (
                  <button
                    key={action.id}
                    type="button"
                    className={`chat-row ${idx === activeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      action.run();
                      onClose();
                    }}
                  >
                    <span style={{ color: 'var(--accent)' }}>{action.icon}</span>
                    <span
                      style={{
                        flex: 1,
                        fontSize: 13,
                        fontWeight: 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {action.label}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                      {action.category}
                    </span>
                  </button>
                );
              })}
            </>
          ) : null}

          {combined.length === 0 && !searching ? (
            <div style={{ padding: 14, color: 'var(--text-muted)', fontSize: 13 }}>
              No matching commands or messages.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
