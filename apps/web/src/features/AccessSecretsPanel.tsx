import { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Shield,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  Bot,
  BotLimits,
  BotLimitsState,
  FeatureFlags,
  SecretItem,
} from '../api/types.ts';

export interface AccessSecretsPanelProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
  onFeaturesChanged?: () => void;
}

const FEATURE_LIST: { key: string; label: string; description: string }[] = [
  { key: 'routines', label: 'Routines', description: 'Scheduled, webhook, watch, and event-triggered automations.' },
  { key: 'meetings', label: 'Meetings', description: 'Meeting capture, transcription, notes, and calendar feeds.' },
  { key: 'tasks', label: 'Tasks', description: 'Background agent and command tasks.' },
  { key: 'pages', label: 'Pages', description: 'Published markdown/HTML pages and data collections.' },
  { key: 'skills', label: 'Skills', description: 'Reusable instruction packs installed on the server.' },
  { key: 'voice', label: 'Voice', description: 'Live voice mode, speech synthesis, and transcription.' },
  { key: 'channels', label: 'Channels', description: 'External messaging bridges (Telegram, Slack, Email).' },
];

const DEMO_SECRETS: SecretItem[] = [
  {
    id: 'sec-demo-github',
    name: 'GITHUB_TOKEN',
    label: 'GitHub PAT',
    description: 'Read/write token for demo repositories',
    botIds: null,
    valueHint: 'ghp_...9x2a',
    useCount: 14,
    lastUsedAt: new Date(Date.now() - 3600_000).toISOString(),
  },
  {
    id: 'sec-demo-smtp',
    name: 'SMTP_PASSWORD',
    label: 'SMTP App Password',
    description: 'Outgoing digest mail credential',
    botIds: [],
    valueHint: '••••8k1m',
    useCount: 3,
    lastUsedAt: new Date(Date.now() - 86400_000).toISOString(),
  },
];

const DEMO_LIMITS: BotLimitsState = {
  kind: 'demo',
  can: ['memory', 'processes', 'cpu', 'disk'],
  machine: {
    memory: 16 * 1024 * 1024 * 1024,
    processors: 8,
    disk: 256 * 1024 * 1024 * 1024,
  },
  defaults: {
    memory: 2 * 1024 * 1024 * 1024,
    processes: 256,
    cpu: 2,
    disk: 10 * 1024 * 1024 * 1024,
    diskStop: true,
  },
  all: {
    memory: 8 * 1024 * 1024 * 1024,
    processes: 1024,
    cpu: 6,
    disk: 80 * 1024 * 1024 * 1024,
    diskStop: false,
  },
  usage: {},
};

function formatBytes(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function botHasSecret(secret: SecretItem, botId: string): boolean {
  if (secret.botIds === null) return true;
  return secret.botIds.includes(botId);
}

export function AccessSecretsPanel({
  client,
  bots,
  demoMode,
  onFeaturesChanged,
}: AccessSecretsPanelProps) {
  const [secrets, setSecrets] = useState<SecretItem[]>([]);
  const [features, setFeatures] = useState<FeatureFlags>({ off: [] });
  const [limitsState, setLimitsState] = useState<BotLimitsState | null>(null);
  const [limitsDraft, setLimitsDraft] = useState<BotLimits>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Create secret form
  const [newName, setNewName] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newAllBots, setNewAllBots] = useState(true);

  // Edit secret form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editValue, setEditValue] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setSecrets(DEMO_SECRETS);
      setFeatures({ off: [] });
      setLimitsState(DEMO_LIMITS);
      setLimitsDraft({ ...DEMO_LIMITS.all });
      setLoading(false);
      return;
    }
    try {
      const [secList, feat, lim] = await Promise.all([
        client.getSecrets(),
        client.getFeatures(),
        client.getBotLimits(),
      ]);
      setSecrets(secList);
      setFeatures(feat);
      setLimitsState(lim);
      setLimitsDraft({ ...lim.all });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load access settings.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
  };

  const handleCreateSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    const label = newLabel.trim() || name;
    if (!name || !newValue) {
      setError('Secret name and value are required.');
      return;
    }
    setBusyKey('create-secret');
    setError(null);
    try {
      if (demoMode) {
        const created: SecretItem = {
          id: `sec-demo-${Date.now()}`,
          name,
          label,
          description: newDesc.trim() || undefined,
          botIds: newAllBots ? null : [],
          valueHint: newValue.length > 4 ? `••••${newValue.slice(-4)}` : '••••',
          useCount: 0,
        };
        setSecrets((prev) => [...prev, created]);
      } else {
        const created = await client.createSecret({
          name,
          label,
          value: newValue,
          description: newDesc.trim() || undefined,
          botIds: newAllBots ? null : [],
        });
        setSecrets((prev) => [...prev, created]);
      }
      setNewName('');
      setNewLabel('');
      setNewValue('');
      setNewDesc('');
      setNewAllBots(true);
      showNotice(`Secret "${name}" saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create secret.');
    } finally {
      setBusyKey(null);
    }
  };

  const beginEditSecret = (sec: SecretItem) => {
    setEditingId(sec.id);
    setEditLabel(sec.label);
    setEditDesc(sec.description ?? '');
    setEditValue('');
  };

  const handleSaveSecretEdit = async (id: string) => {
    setBusyKey(`edit-${id}`);
    setError(null);
    try {
      const payload: { label?: string; description?: string; value?: string } = {
        label: editLabel.trim(),
        description: editDesc.trim(),
      };
      if (editValue.length > 0) payload.value = editValue;
      if (demoMode) {
        setSecrets((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  label: payload.label ?? s.label,
                  description: payload.description,
                  valueHint: payload.value
                    ? `••••${payload.value.slice(-4)}`
                    : s.valueHint,
                }
              : s,
          ),
        );
      } else {
        const updated = await client.patchSecret(id, payload);
        setSecrets((prev) => prev.map((s) => (s.id === id ? updated : s)));
      }
      setEditingId(null);
      setEditValue('');
      showNotice('Secret updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update secret.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSecret = async (sec: SecretItem) => {
    if (!window.confirm(`Delete secret "${sec.name}"?`)) return;
    setBusyKey(`del-${sec.id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteSecret(sec.id);
      setSecrets((prev) => prev.filter((s) => s.id !== sec.id));
      showNotice(`Secret "${sec.name}" deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete secret.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAccess = async (sec: SecretItem, botId: string) => {
    const currentlyOn = botHasSecret(sec, botId);
    const nextOn = !currentlyOn;
    const key = `access-${sec.id}-${botId}`;
    setBusyKey(key);
    setError(null);
    try {
      if (demoMode) {
        setSecrets((prev) =>
          prev.map((s) => {
            if (s.id !== sec.id) return s;
            const base = s.botIds === null ? bots.map((b) => b.id) : [...s.botIds];
            const updated = nextOn
              ? Array.from(new Set([...base, botId]))
              : base.filter((id) => id !== botId);
            return { ...s, botIds: updated };
          }),
        );
      } else {
        await client.setAccess({ kind: 'secret', id: sec.id, botId, on: nextOn });
        const fresh = await client.getSecrets();
        setSecrets(fresh);
      }
      showNotice(`Access updated for "${sec.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update secret access.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleFeature = async (featureKey: string) => {
    const isEnabled = !features.off.includes(featureKey);
    const nextEnabled = !isEnabled;
    setBusyKey(`feat-${featureKey}`);
    setError(null);
    try {
      if (demoMode) {
        setFeatures((prev) => ({
          off: nextEnabled
            ? prev.off.filter((k) => k !== featureKey)
            : Array.from(new Set([...prev.off, featureKey])),
        }));
      } else {
        const updated = await client.patchFeatures({ [featureKey]: nextEnabled });
        setFeatures(updated);
      }
      onFeaturesChanged?.();
      showNotice(`Feature "${featureKey}" ${nextEnabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update feature flag.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save-limits');
    setError(null);
    try {
      if (demoMode) {
        setLimitsState((prev) => (prev ? { ...prev, all: { ...limitsDraft } } : prev));
      } else {
        const updated = await client.putBotLimits(limitsDraft);
        setLimitsState(updated);
        setLimitsDraft({ ...updated.all });
      }
      showNotice('Bot resource limits saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bot limits.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Manage encrypted vault secrets, bot access permissions, feature switches, and resource limits.
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {error ? <div className="error-banner">{error}</div> : null}
      {notice ? (
        <div
          className="panel-card"
          style={{
            padding: '10px 12px',
            fontSize: 13,
            borderColor: 'var(--success)',
            color: 'var(--success)',
          }}
        >
          {notice}
        </div>
      ) : null}

      {/* Secrets Vault */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <KeyRound size={16} color="var(--accent)" /> Secrets Vault
        </h3>
        <form
          onSubmit={handleCreateSecret}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
            marginBottom: 14,
            alignItems: 'end',
          }}
        >
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="sec-name">Env Name</label>
            <input
              id="sec-name"
              className="text-input"
              placeholder="GITHUB_TOKEN"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="sec-label">Label</label>
            <input
              id="sec-label"
              className="text-input"
              placeholder="GitHub token"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="sec-value">Value</label>
            <input
              id="sec-value"
              type="password"
              className="text-input"
              placeholder="Secret value"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="sec-desc">Description</label>
            <input
              id="sec-desc"
              className="text-input"
              placeholder="Optional note"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, paddingBottom: 10 }}>
            <input
              type="checkbox"
              checked={newAllBots}
              onChange={(e) => setNewAllBots(e.target.checked)}
            />
            All bots
          </label>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            style={{ height: 38 }}
            disabled={busyKey === 'create-secret'}
          >
            <Plus size={14} /> Add Secret
          </button>
        </form>

        {secrets.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No secrets stored yet.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Secret</th>
                <th>Description</th>
                <th>Hint</th>
                <th>Uses</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {secrets.map((sec) => {
                const isEditing = editingId === sec.id;
                return (
                  <tr key={sec.id}>
                    <td>
                      <code>{sec.name}</code>
                      {isEditing ? (
                        <input
                          className="text-input"
                          style={{ marginTop: 4, padding: '4px 8px', fontSize: 12.5 }}
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          placeholder="Label"
                        />
                      ) : (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{sec.label}</div>
                      )}
                    </td>
                    <td>
                      {isEditing ? (
                        <input
                          className="text-input"
                          style={{ padding: '4px 8px', fontSize: 12.5 }}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder="Description"
                        />
                      ) : (
                        sec.description || '—'
                      )}
                    </td>
                    <td>
                      {isEditing ? (
                        <input
                          type="password"
                          className="text-input"
                          style={{ padding: '4px 8px', fontSize: 12.5 }}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          placeholder="New value (optional)"
                        />
                      ) : (
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                          {sec.valueHint ?? '••••'}
                        </span>
                      )}
                    </td>
                    <td>
                      <div>{sec.useCount ?? 0}</div>
                      {sec.lastUsedAt ? (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {new Date(sec.lastUsedAt).toLocaleDateString()}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <div className="badge-row">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => void handleSaveSecretEdit(sec.id)}
                              disabled={busyKey === `edit-${sec.id}`}
                            >
                              <Save size={12} /> Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => beginEditSecret(sec)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => void handleDeleteSecret(sec)}
                              disabled={busyKey === `del-${sec.id}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Access Matrix */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Shield size={16} color="var(--accent)" /> Secret Access Matrix
        </h3>
        {secrets.length === 0 || bots.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Add at least one secret and one bot to configure per-bot access.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Secret</th>
                  {bots.map((b) => (
                    <th key={b.id}>{b.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {secrets.map((sec) => (
                  <tr key={sec.id}>
                    <td>
                      <code>{sec.name}</code>
                      {sec.botIds === null ? (
                        <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                          (all)
                        </span>
                      ) : null}
                    </td>
                    {bots.map((bot) => {
                      const on = botHasSecret(sec, bot.id);
                      const busy = busyKey === `access-${sec.id}-${bot.id}`;
                      return (
                        <td key={bot.id}>
                          <button
                            type="button"
                            className={`chip ${on ? 'active' : ''}`}
                            disabled={busy}
                            onClick={() => void handleToggleAccess(sec, bot.id)}
                          >
                            {on ? 'Allowed' : 'Blocked'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Feature Switches */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <ToggleRight size={16} color="var(--accent)" /> Feature Switches
        </h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 10,
          }}
        >
          {FEATURE_LIST.map((feat) => {
            const enabled = !features.off.includes(feat.key);
            return (
              <div
                key={feat.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{feat.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{feat.description}</div>
                </div>
                <button
                  type="button"
                  className={`chip ${enabled ? 'active' : ''}`}
                  disabled={busyKey === `feat-${feat.key}`}
                  onClick={() => void handleToggleFeature(feat.key)}
                >
                  {enabled ? 'On' : 'Off'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bot Resource Limits */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Cpu size={16} color="var(--accent)" /> Bot Resource Limits
        </h3>
        {limitsState ? (
          <form onSubmit={handleSaveLimits} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="kv-grid">
              <div className="kv-tile">
                <div className="k">Limiter</div>
                <div className="v" style={{ fontSize: 15 }}>{limitsState.kind}</div>
              </div>
              <div className="kv-tile">
                <div className="k">Machine Memory</div>
                <div className="v" style={{ fontSize: 15 }}>{formatBytes(limitsState.machine.memory)}</div>
              </div>
              <div className="kv-tile">
                <div className="k">Processors</div>
                <div className="v" style={{ fontSize: 15 }}>{limitsState.machine.processors}</div>
              </div>
              <div className="kv-tile">
                <div className="k">Machine Disk</div>
                <div className="v" style={{ fontSize: 15 }}>{formatBytes(limitsState.machine.disk)}</div>
              </div>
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
                <label htmlFor="lim-mem">Memory ({formatBytes(limitsDraft.memory)})</label>
                <input
                  id="lim-mem"
                  type="number"
                  className="text-input"
                  value={limitsDraft.memory ?? ''}
                  onChange={(e) =>
                    setLimitsDraft((p) => ({
                      ...p,
                      memory: e.target.value === '' ? undefined : Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="lim-cpu">CPU Cores</label>
                <input
                  id="lim-cpu"
                  type="number"
                  step="0.5"
                  className="text-input"
                  value={limitsDraft.cpu ?? ''}
                  onChange={(e) =>
                    setLimitsDraft((p) => ({
                      ...p,
                      cpu: e.target.value === '' ? undefined : Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="lim-proc">Max Processes</label>
                <input
                  id="lim-proc"
                  type="number"
                  className="text-input"
                  value={limitsDraft.processes ?? ''}
                  onChange={(e) =>
                    setLimitsDraft((p) => ({
                      ...p,
                      processes: e.target.value === '' ? undefined : Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="lim-disk">Disk ({formatBytes(limitsDraft.disk)})</label>
                <input
                  id="lim-disk"
                  type="number"
                  className="text-input"
                  value={limitsDraft.disk ?? ''}
                  onChange={(e) =>
                    setLimitsDraft((p) => ({
                      ...p,
                      disk: e.target.value === '' ? undefined : Number(e.target.value),
                    }))
                  }
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, paddingBottom: 10 }}>
                <input
                  type="checkbox"
                  checked={Boolean(limitsDraft.diskStop)}
                  onChange={(e) => setLimitsDraft((p) => ({ ...p, diskStop: e.target.checked }))}
                />
                Stop on disk limit
              </label>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                style={{ height: 38 }}
                disabled={busyKey === 'save-limits'}
              >
                <Save size={13} /> Save Limits
              </button>
            </div>

            {Object.keys(limitsState.usage).length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Bot</th>
                    <th>Memory</th>
                    <th>Processes</th>
                    <th>Disk</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(limitsState.usage).map(([botId, u]) => {
                    const name = bots.find((b) => b.id === botId)?.name ?? botId;
                    return (
                      <tr key={botId}>
                        <td>{name}</td>
                        <td>{formatBytes(u.memory)}</td>
                        <td>{u.processes}</td>
                        <td>{formatBytes(u.disk)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
          </form>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {loading ? 'Loading bot limits…' : 'Limits unavailable.'}
          </div>
        )}
      </div>
    </div>
  );
}
