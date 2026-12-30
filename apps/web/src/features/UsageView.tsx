import { useCallback, useEffect, useState } from 'react';
import { BarChart3, DollarSign, Gauge, RefreshCw, Save } from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, ProviderLimits, SpendingState, UsageEntry, UsageReport } from '../api/types.ts';

export interface UsageViewProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
}

type RangeKey = 'today' | '7d' | '30d' | 'month';

function formatUsd(val: number): string {
  return `$${val.toFixed(val < 1 ? 4 : 2)}`;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function buildDemoUsage(range: RangeKey): UsageReport {
  const days = range === 'today' ? 1 : range === '7d' ? 7 : 14;
  const now = Date.now();
  const dayList = Array.from({ length: days }, (_, i) => {
    const dt = new Date(now - (days - 1 - i) * 86_400_000);
    const input = 12_000 + (i % 5) * 4_500;
    const output = 3_200 + (i % 4) * 1_100;
    return {
      date: dt.toISOString().slice(0, 10),
      inputTokens: input,
      outputTokens: output,
      costUsd: (input * 0.000003 + output * 0.000015),
      turns: 4 + (i % 6),
    };
  });
  const totalIn = dayList.reduce((s, d) => s + d.inputTokens, 0);
  const totalOut = dayList.reduce((s, d) => s + d.outputTokens, 0);
  const totalCost = dayList.reduce((s, d) => s + d.costUsd, 0);
  return {
    range,
    period: range,
    totalInputTokens: totalIn,
    totalOutputTokens: totalOut,
    totalCostUsd: totalCost,
    byModel: [{ model: 'claude-sonnet', inputTokens: totalIn, outputTokens: totalOut, costUsd: totalCost, turns: dayList.reduce((s, d) => s + d.turns, 0) }],
    byBot: [{ model: 'Demo Bot', inputTokens: totalIn, outputTokens: totalOut, costUsd: totalCost, turns: dayList.reduce((s, d) => s + d.turns, 0) }],
    byProvider: [{ model: 'anthropic', inputTokens: totalIn, outputTokens: totalOut, costUsd: totalCost, turns: dayList.reduce((s, d) => s + d.turns, 0) }],
    byRoutine: [],
    days: dayList,
  };
}

function BreakdownTable({ title, rows, labelHeader }: { title: string; rows: UsageEntry[]; labelHeader: string }) {
  return (
    <div className="panel-card" style={{ padding: 14 }}>
      <h3 style={{ marginBottom: 8 }}>{title}</h3>
      {rows.length === 0 ? (
        <div className="stage-subtitle">No data for this range.</div>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>{labelHeader}</th>
              <th>Input</th>
              <th>Output</th>
              <th>Turns</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.model}>
                <td style={{ fontWeight: 600 }}>{row.model}</td>
                <td>{formatTokens(row.inputTokens)}</td>
                <td>{formatTokens(row.outputTokens)}</td>
                <td>{row.turns}</td>
                <td>{formatUsd(row.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function UsageView({ client, bots, demoMode }: UsageViewProps) {
  const [range, setRange] = useState<RangeKey>('7d');
  const [chartMetric, setChartMetric] = useState<'cost' | 'tokens'>('cost');
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);

  const [limits, setLimits] = useState<ProviderLimits[]>([]);
  const [loadingLimits, setLoadingLimits] = useState(false);

  const [spending, setSpending] = useState<SpendingState | null>(null);
  const [globalLimitDraft, setGlobalLimitDraft] = useState('');
  const [botLimitDrafts, setBotLimitDrafts] = useState<Record<string, { limit: string; fallback: boolean }>>({});
  const [savingSpend, setSavingSpend] = useState(false);

  const [prices, setPrices] = useState<{ refresh: boolean; asOf: string } | null>(null);
  const [pricesRefreshDraft, setPricesRefreshDraft] = useState(false);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [savingPrices, setSavingPrices] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const botName = useCallback(
    (botId: string) => bots.find((b) => b.id === botId)?.name ?? botId,
    [bots],
  );

  const loadUsage = useCallback(
    async (r: RangeKey) => {
      setError(null);
      if (demoMode) {
        setUsage(buildDemoUsage(r));
        return;
      }
      setLoadingUsage(true);
      try {
        setUsage(await client.getUsage(r));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load usage report.');
      } finally {
        setLoadingUsage(false);
      }
    },
    [client, demoMode],
  );

  const loadLimits = useCallback(
    async (refresh = false) => {
      if (demoMode) {
        setLimits([
          {
            id: 'anthropic',
            name: 'Anthropic',
            kind: 'api',
            status: 'ok',
            plan: 'Demo API',
            windows: [{ id: '5h', label: '5-hour window', kind: 'rate', usedPercent: 34, resetsAt: new Date(Date.now() + 7200_000).toISOString() }],
            balances: [{ currency: 'USD', remaining: 18.4, limit: 25, used: 6.6, label: 'Monthly credit' }],
          },
        ]);
        return;
      }
      setLoadingLimits(true);
      try {
        const res = await client.getUsageLimits(refresh);
        setLimits(res.providers);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load provider limits.');
      } finally {
        setLoadingLimits(false);
      }
    },
    [client, demoMode],
  );

  const syncSpendingDrafts = useCallback((state: SpendingState) => {
    setSpending(state);
    setGlobalLimitDraft(state.limitUsd !== null ? String(state.limitUsd) : '');
    const map: Record<string, { limit: string; fallback: boolean }> = {};
    for (const b of state.bots) {
      map[b.botId] = {
        limit: b.limitUsd !== null ? String(b.limitUsd) : '',
        fallback: b.usesFallback,
      };
    }
    setBotLimitDrafts(map);
  }, []);

  const loadSpending = useCallback(async () => {
    if (demoMode) {
      syncSpendingDrafts({
        limitUsd: 50,
        spentUsd: 6.6,
        resetsAt: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString(),
        bots: bots.map((b) => ({ botId: b.id, limitUsd: null, spentUsd: 1.2, usesFallback: true })),
      });
      return;
    }
    try {
      syncSpendingDrafts(await client.getSpending());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load spending limits.');
    }
  }, [bots, client, demoMode, syncSpendingDrafts]);

  const loadPrices = useCallback(async () => {
    if (demoMode) {
      const mock = { refresh: true, asOf: new Date().toISOString().slice(0, 10) };
      setPrices(mock);
      setPricesRefreshDraft(mock.refresh);
      return;
    }
    setLoadingPrices(true);
    try {
      const res = await client.getUsagePrices();
      setPrices(res);
      setPricesRefreshDraft(Boolean(res.refresh));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model pricing settings.');
    } finally {
      setLoadingPrices(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadUsage(range);
  }, [range, loadUsage]);

  useEffect(() => {
    void loadLimits(false);
    void loadSpending();
    void loadPrices();
  }, [loadLimits, loadSpending, loadPrices]);

  const handleSavePrices = async () => {
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      const next = { refresh: pricesRefreshDraft, asOf: new Date().toISOString().slice(0, 10) };
      setPrices(next);
      setStatusMsg('Demo mode: model pricing preference saved locally.');
      return;
    }
    setSavingPrices(true);
    try {
      const updated = await client.putUsagePrices(pricesRefreshDraft);
      setPrices(updated);
      setPricesRefreshDraft(Boolean(updated.refresh));
      setStatusMsg('Model pricing settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save model pricing settings.');
    } finally {
      setSavingPrices(false);
    }
  };

  const handleSaveGlobalSpending = async () => {
    setError(null);
    setStatusMsg(null);
    const parsed = globalLimitDraft.trim() === '' ? null : Number.parseFloat(globalLimitDraft);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
      setError('Global limit must be a non-negative number or blank for unlimited.');
      return;
    }
    if (demoMode) {
      setStatusMsg('Demo mode: global spending limit updated locally.');
      return;
    }
    setSavingSpend(true);
    try {
      syncSpendingDrafts(await client.patchSpending({ limitUsd: parsed }));
      setStatusMsg('Global monthly spending limit saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save global spending limit.');
    } finally {
      setSavingSpend(false);
    }
  };

  const handleSaveBotSpending = async (botId: string) => {
    const draft = botLimitDrafts[botId];
    if (!draft) return;
    setError(null);
    setStatusMsg(null);
    const parsed = draft.limit.trim() === '' ? null : Number.parseFloat(draft.limit);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
      setError('Bot limit must be a non-negative number or blank.');
      return;
    }
    if (demoMode) {
      setStatusMsg(`Demo mode: spending limit for ${botName(botId)} updated locally.`);
      return;
    }
    setSavingSpend(true);
    try {
      syncSpendingDrafts(
        await client.patchSpending({ botId, limitUsd: parsed, useFallback: draft.fallback }),
      );
      setStatusMsg(`Saved spending limit for ${botName(botId)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bot spending limit.');
    } finally {
      setSavingSpend(false);
    }
  };

  const days = usage?.days ?? [];
  const maxVal = Math.max(
    0.0001,
    ...days.map((d) => (chartMetric === 'cost' ? d.costUsd : d.inputTokens + d.outputTokens)),
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <BarChart3 size={20} color="var(--accent)" />
          <div>
            <h2>Usage &amp; Spending</h2>
            <div className="stage-subtitle">Tokens, estimated costs, provider quotas &amp; monthly budgets</div>
          </div>
        </div>
        <div className="badge-row">
          {(['today', '7d', '30d', 'month'] as RangeKey[]).map((r) => (
            <button
              key={r}
              type="button"
              className={`chip ${range === r ? 'active' : ''}`}
              onClick={() => setRange(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </header>

      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error ? <div className="error-banner" style={{ marginBottom: 0 }}>{error}</div> : null}
        {statusMsg ? (
          <div style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--accent-soft)', border: '1px solid var(--border)', fontSize: 12.5 }}>
            {statusMsg}
          </div>
        ) : null}

        {/* KPI Cards */}
        <div className="kv-grid">
          <div className="kv-tile">
            <div className="k">Input Tokens</div>
            <div className="v">{loadingUsage ? '…' : formatTokens(usage?.totalInputTokens ?? 0)}</div>
          </div>
          <div className="kv-tile">
            <div className="k">Output Tokens</div>
            <div className="v">{loadingUsage ? '…' : formatTokens(usage?.totalOutputTokens ?? 0)}</div>
          </div>
          <div className="kv-tile">
            <div className="k">Estimated Cost</div>
            <div className="v">{loadingUsage ? '…' : formatUsd(usage?.totalCostUsd ?? 0)}</div>
          </div>
          <div className="kv-tile">
            <div className="k">Active Range</div>
            <div className="v" style={{ textTransform: 'uppercase' }}>{range}</div>
          </div>
        </div>

        {/* SVG Daily Bar Chart */}
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Daily {chartMetric === 'cost' ? 'Cost (USD)' : 'Tokens'}</h3>
            <div className="badge-row">
              <button type="button" className={`chip ${chartMetric === 'cost' ? 'active' : ''}`} onClick={() => setChartMetric('cost')}>
                Cost
              </button>
              <button type="button" className={`chip ${chartMetric === 'tokens' ? 'active' : ''}`} onClick={() => setChartMetric('tokens')}>
                Tokens
              </button>
            </div>
          </div>
          {days.length === 0 ? (
            <div className="stage-subtitle">No daily breakdown available for this range.</div>
          ) : (
            <svg
              viewBox="0 0 640 190"
              style={{ width: '100%', height: 190, display: 'block' }}
              role="img"
              aria-label={`Daily ${chartMetric} bar chart`}
            >
              <line x1="36" y1="154" x2="628" y2="154" stroke="var(--border)" strokeWidth="1" />
              {days.map((d, idx) => {
                const rawVal = chartMetric === 'cost' ? d.costUsd : d.inputTokens + d.outputTokens;
                const slot = 584 / days.length;
                const barW = Math.max(6, slot * 0.65);
                const x = 40 + idx * slot + (slot - barW) / 2;
                const barH = Math.max(2, (rawVal / maxVal) * 130);
                const y = 154 - barH;
                const label = d.date.slice(5);
                const showLabel = days.length <= 14 || idx % Math.ceil(days.length / 10) === 0;
                return (
                  <g key={d.date}>
                    <rect x={x} y={y} width={barW} height={barH} rx="4" fill="var(--accent)">
                      <title>
                        {d.date}: {chartMetric === 'cost' ? formatUsd(d.costUsd) : `${formatTokens(rawVal)} tokens`} ({d.turns} turns)
                      </title>
                    </rect>
                    {showLabel ? (
                      <text x={x + barW / 2} y="172" textAnchor="middle" fontSize="10" fill="var(--text-muted)">
                        {label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Breakdown Tables */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
          <BreakdownTable title="By Model" labelHeader="Model" rows={usage?.byModel ?? []} />
          <BreakdownTable title="By Bot" labelHeader="Bot" rows={usage?.byBot ?? []} />
          <BreakdownTable title="By Provider" labelHeader="Provider" rows={usage?.byProvider ?? []} />
          <BreakdownTable title="By Routine" labelHeader="Routine" rows={usage?.byRoutine ?? []} />
        </div>

        {/* Provider Plan Limits & Balances */}
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Gauge size={16} color="var(--accent)" /> Provider Plan Limits &amp; Balances
            </h3>
            <button
              type="button"
              className="btn btn-sm"
              disabled={loadingLimits}
              onClick={() => void loadLimits(true)}
            >
              <RefreshCw size={12} /> {loadingLimits ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {limits.length === 0 ? (
            <div className="stage-subtitle">No provider limits reported yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {limits.map((p) => (
                <div key={p.id} style={{ padding: 12, borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={`status-dot ${p.status === 'error' ? 'fail' : p.status === 'not_reported' ? 'warn' : ''}`} />
                      <strong>{p.name}</strong>
                      {p.plan ? <span className="chip">{p.plan}</span> : null}
                      <span className="chip">{p.kind}</span>
                    </div>
                    <span className="stage-subtitle">{p.status}</span>
                  </div>
                  {p.error ? <div className="stage-subtitle" style={{ color: 'var(--danger)' }}>{p.error}</div> : null}
                  {p.hint ? <div className="stage-subtitle">{p.hint}</div> : null}
                  {p.windows.map((w) => {
                    const pct = Math.min(100, Math.max(0, w.usedPercent));
                    return (
                      <div key={w.id} style={{ marginTop: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span>{w.label}</span>
                          <span className="stage-subtitle">
                            {pct.toFixed(0)}% used{w.resetsAt ? ` • resets ${new Date(w.resetsAt).toLocaleString()}` : ''}
                          </span>
                        </div>
                        <div style={{ width: '100%', height: 8, borderRadius: 99, background: 'var(--bg-elevated)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              background: pct > 90 ? 'var(--danger)' : pct > 75 ? 'var(--warn)' : 'var(--accent)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {p.balances.length > 0 ? (
                    <div className="badge-row" style={{ marginTop: 8 }}>
                      {p.balances.map((b, i) => (
                        <span key={i} className="chip">
                          {b.label}:{' '}
                          {b.remaining !== null && b.remaining !== undefined
                            ? `${b.remaining.toFixed(2)} ${b.currency} left`
                            : `${(b.used ?? 0).toFixed(2)} ${b.currency} used`}
                          {b.limit ? ` / ${b.limit.toFixed(2)}` : ''}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Monthly Spending Limits Editor */}
        <div className="panel-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <DollarSign size={16} color="var(--accent)" /> Monthly Spending Limits
          </h3>
          {spending ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 }}>
                <div className="form-field" style={{ marginBottom: 0, width: 220 }}>
                  <label htmlFor="spend-global">Global Limit (USD, blank = unlimited)</label>
                  <input
                    id="spend-global"
                    type="number"
                    min={0}
                    step="0.5"
                    className="text-input"
                    value={globalLimitDraft}
                    onChange={(e) => setGlobalLimitDraft(e.target.value)}
                    placeholder="Unlimited"
                  />
                </div>
                <button
                  type="button"
                  className="btn-caramel"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  disabled={savingSpend}
                  onClick={() => void handleSaveGlobalSpending()}
                >
                  <Save size={13} /> Save Global
                </button>
                <div className="stage-subtitle" style={{ marginLeft: 'auto' }}>
                  Spent this month: <strong>{formatUsd(spending.spentUsd)}</strong> • Resets{' '}
                  {new Date(spending.resetsAt).toLocaleDateString()}
                </div>
              </div>

              {spending.bots.length > 0 ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Bot</th>
                      <th>Spent</th>
                      <th>Monthly Limit (USD)</th>
                      <th>Use Fallback</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {spending.bots.map((b) => {
                      const draft = botLimitDrafts[b.botId] ?? {
                        limit: b.limitUsd !== null ? String(b.limitUsd) : '',
                        fallback: b.usesFallback,
                      };
                      return (
                        <tr key={b.botId}>
                          <td style={{ fontWeight: 600 }}>{botName(b.botId)}</td>
                          <td>{formatUsd(b.spentUsd)}</td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              className="text-input"
                              style={{ width: 130, padding: '5px 8px', fontSize: 13 }}
                              value={draft.limit}
                              placeholder="Unlimited"
                              onChange={(e) =>
                                setBotLimitDrafts((prev) => ({
                                  ...prev,
                                  [b.botId]: { ...draft, limit: e.target.value },
                                }))
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="checkbox"
                              checked={draft.fallback}
                              onChange={(e) =>
                                setBotLimitDrafts((prev) => ({
                                  ...prev,
                                  [b.botId]: { ...draft, fallback: e.target.checked },
                                }))
                              }
                              aria-label={`Use fallback for ${botName(b.botId)}`}
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={savingSpend}
                              onClick={() => void handleSaveBotSpending(b.botId)}
                            >
                              Save
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="stage-subtitle">No per-bot limits configured.</div>
              )}
            </div>
          ) : (
            <div className="stage-subtitle">Loading spending settings…</div>
          )}
        </div>
        {/* Model Pricing */}
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
              <DollarSign size={16} color="var(--accent)" /> Model Pricing
            </h3>
            <button
              type="button"
              className="btn btn-sm"
              disabled={loadingPrices}
              onClick={() => void loadPrices()}
            >
              <RefreshCw size={12} /> {loadingPrices ? 'Loading…' : 'Reload'}
            </button>
          </div>
          {prices ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={pricesRefreshDraft}
                  onChange={(e) => setPricesRefreshDraft(e.target.checked)}
                />
                Refresh pricing automatically
              </label>
              <span className="stage-subtitle">
                As of: <strong>{prices.asOf || '—'}</strong>
              </span>
              <button
                type="button"
                className="btn-caramel"
                style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                disabled={savingPrices}
                onClick={() => void handleSavePrices()}
              >
                <Save size={13} /> {savingPrices ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : (
            <div className="stage-subtitle">Loading model pricing…</div>
          )}
        </div>
      </div>
    </div>
  );
}
