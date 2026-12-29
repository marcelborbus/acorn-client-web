import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Hand,
  Inbox,
  KeyRound,
  MailOpen,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { ApprovalRequest, Bot, NotificationItem } from '../api/types.ts';
import { parseRFC3339 } from '../core/rfc3339.ts';

export interface InboxViewProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
  onOpenThread?: (threadId: string) => void;
  onInboxChanged?: () => void;
}

type InboxTab = 'approvals' | 'notifications';

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const ms = parseRFC3339(iso);
  if (ms === null) return iso;
  const date = new Date(ms);
  const diffMs = Date.now() - ms;
  if (diffMs >= 0 && diffMs < 60_000) return 'Just now';
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs >= 0 && diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function isFutureIso(iso?: string | null): boolean {
  if (!iso) return false;
  const ms = parseRFC3339(iso);
  return ms !== null && ms > Date.now();
}

function buildDemoApprovals(bots: Bot[]): ApprovalRequest[] {
  const firstBotId = bots[0]?.id ?? 'scout';
  const secondBotId = bots[1]?.id ?? firstBotId;
  const now = Date.now();
  return [
    {
      id: 'demo-apr-1',
      botId: firstBotId,
      threadId: bots[0]?.threadId,
      kind: 'action',
      title: 'Run shell command to deploy preview',
      description: 'Publishes the latest web client build to the staging environment.',
      risk: 'medium',
      details: 'pnpm --filter @acorn-client/web build && rsync -avz dist/ staging:/srv/acorn-web/',
      ruleChoices: [
        { id: 'cmd_prefix', title: 'Allow pnpm build commands', detail: 'Matches pnpm --filter @acorn-client/web build *' },
        { id: 'staging_deploy', title: 'Allow staging deploys for all bots', detail: 'Applies to all bots', wide: true, allBots: true },
      ],
      endChoices: [
        { id: '1d', title: 'For 24 hours' },
        { id: '7d', title: 'For 7 days' },
        { id: 'never', title: 'Until revoked' },
      ],
      review: {
        decision: 'suggest_allow',
        reason: 'Targets staging only; no destructive flags or production credentials referenced.',
        model: 'safety-reviewer-1',
      },
      status: 'pending',
      createdAt: new Date(now - 4 * 60_000).toISOString(),
    },
    {
      id: 'demo-apr-2',
      botId: secondBotId,
      threadId: bots[1]?.threadId,
      kind: 'secret',
      title: 'API token requested for Linear sync',
      description: 'Needed to fetch open sprint issues and post daily status updates.',
      risk: 'high',
      secretLabel: 'Linear API Key',
      secretName: 'LINEAR_API_KEY',
      secretPlaceholder: 'lin_api_…',
      details: 'Requested scope: read issues, write comments on team ACL.',
      review: {
        decision: 'ask_user',
        reason: 'Secrets must always be entered directly by the user.',
      },
      status: 'pending',
      createdAt: new Date(now - 12 * 60_000).toISOString(),
    },
  ];
}

function buildDemoNotifications(bots: Bot[]): NotificationItem[] {
  const firstBotId = bots[0]?.id ?? 'scout';
  const secondBotId = bots[1]?.id ?? firstBotId;
  const now = Date.now();
  return [
    {
      id: 'demo-notif-1',
      botId: firstBotId,
      title: 'Morning brief ready',
      body: 'Summarized 3 overnight PR updates, 2 calendar changes, and 1 failing CI job.',
      createdAt: new Date(now - 18 * 60_000).toISOString(),
      read: false,
      snoozedUntil: null,
    },
    {
      id: 'demo-notif-2',
      botId: secondBotId,
      title: 'Weekly backup completed',
      body: 'Snapshot #42 archived cleanly (128 MB) and verified against offsite checksum.',
      createdAt: new Date(now - 3 * 3_600_000).toISOString(),
      read: true,
      snoozedUntil: null,
    },
  ];
}

export function InboxView({
  client,
  bots,
  demoMode,
  onOpenThread,
  onInboxChanged,
}: InboxViewProps) {
  const [activeTab, setActiveTab] = useState<InboxTab>('approvals');
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Per-approval transient UI state
  const [denyNotes, setDenyNotes] = useState<Record<string, string>>({});
  const [secretValues, setSecretValues] = useState<Record<string, string>>({});
  const [secretAllBots, setSecretAllBots] = useState<Record<string, boolean>>({});
  const [selectedRuleChoice, setSelectedRuleChoice] = useState<Record<string, string>>({});
  const [selectedEndChoice, setSelectedEndChoice] = useState<Record<string, string>>({});
  const [expandedAlwaysId, setExpandedAlwaysId] = useState<string | null>(null);
  const [expandedDenyId, setExpandedDenyId] = useState<string | null>(null);

  const botMap = useMemo(() => {
    const map = new Map<string, Bot>();
    for (const b of bots) map.set(b.id, b);
    return map;
  }, [bots]);

  const loadData = useCallback(async () => {
    setError(null);
    if (demoMode) {
      setApprovals((prev) => (prev.length > 0 ? prev : buildDemoApprovals(bots)));
      setNotifications((prev) => (prev.length > 0 ? prev : buildDemoNotifications(bots)));
      return;
    }
    setLoading(true);
    try {
      const [aprList, notifList] = await Promise.all([
        client.getPendingApprovals(),
        client.getNotifications(),
      ]);
      setApprovals(aprList);
      setNotifications(notifList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inbox items.');
    } finally {
      setLoading(false);
    }
  }, [bots, client, demoMode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const resolveBotName = (botId?: string): string => {
    if (!botId) return 'Bot';
    return botMap.get(botId)?.name ?? botId;
  };

  const resolveThreadId = (botId?: string, explicitThreadId?: string): string | undefined => {
    if (explicitThreadId) return explicitThreadId;
    if (!botId) return undefined;
    return botMap.get(botId)?.threadId ?? botId;
  };

  const copyDetails = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1500);
  };

  const removeApprovalLocal = (id: string) => {
    setApprovals((prev) => prev.filter((a) => a.id !== id));
    setExpandedAlwaysId((cur) => (cur === id ? null : cur));
    setExpandedDenyId((cur) => (cur === id ? null : cur));
  };

  const handleDecision = async (
    approval: ApprovalRequest,
    decision: 'allow_once' | 'allow_always' | 'deny',
  ) => {
    setError(null);
    setBusyId(approval.id);
    try {
      if (!demoMode) {
        if (decision === 'allow_always') {
          const choiceId = selectedRuleChoice[approval.id] ?? approval.ruleChoices?.[0]?.id;
          const choiceObj = approval.ruleChoices?.find((c) => c.id === choiceId);
          const endId = selectedEndChoice[approval.id] ?? approval.endChoices?.[0]?.id;
          await client.decideApproval(approval.id, 'allow_always', {
            scope: {
              ...(choiceId ? { choice: choiceId } : {}),
              ...(choiceObj?.allBots !== undefined ? { allBots: choiceObj.allBots } : {}),
              ...(endId ? { end: endId } : {}),
            },
          });
        } else if (decision === 'deny') {
          const note = denyNotes[approval.id]?.trim();
          await client.decideApproval(approval.id, 'deny', note ? { note } : undefined);
        } else {
          await client.decideApproval(approval.id, 'allow_once');
        }
      }
      removeApprovalLocal(approval.id);
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit approval decision.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOverrule = async (approval: ApprovalRequest) => {
    setError(null);
    setBusyId(approval.id);
    try {
      if (!demoMode) {
        await client.overruleApproval(approval.id);
      }
      removeApprovalLocal(approval.id);
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to overrule approval.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAskAgain = async (approval: ApprovalRequest) => {
    setError(null);
    setBusyId(approval.id);
    try {
      if (!demoMode) {
        await client.askAgainApproval(approval.id);
      }
      removeApprovalLocal(approval.id);
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-prompt approval.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitSecret = async (approval: ApprovalRequest) => {
    const value = secretValues[approval.id]?.trim() ?? '';
    if (!value) return;
    setError(null);
    setBusyId(approval.id);
    try {
      if (!demoMode) {
        await client.submitApprovalSecret(
          approval.id,
          value,
          Boolean(secretAllBots[approval.id]),
        );
      }
      setSecretValues((prev) => ({ ...prev, [approval.id]: '' }));
      removeApprovalLocal(approval.id);
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit secret.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setError(null);
    try {
      if (!demoMode) {
        await client.markNotificationsRead({ all: true });
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notifications as read.');
    }
  };

  const handleToggleRead = async (item: NotificationItem) => {
    setError(null);
    setBusyId(item.id);
    try {
      if (!demoMode) {
        if (item.read) {
          await client.markNotificationsUnread([item.id]);
        } else {
          await client.markNotificationsRead({ ids: [item.id] });
        }
      }
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, read: !n.read } : n)),
      );
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSnooze = async (item: NotificationItem, clear = false) => {
    setError(null);
    setBusyId(item.id);
    const until = clear ? null : new Date(Date.now() + 3_600_000).toISOString();
    try {
      if (!demoMode) {
        const updated = await client.snoozeNotification(item.id, until);
        setNotifications((prev) => prev.map((n) => (n.id === item.id ? updated : n)));
      } else {
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, snoozedUntil: until } : n)),
        );
      }
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to snooze notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    setError(null);
    setBusyId(id);
    try {
      if (!demoMode) {
        await client.deleteNotification(id);
      }
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      onInboxChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete notification.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <Inbox size={20} color="var(--accent)" />
          <div>
            <h2>Inbox</h2>
            <div className="stage-subtitle">
              {approvals.length} pending approval{approvals.length === 1 ? '' : 's'} • {unreadCount}{' '}
              unread notification{unreadCount === 1 ? '' : 's'}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {activeTab === 'notifications' && unreadCount > 0 ? (
            <button type="button" className="btn btn-sm" onClick={() => void handleMarkAllRead()}>
              <CheckCheck size={14} /> Mark All Read
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadData()}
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
          gap: 8,
          padding: '10px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-glass)',
        }}
      >
        <div className="badge-row">
          <button
            type="button"
            className={`chip ${activeTab === 'approvals' ? 'active' : ''}`}
            onClick={() => setActiveTab('approvals')}
          >
            Pending Approvals ({approvals.length})
          </button>
          <button
            type="button"
            className={`chip ${activeTab === 'notifications' ? 'active' : ''}`}
            onClick={() => setActiveTab('notifications')}
          >
            Notifications ({unreadCount} unread)
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '18px 24px' }}>
        {error ? <div className="error-banner">{error}</div> : null}

        {activeTab === 'approvals' ? (
          approvals.length === 0 ? (
            <div className="panel-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
              <ShieldCheck size={28} color="var(--success)" style={{ marginBottom: 8 }} />
              <h3 style={{ margin: '0 0 6px' }}>All clear</h3>
              <div className="stage-subtitle">No pending approval requests right now.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 820 }}>
              {approvals.map((apr) => {
                const isBusy = busyId === apr.id;
                const detailText = apr.details ?? apr.command ?? '';
                const threadId = resolveThreadId(apr.botId, apr.threadId);
                const activeChoiceId =
                  selectedRuleChoice[apr.id] ?? apr.ruleChoices?.[0]?.id ?? '';
                const activeEndId = selectedEndChoice[apr.id] ?? apr.endChoices?.[0]?.id ?? '';
                const showAlwaysPicker = expandedAlwaysId === apr.id;
                const showDenyInput = expandedDenyId === apr.id;

                return (
                  <div key={apr.id} className="approval-card">
                    <div className="approval-head">
                      <span className="approval-title">
                        {apr.kind === 'secret' ? (
                          <KeyRound size={15} className="approval-hand" />
                        ) : (
                          <Hand size={15} className="approval-hand" />
                        )}
                        <span>{apr.title}</span>
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="chip" style={{ cursor: 'default' }}>
                          {resolveBotName(apr.botId)}
                        </span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {formatTimestamp(apr.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="badge-row" style={{ alignItems: 'center' }}>
                      {apr.risk ? (
                        <span className={`risk-badge risk-${apr.risk}`}>
                          {apr.risk === 'high'
                            ? 'High risk'
                            : apr.risk === 'low'
                              ? 'Low risk'
                              : 'Medium risk'}
                        </span>
                      ) : null}
                      {apr.timeLeftLabel ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11.5,
                            color: 'var(--text-muted)',
                          }}
                        >
                          <Clock size={12} /> {apr.timeLeftLabel}
                        </span>
                      ) : null}
                    </div>

                    {apr.description ? (
                      <div style={{ fontSize: 13.5, color: 'var(--text)' }}>{apr.description}</div>
                    ) : null}

                    {detailText ? (
                      <div className="approval-details-well">
                        <div className="approval-details-top">
                          <span>Details</span>
                          <button
                            type="button"
                            className="approval-copy-btn"
                            onClick={() => copyDetails(apr.id, detailText)}
                          >
                            {copiedId === apr.id ? <Check size={11} /> : <Copy size={11} />}
                            {copiedId === apr.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre>{detailText}</pre>
                      </div>
                    ) : null}

                    {apr.review?.reason ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border)',
                          fontSize: 12.5,
                        }}
                      >
                        <ShieldAlert size={14} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1 }}>
                          <strong>Safety review</strong>
                          {apr.review.decision ? (
                            <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>
                              ({apr.review.decision.replace(/_/g, ' ')})
                            </span>
                          ) : null}
                          <div style={{ marginTop: 2, color: 'var(--text)' }}>
                            {apr.review.reason}
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {apr.kind === 'secret' ? (
                      <form
                        style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSubmitSecret(apr);
                        }}
                      >
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <input
                            type="password"
                            className="text-input"
                            style={{ flex: 1, minWidth: 220, padding: '7px 10px', fontSize: 13 }}
                            placeholder={apr.secretPlaceholder ?? 'Enter secret value…'}
                            aria-label={apr.secretLabel ?? 'Secret value'}
                            value={secretValues[apr.id] ?? ''}
                            onChange={(e) =>
                              setSecretValues((prev) => ({ ...prev, [apr.id]: e.target.value }))
                            }
                            disabled={isBusy}
                          />
                          <button
                            type="submit"
                            className="btn-caramel"
                            disabled={isBusy || !(secretValues[apr.id] ?? '').trim()}
                          >
                            Save Secret
                          </button>
                        </div>
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 12,
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(secretAllBots[apr.id])}
                            onChange={(e) =>
                              setSecretAllBots((prev) => ({ ...prev, [apr.id]: e.target.checked }))
                            }
                            disabled={isBusy}
                          />
                          Allow all bots to use {apr.secretName ?? apr.secretLabel ?? 'this secret'}
                        </label>
                      </form>
                    ) : null}

                    {showAlwaysPicker && apr.kind !== 'secret' ? (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        {apr.ruleChoices && apr.ruleChoices.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                              Rule scope
                            </span>
                            <select
                              className="text-input"
                              style={{ padding: '6px 10px', fontSize: 12.5 }}
                              value={activeChoiceId}
                              onChange={(e) =>
                                setSelectedRuleChoice((prev) => ({ ...prev, [apr.id]: e.target.value }))
                              }
                            >
                              {apr.ruleChoices.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.title}
                                  {c.detail ? ` — ${c.detail}` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                        {apr.endChoices && apr.endChoices.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                              Duration
                            </span>
                            <select
                              className="text-input"
                              style={{ padding: '6px 10px', fontSize: 12.5 }}
                              value={activeEndId}
                              onChange={(e) =>
                                setSelectedEndChoice((prev) => ({ ...prev, [apr.id]: e.target.value }))
                              }
                            >
                              {apr.endChoices.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="btn-caramel"
                            disabled={isBusy}
                            onClick={() => void handleDecision(apr, 'allow_always')}
                          >
                            Confirm Allow Always
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setExpandedAlwaysId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {showDenyInput ? (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="text-input"
                          style={{ flex: 1, minWidth: 200, padding: '6px 10px', fontSize: 12.5 }}
                          placeholder="Optional note explaining why…"
                          value={denyNotes[apr.id] ?? ''}
                          onChange={(e) =>
                            setDenyNotes((prev) => ({ ...prev, [apr.id]: e.target.value }))
                          }
                          disabled={isBusy}
                        />
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleDecision(apr, 'deny')}
                        >
                          Confirm Deny
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setExpandedDenyId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null}

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {apr.kind !== 'secret' ? (
                          <>
                            <button
                              type="button"
                              className="btn-caramel"
                              disabled={isBusy}
                              onClick={() => void handleDecision(apr, 'allow_once')}
                            >
                              Allow Once
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isBusy}
                              onClick={() => {
                                if (
                                  (apr.ruleChoices && apr.ruleChoices.length > 0) ||
                                  (apr.endChoices && apr.endChoices.length > 0)
                                ) {
                                  setExpandedAlwaysId((cur) => (cur === apr.id ? null : apr.id));
                                  setExpandedDenyId(null);
                                } else {
                                  void handleDecision(apr, 'allow_always');
                                }
                              }}
                            >
                              Allow Always
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="btn-quiet-danger"
                          disabled={isBusy}
                          onClick={() => {
                            setExpandedDenyId((cur) => (cur === apr.id ? null : apr.id));
                            setExpandedAlwaysId(null);
                          }}
                        >
                          Deny
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleOverrule(apr)}
                        >
                          Overrule
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleAskAgain(apr)}
                        >
                          <RotateCcw size={12} /> Ask Again
                        </button>
                      </div>

                      {threadId && onOpenThread ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenThread(threadId)}
                        >
                          <MessageSquare size={12} /> Jump to chat
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : notifications.length === 0 ? (
          <div className="panel-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
            <Bell size={28} color="var(--text-muted)" style={{ marginBottom: 8 }} />
            <h3 style={{ margin: '0 0 6px' }}>No notifications</h3>
            <div className="stage-subtitle">Updates from your bots will show up here.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 820 }}>
            {notifications.map((item) => {
              const isBusy = busyId === item.id;
              const snoozed = isFutureIso(item.snoozedUntil);
              const threadId = resolveThreadId(item.botId);

              return (
                <div
                  key={item.id}
                  className="panel-card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    borderColor: item.read ? 'var(--border)' : 'var(--accent)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        className="status-dot"
                        title={item.read ? 'Read' : 'Unread'}
                        style={{
                          background: item.read ? 'transparent' : 'var(--accent)',
                          border: item.read ? '1px solid var(--border)' : 'none',
                          flexShrink: 0,
                        }}
                      />
                      <strong style={{ fontSize: 14 }}>{item.title}</strong>
                      <span className="chip" style={{ cursor: 'default' }}>
                        {resolveBotName(item.botId)}
                      </span>
                      {snoozed ? (
                        <span className="risk-badge risk-medium">
                          Snoozed until {formatTimestamp(item.snoozedUntil)}
                        </span>
                      ) : null}
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                      {formatTimestamp(item.createdAt)}
                    </span>
                  </div>

                  {item.body ? (
                    <div style={{ fontSize: 13.5, color: 'var(--text-muted)', paddingLeft: 16 }}>
                      {item.body}
                    </div>
                  ) : null}

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      paddingLeft: 16,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={isBusy}
                        onClick={() => void handleToggleRead(item)}
                      >
                        <MailOpen size={12} /> {item.read ? 'Mark Unread' : 'Mark Read'}
                      </button>
                      {snoozed ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleSnooze(item, true)}
                        >
                          <Bell size={12} /> Unsnooze
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleSnooze(item, false)}
                        >
                          <BellOff size={12} /> Snooze 1h
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-quiet-danger"
                        style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        disabled={isBusy}
                        onClick={() => void handleDeleteNotification(item.id)}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>

                    {threadId && onOpenThread ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onOpenThread(threadId)}
                      >
                        <MessageSquare size={12} /> Jump to chat
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
