import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Trash2, Users, X } from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, Group } from '../api/types.ts';
import { TangramAvatar } from '../components/TangramAvatar.tsx';

export interface GroupFormModalProps {
  open: boolean;
  group: Group | null;
  bots: Bot[];
  client: AcornClient;
  demoMode: boolean;
  onClose: () => void;
  onSaved: (group: Group) => void;
  onDeleted?: (groupId: string) => void;
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function GroupFormModal({
  open,
  group,
  bots,
  client,
  demoMode,
  onClose,
  onSaved,
  onDeleted,
}: GroupFormModalProps) {
  const isEdit = group !== null;
  const [name, setName] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [maxAnswers, setMaxAnswers] = useState<number>(3);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (group) {
      setName(group.name);
      setMemberIds(group.memberBotIds.filter((id) => bots.some((b) => b.id === id)));
      setMaxAnswers(Math.min(10, Math.max(1, group.maxAnswers ?? 3)));
    } else {
      setName('');
      setMemberIds([]);
      setMaxAnswers(3);
    }
  }, [open, group, bots]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const botMap = new Map(bots.map((b) => [b.id, b]));
  const selectedBots = memberIds.map((id) => botMap.get(id)).filter((b): b is Bot => Boolean(b));
  const availableBots = bots.filter((b) => !memberIds.includes(b.id));

  const toggleBot = (botId: string) => {
    setError(null);
    setMemberIds((prev) => {
      if (prev.includes(botId)) return prev.filter((id) => id !== botId);
      if (prev.length >= 10) {
        setError('A group can have at most 10 bots.');
        return prev;
      }
      return [...prev, botId];
    });
  };

  const moveMember = (index: number, delta: -1 | 1) => {
    setMemberIds((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSave = async () => {
    setError(null);
    if (memberIds.length < 2 || memberIds.length > 10) {
      setError('Select between 2 and 10 bots for a group.');
      return;
    }
    const clampedMax = Math.min(10, Math.max(1, Math.round(maxAnswers) || 1));
    setSaving(true);
    try {
      const payload = {
        name: name.trim() || selectedBots.map((b) => b.name).join(', '),
        memberIds,
        maxAnswers: clampedMax,
      };
      if (demoMode) {
        const saved: Group = {
          id: group?.id ?? `demo-group-${Date.now()}`,
          name: payload.name,
          memberBotIds: payload.memberIds,
          maxAnswers: payload.maxAnswers,
          threadId: group?.threadId,
          lastActivityAt: new Date().toISOString(),
        };
        onSaved(saved);
        onClose();
        return;
      }

      const saved = group
        ? await client.updateGroup(group.id, payload)
        : await client.createGroup(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(`Failed to save group: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!group) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (!demoMode) await client.deleteGroup(group.id);
      onDeleted?.(group.id);
      onClose();
    } catch (err) {
      setError(`Failed to delete group: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ width: 'min(580px, 100%)', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Users size={18} color="var(--accent)" />
            <strong style={{ fontSize: 16 }}>{isEdit ? `Edit Group — ${group.name}` : 'Create Group Chat'}</strong>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error ? (
            <div className="error-banner" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={14} /> {error}
            </div>
          ) : null}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 12 }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="group-name-input">Group Name</label>
              <input
                id="group-name-input"
                className="text-input"
                placeholder="e.g. Launch Crew"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="group-max-answers">Max Answers</label>
              <input
                id="group-max-answers"
                type="number"
                min={1}
                max={10}
                className="text-input"
                value={maxAnswers}
                onChange={(e) => setMaxAnswers(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
              />
            </div>
          </div>

          {/* Selected order list */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                Selected Bots ({memberIds.length}/10 — pick 2 to 10; first leads)
              </span>
            </div>
            {selectedBots.length === 0 ? (
              <div
                style={{
                  border: '1px dashed var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  padding: 12,
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                }}
              >
                Pick at least 2 bots below to form a group.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {selectedBots.map((bot, idx) => (
                  <div
                    key={bot.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      border: idx === 0 ? '1px solid var(--accent)' : '1px solid var(--border)',
                      background: idx === 0 ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    }}
                  >
                    <TangramAvatar shape={bot.shape} colors={bot.colors} seed={bot.seed} size={28} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 13 }}>{bot.name}</strong>
                        {idx === 0 ? (
                          <span className="chip active" style={{ cursor: 'default', fontSize: 10.5 }}>
                            Leads
                          </span>
                        ) : null}
                      </div>
                      {bot.description ? (
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {bot.description}
                        </div>
                      ) : null}
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={idx === 0}
                        title="Move up"
                        onClick={() => moveMember(idx, -1)}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={idx === selectedBots.length - 1}
                        title="Move down"
                        onClick={() => moveMember(idx, 1)}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Remove from group"
                        onClick={() => toggleBot(bot.id)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Available bots picker */}
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              Available Bots
            </div>
            {availableBots.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {bots.length === 0 ? 'No bots available yet.' : 'All bots are already in this group.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
                {availableBots.map((bot) => (
                  <button
                    key={bot.id}
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'flex-start', padding: '8px 10px', textAlign: 'left' }}
                    onClick={() => toggleBot(bot.id)}
                  >
                    <TangramAvatar shape={bot.shape} colors={bot.colors} seed={bot.seed} size={24} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13 }}>
                      {bot.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '12px 20px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <div>
            {isEdit ? (
              <button
                type="button"
                className={confirmDelete ? 'btn btn-danger btn-sm' : 'btn-quiet-danger btn-sm'}
                style={!confirmDelete ? { padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 } : undefined}
                disabled={saving}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={13} /> {confirmDelete ? 'Confirm Delete' : 'Delete Group'}
              </button>
            ) : null}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || memberIds.length < 2 || memberIds.length > 10}
              onClick={() => void handleSave()}
            >
              {saving ? 'Saving…' : isEdit ? 'Save Group' : 'Create Group'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
