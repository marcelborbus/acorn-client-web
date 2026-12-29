import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  Clock,
  Edit3,
  Eye,
  FileText,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  Bot,
  Routine,
  RoutineReport,
  RoutineRun,
  RoutineTrigger,
  RoutineWeek,
} from '../api/types.ts';

export interface RoutinesViewProps {
  client: AcornClient;
  bots: Bot[];
  routines: Routine[];
  demoMode: boolean;
  onRoutinesChanged: () => void;
}

type TriggerKind = 'schedule' | 'webhook' | 'watch';
type ScheduleKind = 'cron' | 'interval' | 'once';
type WatchKind = 'url' | 'command' | 'file';
type NotifyPolicy = 'always' | 'on_findings' | 'never';

interface RoutineFormState {
  id: string | null;
  name: string;
  botId: string;
  prompt: string;
  enabled: boolean;
  notify: NotifyPolicy;
  beside: boolean;
  triggerType: TriggerKind;
  scheduleKind: ScheduleKind;
  cron: string;
  timezone: string;
  everyMinutes: string;
  onceAt: string;
  webhookSigned: boolean;
  watchKind: WatchKind;
  watchTarget: string;
  watchSelector: string;
  watchContains: string;
  watchEveryMinutes: string;
  watchPostNoChanges: boolean;
}

function defaultForm(bots: Bot[]): RoutineFormState {
  return {
    id: null,
    name: '',
    botId: bots[0]?.id ?? '',
    prompt: '',
    enabled: true,
    notify: 'on_findings',
    beside: false,
    triggerType: 'schedule',
    scheduleKind: 'cron',
    cron: '0 9 * * 1-5',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    everyMinutes: '60',
    onceAt: '',
    webhookSigned: false,
    watchKind: 'url',
    watchTarget: '',
    watchSelector: '',
    watchContains: '',
    watchEveryMinutes: '15',
    watchPostNoChanges: false,
  };
}

function formFromRoutine(r: Routine, bots: Bot[]): RoutineFormState {
  const base = defaultForm(bots);
  base.id = r.id;
  base.name = r.name;
  base.botId = r.botId || bots[0]?.id || '';
  base.prompt = r.prompt ?? '';
  base.enabled = r.enabled;
  base.notify = r.notify ?? 'on_findings';
  base.beside = Boolean(r.beside);

  const primary = r.triggers?.[0];
  if (primary?.type === 'webhook') {
    base.triggerType = 'webhook';
    base.webhookSigned = Boolean(primary.webhook?.signed);
  } else if (primary?.type === 'watch') {
    base.triggerType = 'watch';
    const src = primary.watch?.source;
    if (src?.kind === 'command' || src?.kind === 'file' || src?.kind === 'url') {
      base.watchKind = src.kind;
    }
    base.watchTarget = src?.url ?? src?.command ?? src?.path ?? '';
    base.watchSelector = src?.selector ?? '';
    base.watchContains = src?.contains ?? '';
    base.watchEveryMinutes = String(Math.max(1, Math.round((primary.watch?.everySeconds ?? 900) / 60)));
    base.watchPostNoChanges = Boolean(primary.watch?.postNoChanges);
  } else {
    base.triggerType = 'schedule';
    const sch = primary?.schedule;
    if (sch?.type === 'interval') {
      base.scheduleKind = 'interval';
      base.everyMinutes = String(Math.max(1, Math.round((sch.everySeconds ?? 3600) / 60)));
    } else if (sch?.type === 'once') {
      base.scheduleKind = 'once';
      base.onceAt = sch.at ? sch.at.slice(0, 16) : '';
    } else {
      base.scheduleKind = 'cron';
      base.cron = sch?.cron ?? (r.schedule && r.schedule !== 'Manual' ? r.schedule : '0 9 * * 1-5');
      base.timezone = sch?.timezone ?? base.timezone;
    }
  }
  return base;
}

function buildTrigger(form: RoutineFormState): RoutineTrigger {
  if (form.triggerType === 'webhook') {
    return {
      type: 'webhook',
      webhook: { signed: form.webhookSigned },
    };
  }
  if (form.triggerType === 'watch') {
    const minutes = Math.max(1, Number.parseInt(form.watchEveryMinutes, 10) || 15);
    const source: NonNullable<RoutineTrigger['watch']>['source'] = {
      kind: form.watchKind,
      ...(form.watchKind === 'url' ? { url: form.watchTarget.trim() } : {}),
      ...(form.watchKind === 'command' ? { command: form.watchTarget.trim() } : {}),
      ...(form.watchKind === 'file' ? { path: form.watchTarget.trim() } : {}),
      ...(form.watchSelector.trim() ? { selector: form.watchSelector.trim() } : {}),
      ...(form.watchContains.trim() ? { contains: form.watchContains.trim() } : {}),
    };
    return {
      type: 'watch',
      watch: {
        source,
        everySeconds: minutes * 60,
        postNoChanges: form.watchPostNoChanges,
      },
    };
  }
  if (form.scheduleKind === 'interval') {
    const minutes = Math.max(1, Number.parseInt(form.everyMinutes, 10) || 60);
    return {
      type: 'schedule',
      schedule: { type: 'interval', everySeconds: minutes * 60 },
    };
  }
  if (form.scheduleKind === 'once') {
    return {
      type: 'schedule',
      schedule: {
        type: 'once',
        at: form.onceAt ? new Date(form.onceAt).toISOString() : new Date(Date.now() + 3600_000).toISOString(),
      },
    };
  }
  return {
    type: 'schedule',
    schedule: {
      type: 'cron',
      cron: form.cron.trim() || '0 9 * * 1-5',
      timezone: form.timezone.trim() || 'UTC',
    },
  };
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function runStatusClass(status?: string | null): string {
  if (status === 'error' || status === 'failed') return 'fail';
  if (status === 'running' || status === 'skipped') return 'warn';
  return '';
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export function RoutinesView({
  client,
  bots,
  routines,
  demoMode,
  onRoutinesChanged,
}: RoutinesViewProps) {
  const [tab, setTab] = useState<'routines' | 'week'>('routines');
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<RoutineFormState>(() => defaultForm(bots));
  const [saving, setSaving] = useState(false);

  // Runs modal
  const [runsTarget, setRunsTarget] = useState<Routine | null>(null);
  const [runs, setRuns] = useState<RoutineRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);

  // Reports modal
  const [reportsTarget, setReportsTarget] = useState<Routine | null>(null);
  const [reports, setReports] = useState<RoutineReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  // Webhook Key modal
  const [webhookTarget, setWebhookTarget] = useState<{ routine: Routine; triggerId: string } | null>(null);
  const [webhookData, setWebhookData] = useState<{ key: string; signingSecret: string | null } | null>(null);
  const [webhookLoading, setWebhookLoading] = useState(false);

  // Week Schedule
  const [week, setWeek] = useState<RoutineWeek | null>(null);
  const [weekLoading, setWeekLoading] = useState(false);

  const botName = useCallback(
    (botId: string) => bots.find((b) => b.id === botId)?.name ?? botId ?? 'Unknown',
    [bots],
  );

  const loadWeek = useCallback(async () => {
    setError(null);
    if (demoMode) {
      const now = new Date();
      const from = new Date(now);
      from.setHours(0, 0, 0, 0);
      const to = new Date(from.getTime() + 6 * 86_400_000);
      setWeek({
        from: from.toISOString(),
        to: to.toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        runs: routines.slice(0, 6).map((r, i) => ({
          routineId: r.id,
          at: new Date(from.getTime() + (i % 7) * 86_400_000 + 9 * 3600_000).toISOString(),
        })),
        bands: [],
      });
      return;
    }
    setWeekLoading(true);
    try {
      const data = await client.getRoutineWeek();
      setWeek(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load week schedule.');
    } finally {
      setWeekLoading(false);
    }
  }, [client, demoMode, routines]);

  useEffect(() => {
    if (tab === 'week') {
      void loadWeek();
    }
  }, [tab, loadWeek]);

  const openCreate = () => {
    setError(null);
    setForm(defaultForm(bots));
    setFormOpen(true);
  };

  const openEdit = (r: Routine) => {
    setError(null);
    setForm(formFromRoutine(r, bots));
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('Routine name is required.');
      return;
    }
    if (!form.botId) {
      setError('Please select a bot.');
      return;
    }
    if (form.triggerType === 'watch' && !form.watchTarget.trim()) {
      setError('Watch target (URL, command, or file path) is required.');
      return;
    }
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: "${form.name.trim()}" would be ${form.id ? 'updated' : 'created'}.`);
      setFormOpen(false);
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        botId: form.botId,
        prompt: form.prompt.trim(),
        enabled: form.enabled,
        notify: form.notify,
        beside: form.beside,
        triggers: [buildTrigger(form)],
      };
      if (form.id) {
        await client.patchRoutine(form.id, payload);
        setStatusMsg(`Updated routine "${form.name.trim()}".`);
      } else {
        await client.createRoutine(payload);
        setStatusMsg(`Created routine "${form.name.trim()}".`);
      }
      setFormOpen(false);
      onRoutinesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save routine.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (r: Routine) => {
    setError(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: "${r.name}" would be ${r.enabled ? 'disabled' : 'enabled'}.`);
      return;
    }
    setBusyId(r.id);
    try {
      await client.patchRoutine(r.id, { enabled: !r.enabled });
      onRoutinesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update routine.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunNow = async (r: Routine) => {
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: triggered "${r.name}".`);
      return;
    }
    setBusyId(r.id);
    try {
      const run = await client.runRoutine(r.id);
      setStatusMsg(`Started "${r.name}" (run ${run.id}, status: ${run.status}).`);
      onRoutinesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run routine.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (r: Routine) => {
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: "${r.name}" would be deleted.`);
      return;
    }
    setBusyId(r.id);
    try {
      await client.deleteRoutine(r.id);
      setStatusMsg(`Deleted routine "${r.name}".`);
      onRoutinesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete routine.');
    } finally {
      setBusyId(null);
    }
  };

  const openRuns = async (r: Routine) => {
    setRunsTarget(r);
    setRuns([]);
    setError(null);
    if (demoMode) {
      setRuns([
        {
          id: `demo-run-${r.id}`,
          routineId: r.id,
          startedAt: r.lastRunAt ?? new Date().toISOString(),
          status: r.running ? 'running' : 'ok',
          trigger: 'schedule',
          detail: 'Simulated run entry in demo mode.',
        },
      ]);
      return;
    }
    setRunsLoading(true);
    try {
      setRuns(await client.getRoutineRuns(r.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load runs.');
    } finally {
      setRunsLoading(false);
    }
  };

  const handleStopRun = async (routineId: string, runId: string) => {
    setError(null);
    if (demoMode) {
      setRuns((prev) => prev.map((run) => (run.id === runId ? { ...run, status: 'skipped', detail: 'Stopped (demo)' } : run)));
      return;
    }
    try {
      await client.stopRoutineRun(routineId, runId);
      setRuns(await client.getRoutineRuns(routineId));
      onRoutinesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop run.');
    }
  };

  const openReports = async (r: Routine) => {
    setReportsTarget(r);
    setReports([]);
    setError(null);
    if (demoMode) {
      setReports([
        {
          id: `demo-rep-${r.id}`,
          routineId: r.id,
          runId: `demo-run-${r.id}`,
          text: `Demo report for ${r.name}: no issues found.`,
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }
    setReportsLoading(true);
    try {
      setReports(await client.getRoutineReports(r.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setReportsLoading(false);
    }
  };

  const handleDeleteReports = async (r: Routine) => {
    setError(null);
    if (demoMode) {
      setReports([]);
      return;
    }
    try {
      await client.deleteRoutineReports(r.id);
      setReports([]);
      setStatusMsg(`Cleared reports for "${r.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear reports.');
    }
  };

  const openWebhookKey = async (r: Routine, triggerId: string) => {
    setWebhookTarget({ routine: r, triggerId });
    setWebhookData(null);
    setError(null);
    if (demoMode) {
      setWebhookData({ key: 'wh_demo_key_preview_only', signingSecret: 'whsec_demo_preview' });
      return;
    }
    setWebhookLoading(true);
    try {
      setWebhookData(await client.getWebhookKey(r.id, triggerId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load webhook key.');
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleRotateWebhookKey = async () => {
    if (!webhookTarget) return;
    setError(null);
    if (demoMode) {
      setWebhookData({ key: `wh_demo_rotated_${Date.now()}`, signingSecret: webhookData?.signingSecret ?? null });
      return;
    }
    setWebhookLoading(true);
    try {
      const res = await client.rotateWebhookKey(webhookTarget.routine.id, webhookTarget.triggerId);
      setWebhookData((prev) => ({ key: res.key, signingSecret: prev?.signingSecret ?? null }));
      setStatusMsg(`Rotated webhook key for "${webhookTarget.routine.name}".`);
      onRoutinesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate webhook key.');
    } finally {
      setWebhookLoading(false);
    }
  };

  const weekGrouped = (() => {
    if (!week) return [] as { day: string; items: { routineId: string; at: string; failed?: boolean; count?: number; band?: boolean }[] }[];
    const map = new Map<string, { routineId: string; at: string; failed?: boolean; count?: number; band?: boolean }[]>();
    for (const run of week.runs) {
      const k = dayKey(run.at);
      const list = map.get(k) ?? [];
      list.push({ routineId: run.routineId, at: run.at, failed: run.run?.status === 'error' });
      map.set(k, list);
    }
    for (const band of week.bands) {
      const k = dayKey(band.first);
      const list = map.get(k) ?? [];
      list.push({ routineId: band.routineId, at: band.first, count: band.count, failed: band.failed > 0, band: true });
      map.set(k, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, items]) => ({
        day,
        items: items.sort((x, y) => x.at.localeCompare(y.at)),
      }));
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <CalendarClock size={20} color="var(--accent)" />
          <div>
            <h2>Routines</h2>
            <div className="stage-subtitle">
              {routines.length} configured • Schedules, webhooks &amp; watchers
            </div>
          </div>
        </div>
        <div className="badge-row" style={{ alignItems: 'center' }}>
          <button
            type="button"
            className={`chip ${tab === 'routines' ? 'active' : ''}`}
            onClick={() => setTab('routines')}
          >
            Routines
          </button>
          <button
            type="button"
            className={`chip ${tab === 'week' ? 'active' : ''}`}
            onClick={() => setTab('week')}
          >
            Week Schedule
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={14} /> New Routine
          </button>
        </div>
      </header>

      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {error ? <div className="error-banner">{error}</div> : null}
        {statusMsg ? (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--accent-soft)',
              border: '1px solid var(--border)',
              fontSize: 12.5,
            }}
          >
            {statusMsg}
          </div>
        ) : null}

        {tab === 'routines' ? (
          routines.length === 0 ? (
            <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>
              No routines yet. Click <strong>New Routine</strong> to schedule a bot task, webhook, or watcher.
            </div>
          ) : (
            <div className="panel-card" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Enabled</th>
                    <th>Routine</th>
                    <th>Bot</th>
                    <th>Trigger / Schedule</th>
                    <th>Last Run</th>
                    <th>Next Run</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {routines.map((r) => {
                    const webhookTrigger = r.triggers?.find((t) => t.type === 'webhook' && t.id);
                    const isBusy = busyId === r.id;
                    return (
                      <tr key={r.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={r.enabled}
                            disabled={isBusy}
                            onChange={() => void handleToggleEnabled(r)}
                            aria-label={`Toggle ${r.name}`}
                          />
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              className={`status-dot ${r.running ? 'warn' : r.enabled ? runStatusClass(r.lastStatus) : 'fail'}`}
                            />
                            {r.name}
                          </div>
                          <div className="badge-row" style={{ marginTop: 4 }}>
                            {r.notify ? <span className="chip">{r.notify.replace('_', ' ')}</span> : null}
                            {r.beside ? <span className="chip">beside</span> : null}
                            {r.running ? <span className="chip active">running</span> : null}
                          </div>
                        </td>
                        <td>{botName(r.botId)}</td>
                        <td style={{ color: 'var(--text-muted)' }}>
                          {r.triggers?.[0]?.humanText ?? r.schedule}
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {formatDateTime(r.lastRunAt)}
                          {r.lastStatus ? ` (${r.lastStatus})` : ''}
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {r.nextRunLabel ?? formatDateTime(r.nextRunAt)}
                        </td>
                        <td>
                          <div className="badge-row">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={isBusy}
                              onClick={() => void handleRunNow(r)}
                              title="Run Now"
                            >
                              <Play size={12} /> Run
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openEdit(r)}
                              title="Edit"
                            >
                              <Edit3 size={12} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void openRuns(r)}
                              title="View Runs"
                            >
                              <Clock size={12} /> Runs
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void openReports(r)}
                              title="Reports"
                            >
                              <FileText size={12} /> Reports
                            </button>
                            {webhookTrigger?.id ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => void openWebhookKey(r, webhookTrigger.id!)}
                                title="Webhook Key"
                              >
                                <KeyRound size={12} /> Key
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn-quiet-danger"
                              style={{ padding: '4px 8px', fontSize: 12 }}
                              disabled={isBusy}
                              onClick={() => void handleDelete(r)}
                              title="Delete"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="panel-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0 }}>Week Schedule</h3>
                {week ? (
                  <div className="stage-subtitle">
                    {dayKey(week.from)} → {dayKey(week.to)} ({week.timezone})
                  </div>
                ) : null}
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void loadWeek()} disabled={weekLoading}>
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
            {weekLoading ? (
              <div className="stage-subtitle">Loading schedule…</div>
            ) : weekGrouped.length === 0 ? (
              <div className="stage-subtitle">No scheduled runs in this week.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {weekGrouped.map((group) => (
                  <div key={group.day} style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6, color: 'var(--accent)' }}>
                      {group.day}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {group.items.map((item, idx) => {
                        const r = routines.find((x) => x.id === item.routineId);
                        return (
                          <div
                            key={`${item.routineId}-${idx}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '6px 10px',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--bg-subtle)',
                              fontSize: 13,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className={`status-dot ${item.failed ? 'fail' : ''}`} />
                              <strong>{r?.name ?? item.routineId}</strong>
                              <span className="stage-subtitle">{r ? botName(r.botId) : ''}</span>
                            </div>
                            <span className="stage-subtitle">
                              {item.band ? `${item.count ?? 0} runs` : new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Routine Modal */}
      {formOpen ? (
        <div className="modal-backdrop" onClick={() => setFormOpen(false)}>
          <div className="modal-panel" style={{ maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0 }}>{form.id ? 'Edit Routine' : 'New Routine'}</h3>
              <button type="button" className="btn btn-sm" onClick={() => setFormOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="form-field">
              <label htmlFor="rt-name">Name</label>
              <input
                id="rt-name"
                className="text-input"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Morning Standup Summary"
              />
            </div>

            <div className="form-field">
              <label htmlFor="rt-bot">Bot</label>
              <select
                id="rt-bot"
                className="text-input"
                value={form.botId}
                onChange={(e) => setForm((f) => ({ ...f, botId: e.target.value }))}
              >
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="rt-prompt">Prompt</label>
              <textarea
                id="rt-prompt"
                className="text-input"
                rows={3}
                value={form.prompt}
                onChange={(e) => setForm((f) => ({ ...f, prompt: e.target.value }))}
                placeholder="Summarize overnight changes and open tasks…"
              />
            </div>

            <div className="form-field">
              <label>Trigger Type</label>
              <div className="badge-row">
                {(['schedule', 'webhook', 'watch'] as TriggerKind[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`chip ${form.triggerType === t ? 'active' : ''}`}
                    onClick={() => setForm((f) => ({ ...f, triggerType: t }))}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {form.triggerType === 'schedule' ? (
              <div className="panel-card" style={{ marginBottom: 14, padding: 12 }}>
                <div className="badge-row" style={{ marginBottom: 10 }}>
                  {(['cron', 'interval', 'once'] as ScheduleKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`chip ${form.scheduleKind === k ? 'active' : ''}`}
                      onClick={() => setForm((f) => ({ ...f, scheduleKind: k }))}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                {form.scheduleKind === 'cron' ? (
                  <>
                    <div className="form-field">
                      <label htmlFor="rt-cron">Cron Expression</label>
                      <input
                        id="rt-cron"
                        className="text-input"
                        value={form.cron}
                        onChange={(e) => setForm((f) => ({ ...f, cron: e.target.value }))}
                        placeholder="0 9 * * 1-5"
                      />
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="rt-tz">Timezone</label>
                      <input
                        id="rt-tz"
                        className="text-input"
                        value={form.timezone}
                        onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
                      />
                    </div>
                  </>
                ) : form.scheduleKind === 'interval' ? (
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="rt-interval">Every (minutes)</label>
                    <input
                      id="rt-interval"
                      type="number"
                      min={1}
                      className="text-input"
                      value={form.everyMinutes}
                      onChange={(e) => setForm((f) => ({ ...f, everyMinutes: e.target.value }))}
                    />
                  </div>
                ) : (
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="rt-once">Run At</label>
                    <input
                      id="rt-once"
                      type="datetime-local"
                      className="text-input"
                      value={form.onceAt}
                      onChange={(e) => setForm((f) => ({ ...f, onceAt: e.target.value }))}
                    />
                  </div>
                )}
              </div>
            ) : null}

            {form.triggerType === 'webhook' ? (
              <div className="panel-card" style={{ marginBottom: 14, padding: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={form.webhookSigned}
                    onChange={(e) => setForm((f) => ({ ...f, webhookSigned: e.target.checked }))}
                  />
                  Require HMAC signature verification
                </label>
              </div>
            ) : null}

            {form.triggerType === 'watch' ? (
              <div className="panel-card" style={{ marginBottom: 14, padding: 12 }}>
                <div className="badge-row" style={{ marginBottom: 10 }}>
                  {(['url', 'command', 'file'] as WatchKind[]).map((wk) => (
                    <button
                      key={wk}
                      type="button"
                      className={`chip ${form.watchKind === wk ? 'active' : ''}`}
                      onClick={() => setForm((f) => ({ ...f, watchKind: wk }))}
                    >
                      {wk}
                    </button>
                  ))}
                </div>
                <div className="form-field">
                  <label htmlFor="rt-watch-target">
                    {form.watchKind === 'url' ? 'URL' : form.watchKind === 'command' ? 'Command' : 'File Path'}
                  </label>
                  <input
                    id="rt-watch-target"
                    className="text-input"
                    value={form.watchTarget}
                    onChange={(e) => setForm((f) => ({ ...f, watchTarget: e.target.value }))}
                    placeholder={
                      form.watchKind === 'url'
                        ? 'https://example.com/status'
                        : form.watchKind === 'command'
                          ? 'git status --short'
                          : '/path/to/file.txt'
                    }
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="rt-watch-every">Check every (minutes)</label>
                  <input
                    id="rt-watch-every"
                    type="number"
                    min={1}
                    className="text-input"
                    value={form.watchEveryMinutes}
                    onChange={(e) => setForm((f) => ({ ...f, watchEveryMinutes: e.target.value }))}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="rt-watch-contains">Contains filter (optional)</label>
                  <input
                    id="rt-watch-contains"
                    className="text-input"
                    value={form.watchContains}
                    onChange={(e) => setForm((f) => ({ ...f, watchContains: e.target.value }))}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="rt-watch-sel">CSS Selector (optional)</label>
                  <input
                    id="rt-watch-sel"
                    className="text-input"
                    value={form.watchSelector}
                    onChange={(e) => setForm((f) => ({ ...f, watchSelector: e.target.value }))}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={form.watchPostNoChanges}
                    onChange={(e) => setForm((f) => ({ ...f, watchPostNoChanges: e.target.checked }))}
                  />
                  Post even when no changes are detected
                </label>
              </div>
            ) : null}

            <div className="form-field">
              <label htmlFor="rt-notify">Notify Policy</label>
              <select
                id="rt-notify"
                className="text-input"
                value={form.notify}
                onChange={(e) => setForm((f) => ({ ...f, notify: e.target.value as NotifyPolicy }))}
              >
                <option value="always">Always</option>
                <option value="on_findings">On findings</option>
                <option value="never">Never</option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: 18, marginBottom: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={form.beside}
                  onChange={(e) => setForm((f) => ({ ...f, beside: e.target.checked }))}
                />
                Run beside main thread
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                />
                Enabled
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setFormOpen(false)}>Cancel</button>
              <button type="button" className="btn-caramel" disabled={saving} onClick={() => void handleSave()}>
                {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Create Routine'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Runs Modal */}
      {runsTarget ? (
        <div className="modal-backdrop" onClick={() => setRunsTarget(null)}>
          <div className="modal-panel" style={{ width: 'min(680px, 100%)', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Runs — {runsTarget.name}</h3>
              <button type="button" className="btn btn-sm" onClick={() => setRunsTarget(null)}>
                <X size={14} />
              </button>
            </div>
            {runsLoading ? (
              <div className="stage-subtitle">Loading runs…</div>
            ) : runs.length === 0 ? (
              <div className="stage-subtitle">No runs recorded yet.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Trigger</th>
                    <th>Started</th>
                    <th>Detail</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id}>
                      <td>
                        <span className={`status-dot ${runStatusClass(run.status)}`} style={{ marginRight: 6 }} />
                        {run.status}
                      </td>
                      <td>{run.trigger}</td>
                      <td style={{ fontSize: 12 }}>{formatDateTime(run.startedAt)}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{run.detail ?? run.reason ?? '—'}</td>
                      <td>
                        {run.status === 'running' ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => void handleStopRun(runsTarget.id, run.id)}
                          >
                            <Square size={11} /> Stop
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}

      {/* Reports Modal */}
      {reportsTarget ? (
        <div className="modal-backdrop" onClick={() => setReportsTarget(null)}>
          <div className="modal-panel" style={{ width: 'min(640px, 100%)', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Reports — {reportsTarget.name}</h3>
              <div className="badge-row">
                {reports.length > 0 ? (
                  <button
                    type="button"
                    className="btn-quiet-danger"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => void handleDeleteReports(reportsTarget)}
                  >
                    <Trash2 size={12} /> Clear All
                  </button>
                ) : null}
                <button type="button" className="btn btn-sm" onClick={() => setReportsTarget(null)}>
                  <X size={14} />
                </button>
              </div>
            </div>
            {reportsLoading ? (
              <div className="stage-subtitle">Loading reports…</div>
            ) : reports.length === 0 ? (
              <div className="stage-subtitle">No reports saved for this routine.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {reports.map((rep) => (
                  <div key={rep.id} className="panel-card" style={{ padding: 12 }}>
                    <div className="stage-subtitle" style={{ marginBottom: 6 }}>
                      {formatDateTime(rep.createdAt)} • Run {rep.runId}
                    </div>
                    <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{rep.text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Webhook Key Modal */}
      {webhookTarget ? (
        <div className="modal-backdrop" onClick={() => setWebhookTarget(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Eye size={16} color="var(--accent)" /> Webhook Key — {webhookTarget.routine.name}
              </h3>
              <button type="button" className="btn btn-sm" onClick={() => setWebhookTarget(null)}>
                <X size={14} />
              </button>
            </div>
            {webhookLoading ? (
              <div className="stage-subtitle">Loading key…</div>
            ) : webhookData ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-field">
                  <label>API Key</label>
                  <input className="text-input" readOnly value={webhookData.key} />
                </div>
                {webhookData.signingSecret ? (
                  <div className="form-field">
                    <label>Signing Secret</label>
                    <input className="text-input" readOnly value={webhookData.signingSecret} />
                  </div>
                ) : null}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handleRotateWebhookKey()}
                  >
                    <RefreshCw size={12} /> Rotate Key
                  </button>
                </div>
              </div>
            ) : (
              <div className="stage-subtitle">No key available.</div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
