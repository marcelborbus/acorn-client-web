import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Copy,
  ExternalLink,
  KeyRound,
  Mail,
  MessageSquare,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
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

export function ConnectionsPanel({ client, bots, demoMode }: IntegrationsPanelProps) {
  const [catalog, setCatalog] = useState<ConnectionTemplate[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [oauthInfo, setOauthInfo] = useState<{ connId: string; url: string; callback: string } | null>(null);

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
          callback: 'http://localhost/callback',
        });
      } else {
        const res = await client.startConnectionOAuth(id);
        setOauthInfo({ connId: id, url: res.url, callback: res.callback });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start OAuth flow.');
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

      {oauthInfo ? (
        <div className="panel-card" style={{ borderColor: 'var(--accent)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <strong>OAuth Authorization Ready</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                Callback: <code>{oauthInfo.callback}</code>
              </div>
            </div>
            <div className="badge-row">
              <a
                className="btn btn-primary btn-sm"
                href={oauthInfo.url}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={13} /> Open Authorization
              </a>
              <button type="button" className="btn btn-sm" onClick={() => setOauthInfo(null)}>
                Close
              </button>
            </div>
          </div>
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

  // Mail form
  const [mailAddr, setMailAddr] = useState('');
  const [mailName, setMailName] = useState('');
  const [mailAuth, setMailAuth] = useState<'password' | 'microsoft'>('password');
  const [mailPassword, setMailPassword] = useState('');
  const [mailImapHost, setMailImapHost] = useState('');
  const [mailSmtpHost, setMailSmtpHost] = useState('');
  const [mailLookupResult, setMailLookupResult] = useState<Record<string, unknown> | null>(null);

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
      setChannels([]);
      setMail({ accounts: [], keepDays: 30, keepChoices: [7, 30, 90] });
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
                    {ch.slack?.team ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {ch.slack.team}
                        {ch.slack.linkCode ? ` · code: ${ch.slack.linkCode}` : ''}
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <Mail size={16} color="var(--accent)" /> IMAP / SMTP Mail Accounts
          </h3>
          {mail ? (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Retention: {mail.keepDays} days</span>
          ) : null}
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
          </div>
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
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyKey === `del-cal-${acct.id}`}
                      onClick={() => void handleDeleteCalendar(acct.id)}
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
    </div>
  );
}
