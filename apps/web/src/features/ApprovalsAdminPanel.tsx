import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  History,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  ApprovalRule,
  ApprovalSettings,
  AutoDecision,
  Bot,
  RulePreview,
  RuleSuggestion,
  SafetySettings,
} from '../api/types.ts';

export interface ApprovalsAdminPanelProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
}

const DEMO_RULES: ApprovalRule[] = [
  {
    id: 'rule-demo-1',
    botId: null,
    match: { kind: 'shell', pattern: 'git status*' },
    action: 'allow',
    description: 'Allow read-only git status checks',
    hits: 42,
    createdAt: new Date(Date.now() - 7 * 86400_000).toISOString(),
  },
];

const DEMO_SUGGESTIONS: RuleSuggestion[] = [
  {
    id: 'sug-demo-1',
    botId: null,
    title: 'Allow ls / cat in workspace',
    description: 'Approved 9 times in the last 14 days without denials.',
    count: 9,
    days: 14,
  },
];

const DEMO_DECISIONS: AutoDecision[] = [
  {
    id: 'dec-demo-1',
    at: new Date(Date.now() - 1800_000).toISOString(),
    botId: '',
    title: 'Run git status --short',
    tool: 'shell',
    risk: 'low',
    decision: 'allow',
    by: 'rule',
    reason: 'Matched rule: Allow read-only git status checks',
  },
];

export function ApprovalsAdminPanel({ client, bots, demoMode }: ApprovalsAdminPanelProps) {
  const [rules, setRules] = useState<ApprovalRule[]>([]);
  const [includeEnded, setIncludeEnded] = useState(false);
  const [suggestions, setSuggestions] = useState<RuleSuggestion[]>([]);
  const [decisions, setDecisions] = useState<AutoDecision[]>([]);
  const [safety, setSafety] = useState<SafetySettings>({ review: 'suggest', strict: false, brain: null });
  const [approvalSettings, setApprovalSettings] = useState<ApprovalSettings>({ waitSeconds: 300 });
  const [waitSecondsDraft, setWaitSecondsDraft] = useState<number>(300);

  // Rule creator
  const [ruleBotId, setRuleBotId] = useState<string>('');
  const [ruleAction, setRuleAction] = useState<'allow' | 'deny' | 'ask'>('allow');
  const [ruleKind, setRuleKind] = useState('');
  const [ruleServer, setRuleServer] = useState('');
  const [ruleTool, setRuleTool] = useState('');
  const [rulePattern, setRulePattern] = useState('');
  const [ruleExact, setRuleExact] = useState(false);
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleEnd, setRuleEnd] = useState('');
  const [preview, setPreview] = useState<RulePreview | null>(null);

  // Auto-decision inspection
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(null);
  const [selectedDecision, setSelectedDecision] = useState<AutoDecision | null>(null);
  const [decisionDetailLoading, setDecisionDetailLoading] = useState(false);
  const [decisionDetailError, setDecisionDetailError] = useState<string | null>(null);
  const [decisionRuleEnd, setDecisionRuleEnd] = useState('');
  const latestDecisionReqRef = useRef<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const botName = (id: string | null) => {
    if (!id) return 'All bots';
    return bots.find((b) => b.id === id)?.name ?? id;
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setRules(DEMO_RULES);
      setSuggestions(DEMO_SUGGESTIONS);
      setDecisions(DEMO_DECISIONS);
      setSafety({ review: 'suggest', strict: false, brain: null });
      setApprovalSettings({ waitSeconds: 300 });
      setWaitSecondsDraft(300);
      setLoading(false);
      return;
    }
    try {
      const [ruleList, sugList, decRes, safe, appSet] = await Promise.all([
        client.getApprovalRules(includeEnded),
        client.getRuleSuggestions(),
        client.getDecisions(50),
        client.getSafetySettings(),
        client.getApprovalSettings(),
      ]);
      setRules(ruleList);
      setSuggestions(sugList);
      setDecisions(decRes.decisions);
      setSafety(safe);
      setApprovalSettings(appSet);
      setWaitSecondsDraft(appSet.waitSeconds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load approval settings.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode, includeEnded]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const buildRulePayload = () => ({
    botId: ruleBotId || null,
    action: ruleAction,
    match: {
      kind: ruleKind.trim() || undefined,
      server: ruleServer.trim() || undefined,
      tool: ruleTool.trim() || undefined,
      pattern: rulePattern.trim() || undefined,
      exact: ruleExact || undefined,
    },
    description: ruleDesc.trim() || `${ruleAction} ${ruleTool || ruleKind || rulePattern || 'action'}`,
  });

  const handlePreviewRule = async () => {
    setBusyKey('preview');
    setError(null);
    try {
      if (demoMode) {
        setPreview({
          days: 30,
          matched: 4,
          unclear: 0,
          unlisted: false,
          requests: [
            {
              id: 'req-demo-1',
              at: new Date(Date.now() - 2 * 86400_000).toISOString(),
              botId: bots[0]?.id ?? '',
              title: rulePattern || ruleTool || 'Sample command',
              summary: 'Simulated 30-day preview match',
              state: 'allowed',
            },
          ],
        });
      } else {
        const res = await client.previewApprovalRule(buildRulePayload());
        setPreview(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview rule.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('create-rule');
    setError(null);
    try {
      const payload = { ...buildRulePayload(), end: ruleEnd.trim() || undefined };
      if (demoMode) {
        setRules((prev) => [
          {
            ...payload,
            id: `rule-demo-${Date.now()}`,
            createdAt: new Date().toISOString(),
            hits: 0,
          },
          ...prev,
        ]);
      } else {
        const created = await client.createApprovalRule(payload);
        setRules((prev) => [created, ...prev]);
      }
      setRulePattern('');
      setRuleDesc('');
      setRuleEnd('');
      setPreview(null);
      setNotice('Approval rule created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create rule.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteRule = async (rule: ApprovalRule) => {
    if (!window.confirm(`Delete rule "${rule.description}"?`)) return;
    setBusyKey(`del-rule-${rule.id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteApprovalRule(rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      setNotice('Approval rule deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDecideSuggestion = async (id: string, accept: boolean) => {
    setBusyKey(`sug-${id}`);
    setError(null);
    try {
      if (!demoMode) {
        await client.decideRuleSuggestion(id, accept);
        const [freshRules, freshSugs] = await Promise.all([
          client.getApprovalRules(includeEnded),
          client.getRuleSuggestions(),
        ]);
        setRules(freshRules);
        setSuggestions(freshSugs);
      } else {
        setSuggestions((prev) => prev.filter((s) => s.id !== id));
      }
      setNotice(accept ? 'Suggestion accepted as a rule.' : 'Suggestion dismissed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to respond to suggestion.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePatchSafety = async (patch: Partial<SafetySettings>) => {
    setBusyKey('safety');
    setError(null);
    try {
      if (demoMode) {
        setSafety((prev) => ({ ...prev, ...patch }));
      } else {
        const updated = await client.patchSafetySettings(patch);
        setSafety(updated);
      }
      setNotice('Safety check settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update safety settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleInspectDecision = async (dec: AutoDecision) => {
    if (selectedDecisionId === dec.id) {
      latestDecisionReqRef.current = null;
      setSelectedDecisionId(null);
      setSelectedDecision(null);
      setDecisionDetailError(null);
      setDecisionDetailLoading(false);
      return;
    }
    latestDecisionReqRef.current = dec.id;
    setSelectedDecisionId(dec.id);
    setSelectedDecision(dec);
    setDecisionDetailError(null);
    if (demoMode) {
      setDecisionDetailLoading(false);
      return;
    }
    setDecisionDetailLoading(true);
    try {
      const full = await client.getDecision(dec.id);
      if (latestDecisionReqRef.current === dec.id) {
        setSelectedDecision(full);
      }
    } catch (err) {
      if (latestDecisionReqRef.current === dec.id) {
        setDecisionDetailError(err instanceof Error ? err.message : 'Failed to load decision details.');
      }
    } finally {
      if (latestDecisionReqRef.current === dec.id) {
        setDecisionDetailLoading(false);
      }
    }
  };

  const handleCloseDecision = () => {
    latestDecisionReqRef.current = null;
    setSelectedDecisionId(null);
    setSelectedDecision(null);
    setDecisionDetailError(null);
    setDecisionDetailLoading(false);
    setDecisionRuleEnd('');
  };

  const handleCreateRuleFromDecision = async (
    dec: AutoDecision,
    action: 'allow' | 'deny' | 'ask',
  ) => {
    const key = `dec-rule-${dec.id}-${action}`;
    setBusyKey(key);
    setError(null);
    setDecisionDetailError(null);
    try {
      const end = decisionRuleEnd.trim() || undefined;
      if (demoMode) {
        setRules((prev) => [
          {
            id: `rule-demo-${Date.now()}`,
            botId: dec.botId || null,
            action,
            match: {
              tool: dec.tool || undefined,
              pattern: dec.title || undefined,
            },
            description: `${action} ${dec.tool || dec.title}`,
            hits: 0,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      } else {
        await client.createRuleFromDecision(dec.id, { action, ...(end ? { end } : {}) });
        const freshRules = await client.getApprovalRules(includeEnded);
        setRules(freshRules);
      }
      setDecisionRuleEnd('');
      setNotice(`Created "${action}" rule from decision "${dec.title}".`);
    } catch (err) {
      setDecisionDetailError(
        err instanceof Error ? err.message : `Failed to create ${action} rule from decision.`,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveTimeout = async (e: React.FormEvent) => {
    e.preventDefault();
    const clamped = Math.max(10, Math.round(waitSecondsDraft));
    setBusyKey('timeout');
    setError(null);
    try {
      if (demoMode) {
        setApprovalSettings((prev) => ({ ...prev, waitSeconds: clamped }));
      } else {
        const updated = await client.patchApprovalSettings(clamped);
        setApprovalSettings(updated);
        setWaitSecondsDraft(updated.waitSeconds);
      }
      setNotice(`Approval timeout updated to ${clamped}s.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update approval timeout.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Configure approval rules, preview 30-day impact, review AI safety checks, and inspect auto-decisions.
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {error ? <div className="error-banner">{error}</div> : null}
      {notice ? (
        <div
          className="panel-card"
          style={{ padding: '10px 12px', fontSize: 13, borderColor: 'var(--success)', color: 'var(--success)' }}
        >
          {notice}
        </div>
      ) : null}

      {/* Safety Reviewer & Approval Timeout */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 14,
        }}
      >
        <div className="panel-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <ShieldAlert size={16} color="var(--accent)" /> Safety Check Reviewer
          </h3>
          <div className="form-field">
            <label htmlFor="safety-mode">Review Mode</label>
            <select
              id="safety-mode"
              className="text-input"
              value={safety.review}
              disabled={busyKey === 'safety'}
              onChange={(e) =>
                void handlePatchSafety({ review: e.target.value as SafetySettings['review'] })
              }
            >
              <option value="off">Off</option>
              <option value="suggest">Suggest (advise on approval cards)</option>
              <option value="decide">Decide (auto-allow or deny safe/unsafe)</option>
            </select>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={safety.strict}
              disabled={busyKey === 'safety'}
              onChange={(e) => void handlePatchSafety({ strict: e.target.checked })}
            />
            Strict mode (require explicit confirmation on ambiguous risk)
          </label>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
            <span style={{ color: 'var(--text-muted)' }}>
              Reviewer brain:{' '}
              <code>
                {safety.brain
                  ? `${safety.brain.agentId ?? safety.brain.provider ?? safety.brain.kind}/${safety.brain.model ?? 'default'}`
                  : 'Default'}
              </code>
            </span>
            {safety.brain ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handlePatchSafety({ brain: null })}
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>

        <div className="panel-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Clock size={16} color="var(--accent)" /> Approval Timeout
          </h3>
          <form onSubmit={handleSaveTimeout} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="approval-wait">Wait Seconds (current: {approvalSettings.waitSeconds}s)</label>
              <input
                id="approval-wait"
                type="number"
                min={10}
                className="text-input"
                value={waitSecondsDraft}
                onChange={(e) => setWaitSecondsDraft(Number(e.target.value))}
              />
            </div>
            <div className="badge-row">
              {[30, 60, 300, 600, 3600].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`chip ${waitSecondsDraft === sec ? 'active' : ''}`}
                  onClick={() => setWaitSecondsDraft(sec)}
                >
                  {sec >= 60 ? `${sec / 60}m` : `${sec}s`}
                </button>
              ))}
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busyKey === 'timeout'}
              >
                <Save size={13} /> Save Timeout
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Rule Suggestions */}
      {suggestions.length > 0 ? (
        <div className="panel-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Sparkles size={16} color="var(--accent)" /> Suggested Rules
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {suggestions.map((sug) => (
              <div
                key={sug.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div>
                  <strong>{sug.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {sug.description} ({sug.count}× in {sug.days}d · {botName(sug.botId)})
                  </div>
                </div>
                <div className="badge-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyKey === `sug-${sug.id}`}
                    onClick={() => void handleDecideSuggestion(sug.id, true)}
                  >
                    <Check size={13} /> Accept
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyKey === `sug-${sug.id}`}
                    onClick={() => void handleDecideSuggestion(sug.id, false)}
                  >
                    <X size={13} /> Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Create Rule + 30-day Preview */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Plus size={16} color="var(--accent)" /> New Approval Rule
        </h3>
        <form onSubmit={handleCreateRule} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: 10,
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-bot">Bot Scope</label>
              <select
                id="rule-bot"
                className="text-input"
                value={ruleBotId}
                onChange={(e) => setRuleBotId(e.target.value)}
              >
                <option value="">All bots</option>
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-action">Action</label>
              <select
                id="rule-action"
                className="text-input"
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value as ApprovalRule['action'])}
              >
                <option value="allow">Allow</option>
                <option value="deny">Deny</option>
                <option value="ask">Ask</option>
              </select>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-kind">Kind</label>
              <input
                id="rule-kind"
                className="text-input"
                placeholder="shell, mcp, site"
                value={ruleKind}
                onChange={(e) => setRuleKind(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-server">Server (optional)</label>
              <input
                id="rule-server"
                className="text-input"
                placeholder="MCP server"
                value={ruleServer}
                onChange={(e) => setRuleServer(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-tool">Tool (optional)</label>
              <input
                id="rule-tool"
                className="text-input"
                placeholder="Tool name"
                value={ruleTool}
                onChange={(e) => setRuleTool(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-pattern">Pattern</label>
              <input
                id="rule-pattern"
                className="text-input"
                placeholder="git status*"
                value={rulePattern}
                onChange={(e) => setRulePattern(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-desc">Description</label>
              <input
                id="rule-desc"
                className="text-input"
                placeholder="Human-readable reason"
                value={ruleDesc}
                onChange={(e) => setRuleDesc(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="rule-end">Expiry (optional)</label>
              <input
                id="rule-end"
                className="text-input"
                placeholder="e.g. 24h, 7d"
                value={ruleEnd}
                onChange={(e) => setRuleEnd(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={ruleExact}
                onChange={(e) => setRuleExact(e.target.checked)}
              />
              Exact match
            </label>
            <div className="badge-row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={busyKey === 'preview'}
                onClick={() => void handlePreviewRule()}
              >
                <Eye size={13} /> Preview (30 days)
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busyKey === 'create-rule'}
              >
                <Plus size={13} /> Save Rule
              </button>
            </div>
          </div>
        </form>

        {preview ? (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>
                30-Day Rule Preview: {preview.matched} matched · {preview.unclear} unclear
                {preview.unlisted ? ' (unlisted pattern)' : ''}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setPreview(null)}>
                Clear
              </button>
            </div>
            {preview.requests.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Bot</th>
                    <th>Request</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.requests.map((req) => (
                    <tr key={req.id}>
                      <td style={{ fontSize: 12 }}>{new Date(req.at).toLocaleString()}</td>
                      <td>{botName(req.botId)}</td>
                      <td>
                        <div>{req.title}</div>
                        {req.summary ? (
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{req.summary}</div>
                        ) : null}
                      </td>
                      <td><span className="approval-status-pill">{req.state}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No matching historical requests.</div>
            )}
          </div>
        ) : null}
      </div>

      {/* Existing Rules */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Approval Rules ({rules.length})</h3>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={includeEnded}
              onChange={(e) => setIncludeEnded(e.target.checked)}
            />
            Include ended
          </label>
        </div>
        {rules.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No approval rules defined.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Description / Match</th>
                <th>Bot</th>
                <th>Hits</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span
                      className={`risk-badge ${
                        r.action === 'allow' ? 'risk-low' : r.action === 'deny' ? 'risk-high' : 'risk-medium'
                      }`}
                    >
                      {r.action}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.description}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {[
                        r.match.kind && `kind=${r.match.kind}`,
                        r.match.server && `server=${r.match.server}`,
                        r.match.tool && `tool=${r.match.tool}`,
                        r.match.pattern && `pattern=${r.match.pattern}`,
                        r.match.exact && 'exact',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </td>
                  <td>{botName(r.botId)}</td>
                  <td>{r.hits ?? 0}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyKey === `del-rule-${r.id}`}
                      onClick={() => void handleDeleteRule(r)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Auto-Decisions Log */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <History size={16} color="var(--accent)" /> Auto-Decisions Log
          </h3>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Click a row to inspect details or create a rule
          </span>
        </div>

        {selectedDecision ? (
          <div
            style={{
              marginBottom: 14,
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--accent)',
              background: 'var(--bg-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14 }}>{selectedDecision.title}</strong>
                  <span
                    className={`risk-badge ${
                      selectedDecision.decision === 'allow' ? 'risk-low' : 'risk-high'
                    }`}
                  >
                    {selectedDecision.decision}
                  </span>
                  {selectedDecision.risk ? (
                    <span
                      className={`risk-badge ${
                        selectedDecision.risk === 'high'
                          ? 'risk-high'
                          : selectedDecision.risk === 'medium'
                            ? 'risk-medium'
                            : 'risk-low'
                      }`}
                    >
                      risk: {selectedDecision.risk}
                    </span>
                  ) : null}
                  {decisionDetailLoading ? (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading details…</span>
                  ) : null}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 3 }}>
                  id={selectedDecision.id} · {new Date(selectedDecision.at).toLocaleString()}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={handleCloseDecision}>
                <X size={13} /> Close
              </button>
            </div>

            {decisionDetailError ? (
              <div className="error-banner" style={{ margin: 0 }}>{decisionDetailError}</div>
            ) : null}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Bot</div>
                <div>{botName(selectedDecision.botId)}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Tool</div>
                <div><code>{selectedDecision.tool || '—'}</code></div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Decided By</div>
                <div><code>{selectedDecision.by}</code></div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Reason</div>
                <div>{selectedDecision.reason || '—'}</div>
              </div>
            </div>

            {selectedDecision.summary ? (
              <div style={{ fontSize: 12.5 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>Summary</div>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    fontSize: 11.5,
                    fontFamily: 'var(--font-mono)',
                    whiteSpace: 'pre-wrap',
                    overflowX: 'auto',
                  }}
                >
                  {selectedDecision.summary}
                </pre>
              </div>
            ) : null}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                paddingTop: 8,
                borderTop: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Create Rule:</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyKey?.startsWith(`dec-rule-${selectedDecision.id}-`)}
                  onClick={() => void handleCreateRuleFromDecision(selectedDecision, 'allow')}
                >
                  <Check size={12} /> Allow
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busyKey?.startsWith(`dec-rule-${selectedDecision.id}-`)}
                  onClick={() => void handleCreateRuleFromDecision(selectedDecision, 'deny')}
                >
                  <X size={12} /> Deny
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyKey?.startsWith(`dec-rule-${selectedDecision.id}-`)}
                  onClick={() => void handleCreateRuleFromDecision(selectedDecision, 'ask')}
                >
                  <ShieldAlert size={12} /> Ask
                </button>
              </div>
              <input
                type="text"
                className="text-input"
                style={{ width: 170, fontSize: 12 }}
                placeholder="Expiry (optional, e.g. 24h)"
                value={decisionRuleEnd}
                onChange={(e) => setDecisionRuleEnd(e.target.value)}
                aria-label="Rule expiry"
              />
            </div>
          </div>
        ) : null}

        {decisions.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No automated decisions recorded yet.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Bot</th>
                <th>Action</th>
                <th>Decision</th>
                <th>By</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((d) => {
                const isSelected = selectedDecisionId === d.id;
                return (
                  <tr
                    key={d.id}
                    tabIndex={0}
                    role="button"
                    aria-expanded={isSelected}
                    onClick={() => void handleInspectDecision(d)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleInspectDecision(d);
                      }
                    }}
                    style={{
                      cursor: 'pointer',
                      background: isSelected ? 'var(--accent-soft)' : undefined,
                    }}
                  >
                    <td style={{ fontSize: 12, fontFamily: 'var(--font-mono)' }}>
                      {new Date(d.at).toLocaleString()}
                    </td>
                    <td>{botName(d.botId)}</td>
                    <td>
                      <div>{d.title}</div>
                      {d.tool ? (
                        <code style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.tool}</code>
                      ) : null}
                    </td>
                    <td>
                      <span className={`risk-badge ${d.decision === 'allow' ? 'risk-low' : 'risk-high'}`}>
                        {d.decision}
                      </span>
                    </td>
                    <td><code>{d.by}</code></td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.reason || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
