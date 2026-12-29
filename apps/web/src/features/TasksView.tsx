import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ListTodo,
  Loader2,
  MessageSquare,
  OctagonX,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, TaskItem } from '../api/types.ts';
import { parseRFC3339 } from '../core/rfc3339.ts';

export interface TasksViewProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
  onOpenThread?: (threadId: string) => void;
}

type TaskStateFilter = 'all' | TaskItem['state'];

const STATE_FILTERS: TaskStateFilter[] = [
  'all',
  'queued',
  'running',
  'waiting',
  'done',
  'failed',
  'stopped',
];

function formatTime(iso?: string): string {
  if (!iso) return '—';
  const ms = parseRFC3339(iso);
  if (ms === null) return iso;
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function stateBadgeStyle(state: TaskItem['state']): { background: string; color: string } {
  switch (state) {
    case 'running':
      return { background: 'var(--accent-soft)', color: 'var(--accent)' };
    case 'waiting':
      return { background: 'rgba(180, 119, 25, 0.14)', color: 'var(--warn)' };
    case 'done':
      return { background: 'rgba(62, 142, 86, 0.14)', color: 'var(--success)' };
    case 'failed':
      return { background: 'rgba(180, 52, 45, 0.14)', color: 'var(--danger)' };
    case 'stopped':
    case 'queued':
      return { background: 'var(--bg-subtle)', color: 'var(--text-muted)' };
  }
}

function StateIcon({ state }: { state: TaskItem['state'] }) {
  switch (state) {
    case 'running':
      return <Loader2 size={12} />;
    case 'done':
      return <CheckCircle2 size={12} />;
    case 'failed':
      return <XCircle size={12} />;
    case 'stopped':
      return <Square size={11} />;
    case 'queued':
    case 'waiting':
      return <Clock size={12} />;
  }
}

function buildDemoTasks(bots: Bot[]): TaskItem[] {
  const firstBotId = bots[0]?.id ?? 'scout';
  const secondBotId = bots[1]?.id ?? firstBotId;
  const now = Date.now();
  return [
    {
      id: 'demo-task-1',
      botId: firstBotId,
      threadId: bots[0]?.threadId,
      kind: 'agent',
      title: 'Audit API error messages',
      prompt: 'Scan all route handlers for inconsistent HTTP error payloads and summarize fixes.',
      state: 'running',
      activity: 'Inspecting apps/web/src/api/client.ts (step 4)',
      steps: 4,
      createdAt: new Date(now - 9 * 60_000).toISOString(),
      startedAt: new Date(now - 8 * 60_000).toISOString(),
      updatedAt: new Date(now - 30_000).toISOString(),
    },
    {
      id: 'demo-task-2',
      botId: secondBotId,
      threadId: bots[1]?.threadId,
      kind: 'agent',
      title: 'Summarize changelog draft',
      prompt: 'Prepare release highlights from the last 15 merged commits.',
      state: 'done',
      activity: 'Finished in 42s',
      result: 'Drafted 6 bullet points grouped under Features, Fixes, and Developer Experience.',
      steps: 3,
      createdAt: new Date(now - 2 * 3_600_000).toISOString(),
      startedAt: new Date(now - 2 * 3_600_000 + 4_000).toISOString(),
      finishedAt: new Date(now - 2 * 3_600_000 + 46_000).toISOString(),
      updatedAt: new Date(now - 2 * 3_600_000 + 46_000).toISOString(),
    },
    {
      id: 'demo-task-3',
      botId: firstBotId,
      threadId: bots[0]?.threadId,
      kind: 'command',
      title: 'Run nightly link checker',
      prompt: 'Verify all outbound links in docs/ return HTTP 200.',
      state: 'failed',
      activity: 'Exited with status 1',
      error: 'Timeout waiting for https://example.internal/status after 30s.',
      steps: 2,
      createdAt: new Date(now - 5 * 3_600_000).toISOString(),
      startedAt: new Date(now - 5 * 3_600_000 + 2_000).toISOString(),
      finishedAt: new Date(now - 5 * 3_600_000 + 34_000).toISOString(),
      updatedAt: new Date(now - 5 * 3_600_000 + 34_000).toISOString(),
    },
  ];
}

export function TasksView({ client, bots, demoMode, onOpenThread }: TasksViewProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [botFilter, setBotFilter] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<TaskStateFilter>('all');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New task form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newBotId, setNewBotId] = useState<string>(bots[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!newBotId && bots[0]?.id) {
      setNewBotId(bots[0].id);
    }
  }, [bots, newBotId]);

  const botMap = useMemo(() => {
    const map = new Map<string, Bot>();
    for (const b of bots) map.set(b.id, b);
    return map;
  }, [bots]);

  const loadTasks = useCallback(async () => {
    setError(null);
    if (demoMode) {
      setTasks((prev) => (prev.length > 0 ? prev : buildDemoTasks(bots)));
      return;
    }
    setLoading(true);
    try {
      const list = await client.getTasks(botFilter ? { botId: botFilter } : undefined);
      setTasks(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [botFilter, bots, client, demoMode]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (botFilter && t.botId !== botFilter) return false;
      if (stateFilter !== 'all' && t.state !== stateFilter) return false;
      return true;
    });
  }, [botFilter, stateFilter, tasks]);

  const selected = useMemo(
    () => filteredTasks.find((t) => t.id === selectedId) ?? filteredTasks[0] ?? null,
    [filteredTasks, selectedId],
  );

  const activeCount = useMemo(
    () => tasks.filter((t) => t.state === 'running' || t.state === 'queued' || t.state === 'waiting').length,
    [tasks],
  );

  const resolveBotName = (botId: string): string => botMap.get(botId)?.name ?? botId;

  const handleCreateTask = async () => {
    const prompt = newPrompt.trim();
    const targetBotId = newBotId || bots[0]?.id || '';
    if (!prompt || !targetBotId) return;
    setError(null);
    setCreating(true);
    try {
      if (demoMode) {
        const created: TaskItem = {
          id: `demo-task-${Date.now()}`,
          botId: targetBotId,
          threadId: botMap.get(targetBotId)?.threadId,
          kind: 'agent',
          title: newTitle.trim() || prompt.slice(0, 48),
          prompt,
          state: 'queued',
          activity: 'Queued locally (demo mode)',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setTasks((prev) => [created, ...prev]);
        setSelectedId(created.id);
      } else {
        const created = await client.createTask({
          botId: targetBotId,
          prompt,
          title: newTitle.trim() || undefined,
        });
        setTasks((prev) => [created, ...prev]);
        setSelectedId(created.id);
      }
      setNewTitle('');
      setNewPrompt('');
      setShowCreateForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setCreating(false);
    }
  };

  const handleStopAll = async () => {
    setError(null);
    try {
      if (!demoMode) {
        await client.stopAllTasks(botFilter || undefined);
        await loadTasks();
      } else {
        setTasks((prev) =>
          prev.map((t) => {
            if (botFilter && t.botId !== botFilter) return t;
            if (t.state === 'running' || t.state === 'queued' || t.state === 'waiting') {
              return {
                ...t,
                state: 'stopped',
                activity: 'Stopped by user',
                finishedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
            }
            return t;
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop tasks.');
    }
  };

  const handleStopTask = async (task: TaskItem) => {
    setError(null);
    setBusyId(task.id);
    try {
      if (demoMode) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  state: 'stopped',
                  activity: 'Stopped by user',
                  finishedAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                }
              : t,
          ),
        );
      } else {
        const updated = await client.stopTask(task.id);
        setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop task.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryTask = async (task: TaskItem) => {
    setError(null);
    setBusyId(task.id);
    try {
      if (demoMode) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  state: 'queued',
                  activity: 'Re-queued locally (demo mode)',
                  error: null,
                  finishedAt: undefined,
                  updatedAt: new Date().toISOString(),
                }
              : t,
          ),
        );
      } else {
        const updated = await client.retryTask(task.id);
        setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry task.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTask = async (task: TaskItem) => {
    setError(null);
    setBusyId(task.id);
    try {
      if (!demoMode) {
        await client.deleteTask(task.id);
      }
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
      setSelectedId((cur) => (cur === task.id ? '' : cur));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete task.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <ListTodo size={20} color="var(--accent)" />
          <div>
            <h2>Tasks</h2>
            <div className="stage-subtitle">
              {tasks.length} task{tasks.length === 1 ? '' : 's'} • {activeCount} active
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowCreateForm((v) => !v)}
          >
            <Plus size={14} /> New Task
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => void handleStopAll()}
            disabled={activeCount === 0}
          >
            <OctagonX size={13} /> Stop All
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadTasks()}
            disabled={loading}
          >
            <RefreshCw size={13} /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          padding: '10px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-glass)',
        }}
      >
        <div className="badge-row">
          {STATE_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              className={`chip ${stateFilter === st ? 'active' : ''}`}
              onClick={() => setStateFilter(st)}
            >
              {st}
            </button>
          ))}
        </div>

        <select
          className="text-input"
          style={{ width: 190, padding: '5px 10px', fontSize: 12.5 }}
          aria-label="Filter by bot"
          value={botFilter}
          onChange={(e) => setBotFilter(e.target.value)}
        >
          <option value="">All bots</option>
          {bots.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {showCreateForm ? (
        <form
          className="panel-card"
          style={{
            margin: '12px 20px 0',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateTask();
          }}
        >
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select
              className="text-input"
              style={{ width: 180, padding: '7px 10px', fontSize: 13 }}
              value={newBotId}
              onChange={(e) => setNewBotId(e.target.value)}
              required
            >
              {bots.length === 0 ? <option value="">No bots available</option> : null}
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="text-input"
              style={{ flex: 1, minWidth: 200, padding: '7px 10px', fontSize: 13 }}
              placeholder="Optional title…"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <textarea
            className="text-input"
            rows={3}
            style={{ padding: '8px 10px', fontSize: 13, resize: 'vertical' }}
            placeholder="Describe what the bot should do…"
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            required
          />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-sm" onClick={() => setShowCreateForm(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={creating || !newPrompt.trim() || !newBotId}
            >
              {creating ? 'Creating…' : 'Create Task'}
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <div style={{ padding: '10px 20px 0' }}>
          <div className="error-banner" style={{ marginBottom: 0 }}>
            {error}
          </div>
        </div>
      ) : null}

      <div className="split-view" style={{ flex: 1, minHeight: 0 }}>
        <div className="split-list">
          {filteredTasks.length === 0 ? (
            <div style={{ padding: 14, fontSize: 13, color: 'var(--text-muted)' }}>
              No tasks match the current filters.
            </div>
          ) : (
            filteredTasks.map((task) => {
              const badge = stateBadgeStyle(task.state);
              return (
                <button
                  key={task.id}
                  type="button"
                  className={`chat-row ${selected?.id === task.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(task.id)}
                >
                  <div className="chat-row-meta">
                    <div className="chat-row-title">
                      <span className="chat-row-name">{task.title || task.prompt}</span>
                      <span
                        className="risk-badge"
                        style={{
                          ...badge,
                          fontSize: 10.5,
                          padding: '2px 7px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          textTransform: 'capitalize',
                          flexShrink: 0,
                        }}
                      >
                        <StateIcon state={task.state} />
                        {task.state}
                      </span>
                    </div>
                    <div className="chat-row-sub">
                      <span className="chat-row-preview">
                        {resolveBotName(task.botId)}
                        {task.activity ? ` • ${task.activity}` : ''}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="split-detail">
          {selected ? (
            (() => {
              const isBusy = busyId === selected.id;
              const isActive =
                selected.state === 'running' ||
                selected.state === 'queued' ||
                selected.state === 'waiting';
              const badge = stateBadgeStyle(selected.state);
              const threadId = selected.threadId ?? botMap.get(selected.botId)?.threadId;

              return (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <h2 style={{ margin: '0 0 6px' }}>{selected.title || 'Untitled Task'}</h2>
                      <div className="badge-row" style={{ alignItems: 'center' }}>
                        <span
                          className="risk-badge"
                          style={{
                            ...badge,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            textTransform: 'capitalize',
                          }}
                        >
                          <StateIcon state={selected.state} />
                          {selected.state}
                        </span>
                        <span className="chip" style={{ cursor: 'default' }}>
                          {resolveBotName(selected.botId)}
                        </span>
                        {selected.kind ? (
                          <span className="chip" style={{ cursor: 'default' }}>
                            {selected.kind}
                          </span>
                        ) : null}
                        {typeof selected.steps === 'number' ? (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {selected.steps} step{selected.steps === 1 ? '' : 's'}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {isActive ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleStopTask(selected)}
                        >
                          <Square size={12} /> Stop
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleRetryTask(selected)}
                        >
                          <RotateCcw size={12} /> Retry
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-quiet-danger"
                        style={{ padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        disabled={isBusy}
                        onClick={() => void handleDeleteTask(selected)}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                      {threadId && onOpenThread ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenThread(threadId)}
                        >
                          <MessageSquare size={12} /> Open Thread
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {selected.activity ? (
                    <div className="panel-card">
                      <h3>Activity</h3>
                      <div style={{ fontSize: 13.5 }}>{selected.activity}</div>
                    </div>
                  ) : null}

                  <div className="panel-card">
                    <h3>Prompt</h3>
                    <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                      {selected.prompt}
                    </div>
                  </div>

                  {selected.result ? (
                    <div className="panel-card">
                      <h3>Result</h3>
                      <pre
                        style={{
                          margin: 0,
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12.5,
                          whiteSpace: 'pre-wrap',
                          lineHeight: 1.5,
                        }}
                      >
                        {selected.result}
                      </pre>
                    </div>
                  ) : null}

                  {selected.error ? (
                    <div className="error-banner" style={{ marginBottom: 0 }}>
                      <strong>Error:</strong> {selected.error}
                    </div>
                  ) : null}

                  <div className="panel-card">
                    <h3>Timestamps</h3>
                    <table className="data-table">
                      <tbody>
                        <tr>
                          <th>Created</th>
                          <td>{formatTime(selected.createdAt)}</td>
                        </tr>
                        <tr>
                          <th>Started</th>
                          <td>{formatTime(selected.startedAt)}</td>
                        </tr>
                        <tr>
                          <th>Updated</th>
                          <td>{formatTime(selected.updatedAt)}</td>
                        </tr>
                        <tr>
                          <th>Finished</th>
                          <td>{formatTime(selected.finishedAt)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()
          ) : (
            <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>
              Select a task to inspect its details, or create a new task.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
