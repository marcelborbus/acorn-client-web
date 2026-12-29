import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Cpu, Sparkles, Star, X } from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  AgentInfo,
  Bot,
  BrainSpec,
  FavoriteModel,
  ProviderInfo,
  SwitchPreview,
} from '../api/types.ts';
import { TangramAvatar } from '../components/TangramAvatar.tsx';

export interface BrainPickerModalProps {
  open: boolean;
  bot: Bot | null;
  client: AcornClient;
  demoMode: boolean;
  onClose: () => void;
  onSwitched: (bot: Bot) => void;
  onOpenSetup: () => void;
}

interface Candidate {
  key: string;
  spec: BrainSpec;
  title: string;
  subtitle: string;
  kind: 'acp' | 'api';
  favorite: boolean;
  contextWindow?: number | null;
}

function specKey(spec: BrainSpec | undefined): string {
  if (!spec) return '';
  return spec.kind === 'acp'
    ? `acp:${spec.agentId ?? ''}:${spec.model ?? ''}`
    : `api:${spec.provider ?? ''}:${spec.model ?? ''}`;
}

function favKey(fav: FavoriteModel): string {
  return fav.kind === 'acp'
    ? `acp:${fav.agentId ?? ''}:${fav.model}`
    : `api:${fav.provider ?? ''}:${fav.model}`;
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const DEMO_AGENTS: AgentInfo[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    description: 'Anthropic ACP agent',
    version: '1.4.2',
    installed: true,
    installing: false,
    auth: 'ok',
    ready: true,
    models: [
      { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', contextWindow: 200000 },
      { id: 'claude-opus-4', name: 'Claude Opus 4', contextWindow: 200000 },
    ],
  },
];

const DEMO_PROVIDERS: ProviderInfo[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai',
    purpose: 'brain',
    configured: true,
    models: [
      { id: 'gpt-4.1', name: 'GPT-4.1', contextWindow: 128000 },
      { id: 'o3', name: 'o3', contextWindow: 200000 },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    purpose: 'brain',
    configured: true,
    models: [{ id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', contextWindow: 200000 }],
  },
];

const DEMO_FAVS: FavoriteModel[] = [
  { kind: 'acp', agentId: 'claude-code', model: 'claude-sonnet-4' },
];

export function BrainPickerModal({
  open,
  bot,
  client,
  demoMode,
  onClose,
  onSwitched,
  onOpenSetup,
}: BrainPickerModalProps) {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [favorites, setFavorites] = useState<FavoriteModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedKey, setSelectedKey] = useState<string>('');
  const [preview, setPreview] = useState<SwitchPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    if (!open || !bot) return;
    setError(null);
    setSelectedKey('');
    setPreview(null);

    let cancelled = false;
    const load = async () => {
      if (demoMode) {
        setAgents(DEMO_AGENTS);
        setProviders(DEMO_PROVIDERS);
        setFavorites(DEMO_FAVS);
        return;
      }
      setLoading(true);
      try {
        const res = await client.getBrainsRaw();
        if (!cancelled) {
          setAgents(res.agents ?? []);
          setProviders(res.providers ?? []);
          setFavorites(res.favorites ?? []);
        }
      } catch (err) {
        if (!cancelled) setError(`Failed to load brains: ${errMsg(err)}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, bot, client, demoMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const candidates = useMemo<Candidate[]>(() => {
    const favSet = new Set(favorites.map(favKey));
    const list: Candidate[] = [];
    for (const a of agents) {
      if (!a.ready) continue;
      const models = a.models.length > 0 ? a.models : [{ id: 'default', name: 'default' }];
      for (const m of models) {
        const spec: BrainSpec = { kind: 'acp', agentId: a.id, model: m.id };
        const key = specKey(spec);
        list.push({
          key,
          spec,
          title: m.name || m.id,
          subtitle: `${a.name} · ACP`,
          kind: 'acp',
          favorite: favSet.has(key),
          contextWindow: m.contextWindow,
        });
      }
    }
    for (const p of providers) {
      if (p.purpose !== 'brain' || !p.configured) continue;
      for (const m of p.models) {
        const spec: BrainSpec = { kind: 'api', provider: p.id, model: m.id };
        const key = specKey(spec);
        list.push({
          key,
          spec,
          title: m.name || m.id,
          subtitle: `${p.name} · API`,
          kind: 'api',
          favorite: favSet.has(key),
          contextWindow: m.contextWindow,
        });
      }
    }
    return list.sort((a, b) => {
      if (a.favorite && !b.favorite) return -1;
      if (!a.favorite && b.favorite) return 1;
      if (a.kind !== b.kind) return a.kind === 'acp' ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
  }, [agents, providers, favorites]);

  if (!open || !bot) return null;

  const currentKey = specKey(bot.brain);
  const selectedCandidate = candidates.find((c) => c.key === selectedKey) ?? null;

  const handleSelect = async (cand: Candidate) => {
    setError(null);
    setSelectedKey(cand.key);
    setPreview(null);
    if (cand.key === currentKey) return;

    setPreviewLoading(true);
    try {
      if (demoMode) {
        const changesKind = bot.brain?.kind !== cand.spec.kind || bot.brain?.agentId !== cand.spec.agentId;
        setPreview({
          losesContext: Boolean(changesKind),
          messages: 24,
          carried: changesKind ? 6 : 24,
          contextTokens: 18400,
          liveSummary: Boolean(changesKind),
        });
      } else {
        const res = await client.previewBrainSwitch(bot.id, cand.spec);
        setPreview(res);
      }
    } catch (err) {
      setError(`Failed to preview brain switch: ${errMsg(err)}`);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedCandidate) return;
    setError(null);
    setSwitching(true);
    try {
      if (demoMode) {
        const updated: Bot = {
          ...bot,
          brain: selectedCandidate.spec,
          brainId: selectedCandidate.spec.agentId ?? selectedCandidate.spec.provider,
          brainLabel: selectedCandidate.spec.model,
          brainProvider: selectedCandidate.subtitle.split(' · ')[0],
        };
        onSwitched(updated);
        onClose();
        return;
      }
      const updated = await client.switchBrain(bot.id, selectedCandidate.spec);
      onSwitched(updated);
      onClose();
    } catch (err) {
      setError(`Failed to switch brain: ${errMsg(err)}`);
    } finally {
      setSwitching(false);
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <TangramAvatar shape={bot.shape} colors={bot.colors} seed={bot.seed} size={32} />
            <div>
              <strong style={{ fontSize: 16 }}>Switch Brain — {bot.name}</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Current: {bot.brainLabel || bot.brainProvider || 'default'}
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {error ? (
            <div className="error-banner" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={14} /> {error}
            </div>
          ) : null}

          <button
            type="button"
            className="btn btn-caramel"
            style={{ width: '100%', display: 'inline-flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px' }}
            onClick={() => {
              onClose();
              onOpenSetup();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={15} /> Configure Providers &amp; Agents →
            </span>
            <ArrowRight size={15} />
          </button>

          {loading ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
              Loading available brains…
            </div>
          ) : candidates.length === 0 ? (
            <div className="panel-card" style={{ background: 'var(--bg-subtle)', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No ready ACP agents or configured API providers yet. Click &ldquo;Configure Providers &amp; Agents&rdquo; above to get started.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {candidates.map((cand) => {
                const isCurrent = cand.key === currentKey;
                const isSelected = cand.key === selectedKey;
                return (
                  <button
                    key={cand.key}
                    type="button"
                    className="btn"
                    style={{
                      width: '100%',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      textAlign: 'left',
                      background: isSelected ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      borderColor: isSelected ? 'var(--accent)' : 'var(--border)',
                    }}
                    onClick={() => void handleSelect(cand)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      {cand.favorite ? (
                        <Star size={15} color="var(--accent)" fill="var(--accent)" style={{ flexShrink: 0 }} />
                      ) : (
                        <Sparkles size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{cand.title}</span>
                          {isCurrent ? (
                            <span className="chip active" style={{ cursor: 'default', fontSize: 10.5 }}>
                              current
                            </span>
                          ) : null}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>
                          {cand.subtitle}
                          {cand.contextWindow
                            ? ` · ${Math.round(cand.contextWindow / 1000)}k ctx`
                            : ''}
                        </div>
                      </div>
                    </div>
                    {isSelected ? <Check size={16} color="var(--accent)" /> : null}
                  </button>
                );
              })}
            </div>
          )}

          {previewLoading ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Checking switch impact…</div>
          ) : null}

          {preview ? (
            <div
              style={{
                borderRadius: 'var(--radius-sm)',
                padding: '10px 12px',
                fontSize: 12.5,
                border: preview.losesContext ? '1px solid var(--warn)' : '1px solid var(--border)',
                background: preview.losesContext ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <AlertTriangle
                size={15}
                color={preview.losesContext ? 'var(--warn)' : 'var(--text-muted)'}
                style={{ flexShrink: 0, marginTop: 2 }}
              />
              <div>
                <strong>
                  {preview.losesContext
                    ? 'Switching this brain will lose live session context.'
                    : 'Context can be carried over seamlessly.'}
                </strong>
                <div style={{ color: 'var(--text-muted)', marginTop: 3 }}>
                  Messages: {preview.messages} · Carried: {preview.carried}
                  {typeof preview.contextTokens === 'number'
                    ? ` · ~${preview.contextTokens.toLocaleString()} tokens`
                    : ''}
                  {preview.liveSummary ? ' · Live summary will be included' : ''}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            padding: '12px 20px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedCandidate || selectedCandidate.key === currentKey || switching || previewLoading}
            onClick={() => void handleConfirm()}
          >
            {switching ? 'Switching…' : 'Switch Brain'}
          </button>
        </div>
      </div>
    </div>
  );
}
