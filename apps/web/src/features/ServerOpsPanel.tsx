import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  HardDrive,
  Laptop,
  Link2,
  LockOpen,
  RefreshCw,
  RotateCcw,
  Save,
  Stethoscope,
  Terminal,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  BackupOverview,
  DeletedItem,
  Device,
  NtfySettings,
  OffsiteBackupFile,
  ServerCheck,
  ServerStorage,
  ServerUpdate,
} from '../api/types.ts';

export interface ServerOpsPanelProps {
  client: AcornClient;
  demoMode: boolean;
}

function formatBytes(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

const DEMO_BACKUPS: BackupOverview = {
  backups: [
    {
      id: 'bkp-demo-1',
      kind: 'daily',
      createdAt: new Date(Date.now() - 86400_000).toISOString(),
      size: 142 * 1024 * 1024,
      locked: false,
    },
  ],
  settings: { every: 'daily', time: '03:00', keep: 7, maxBytes: 10 * 1024 * 1024 * 1024 },
  disk: { total: 256 * 1024 * 1024 * 1024, free: 180 * 1024 * 1024 * 1024, level: 'ok' },
  used: 142 * 1024 * 1024,
  offsite: { on: false, kind: 's3', bucket: '', state: 'off', message: 'Not configured' },
};

const DEMO_STORAGE: ServerStorage = {
  total: 256 * 1024 * 1024 * 1024,
  free: 180 * 1024 * 1024 * 1024,
  used: 12 * 1024 * 1024 * 1024,
  parts: [
    { name: 'Database & Chats', bytes: 320 * 1024 * 1024 },
    { name: 'Files & Uploads', bytes: 2.1 * 1024 * 1024 * 1024 },
    { name: 'Meetings Audio', bytes: 1.4 * 1024 * 1024 * 1024 },
    { name: 'Backups', bytes: 142 * 1024 * 1024 },
  ],
};

export function BackupsPanel({ client, demoMode }: ServerOpsPanelProps) {
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [storage, setStorage] = useState<ServerStorage | null>(null);

  const [every, setEvery] = useState<'off' | 'daily' | 'weekly'>('daily');
  const [time, setTime] = useState('03:00');
  const [keep, setKeep] = useState(7);
  const [maxBytes, setMaxBytes] = useState(0);

  const [offsiteOn, setOffsiteOn] = useState(false);
  const [offsiteKind, setOffsiteKind] = useState<'sftp' | 's3'>('s3');
  const [offsiteHost, setOffsiteHost] = useState('');
  const [offsiteUser, setOffsiteUser] = useState('');
  const [offsitePath, setOffsitePath] = useState('');
  const [offsiteBucket, setOffsiteBucket] = useState('');
  const [offsiteRegion, setOffsiteRegion] = useState('');
  const [offsiteEndpoint, setOffsiteEndpoint] = useState('');
  const [offsiteSecret, setOffsiteSecret] = useState('');
  const [offsiteFiles, setOffsiteFiles] = useState<OffsiteBackupFile[]>([]);
  const [loadingOffsiteFiles, setLoadingOffsiteFiles] = useState(false);
  const [unlockPassphrases, setUnlockPassphrases] = useState<Record<string, string>>({});
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const applyOverview = (ov: BackupOverview) => {
    setOverview(ov);
    setEvery(ov.settings.every);
    setTime(ov.settings.time);
    setKeep(ov.settings.keep);
    setMaxBytes(ov.settings.maxBytes);
    if (ov.offsite) {
      setOffsiteOn(ov.offsite.on);
      setOffsiteKind(ov.offsite.kind);
      setOffsiteHost(ov.offsite.host ?? '');
      setOffsiteBucket(ov.offsite.bucket ?? '');
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      applyOverview(DEMO_BACKUPS);
      setStorage(DEMO_STORAGE);
      setLoading(false);
      return;
    }
    try {
      const [ov, st] = await Promise.all([
        client.getBackups(),
        client.getStorage(),
      ]);
      applyOverview(ov);
      setStorage(st);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load backups & storage.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleStartBackup = async () => {
    setBusyKey('start');
    setError(null);
    try {
      if (demoMode) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                backups: [
                  {
                    id: `bkp-demo-${Date.now()}`,
                    kind: 'manual',
                    createdAt: new Date().toISOString(),
                    size: 148 * 1024 * 1024,
                    locked: false,
                  },
                  ...prev.backups,
                ],
              }
            : prev,
        );
      } else {
        applyOverview(await client.startBackup());
      }
      setNotice('Backup started.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelBackup = async () => {
    setBusyKey('cancel');
    setError(null);
    try {
      if (!demoMode) await client.cancelBackup();
      setNotice('Backup cancellation requested.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestore = async (id: string) => {
    if (!window.confirm(`Restore backup "${id}"? This replaces current server data.`)) return;
    setBusyKey(`restore-${id}`);
    setError(null);
    try {
      if (!demoMode) applyOverview(await client.restoreBackup(id));
      setNotice(`Restore started for backup "${id}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(`Delete backup "${id}"?`)) return;
    setBusyKey(`del-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setOverview((prev) =>
          prev ? { ...prev, backups: prev.backups.filter((b) => b.id !== id) } : prev,
        );
      } else {
        applyOverview(await client.deleteBackup(id));
      }
      setNotice(`Backup "${id}" deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('settings');
    setError(null);
    try {
      if (demoMode) {
        setOverview((prev) =>
          prev ? { ...prev, settings: { every, time, keep, maxBytes } } : prev,
        );
      } else {
        applyOverview(await client.patchBackupSettings({ every, time, keep, maxBytes }));
      }
      setNotice('Backup schedule saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save backup settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveOffsite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('offsite-save');
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        on: offsiteOn,
        kind: offsiteKind,
        host: offsiteHost.trim() || undefined,
        user: offsiteUser.trim() || undefined,
        path: offsitePath.trim() || undefined,
        bucket: offsiteBucket.trim() || undefined,
        region: offsiteRegion.trim() || undefined,
        endpoint: offsiteEndpoint.trim() || undefined,
        secret: offsiteSecret.trim() || undefined,
      };
      if (demoMode) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                offsite: {
                  on: offsiteOn,
                  kind: offsiteKind,
                  host: offsiteHost || undefined,
                  bucket: offsiteBucket || undefined,
                  state: offsiteOn ? 'configured' : 'off',
                },
              }
            : prev,
        );
      } else {
        applyOverview(await client.patchOffsite(payload));
      }
      setOffsiteSecret('');
      setNotice('Offsite backup settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save offsite settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestOffsite = async () => {
    setBusyKey('offsite-test');
    setError(null);
    try {
      if (!demoMode) applyOverview(await client.testOffsite());
      setNotice('Offsite destination test succeeded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offsite test failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUploadBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyKey('upload');
    setError(null);
    try {
      if (demoMode) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                backups: [
                  {
                    id: `bkp-upload-${Date.now()}`,
                    kind: 'uploaded',
                    createdAt: new Date().toISOString(),
                    size: file.size,
                    locked: false,
                  },
                  ...prev.backups,
                ],
              }
            : prev,
        );
      } else {
        applyOverview(await client.uploadBackup(file));
      }
      setNotice(`Uploaded backup "${file.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadBackup = async (id: string) => {
    if (demoMode) {
      setNotice(`Download unavailable in demo mode for "${id}".`);
      return;
    }
    setBusyKey(`dl-${id}`);
    setError(null);
    try {
      const passphrase = unlockPassphrases[id]?.trim() || undefined;
      const blob = await client.downloadBackup(id, passphrase);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${id}.acorn-backup`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded backup "${id}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlockBackup = async (id: string) => {
    const passphrase = unlockPassphrases[id]?.trim() ?? '';
    if (!passphrase) return;
    setBusyKey(`unlock-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                backups: prev.backups.map((b) => (b.id === id ? { ...b, locked: false } : b)),
              }
            : prev,
        );
      } else {
        applyOverview(await client.unlockBackup(id, passphrase));
      }
      setUnlockPassphrases((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setNotice(`Unlocked backup "${id}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlock backup.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleListOffsiteFiles = async () => {
    setLoadingOffsiteFiles(true);
    setError(null);
    try {
      if (demoMode) {
        setOffsiteFiles([]);
        setNotice('Offsite file listing requires a live server.');
      } else {
        const files = await client.listOffsiteFiles();
        setOffsiteFiles(files);
        setNotice(`Found ${files.length} offsite backup file${files.length === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list offsite files.');
    } finally {
      setLoadingOffsiteFiles(false);
    }
  };

  const handleFetchOffsiteFile = async (name: string) => {
    setBusyKey(`fetch-${name}`);
    setError(null);
    try {
      if (!demoMode) applyOverview(await client.fetchOffsiteFile(name));
      setNotice(`Fetched offsite backup "${name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch offsite file.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyOffsite = async () => {
    setBusyKey('offsite-copy');
    setError(null);
    try {
      if (!demoMode) applyOverview(await client.copyOffsiteNow());
      setNotice('Offsite copy started.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start offsite copy.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Manage automated backups, offsite SFTP/S3 replication, restores, and disk storage.
        </div>
        <div className="badge-row">
          <input
            ref={uploadInputRef}
            type="file"
            style={{ display: 'none' }}
            onChange={(e) => void handleUploadBackup(e)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busyKey === 'start'}
            onClick={() => void handleStartBackup()}
          >
            <Archive size={13} /> Backup Now
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busyKey === 'upload'}
            onClick={() => uploadInputRef.current?.click()}
          >
            <Upload size={13} /> Upload Backup
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busyKey === 'cancel'}
            onClick={() => void handleCancelBackup()}
          >
            Cancel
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

      {overview ? (
        <div className="kv-grid">
          <div className="kv-tile">
            <div className="k">Backups Used</div>
            <div className="v">{formatBytes(overview.used)}</div>
          </div>
          <div className="kv-tile">
            <div className="k">Disk Free</div>
            <div className="v">{formatBytes(overview.disk.free)}</div>
          </div>
          <div className="kv-tile">
            <div className="k">Disk Total</div>
            <div className="v">{formatBytes(overview.disk.total)}</div>
          </div>
          <div className="kv-tile">
            <div className="k">Disk Level</div>
            <div className="v" style={{ fontSize: 16 }}>{overview.disk.level}</div>
          </div>
        </div>
      ) : null}

      {/* Backups List */}
      <div className="panel-card">
        <h3>Snapshots ({overview?.backups.length ?? 0})</h3>
        {(overview?.backups ?? []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No backups available yet.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Kind</th>
                <th>Created</th>
                <th>Size</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(overview?.backups ?? []).map((b) => (
                <tr key={b.id}>
                  <td>
                    <code>{b.id}</code>
                    {b.locked ? (
                      <span className="approval-status-pill" style={{ marginLeft: 6 }}>locked</span>
                    ) : null}
                  </td>
                  <td>{b.kind}</td>
                  <td style={{ fontSize: 12 }}>{new Date(b.createdAt).toLocaleString()}</td>
                  <td>{formatBytes(b.size)}</td>
                  <td>
                    <div className="badge-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                      {b.locked ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <input
                            type="password"
                            className="text-input"
                            style={{ width: 130, padding: '3px 7px', fontSize: 11.5 }}
                            placeholder="Passphrase"
                            value={unlockPassphrases[b.id] ?? ''}
                            onChange={(e) =>
                              setUnlockPassphrases((prev) => ({
                                ...prev,
                                [b.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleUnlockBackup(b.id);
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!unlockPassphrases[b.id]?.trim() || busyKey === `unlock-${b.id}`}
                            onClick={() => void handleUnlockBackup(b.id)}
                          >
                            <LockOpen size={12} /> Unlock
                          </button>
                        </div>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `dl-${b.id}`}
                        onClick={() => void handleDownloadBackup(b.id)}
                      >
                        <Download size={12} /> Download
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `restore-${b.id}`}
                        onClick={() => void handleRestore(b.id)}
                      >
                        <RotateCcw size={12} /> Restore
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={b.locked || busyKey === `del-${b.id}`}
                        onClick={() => void handleDelete(b.id)}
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

      {/* Backup Schedule */}
      <div className="panel-card">
        <h3>Backup Schedule</h3>
        <form
          onSubmit={handleSaveSettings}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 10,
            alignItems: 'end',
          }}
        >
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="bkp-every">Frequency</label>
            <select
              id="bkp-every"
              className="text-input"
              value={every}
              onChange={(e) => setEvery(e.target.value as 'off' | 'daily' | 'weekly')}
            >
              <option value="off">Off</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="bkp-time">Time (HH:MM)</label>
            <input
              id="bkp-time"
              className="text-input"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="bkp-keep">Keep Count</label>
            <input
              id="bkp-keep"
              type="number"
              min={1}
              className="text-input"
              value={keep}
              onChange={(e) => setKeep(Number(e.target.value))}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="bkp-max">Max Size ({formatBytes(maxBytes)})</label>
            <input
              id="bkp-max"
              type="number"
              min={0}
              className="text-input"
              value={maxBytes}
              onChange={(e) => setMaxBytes(Number(e.target.value))}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            style={{ height: 38 }}
            disabled={busyKey === 'settings'}
          >
            <Save size={13} /> Save Schedule
          </button>
        </form>
      </div>

      {/* Offsite SFTP/S3 */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <CloudUpload size={16} color="var(--accent)" /> Offsite Replication (SFTP / S3)
          </h3>
          {overview?.offsite ? (
            <span className="approval-status-pill">
              {overview.offsite.state}
              {overview.offsite.message ? `: ${overview.offsite.message}` : ''}
            </span>
          ) : null}
        </div>
        <form onSubmit={handleSaveOffsite} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={offsiteOn}
                onChange={(e) => setOffsiteOn(e.target.checked)}
              />
              Enable Offsite Backups
            </label>
            <div className="badge-row">
              <button
                type="button"
                className={`chip ${offsiteKind === 's3' ? 'active' : ''}`}
                onClick={() => setOffsiteKind('s3')}
              >
                S3
              </button>
              <button
                type="button"
                className={`chip ${offsiteKind === 'sftp' ? 'active' : ''}`}
                onClick={() => setOffsiteKind('sftp')}
              >
                SFTP
              </button>
            </div>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
            }}
          >
            {offsiteKind === 's3' ? (
              <>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="off-bucket">Bucket</label>
                  <input
                    id="off-bucket"
                    className="text-input"
                    value={offsiteBucket}
                    onChange={(e) => setOffsiteBucket(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="off-region">Region</label>
                  <input
                    id="off-region"
                    className="text-input"
                    value={offsiteRegion}
                    onChange={(e) => setOffsiteRegion(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="off-endpoint">Endpoint (optional)</label>
                  <input
                    id="off-endpoint"
                    className="text-input"
                    value={offsiteEndpoint}
                    onChange={(e) => setOffsiteEndpoint(e.target.value)}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="off-host">Host</label>
                  <input
                    id="off-host"
                    className="text-input"
                    value={offsiteHost}
                    onChange={(e) => setOffsiteHost(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="off-user">User</label>
                  <input
                    id="off-user"
                    className="text-input"
                    value={offsiteUser}
                    onChange={(e) => setOffsiteUser(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="off-path">Remote Path</label>
                  <input
                    id="off-path"
                    className="text-input"
                    value={offsitePath}
                    onChange={(e) => setOffsitePath(e.target.value)}
                  />
                </div>
              </>
            )}
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="off-secret">Secret / Key (optional)</label>
              <input
                id="off-secret"
                type="password"
                className="text-input"
                value={offsiteSecret}
                onChange={(e) => setOffsiteSecret(e.target.value)}
              />
            </div>
          </div>
          <div className="badge-row">
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busyKey === 'offsite-save'}
            >
              <Save size={13} /> Save Offsite
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyKey === 'offsite-test'}
              onClick={() => void handleTestOffsite()}
            >
              Test Connection
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyKey === 'offsite-copy'}
              onClick={() => void handleCopyOffsite()}
            >
              Copy Now
            </button>
          </div>
        </form>
      </div>

      {/* Offsite Files */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <CloudDownload size={16} color="var(--accent)" /> Offsite Files ({offsiteFiles.length})
          </h3>
          <button
            type="button"
            className="btn btn-sm"
            disabled={loadingOffsiteFiles}
            onClick={() => void handleListOffsiteFiles()}
          >
            <RefreshCw size={12} /> {loadingOffsiteFiles ? 'Loading…' : 'List Offsite Files'}
          </button>
        </div>
        {offsiteFiles.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Click &ldquo;List Offsite Files&rdquo; to browse snapshots stored on your offsite destination.
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>File</th>
                <th>Created</th>
                <th>Size</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {offsiteFiles.map((f) => (
                <tr key={f.name}>
                  <td><code>{f.name}</code></td>
                  <td style={{ fontSize: 12 }}>{new Date(f.createdAt).toLocaleString()}</td>
                  <td>{formatBytes(f.size)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyKey === `fetch-${f.name}`}
                      onClick={() => void handleFetchOffsiteFile(f.name)}
                    >
                      <Download size={12} /> Fetch
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Storage Breakdown */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <HardDrive size={16} color="var(--accent)" /> Storage Breakdown
        </h3>
        {storage ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Size</th>
              </tr>
            </thead>
            <tbody>
              {(storage.parts ?? []).map((part) => (
                <tr key={part.name}>
                  <td>{part.name}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{formatBytes(part.bytes)}</td>
                </tr>
              ))}
              <tr>
                <td><strong>Total Used</strong></td>
                <td style={{ fontFamily: 'var(--font-mono)' }}>
                  <strong>{formatBytes(storage.used)}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {loading ? 'Loading storage breakdown…' : 'Storage breakdown unavailable.'}
          </div>
        )}
      </div>
    </div>
  );
}

const DEMO_DEVICES: Device[] = [
  {
    id: 'dev-demo-1',
    name: 'Acorn Web Client (demo)',
    platform: 'macos',
    online: true,
    rights: 'all',
    lastSeenAt: new Date().toISOString(),
  },
];

const DEMO_DOCTOR: ServerCheck[] = [
  { id: 'db', name: 'SQLite Database', status: 'pass', detail: 'Schema OK and writable.' },
  { id: 'companion', name: 'Linux Companion', status: 'warn', detail: 'Demo simulation active.' },
];

export function ServerAdminPanel({ client, demoMode }: ServerOpsPanelProps) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [currentDeviceName, setCurrentDeviceName] = useState('');
  const [pairingRights, setPairingRights] = useState<'all' | 'approve' | 'chat'>('all');
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: string; rights: string } | null>(null);

  const [updateInfo, setUpdateInfo] = useState<ServerUpdate | null>(null);
  const [doctor, setDoctor] = useState<ServerCheck[]>([]);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [detailedLog, setDetailedLog] = useState(false);
  const [linkPreviewsEnabled, setLinkPreviewsEnabled] = useState(false);

  const [ntfy, setNtfy] = useState<NtfySettings>({
    enabled: false,
    server: 'https://ntfy.sh',
    topic: '',
    fullText: false,
    approvals: true,
    answers: true,
    notes: false,
    errors: true,
  });
  const [ntfyToken, setNtfyToken] = useState('');

  const [deleted, setDeleted] = useState<DeletedItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setDevices(DEMO_DEVICES);
      setUpdateInfo({
        version: '0.1.0-demo',
        latest: '0.1.0-demo',
        newer: false,
        can: false,
        canAuto: false,
        auto: false,
        state: 'up_to_date',
      });
      setDoctor(DEMO_DOCTOR);
      setDetailedLog(false);
      setLinkPreviewsEnabled(true);
      setDeleted([]);
      setLoading(false);
      return;
    }
    try {
      const [devs, upd, doc, logSet, ntfyRes, delList, lpSet] = await Promise.all([
        client.getDevices(),
        client.getServerUpdate(),
        client.getDoctor(),
        client.getLogSettings(),
        client.getNtfy(),
        client.getDeleted(),
        client.getLinkPreviewSettings().catch(() => null),
      ]);
      setDevices(devs);
      setUpdateInfo(upd);
      setDoctor(doc);
      setDetailedLog(logSet.detailed);
      setNtfy(ntfyRes);
      setDeleted(delList);
      if (lpSet) setLinkPreviewsEnabled(Boolean(lpSet.enabled));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load server admin data.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRenameCurrentDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = currentDeviceName.trim();
    if (!trimmed) return;
    setBusyKey('rename-me');
    setError(null);
    try {
      if (demoMode) {
        setDevices((prev) =>
          prev.map((d, idx) => (idx === 0 ? { ...d, name: trimmed } : d)),
        );
      } else {
        const updated = await client.patchCurrentDevice(trimmed);
        setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      }
      setCurrentDeviceName('');
      setNotice(`Current device renamed to "${trimmed}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename current device.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleLinkPreviews = async (next: boolean) => {
    setBusyKey('link-previews');
    setError(null);
    try {
      if (demoMode) {
        setLinkPreviewsEnabled(next);
      } else {
        const res = await client.putLinkPreviewSettings(next);
        setLinkPreviewsEnabled(res.enabled);
      }
      setNotice(`Link previews ${next ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update link preview settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePatchDevice = async (id: string, rights: 'all' | 'approve' | 'chat') => {
    setBusyKey(`dev-${id}`);
    setError(null);
    try {
      if (demoMode) {
        setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, rights } : d)));
      } else {
        const updated = await client.patchDevice(id, rights);
        setDevices((prev) => prev.map((d) => (d.id === id ? updated : d)));
      }
      setNotice('Device permissions updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update device.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteDevice = async (dev: Device) => {
    if (!window.confirm(`Revoke device "${dev.name}"?`)) return;
    setBusyKey(`del-dev-${dev.id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteDevice(dev.id);
      setDevices((prev) => prev.filter((d) => d.id !== dev.id));
      setNotice(`Device "${dev.name}" revoked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete device.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreatePairingCode = async () => {
    setBusyKey('pairing');
    setError(null);
    try {
      if (demoMode) {
        setPairingCode({
          code: 'DEMO-4829',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          rights: pairingRights,
        });
      } else {
        setPairingCode(await client.createPairingCode(pairingRights));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create pairing code.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCheckUpdate = async () => {
    setBusyKey('upd-check');
    setError(null);
    try {
      if (!demoMode) setUpdateInfo(await client.checkServerUpdate());
      setNotice('Update check complete.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update check failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTriggerUpdate = async () => {
    if (!window.confirm('Trigger server update now?')) return;
    setBusyKey('upd-run');
    setError(null);
    try {
      if (!demoMode) setUpdateInfo(await client.triggerServerUpdate());
      setNotice('Server update triggered.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger update.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAutoUpdate = async (auto: boolean) => {
    setBusyKey('upd-auto');
    setError(null);
    try {
      if (demoMode) {
        setUpdateInfo((prev) => (prev ? { ...prev, auto } : prev));
      } else {
        setUpdateInfo(await client.putAutoUpdate(auto));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update auto-update setting.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleFixDoctor = async (id: string) => {
    setBusyKey(`fix-${id}`);
    setError(null);
    try {
      if (!demoMode) setDoctor(await client.fixDoctorCheck(id));
      setNotice(`Doctor fix executed for "${id}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Doctor fix failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleLoadDiagnostics = async () => {
    setBusyKey('diag');
    setError(null);
    try {
      if (demoMode) {
        setDiagnostics('Demo diagnostics report\nstatus: ok\nmode: simulated');
      } else {
        const res = await client.getDiagnostics();
        setDiagnostics(res.text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch diagnostics.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleDetailedLog = async (next: boolean) => {
    setBusyKey('log');
    setError(null);
    try {
      if (demoMode) {
        setDetailedLog(next);
      } else {
        const res = await client.patchLogSettings(next);
        setDetailedLog(res.detailed);
      }
      setNotice(`Detailed logging ${next ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update log settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveNtfy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('ntfy-save');
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        enabled: ntfy.enabled,
        server: ntfy.server,
        topic: ntfy.topic,
        fullText: ntfy.fullText,
        approvals: ntfy.approvals,
        answers: ntfy.answers,
        notes: ntfy.notes,
        errors: ntfy.errors,
      };
      if (ntfyToken.trim()) payload.token = ntfyToken.trim();
      if (!demoMode) setNtfy(await client.patchNtfy(payload));
      setNtfyToken('');
      setNotice('ntfy settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save ntfy settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestNtfy = async () => {
    setBusyKey('ntfy-test');
    setError(null);
    try {
      if (!demoMode) setNtfy(await client.testNtfy());
      setNotice('Test ntfy notification sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ntfy test failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestoreDeleted = async (item: DeletedItem) => {
    setBusyKey(`res-${item.kind}-${item.id}`);
    setError(null);
    try {
      if (!demoMode) await client.restoreDeleted(item.kind, item.id);
      setDeleted((prev) => prev.filter((d) => !(d.kind === item.kind && d.id === item.id)));
      setNotice(`Restored "${item.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore item.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurgeDeleted = async (item: DeletedItem) => {
    if (!window.confirm(`Permanently purge "${item.name}"? This cannot be undone.`)) return;
    setBusyKey(`prg-${item.kind}-${item.id}`);
    setError(null);
    try {
      if (!demoMode) await client.purgeDeleted(item.kind, item.id);
      setDeleted((prev) => prev.filter((d) => !(d.kind === item.kind && d.id === item.id)));
      setNotice(`Purged "${item.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to purge item.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Manage paired devices, server updates, doctor checks, diagnostics, push alerts, and 30-day trash.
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

      {/* Paired Devices */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <Laptop size={16} color="var(--accent)" /> Paired Devices ({devices.length})
          </h3>
          <div className="badge-row">
            <select
              className="text-input"
              style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
              value={pairingRights}
              onChange={(e) => setPairingRights(e.target.value as 'all' | 'approve' | 'chat')}
            >
              <option value="all">Rights: all</option>
              <option value="approve">Rights: approve</option>
              <option value="chat">Rights: chat</option>
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busyKey === 'pairing'}
              onClick={() => void handleCreatePairingCode()}
            >
              New Pairing Code
            </button>
          </div>
        </div>

        <form
          onSubmit={handleRenameCurrentDevice}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Current device name:</span>
          <input
            className="text-input"
            style={{ flex: 1, minWidth: 180, padding: '5px 9px', fontSize: 12.5 }}
            placeholder="Rename this device…"
            value={currentDeviceName}
            onChange={(e) => setCurrentDeviceName(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-sm"
            disabled={busyKey === 'rename-me' || !currentDeviceName.trim()}
          >
            <Save size={12} /> Rename
          </button>
        </form>

        {pairingCode ? (
          <div
            style={{
              marginBottom: 12,
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--accent)',
              background: 'var(--accent-soft)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div>
              <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 18 }}>{pairingCode.code}</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Rights: {pairingCode.rights} · Expires: {new Date(pairingCode.expiresAt).toLocaleTimeString()}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void navigator.clipboard?.writeText(pairingCode.code)}
            >
              <Copy size={12} /> Copy
            </button>
          </div>
        ) : null}

        <table className="data-table">
          <thead>
            <tr>
              <th>Device</th>
              <th>Platform</th>
              <th>Last Seen</th>
              <th>Rights</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {devices.map((dev) => (
              <tr key={dev.id}>
                <td>
                  <span className={`status-dot ${dev.online ? '' : 'warn'}`} style={{ marginRight: 6 }} />
                  <strong>{dev.name}</strong>
                </td>
                <td>{dev.platform}</td>
                <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {dev.lastSeenAt ? new Date(dev.lastSeenAt).toLocaleString() : '—'}
                </td>
                <td>
                  <select
                    className="text-input"
                    style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                    value={dev.rights ?? 'all'}
                    disabled={busyKey === `dev-${dev.id}`}
                    onChange={(e) =>
                      void handlePatchDevice(dev.id, e.target.value as 'all' | 'approve' | 'chat')
                    }
                  >
                    <option value="all">all</option>
                    <option value="approve">approve</option>
                    <option value="chat">chat</option>
                  </select>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busyKey === `del-dev-${dev.id}`}
                    onClick={() => void handleDeleteDevice(dev)}
                  >
                    <Trash2 size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Updates */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
              <Download size={16} color="var(--accent)" /> Server Updates
            </h3>
            {updateInfo ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Current: <code>{updateInfo.version}</code>
                {updateInfo.latest ? ` · Latest: ${updateInfo.latest}` : ''} · State: {updateInfo.state}
                {updateInfo.message ? ` — ${updateInfo.message}` : ''}
              </div>
            ) : null}
            {updateInfo?.command ? (
              <div style={{ fontSize: 12, marginTop: 4 }}>
                Manual command: <code>{updateInfo.command}</code>
              </div>
            ) : null}
          </div>
          <div className="badge-row">
            {updateInfo?.canAuto ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={updateInfo.auto}
                  disabled={busyKey === 'upd-auto'}
                  onChange={(e) => void handleToggleAutoUpdate(e.target.checked)}
                />
                Auto-update
              </label>
            ) : null}
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyKey === 'upd-check'}
              onClick={() => void handleCheckUpdate()}
            >
              Check Updates
            </button>
            {updateInfo?.newer && updateInfo.can ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busyKey === 'upd-run'}
                onClick={() => void handleTriggerUpdate()}
              >
                Update Now
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Doctor */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Stethoscope size={16} color="var(--accent)" /> Doctor Checks
        </h3>
        {doctor.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No doctor checks reported.</div>
        ) : (
          doctor.map((chk, idx) => (
            <div
              key={chk.id ?? idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 0',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <span className={`status-dot ${chk.status === 'pass' ? '' : chk.status}`} />
              <div style={{ flex: 1 }}>
                <strong>{chk.name}</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{chk.detail}</div>
                {chk.hint ? <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{chk.hint}</div> : null}
                {chk.command ? <code style={{ fontSize: 11 }}>{chk.command}</code> : null}
              </div>
              {chk.canFix && chk.id ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyKey === `fix-${chk.id}`}
                  onClick={() => void handleFixDoctor(chk.id!)}
                >
                  <Wrench size={12} /> Fix
                </button>
              ) : null}
              <span
                className={`risk-badge ${
                  chk.status === 'pass' ? 'risk-low' : chk.status === 'warn' ? 'risk-medium' : 'risk-high'
                }`}
              >
                {chk.status}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Diagnostics & Detailed Log */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <Terminal size={16} color="var(--accent)" /> Diagnostics &amp; Logging
          </h3>
          <div className="badge-row">
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={detailedLog}
                disabled={busyKey === 'log'}
                onChange={(e) => void handleToggleDetailedLog(e.target.checked)}
              />
              Detailed logging
            </label>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyKey === 'diag'}
              onClick={() => void handleLoadDiagnostics()}
            >
              Load Diagnostics
            </button>
            {diagnostics ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void navigator.clipboard?.writeText(diagnostics)}
              >
                <Copy size={12} /> Copy
              </button>
            ) : null}
          </div>
        </div>
        {diagnostics ? (
          <pre
            style={{
              margin: 0,
              padding: 12,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              maxHeight: 280,
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
            }}
          >
            {diagnostics}
          </pre>
        ) : (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Click &ldquo;Load Diagnostics&rdquo; to inspect a redacted server support bundle.
          </div>
        )}
      </div>

      {/* Link Previews */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
              <Link2 size={16} color="var(--accent)" /> Link Previews
            </h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Fetch titles, descriptions, and favicons for URLs shared in chats.
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={linkPreviewsEnabled}
              disabled={busyKey === 'link-previews'}
              onChange={(e) => void handleToggleLinkPreviews(e.target.checked)}
            />
            Enabled
          </label>
        </div>
      </div>

      {/* ntfy Push Notifications */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
            <Bell size={16} color="var(--accent)" /> Push Notifications (ntfy)
          </h3>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busyKey === 'ntfy-test'}
            onClick={() => void handleTestNtfy()}
          >
            Send Test
          </button>
        </div>
        <form onSubmit={handleSaveNtfy} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
              alignItems: 'end',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, paddingBottom: 10 }}>
              <input
                type="checkbox"
                checked={ntfy.enabled}
                onChange={(e) => setNtfy((p) => ({ ...p, enabled: e.target.checked }))}
              />
              Enabled
            </label>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="ntfy-server">Server</label>
              <input
                id="ntfy-server"
                className="text-input"
                value={ntfy.server}
                onChange={(e) => setNtfy((p) => ({ ...p, server: e.target.value }))}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="ntfy-topic">Topic</label>
              <input
                id="ntfy-topic"
                className="text-input"
                value={ntfy.topic}
                onChange={(e) => setNtfy((p) => ({ ...p, topic: e.target.value }))}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="ntfy-token">Access Token (optional)</label>
              <input
                id="ntfy-token"
                type="password"
                className="text-input"
                placeholder={ntfy.hasToken ? 'Token saved' : 'Optional'}
                value={ntfyToken}
                onChange={(e) => setNtfyToken(e.target.value)}
              />
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12.5 }}>
            {([
              ['approvals', 'Approvals'],
              ['answers', 'Answers'],
              ['notes', 'Notes'],
              ['errors', 'Errors'],
              ['fullText', 'Include full text'],
            ] as const).map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={ntfy[key]}
                  onChange={(e) => setNtfy((p) => ({ ...p, [key]: e.target.checked }))}
                />
                {label}
              </label>
            ))}
          </div>
          {ntfy.problem ? (
            <div style={{ fontSize: 12, color: 'var(--danger)' }}>{ntfy.problem}</div>
          ) : null}
          {ntfy.subscribeUrl ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Subscribe URL: <code>{ntfy.subscribeUrl}</code>
            </div>
          ) : null}
          <div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busyKey === 'ntfy-save'}
            >
              <Save size={13} /> Save ntfy Settings
            </button>
          </div>
        </form>
      </div>

      {/* 30-day Trash */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Trash2 size={16} color="var(--accent)" /> 30-Day Trash ({deleted.length})
        </h3>
        {deleted.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Trash is empty.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Name</th>
                <th>Deleted</th>
                <th>Purges</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {deleted.map((item) => (
                <tr key={`${item.kind}-${item.id}`}>
                  <td><span className="approval-status-pill">{item.kind}</span></td>
                  <td>
                    <strong>{item.name}</strong>
                    {item.detail ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{item.detail}</div>
                    ) : null}
                  </td>
                  <td style={{ fontSize: 12 }}>{new Date(item.deletedAt).toLocaleDateString()}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {item.purgeAt ? new Date(item.purgeAt).toLocaleDateString() : '—'}
                  </td>
                  <td>
                    <div className="badge-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyKey === `res-${item.kind}-${item.id}`}
                        onClick={() => void handleRestoreDeleted(item)}
                      >
                        <RotateCcw size={12} /> Restore
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyKey === `prg-${item.kind}-${item.id}`}
                        onClick={() => void handlePurgeDeleted(item)}
                      >
                        Purge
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
