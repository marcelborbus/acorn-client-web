import { useEffect, useRef, useState } from 'react';
import { ArrowRightToLine, MessageSquarePlus, Send, Trash2, X } from 'lucide-react';
import { normalizeItem } from '../api/client.ts';
import type { AcornClient } from '../api/client.ts';
import type { Bot, Item, SideChatState } from '../api/types.ts';
import { MarkdownView } from '../components/MarkdownView.tsx';
import { TangramAvatar } from '../components/TangramAvatar.tsx';

export interface SideChatDrawerProps {
  open: boolean;
  bot: Bot | null;
  client?: AcornClient | null;
  demoMode?: boolean;
  onClose: () => void;
  onMoved?: () => void;
}

function normalizeSideChat(raw: Record<string, unknown> | null, botId: string): SideChatState | null {
  if (!raw) return null;
  const id = typeof raw.id === 'string' ? raw.id : typeof raw.sideId === 'string' ? raw.sideId : '';
  if (!id) return null;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: Item[] = rawItems.map(normalizeItem);
  return {
    id,
    botId: typeof raw.botId === 'string' ? raw.botId : botId,
    threadId: typeof raw.threadId === 'string' ? raw.threadId : undefined,
    question: typeof raw.question === 'string' ? raw.question : typeof raw.text === 'string' ? raw.text : undefined,
    items,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

export function SideChatDrawer({
  open,
  bot,
  client,
  demoMode = false,
  onClose,
  onMoved,
}: SideChatDrawerProps) {
  const [sideChat, setSideChat] = useState<SideChatState | null>(null);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const demoStoreRef = useRef<Map<string, SideChatState>>(new Map());
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !bot) return;
    setError(null);

    if (demoMode || !client) {
      setSideChat(demoStoreRef.current.get(bot.id) ?? null);
      setLoading(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);
      return;
    }

    let cancelled = false;
    setLoading(true);
    client
      .getSideChat(bot.id)
      .then((raw) => {
        if (!cancelled) {
          setSideChat(normalizeSideChat(raw, bot.id));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load side chat.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          window.setTimeout(() => inputRef.current?.focus(), 40);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, bot?.id, client, demoMode]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, sideChat?.items?.length]);

  if (!open || !bot) return null;

  const items = sideChat?.items ?? [];

  const handleAsk = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      if (demoMode || !client) {
        const now = new Date().toISOString();
        const existing = demoStoreRef.current.get(bot.id);
        const sideId = existing?.id ?? `demo-side-${bot.id}-${Date.now()}`;
        const userItem: Item = {
          id: `demo-side-u-${Date.now()}`,
          threadId: sideId,
          role: 'user',
          text: trimmed,
          createdAt: now,
          status: 'completed',
        };
        const replyItem: Item = {
          id: `demo-side-a-${Date.now() + 1}`,
          threadId: sideId,
          role: 'assistant',
          botId: bot.id,
          text: `Quick side answer for "${trimmed}": this thread stays separate from your main conversation with ${bot.name} until you move it over.`,
          createdAt: new Date(Date.now() + 250).toISOString(),
          status: 'completed',
        };
        const next: SideChatState = {
          id: sideId,
          botId: bot.id,
          question: existing?.question ?? trimmed,
          items: [...(existing?.items ?? []), userItem, replyItem],
          createdAt: existing?.createdAt ?? now,
        };
        demoStoreRef.current.set(bot.id, next);
        setSideChat(next);
        setQuestion('');
        return;
      }

      await client.openSideChat(bot.id, trimmed);
      setQuestion('');
      const refreshed = await client.getSideChat(bot.id);
      setSideChat(normalizeSideChat(refreshed, bot.id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send side question.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMove = async () => {
    if (!sideChat || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (demoMode || !client) {
        demoStoreRef.current.delete(bot.id);
        setSideChat(null);
        onMoved?.();
        onClose();
        return;
      }
      await client.moveSideChat(sideChat.id);
      setSideChat(null);
      onMoved?.();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to move side chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseSide = async () => {
    if (!sideChat || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (demoMode || !client) {
        demoStoreRef.current.delete(bot.id);
        setSideChat(null);
        onClose();
        return;
      }
      await client.closeSideChat(sideChat.id);
      setSideChat(null);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to close side chat.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ justifyContent: 'flex-end', alignItems: 'stretch', padding: 0 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Side chat with ${bot.name}`}
        style={{
          width: 'min(420px, 96vw)',
          height: '100%',
          background: 'var(--bg-elevated)',
          borderLeft: '1px solid var(--border)',
          boxShadow: 'var(--shadow)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '14px 16px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-sidebar)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <TangramAvatar
              shape={bot.shape}
              colors={bot.colors}
              seed={bot.seed ?? 0}
              state={submitting ? 'thinking' : bot.state ?? 'idle'}
              size={28}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>
                Side Chat
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {bot.name} · Separate from main thread
              </div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close drawer"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>

        {error ? (
          <div className="error-banner" style={{ margin: '10px 14px 0' }}>
            {error}
          </div>
        ) : null}

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {loading ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: '24px 0' }}>
              Loading side chat…
            </div>
          ) : items.length === 0 && !sideChat?.question ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 8,
                padding: '36px 16px',
                color: 'var(--text-muted)',
              }}
            >
              <MessageSquarePlus size={26} style={{ opacity: 0.6 }} />
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>
                Ask something on the side
              </div>
              <div style={{ fontSize: 12.5, maxWidth: 280, lineHeight: 1.45 }}>
                Keep quick tangents out of your main conversation with {bot.name}. Move it to the main chat anytime.
              </div>
            </div>
          ) : (
            <>
              {items.length === 0 && sideChat?.question ? (
                <div className="user-msg-wrap">
                  <div className="user-msg-pill">
                    <MarkdownView content={sideChat.question} />
                  </div>
                </div>
              ) : null}

              {items.map((item) =>
                item.role === 'user' ? (
                  <div key={item.id} className="user-msg-wrap">
                    <div className="user-msg-pill" style={{ maxWidth: '90%' }}>
                      <MarkdownView content={item.text} />
                    </div>
                  </div>
                ) : (
                  <div key={item.id} className="assistant-msg-row" style={{ gap: 8 }}>
                    <TangramAvatar
                      shape={bot.shape}
                      colors={bot.colors}
                      seed={bot.seed ?? 0}
                      state={item.status === 'streaming' ? 'speaking' : 'idle'}
                      size={24}
                    />
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '8px 11px',
                        borderRadius: 12,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                        fontSize: 13.5,
                      }}
                    >
                      <MarkdownView content={item.text || '…'} />
                    </div>
                  </div>
                ),
              )}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {sideChat ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          >
            <button
              type="button"
              className="btn-caramel"
              disabled={submitting}
              onClick={() => void handleMove()}
              style={{ flex: 1, justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <ArrowRightToLine size={14} />
              Move to Main Chat
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={submitting}
              onClick={() => void handleCloseSide()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 10px' }}
            >
              <Trash2 size={13} />
              Close Side Chat
            </button>
          </div>
        ) : null}

        <form
          onSubmit={(e) => void handleAsk(e)}
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: 8,
            padding: '12px 14px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-elevated)',
          }}
        >
          <textarea
            ref={inputRef}
            rows={2}
            className="text-input"
            placeholder={sideChat ? 'Ask a follow-up on the side…' : `Ask ${bot.name} a side question…`}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleAsk();
              }
            }}
            style={{ flex: 1, resize: 'none', minHeight: 42, fontSize: 13 }}
          />
          <button
            type="submit"
            className="composer-circle-btn"
            disabled={!question.trim() || submitting}
            title="Ask on the side"
            aria-label="Send side question"
            style={{ flexShrink: 0 }}
          >
            <Send size={14} />
          </button>
        </form>
      </aside>
    </div>
  );
}
