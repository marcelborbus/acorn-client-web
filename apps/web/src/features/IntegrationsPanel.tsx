import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  LogIn,
  Mail,
  MessageSquare,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  Bot,
  CalendarOverview,
  Channel,
  Connection,
  ConnectionTemplate,
  MailOverview,
} from '../api/types.ts';

export interface IntegrationsPanelProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
}

const DEMO_CATALOG: ConnectionTemplate[] = [
  {
    id: 'github',
    name: 'GitHub MCP',
    description: 'Issues, PRs, repositories, and code search.',
    auth: 'header',
    secrets: ['GITHUB_TOKEN'],
  },
  {
    id: 'filesystem',
    name: 'Filesystem MCP',
    description: 'Local stdio server for reading project files.',
    auth: 'none',
  },
];

const DEMO_CONNECTIONS: Connection[] = [
  {
    id: 'conn-demo-1',
    name: 'GitHub MCP',
    transport: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    botIds: null,
    status: 'ok',
    auth: 'header',
    tools: [
      { name: 'list_issues', description: 'List repository issues', readOnly: true },
      { name: 'create_pull_request', description: 'Open a pull request', readOnly: false },
    ],
  },
];

function statusBadgeClass(status: string): string {
  if (status === 'ok' || status === 'connected' || status === 'ready') return 'risk-low';
  if (status === 'needs_auth' || status === 'pending' || status === 'warn') return 'risk-medium';
  return 'risk-high';
}

function parseOAuthCallbackInput(raw: string, fallbackState?: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const payload: Record<string, unknown> = {};
  if (fallbackState) payload.state = fallbackState;
  if (!trimmed) return payload;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.includes('?')) {
    payload.url = trimmed;
    payload.callback = trimmed;
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `http://localhost/${trimmed.replace(/^\//, '')}`);
      const code = parsed.searchParams.get('code');
      const state = parsed.searchParams.get('state');
      if (code) payload.code = code;
      if (state) payload.state = state;
    } catch {
      // Keep raw callback/url
    }
  } else {
    payload.code = trimmed;
  }
  return payload;
}

export function ConnectionsPanel({ client, bots, demoMode }: IntegrationsPanelProps) {
  const [catalog, setCatalog] = useState<ConnectionTemplate[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [oauthInfo, setOauthInfo] = useState<{ connId: string; url: string; state: string; callback: string } | null>(null);
  const [oauthCallbackInput, setOauthCallbackInput] = useState('');
  const [oauthStateInput, setOauthStateInput] = useState('');
  const [showManualOAuth, setShowManualOAuth] = useState(false);

  const [transport, setTransport] = useState<'http' | 'stdio'>('http');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [command, setCommand] = useState('');
  const [argsText, setArgsText] = useState('');
  const [auth, setAuth] = useState<'none' | 'oauth' | 'header' | 'env'>('none');
  const [selectedBotIds, setSelectedBotIds] = useState<string[]>([]);
  const [allBots, setAllBots] = useState(true);

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setCatalog(DEMO_CATALOG);
      setConnections(DEMO_CONNECTIONS);
      setLoading(false);
      return;
    }
    try {
      const [cat, list] = await Promise.all([
        client.getConnectionCatalog(),
        client.getConnections(),
      ]);
      setCatalog(cat);
      setConnections(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load MCP connections.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyTemplate = (tpl: ConnectionTemplate) => {
    setName(tpl.name);
    if (tpl.auth === 'oauth' || tpl.auth === 'header' || tpl.auth === 'env' || tpl.auth === 'none') {
      setAuth(tpl.auth);
    }
    setNotice(`Template "${tpl.name}" loaded into the form below.`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Connection name is required.');
      return;
    }
    if (transport === 'http' && !url.trim()) {
      setError('HTTP MCP server URL is required.');
      return;
    }
    if (transport === 'stdio' && !command.trim()) {
      setError('stdio command is required.');
      return;
    }
    setBusyKey('create');
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        transport,
        auth,
        botIds: allBots ? null : selectedBotIds,
      };
      if (transport === 'http') {
        payload.url = url.trim();
      } else {
        payload.command = command.trim();
        payload.args = argsText.trim() ? argsText.trim().split(/\s+/) : [];
      }
      if (demoMode) {
        setConnections((prev) => [
          ...prev,
          {
            id: `conn-demo-${Date.now()}`,
            name: name.trim(),
            transport,
            url: transport === 'http' ? url.trim() : undefined,
            command: transport === 'stdio' ? command.trim() : undefined,
            args: transport === 'stdio' && argsText.trim() ? argsText.trim().split(/\s+/) : undefined,
            botIds: allBots ? null : selectedBotIds,
            status: 'unknown',
            auth,
            tools: [],
          },
        ]);
      } else {
        const created = await client.createConnection(payload);
        setConnections((prev) => [...prev, created]);
      }
      setName('');
      setUrl('');
      setCommand('');
      setArgsText('');
      setNotice('MCP connection added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create connection.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTest = async (id: string) => {
    setBusyKey(`test-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setConnections((prev) =>
          prev.map((c) => (c.id === id ? { ...c, status: 'ok' } : c)),
        );
      } else {
        const updated = await client.testConnection(id);
        setConnections((prev) => prev.map((c) => (c.id === id ? updated : c)));
      }
      setNotice('Connection tested.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartOAuth = async (id: string) => {
    setBusyKey(`oauth-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setOauthInfo({
          connId: id,
          url: 'https://example.com/oauth/authorize',
          state: 'demo-state-token',
          callback: 'http://localhost/callback',
        });
        setOauthStateInput('demo-state-token');
      } else {
        const res = await client.startConnectionOAuth(id);
        setOauthInfo({ connId: id, url: res.url, state: res.state, callback: res.callback });
        setOauthStateInput(res.state || '');
      }
      setOauthCallbackInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start OAuth flow.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleFinishOAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oauthCallbackInput.trim()) {
      setError('Paste the callback URL or authorization code to finish OAuth.');
      return;
    }
    setBusyKey('oauth-finish');
    setError(null);
    try {
      const payload = parseOAuthCallbackInput(
        oauthCallbackInput,
        oauthStateInput.trim() || oauthInfo?.state || undefined,
      );
      if (demoMode) {
        if (oauthInfo?.connId) {
          setConnections((prev) =>
            prev.map((c) => (c.id === oauthInfo.connId ? { ...c, status: 'ok' } : c)),
          );
        }
        setNotice('OAuth flow finished (demo).');
      } else {
        await client.finishConnectionOAuth(payload);
        const list = await client.getConnections();
        setConnections(list);
        setNotice('OAuth authorization finished.');
      }
      setOauthInfo(null);
      setOauthCallbackInput('');
      setOauthStateInput('');
      setShowManualOAuth(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finish OAuth flow.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (conn: Connection) => {
    if (!window.confirm(`Delete MCP connection "${conn.name}"?`)) return;
    setBusyKey(`del-${conn.id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteConnection(conn.id);
      setConnections((prev) => prev.filter((c) => c.id !== conn.id));
      setNotice(`Connection "${conn.name}" deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete connection.');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleBotId = (botId: string) => {
    setSelectedBotIds((prev) =>
      prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId],
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Install HTTP or stdio MCP tool servers, run OAuth flows, and test discovered tools.
        </div>
        <div className="badge-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowManualOAuth((v) => !v)}
          >
            <KeyRound size={13} /> Finish OAuth
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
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

      {oauthInfo || showManualOAuth ? (
        <div className="panel-card" style={{ borderColor: 'var(--accent)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>{oauthInfo ? 'OAuth Authorization Ready' : 'Finish Connection OAuth Manually'}</strong>
              {oauthInfo ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                  Callback: <code>{oauthInfo.callback}</code>
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                  Paste a callback URL or authorization code returned by your provider.
                </div>
              )}
            </div>
            <div className="badge-row">
              {oauthInfo ? (
                <a
                  className="btn btn-primary btn-sm"
                  href={oauthInfo.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={13} /> Open Authorization
                </a>
              ) : null}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setOauthInfo(null);
                  setShowManualOAuth(false);
                }}
              >
                Close
              </button>
            </div>
          </div>

          <form
            onSubmit={handleFinishOAuth}
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(220px, 2fr) minmax(140px, 1fr) auto',
              gap: 8,
              alignItems: 'end',
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="conn-oauth-callback">Callback URL or Authorization Code</label>
              <input
                id="conn-oauth-callback"
                className="text-input"
                placeholder="http://localhost/callback?code=...&state=..."
                value={oauthCallbackInput}
                onChange={(e) => setOauthCallbackInput(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="conn-oauth-state">State (optional)</label>
              <input
                id="conn-oauth-state"
                className="text-input"
                placeholder="OAuth state token"
                value={oauthStateInput}
                onChange={(e) => setOauthStateInput(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ height: 38 }}
              disabled={busyKey === 'oauth-finish'}
            >
              Finish OAuth
            </button>
          </form>
        </div>
      ) : null}

      {/* Catalog Browser */}
      {catalog.length > 0 ? (
        <div className="panel-card">
          <h3>Catalog</h3>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 10,
            }}
          >
            {catalog.map((tpl) => (
              <div
                key={tpl.id}
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{tpl.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {tpl.description}
                  </div>
                  <div className="badge-row" style={{ marginTop: 6 }}>
                    {tpl.auth ? <span className="approval-status-pill">{tpl.auth}</span> : null}
                    {(tpl.secrets ?? []).map((s) => (
                      <code key={s} style={{ fontSize: 11 }}>{s}</code>
                    ))}
                  </div>
                </div>
                <div>
                  <button type="button" className="btn btn-sm" onClick={() => applyTemplate(tpl)}>
                    Use template
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Add Connection */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Plug size={16} color="var(--accent)" /> Add MCP Connection
        </h3>
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="badge-row">
            <button
              type="button"
              className={`chip ${transport === 'http' ? 'active' : ''}`}
              onClick={() => setTransport('http')}
            >
              HTTP
            </button>
            <button
              type="button"
              className={`chip ${transport === 'stdio' ? 'active' : ''}`}
              onClick={() => setTransport('stdio')}
            >
              stdio
            </button>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 10,
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="conn-name">Name</label>
              <input
                id="conn-name"
                className="text-input"
                placeholder="My MCP Server"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            {transport === 'http' ? (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="conn-url">Server URL</label>
                <input
                  id="conn-url"
                  className="text-input"
                  placeholder="https://example.com/mcp"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
            ) : (
              <>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="conn-cmd">Command</label>
                  <input
                    id="conn-cmd"
                    className="text-input"
                    placeholder="npx"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="conn-args">Arguments</label>
                  <input
                    id="conn-args"
                    className="text-input"
                    placeholder="-y @modelcontextprotocol/server-filesystem ."
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                  />
                </div>
              </>
            )}
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="conn-auth">Auth</label>
              <select
                id="conn-auth"
                className="text-input"
                value={auth}
                onChange={(e) => setAuth(e.target.value as Connection['auth'])}
              >
                <option value="none">None</option>
                <option value="oauth">OAuth</option>
                <option value="header">Header / Secret</option>
                <option value="env">Env Variable</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={allBots}
                onChange={(e) => setAllBots(e.target.checked)}
              />
              Available to all bots
            </label>
            {!allBots
              ? bots.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`chip ${selectedBotIds.includes(b.id) ? 'active' : ''}`}
                    onClick={() => toggleBotId(b.id)}
                  >
                    {b.name}
                  </button>
                ))
              : null}
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ marginLeft: 'auto' }}
              disabled={busyKey === 'create'}
            >
              <Plus size={13} /> Add Connection
            </button>
          </div>
        </form>
      </div>

      {/* Installed Connections */}
      <div className="panel-card">
        <h3>Installed Connections ({connections.length})</h3>
        {connections.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No MCP connections installed yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {connections.map((conn) => {
              const isExpanded = expandedId === conn.id;
              return (
                <div
                  key={conn.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{conn.name}</strong>
                        <span className={`risk-badge ${statusBadgeClass(conn.status)}`}>
                          {conn.status}
                        </span>
                        <span className="approval-status-pill">{conn.transport}</span>
                        <span className="approval-status-pill">{conn.auth}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 3 }}>
                        {conn.transport === 'http'
                          ? conn.url
                          : `${conn.command ?? ''} ${(conn.args ?? []).join(' ')}`.trim()}
                      </div>
                      {conn.lastError ? (
                        <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 4 }}>
                          {conn.lastError}
                        </div>
                      ) : null}
                    </div>
                    <div className="badge-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setExpandedId(isExpanded ? null : conn.id)}
                      >
                        <Wrench size={12} /> Tools ({conn.tools.length})
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `test-${conn.id}`}
                        onClick={() => void handleTest(conn.id)}
                      >
                        Test
                      </button>
                      {conn.auth === 'oauth' || conn.status === 'needs_auth' ? (
                        <button
                          type="button"
                          className="btn btn-caramel btn-sm"
                          disabled={busyKey === `oauth-${conn.id}`}
                          onClick={() => void handleStartOAuth(conn.id)}
                        >
                          <KeyRound size={12} /> OAuth
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyKey === `del-${conn.id}`}
                        onClick={() => void handleDelete(conn)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  {isExpanded ? (
                    <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                      {conn.tools.length === 0 ? (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          No tools discovered yet. Click Test to probe this connection.
                        </div>
                      ) : (
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Tool</th>
                              <th>Description</th>
                              <th>Flags</th>
                            </tr>
                          </thead>
                          <tbody>
                            {conn.tools.map((t) => (
                              <tr key={t.name}>
                                <td><code>{t.name}</code></td>
                                <td style={{ color: 'var(--text-muted)' }}>{t.description || '—'}</td>
                                <td>
                                  <div className="badge-row">
                                    {t.readOnly ? <span className="risk-badge risk-low">read-only</span> : null}
                                    {t.destructive ? <span className="risk-badge risk-high">destructive</span> : null}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function ChannelsMailPanel({ client, bots, demoMode }: IntegrationsPanelProps) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [mail, setMail] = useState<MailOverview | null>(null);
  const [calendars, setCalendars] = useState<CalendarOverview | null>(null);

  // Channel form
  const [chKind, setChKind] = useState<'telegram' | 'slack' | 'email'>('telegram');
  const [chName, setChName] = useState('');
  const [chBotId, setChBotId] = useState(bots[0]?.id ?? '');
  const [chToken, setChToken] = useState('');
  const [chAppToken, setChAppToken] = useState('');
  const [chEmailFrom, setChEmailFrom] = useState('');
  const [slackManifest, setSlackManifest] = useState<{ manifest: string; createUrl: string } | null>(null);
  const [channelActionResult, setChannelActionResult] = useState<{
    channelId: string;
    label: string;
    url?: string;
    code?: string;
    raw?: Record<string, unknown>;
  } | null>(null);

  // Mail form
  const [mailAddr, setMailAddr] = useState('');
  const [mailName, setMailName] = useState('');
  const [mailAuth, setMailAuth] = useState<'password' | 'microsoft'>('password');
  const [mailPassword, setMailPassword] = useState('');
  const [mailImapHost, setMailImapHost] = useState('');
  const [mailSmtpHost, setMailSmtpHost] = useState('');
  const [mailLookupResult, setMailLookupResult] = useState<Record<string, unknown> | null>(null);
  const [mailKeepDaysDraft, setMailKeepDaysDraft] = useState<number>(30);
  const [msOAuthInfo, setMsOAuthInfo] = useState<{
    url?: string;
    code?: string;
    state?: string;
    callback?: string;
    raw?: Record<string, unknown>;
  } | null>(null);
  const [msOAuthInput, setMsOAuthInput] = useState('');
  const [msOAuthState, setMsOAuthState] = useState('');
  const [showMsFinish, setShowMsFinish] = useState(false);

  // Calendar form
  const [calProvider, setCalProvider] = useState('');
  const [calName, setCalName] = useState('');
  const [calServer, setCalServer] = useState('');
  const [calUser, setCalUser] = useState('');
  const [calPassword, setCalPassword] = useState('');

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const botName = (id: string) => bots.find((b) => b.id === id)?.name ?? id;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setChannels([
        {
          id: 'ch-demo-tg',
          kind: 'telegram',
          name: 'Demo Telegram',
          botId: bots[0]?.id ?? '',
          enabled: true,
          status: { state: 'ok', message: 'Connected (demo)' },
          telegram: {
            botUsername: 'acorn_demo_bot',
            linkCode: 'DEMO-42',
            chats: [{ id: 'tg-chat-1', name: 'Personal DM' }],
          },
        },
      ]);
      setMail({ accounts: [], keepDays: 30, keepChoices: [7, 30, 90] });
      setMailKeepDaysDraft(30);
      setCalendars({
        accounts: [],
        providers: [
          { id: 'icloud', name: 'iCloud', server: 'https://caldav.icloud.com', userLabel: 'Apple ID' },
          { id: 'nextcloud', name: 'Nextcloud', server: 'https://cloud.example.com/remote.php/dav', userLabel: 'Username' },
        ],
      });
      setLoading(false);
      return;
    }
    try {
      const [ch, m, c] = await Promise.all([
        client.getChannels(),
        client.getMailOverview(),
        client.getCalendarsOverview(),
      ]);
      setChannels(ch);
      setMail(m);
      setMailKeepDaysDraft(m.keepDays);
      setCalendars(c);
      if (!calProvider && c.providers.length > 0) {
        setCalProvider(c.providers[0].id);
        setCalServer(c.providers[0].server);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load channels, mail, or calendars.');
    } finally {
      setLoading(false);
    }
  }, [calProvider, client, demoMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!chBotId && bots.length > 0) setChBotId(bots[0].id);
  }, [bots, chBotId]);

  const handleLoadSlackManifest = async () => {
    if (!chBotId) {
      setError('Select a bot first to generate a Slack manifest.');
      return;
    }
    setBusyKey('slack-manifest');
    setError(null);
    try {
      if (demoMode) {
        setSlackManifest({
          manifest: JSON.stringify({ display_information: { name: 'Acorn Demo' } }, null, 2),
          createUrl: 'https://api.slack.com/apps?new_app=1',
        });
      } else {
        const res = await client.getSlackManifest(chBotId);
        setSlackManifest(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Slack manifest.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chBotId) {
      setError('Select a target bot for this channel.');
      return;
    }
    setBusyKey('create-channel');
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        kind: chKind,
        name: chName.trim() || `${chKind} channel`,
        botId: chBotId,
      };
      if (chKind === 'telegram' && chToken.trim()) payload.token = chToken.trim();
      if (chKind === 'slack') {
        if (chToken.trim()) payload.botToken = chToken.trim();
        if (chAppToken.trim()) payload.appToken = chAppToken.trim();
      }
      if (chKind === 'email' && chEmailFrom.trim()) payload.fromAddress = chEmailFrom.trim();
      if (demoMode) {
        setChannels((prev) => [
          ...prev,
          {
            id: `ch-demo-${Date.now()}`,
            kind: chKind,
            name: String(payload.name),
            botId: chBotId,
            enabled: true,
            status: { state: 'ok', message: 'Demo channel configured' },
          },
        ]);
      } else {
        const created = await client.createChannel(payload);
        setChannels((prev) => [...prev, created]);
      }
      setChName('');
      setChToken('');
      setChAppToken('');
      setChEmailFrom('');
      setNotice('Channel added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create channel.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestChannel = async (id: string) => {
    setBusyKey(`test-ch-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setNotice('Demo channel test succeeded.');
      } else {
        const res = await client.testChannel(id);
        setNotice(res.message || (res.ok ? 'Channel test succeeded.' : 'Channel test failed.'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Channel test failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteChannelChat = async (channelId: string, chatId: string, chatName: string) => {
    if (!window.confirm(`Remove linked chat "${chatName}"?`)) return;
    setBusyKey(`del-ch-chat-${channelId}-${chatId}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteChannelChat(channelId, chatId);
      setChannels((prev) =>
        prev.map((c) =>
          c.id === channelId && c.telegram?.chats
            ? {
                ...c,
                telegram: {
                  ...c.telegram,
                  chats: c.telegram.chats.filter((chat) => chat.id !== chatId),
                },
              }
            : c,
        ),
      );
      setNotice(`Removed chat "${chatName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove linked chat.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleLinkChannel = async (ch: Channel) => {
    setBusyKey(`link-ch-${ch.id}`);
    setError(null);
    try {
      if (demoMode) {
        setChannelActionResult({
          channelId: ch.id,
          label: `Link ${ch.name}`,
          code: 'DEMO-LINK-99',
          url: 'https://t.me/acorn_demo_bot?start=DEMO-LINK-99',
        });
        setNotice(`Generated link code for "${ch.name}" (demo).`);
      } else {
        const res = await client.linkChannel(ch.id, {});
        setChannelActionResult({
          channelId: ch.id,
          label: `Link ${ch.name}`,
          url: typeof res.url === 'string' ? res.url : undefined,
          code: typeof res.code === 'string' ? res.code : typeof res.linkCode === 'string' ? res.linkCode : undefined,
          raw: res,
        });
        const list = await client.getChannels();
        setChannels(list);
        setNotice(`Link initiated for "${ch.name}".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link channel.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSigninChannel = async (ch: Channel) => {
    setBusyKey(`signin-ch-${ch.id}`);
    setError(null);
    try {
      if (demoMode) {
        setChannelActionResult({
          channelId: ch.id,
          label: `Sign In ${ch.name}`,
          url: 'https://example.com/channel/signin',
          code: 'SIGNIN-DEMO',
        });
        setNotice(`Sign-in flow started for "${ch.name}" (demo).`);
      } else {
        const res = await client.signinChannel(ch.id, {});
        setChannelActionResult({
          channelId: ch.id,
          label: `Sign In ${ch.name}`,
          url: typeof res.url === 'string' ? res.url : undefined,
          code: typeof res.code === 'string' ? res.code : typeof res.userCode === 'string' ? res.userCode : undefined,
          raw: res,
        });
        const list = await client.getChannels();
        setChannels(list);
        setNotice(`Sign-in started for "${ch.name}".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start channel sign-in.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteChannel = async (ch: Channel) => {
    if (!window.confirm(`Delete channel "${ch.name}"?`)) return;
    setBusyKey(`del-ch-${ch.id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteChannel(ch.id);
      setChannels((prev) => prev.filter((c) => c.id !== ch.id));
      setNotice(`Channel "${ch.name}" deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete channel.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleLookupMail = async () => {
    if (!mailAddr.trim()) return;
    setBusyKey('mail-lookup');
    setError(null);
    try {
      if (demoMode) {
        setMailLookupResult({ imap: { host: 'imap.example.com', port: 993 }, smtp: { host: 'smtp.example.com', port: 587 } });
        setMailImapHost('imap.example.com');
        setMailSmtpHost('smtp.example.com');
      } else {
        const res = await client.lookupMail(mailAddr.trim());
        setMailLookupResult(res);
        const imap = res.imap as { host?: string } | undefined;
        const smtp = res.smtp as { host?: string } | undefined;
        if (imap?.host) setMailImapHost(imap.host);
        if (smtp?.host) setMailSmtpHost(smtp.host);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mail server lookup failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailAddr.trim()) {
      setError('Email address is required.');
      return;
    }
    setBusyKey('create-mail');
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        address: mailAddr.trim(),
        name: mailName.trim() || undefined,
        auth: mailAuth,
        password: mailAuth === 'password' ? mailPassword : undefined,
        imapHost: mailImapHost.trim() || undefined,
        smtpHost: mailSmtpHost.trim() || undefined,
        botIds: bots.map((b) => b.id),
      };
      if (demoMode) {
        setMail((prev) => ({
          keepDays: prev?.keepDays ?? 30,
          keepChoices: prev?.keepChoices ?? [7, 30, 90],
          accounts: [
            ...(prev?.accounts ?? []),
            {
              id: `mail-demo-${Date.now()}`,
              address: mailAddr.trim(),
              name: mailName.trim() || undefined,
              auth: mailAuth,
              botIds: bots.map((b) => b.id),
              status: { state: 'ok', message: 'Connected (demo)' },
              mails: 0,
            },
          ],
        }));
      } else {
        const created = await client.createMailAccount(payload);
        setMail((prev) =>
          prev ? { ...prev, accounts: [...prev.accounts, created] } : prev,
        );
      }
      setMailAddr('');
      setMailName('');
      setMailPassword('');
      setMailLookupResult(null);
      setNotice('Mail account added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add mail account.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveMailSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('mail-settings');
    setError(null);
    try {
      const keepDays = Math.max(1, Math.round(mailKeepDaysDraft));
      if (demoMode) {
        setMail((prev) => (prev ? { ...prev, keepDays } : prev));
      } else {
        const res = await client.patchMailSettings({ keepDays });
        const nextKeep = typeof res.keepDays === 'number' ? res.keepDays : keepDays;
        setMail((prev) => (prev ? { ...prev, keepDays: nextKeep } : prev));
        setMailKeepDaysDraft(nextKeep);
      }
      setNotice(`Mail retention updated to ${keepDays} days.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update mail settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartMicrosoftMail = async () => {
    setBusyKey('ms-mail-start');
    setError(null);
    try {
      if (demoMode) {
        setMsOAuthInfo({
          url: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
          state: 'demo-ms-state',
          callback: 'http://localhost/api/mail/microsoft/callback',
        });
        setMsOAuthState('demo-ms-state');
        setShowMsFinish(true);
        setNotice('Microsoft 365 OAuth started (demo).');
      } else {
        const body: Record<string, unknown> = {};
        if (mailAddr.trim()) body.address = mailAddr.trim();
        if (mailName.trim()) body.name = mailName.trim();
        const res = await client.startMicrosoftMail(body);
        const stateStr = typeof res.state === 'string' ? res.state : undefined;
        setMsOAuthInfo({
          url: typeof res.url === 'string' ? res.url : undefined,
          code: typeof res.userCode === 'string' ? res.userCode : typeof res.code === 'string' ? res.code : undefined,
          state: stateStr,
          callback: typeof res.callback === 'string' ? res.callback : undefined,
          raw: res,
        });
        setMsOAuthState(stateStr ?? '');
        setShowMsFinish(true);
        setNotice('Microsoft 365 OAuth flow started.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Microsoft 365 OAuth.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleFinishMicrosoftMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msOAuthInput.trim()) {
      setError('Paste the Microsoft 365 callback URL or authorization code first.');
      return;
    }
    setBusyKey('ms-mail-finish');
    setError(null);
    try {
      const payload = parseOAuthCallbackInput(
        msOAuthInput,
        msOAuthState.trim() || msOAuthInfo?.state || undefined,
      );
      if (demoMode) {
        setNotice('Microsoft 365 OAuth finished (demo).');
      } else {
        await client.finishMicrosoftMail(payload);
        const m = await client.getMailOverview();
        setMail(m);
        setMailKeepDaysDraft(m.keepDays);
        setNotice('Microsoft 365 mailbox connected.');
      }
      setMsOAuthInfo(null);
      setMsOAuthInput('');
      setMsOAuthState('');
      setShowMsFinish(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finish Microsoft 365 OAuth.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCheckMail = async (id: string) => {
    setBusyKey(`check-mail-${id}`);
    setError(null);
    try {
      if (!demoMode) {
        const updated = await client.checkMailAccount(id);
        setMail((prev) =>
          prev
            ? { ...prev, accounts: prev.accounts.map((a) => (a.id === id ? updated : a)) }
            : prev,
        );
      }
      setNotice('Mail account checked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mail check failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteMail = async (id: string) => {
    if (!window.confirm('Delete this mail account?')) return;
    setBusyKey(`del-mail-${id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteMailAccount(id);
      setMail((prev) =>
        prev ? { ...prev, accounts: prev.accounts.filter((a) => a.id !== id) } : prev,
      );
      setNotice('Mail account deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete mail account.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calServer.trim() || !calUser.trim()) {
      setError('CalDAV server URL and username are required.');
      return;
    }
    setBusyKey('create-cal');
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        provider: calProvider || 'custom',
        name: calName.trim() || calUser.trim(),
        server: calServer.trim(),
        user: calUser.trim(),
        password: calPassword,
        botIds: bots.map((b) => b.id),
      };
      if (demoMode) {
        setCalendars((prev) =>
          prev
            ? {
                ...prev,
                accounts: [
                  ...prev.accounts,
                  {
                    id: `cal-demo-${Date.now()}`,
                    name: String(payload.name),
                    provider: String(payload.provider),
                    server: String(payload.server),
                    user: String(payload.user),
                    botIds: bots.map((b) => b.id),
                    calendars: [],
                    status: { state: 'ok', message: 'Connected (demo)' },
                  },
                ],
              }
            : prev,
        );
      } else {
        const created = await client.createCalendarAccount(payload);
        setCalendars((prev) =>
          prev ? { ...prev, accounts: [...prev.accounts, created] } : prev,
        );
      }
      setCalName('');
      setCalUser('');
      setCalPassword('');
      setNotice('Calendar account added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add calendar account.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCheckCalendar = async (id: string) => {
    setBusyKey(`check-cal-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setCalendars((prev) =>
          prev
            ? {
                ...prev,
                accounts: prev.accounts.map((a) =>
                  a.id === id ? { ...a, status: { state: 'ok', message: 'Checked (demo)' } } : a,
                ),
              }
            : prev,
        );
        setNotice('Calendar account checked (demo).');
      } else {
        await client.checkCalendarAccount(id);
        const refreshed = await client.getCalendarsOverview();
        setCalendars(refreshed);
        setNotice('Calendar account checked.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calendar check failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteCalendar = async (id: string) => {
    if (!window.confirm('Delete this calendar account?')) return;
    setBusyKey(`del-cal-${id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteCalendarAccount(id);
      setCalendars((prev) =>
        prev ? { ...prev, accounts: prev.accounts.filter((a) => a.id !== id) } : prev,
      );
      setNotice('Calendar account deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete calendar account.');
    } finally {
      setBusyKey(null);
    }
  };

  const activeProvider = calendars?.providers.find((p) => p.id === calProvider);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Connect Telegram/Slack/Email channels, IMAP/SMTP mailboxes, and CalDAV calendars.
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

      {/* Messaging Channels */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <MessageSquare size={16} color="var(--accent)" /> Messaging Channels
        </h3>
        <form onSubmit={handleCreateChannel} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          <div className="badge-row">
            {(['telegram', 'slack', 'email'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`chip ${chKind === k ? 'active' : ''}`}
                onClick={() => setChKind(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
              alignItems: 'end',
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="ch-name">Channel Name</label>
              <input
                id="ch-name"
                className="text-input"
                placeholder={`My ${chKind}`}
                value={chName}
                onChange={(e) => setChName(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="ch-bot">Target Bot</label>
              <select
                id="ch-bot"
                className="text-input"
                value={chBotId}
                onChange={(e) => setChBotId(e.target.value)}
              >
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            {chKind === 'telegram' ? (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ch-tg-tok">Bot Token</label>
                <input
                  id="ch-tg-tok"
                  type="password"
                  className="text-input"
                  placeholder="123456:ABC..."
                  value={chToken}
                  onChange={(e) => setChToken(e.target.value)}
                />
              </div>
            ) : null}
            {chKind === 'slack' ? (
              <>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="ch-sl-bot">Bot Token (xoxb-...)</label>
                  <input
                    id="ch-sl-bot"
                    type="password"
                    className="text-input"
                    value={chToken}
                    onChange={(e) => setChToken(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="ch-sl-app">App Token (xapp-...)</label>
                  <input
                    id="ch-sl-app"
                    type="password"
                    className="text-input"
                    value={chAppToken}
                    onChange={(e) => setChAppToken(e.target.value)}
                  />
                </div>
              </>
            ) : null}
            {chKind === 'email' ? (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ch-email">From Address</label>
                <input
                  id="ch-email"
                  className="text-input"
                  placeholder="bot@example.com"
                  value={chEmailFrom}
                  onChange={(e) => setChEmailFrom(e.target.value)}
                />
              </div>
            ) : null}
            <div className="badge-row" style={{ paddingBottom: 2 }}>
              {chKind === 'slack' ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyKey === 'slack-manifest'}
                  onClick={() => void handleLoadSlackManifest()}
                >
                  Manifest
                </button>
              ) : null}
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busyKey === 'create-channel'}
              >
                <Plus size={13} /> Add Channel
              </button>
            </div>
          </div>
        </form>

        {slackManifest ? (
          <div
            style={{
              marginBottom: 14,
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Slack App Manifest</strong>
              <div className="badge-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void navigator.clipboard?.writeText(slackManifest.manifest)}
                >
                  <Copy size={12} /> Copy
                </button>
                <a
                  className="btn btn-primary btn-sm"
                  href={slackManifest.createUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={12} /> Create App
                </a>
                <button type="button" className="btn btn-sm" onClick={() => setSlackManifest(null)}>
                  Close
                </button>
              </div>
            </div>
            <pre style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto' }}>
              {slackManifest.manifest}
            </pre>
          </div>
        ) : null}

        {channelActionResult ? (
          <div
            style={{
              marginBottom: 14,
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--accent)',
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <strong style={{ fontSize: 13 }}>{channelActionResult.label}</strong>
                {channelActionResult.code ? (
                  <div style={{ fontSize: 12, marginTop: 3 }}>
                    Code: <code>{channelActionResult.code}</code>
                  </div>
                ) : null}
              </div>
              <div className="badge-row">
                {channelActionResult.url ? (
                  <a
                    className="btn btn-primary btn-sm"
                    href={channelActionResult.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={12} /> Open
                  </a>
                ) : null}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setChannelActionResult(null)}
                >
                  <X size={12} /> Close
                </button>
              </div>
            </div>
            {channelActionResult.raw && !channelActionResult.url && !channelActionResult.code ? (
              <pre style={{ margin: '8px 0 0', fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto' }}>
                {JSON.stringify(channelActionResult.raw, null, 2)}
              </pre>
            ) : null}
          </div>
        ) : null}

        {channels.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No messaging channels configured.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Kind</th>
                <th>Bot</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {channels.map((ch) => (
                <tr key={ch.id}>
                  <td>
                    <strong>{ch.name}</strong>
                    {ch.telegram?.botUsername ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        @{ch.telegram.botUsername}
                        {ch.telegram.linkCode ? ` · code: ${ch.telegram.linkCode}` : ''}
                      </div>
                    ) : null}
                    {ch.telegram?.chats && ch.telegram.chats.length > 0 ? (
                      <div className="badge-row" style={{ marginTop: 6 }}>
                        {ch.telegram.chats.map((chat) => (
                          <span
                            key={chat.id}
                            className="approval-status-pill"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            {chat.name || chat.id}
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              style={{ padding: '1px 5px', fontSize: 10.5 }}
                              disabled={busyKey === `del-ch-chat-${ch.id}-${chat.id}`}
                              onClick={() => void handleDeleteChannelChat(ch.id, chat.id, chat.name || chat.id)}
                              title={`Remove chat ${chat.name || chat.id}`}
                            >
                              <X size={10} /> Remove Chat
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {ch.slack?.team ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {ch.slack.team}
                        {ch.slack.linkCode ? ` · code: ${ch.slack.linkCode}` : ''}
                      </div>
                    ) : null}
                    {ch.slack?.user ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Linked user: {ch.slack.user.name || ch.slack.user.id}
                      </div>
                    ) : null}
                    {ch.email?.fromAddress ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {ch.email.fromAddress}
                      </div>
                    ) : null}
                  </td>
                  <td><span className="approval-status-pill">{ch.kind}</span></td>
                  <td>{botName(ch.botId)}</td>
                  <td>
                    <span className={`risk-badge ${statusBadgeClass(ch.status.state)}`}>
                      {ch.status.state}
                    </span>
                    {ch.status.message ? (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {ch.status.message}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <div className="badge-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `link-ch-${ch.id}`}
                        onClick={() => void handleLinkChannel(ch)}
                      >
                        <Link2 size={12} /> Link
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `signin-ch-${ch.id}`}
                        onClick={() => void handleSigninChannel(ch)}
                      >
                        <LogIn size={12} /> Sign In
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `test-ch-${ch.id}`}
                        onClick={() => void handleTestChannel(ch.id)}
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyKey === `del-ch-${ch.id}`}
                        onClick={() => void handleDeleteChannel(ch)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* IMAP/SMTP Mail */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <Mail size={16} color="var(--accent)" /> IMAP / SMTP Mail Accounts
          </h3>
          <form onSubmit={handleSaveMailSettings} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <label htmlFor="mail-keep-days" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Retention (days):
            </label>
            {mail?.keepChoices && mail.keepChoices.length > 0 ? (
              <select
                id="mail-keep-days"
                className="text-input"
                style={{ width: 92, padding: '4px 8px', fontSize: 12 }}
                value={mailKeepDaysDraft}
                onChange={(e) => setMailKeepDaysDraft(Number(e.target.value))}
              >
                {mail.keepChoices.includes(mailKeepDaysDraft) ? null : (
                  <option value={mailKeepDaysDraft}>{mailKeepDaysDraft}d</option>
                )}
                {mail.keepChoices.map((d) => (
                  <option key={d} value={d}>{d} days</option>
                ))}
              </select>
            ) : (
              <input
                id="mail-keep-days"
                type="number"
                min={1}
                className="text-input"
                style={{ width: 82, padding: '4px 8px', fontSize: 12 }}
                value={mailKeepDaysDraft}
                onChange={(e) => setMailKeepDaysDraft(Number(e.target.value))}
              />
            )}
            <button
              type="submit"
              className="btn btn-sm"
              disabled={busyKey === 'mail-settings'}
            >
              <Save size={12} /> Save Settings
            </button>
          </form>
        </div>
        <form onSubmit={handleCreateMail} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
              alignItems: 'end',
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="mail-addr">Email Address</label>
              <input
                id="mail-addr"
                className="text-input"
                placeholder="you@example.com"
                value={mailAddr}
                onChange={(e) => setMailAddr(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="mail-name">Display Name</label>
              <input
                id="mail-name"
                className="text-input"
                placeholder="Work inbox"
                value={mailName}
                onChange={(e) => setMailName(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="mail-auth">Auth</label>
              <select
                id="mail-auth"
                className="text-input"
                value={mailAuth}
                onChange={(e) => setMailAuth(e.target.value as 'password' | 'microsoft')}
              >
                <option value="password">App Password</option>
                <option value="microsoft">Microsoft</option>
              </select>
            </div>
            {mailAuth === 'password' ? (
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="mail-pass">Password</label>
                <input
                  id="mail-pass"
                  type="password"
                  className="text-input"
                  value={mailPassword}
                  onChange={(e) => setMailPassword(e.target.value)}
                />
              </div>
            ) : null}
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="mail-imap">IMAP Host</label>
              <input
                id="mail-imap"
                className="text-input"
                placeholder="imap.example.com"
                value={mailImapHost}
                onChange={(e) => setMailImapHost(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="mail-smtp">SMTP Host</label>
              <input
                id="mail-smtp"
                className="text-input"
                placeholder="smtp.example.com"
                value={mailSmtpHost}
                onChange={(e) => setMailSmtpHost(e.target.value)}
              />
            </div>
          </div>
          <div className="badge-row">
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyKey === 'mail-lookup' || !mailAddr.trim()}
              onClick={() => void handleLookupMail()}
            >
              <Search size={12} /> Lookup Servers
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busyKey === 'create-mail'}
            >
              <Plus size={13} /> Add Mail Account
            </button>
            <button
              type="button"
              className="btn btn-caramel btn-sm"
              disabled={busyKey === 'ms-mail-start'}
              onClick={() => void handleStartMicrosoftMail()}
            >
              <KeyRound size={12} /> Microsoft 365 OAuth
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowMsFinish((v) => !v)}
            >
              Finish Microsoft OAuth
            </button>
          </div>
          {msOAuthInfo || showMsFinish ? (
            <div
              style={{
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--accent)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: 13 }}>Microsoft 365 OAuth</strong>
                  {msOAuthInfo?.code ? (
                    <div style={{ fontSize: 12, marginTop: 2 }}>
                      Code: <code>{msOAuthInfo.code}</code>
                    </div>
                  ) : null}
                  {msOAuthInfo?.callback ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Callback: <code>{msOAuthInfo.callback}</code>
                    </div>
                  ) : null}
                </div>
                <div className="badge-row">
                  {msOAuthInfo?.url ? (
                    <a
                      className="btn btn-primary btn-sm"
                      href={msOAuthInfo.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={12} /> Open Microsoft Sign-In
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setMsOAuthInfo(null);
                      setShowMsFinish(false);
                    }}
                  >
                    <X size={12} /> Close
                  </button>
                </div>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(200px, 2fr) minmax(130px, 1fr) auto',
                  gap: 8,
                  alignItems: 'end',
                }}
              >
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="ms-oauth-input">Callback URL or Authorization Code</label>
                  <input
                    id="ms-oauth-input"
                    className="text-input"
                    placeholder="http://localhost/...?code=...&state=..."
                    value={msOAuthInput}
                    onChange={(e) => setMsOAuthInput(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="ms-oauth-state">State (optional)</label>
                  <input
                    id="ms-oauth-state"
                    className="text-input"
                    placeholder="OAuth state"
                    value={msOAuthState}
                    onChange={(e) => setMsOAuthState(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ height: 38 }}
                  disabled={busyKey === 'ms-mail-finish'}
                  onClick={(e) => void handleFinishMicrosoftMail(e)}
                >
                  Finish OAuth
                </button>
              </div>
            </div>
          ) : null}
          {mailLookupResult ? (
            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                fontSize: 11.5,
                fontFamily: 'var(--font-mono)',
                overflowX: 'auto',
              }}
            >
              {JSON.stringify(mailLookupResult, null, 2)}
            </pre>
          ) : null}
        </form>

        {(mail?.accounts ?? []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No mail accounts connected.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Address</th>
                <th>Auth</th>
                <th>Mails</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(mail?.accounts ?? []).map((acct) => (
                <tr key={acct.id}>
                  <td>
                    <strong>{acct.address}</strong>
                    {acct.name ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{acct.name}</div>
                    ) : null}
                  </td>
                  <td>{acct.auth}</td>
                  <td>{acct.mails ?? 0}</td>
                  <td>
                    <span className={`risk-badge ${statusBadgeClass(acct.status.state)}`}>
                      {acct.status.state}
                    </span>
                  </td>
                  <td>
                    <div className="badge-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `check-mail-${acct.id}`}
                        onClick={() => void handleCheckMail(acct.id)}
                      >
                        Check
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyKey === `del-mail-${acct.id}`}
                        onClick={() => void handleDeleteMail(acct.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* CalDAV Calendars */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Calendar size={16} color="var(--accent)" /> CalDAV Calendar Accounts
        </h3>
        <form onSubmit={handleCreateCalendar} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
              alignItems: 'end',
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="cal-prov">Provider</label>
              <select
                id="cal-prov"
                className="text-input"
                value={calProvider}
                onChange={(e) => {
                  const id = e.target.value;
                  setCalProvider(id);
                  const found = calendars?.providers.find((p) => p.id === id);
                  if (found?.server) setCalServer(found.server);
                }}
              >
                {(calendars?.providers ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
                <option value="custom">Custom CalDAV</option>
              </select>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="cal-name">Account Name</label>
              <input
                id="cal-name"
                className="text-input"
                placeholder="Personal calendar"
                value={calName}
                onChange={(e) => setCalName(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="cal-server">Server URL</label>
              <input
                id="cal-server"
                className="text-input"
                placeholder="https://caldav.example.com"
                value={calServer}
                onChange={(e) => setCalServer(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="cal-user">{activeProvider?.userLabel ?? 'Username'}</label>
              <input
                id="cal-user"
                className="text-input"
                value={calUser}
                onChange={(e) => setCalUser(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="cal-pass">Password</label>
              <input
                id="cal-pass"
                type="password"
                className="text-input"
                value={calPassword}
                onChange={(e) => setCalPassword(e.target.value)}
              />
            </div>
          </div>
          {activeProvider?.steps && activeProvider.steps.length > 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {activeProvider.steps.join(' · ')}
            </div>
          ) : null}
          <div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busyKey === 'create-cal'}
            >
              <Plus size={13} /> Add Calendar Account
            </button>
          </div>
        </form>

        {(calendars?.accounts ?? []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No calendar accounts connected.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Server</th>
                <th>Calendars</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(calendars?.accounts ?? []).map((acct) => (
                <tr key={acct.id}>
                  <td>
                    <strong>{acct.name}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {acct.provider} · {acct.user}
                    </div>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{acct.server}</td>
                  <td>
                    <div className="badge-row">
                      {acct.calendars.length === 0 ? (
                        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
                      ) : (
                        acct.calendars.map((c) => (
                          <span key={c.id} className="approval-status-pill">
                            {c.name}
                            {c.readOnly ? ' (ro)' : ''}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td>
                    <span className={`risk-badge ${statusBadgeClass(acct.status.state)}`}>
                      {acct.status.state}
                    </span>
                  </td>
                  <td>
                    <div className="badge-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `check-cal-${acct.id}`}
                        onClick={() => void handleCheckCalendar(acct.id)}
                      >
                        Check Account
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyKey === `del-cal-${acct.id}`}
                        onClick={() => void handleDeleteCalendar(acct.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
