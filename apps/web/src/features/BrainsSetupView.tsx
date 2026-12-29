import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  Star,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  AgentInfo,
  BrainSpec,
  FavoriteModel,
  LoginFlow,
  ProviderInfo,
  TurnSettings,
} from '../api/types.ts';

export interface BrainsSetupViewProps {
  client: AcornClient;
  demoMode: boolean;
  onBrainsChanged?: () => void;
}

const CANONICAL_PROVIDERS: Pick<ProviderInfo, 'id' | 'name' | 'kind' | 'purpose'>[] = [
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', purpose: 'brain' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', purpose: 'brain' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openrouter', purpose: 'brain' },
  { id: 'google', name: 'Google Gemini', kind: 'google', purpose: 'brain' },
  { id: 'elevenlabs', name: 'ElevenLabs', kind: 'elevenlabs', purpose: 'voice' },
  { id: 'voice_server', name: 'Voice Server', kind: 'voice_server', purpose: 'voice' },
];

const DEMO_PROVIDERS: ProviderInfo[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    purpose: 'brain',
    configured: true,
    keyHint: 'sk-ant-•••7a2f',
    baseUrl: 'https://api.anthropic.com',
    models: [
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', contextWindow: 200000 },
      { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', contextWindow: 200000 },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai',
    purpose: 'brain',
    configured: true,
    keyHint: 'sk-proj-•••4c91',
    baseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'gpt-4.1', name: 'GPT-4.1', contextWindow: 128000 },
      { id: 'o3', name: 'o3', contextWindow: 200000 },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'openrouter',
    purpose: 'brain',
    configured: false,
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [],
  },
  {
    id: 'google',
    name: 'Google Gemini',
    kind: 'google',
    purpose: 'brain',
    configured: false,
    models: [],
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    kind: 'elevenlabs',
    purpose: 'voice',
    configured: false,
    models: [],
  },
  {
    id: 'voice_server',
    name: 'Voice Server',
    kind: 'voice_server',
    purpose: 'voice',
    configured: false,
    baseUrl: 'http://127.0.0.1:8880',
    models: [],
  },
  {
    id: 'local-vllm',
    name: 'Local vLLM',
    kind: 'openai_compatible',
    purpose: 'brain',
    configured: true,
    baseUrl: 'http://127.0.0.1:8000/v1',
    keyHint: 'local-•••01',
    models: [{ id: 'qwen2.5-coder-32b', name: 'Qwen 2.5 Coder 32B', contextWindow: 65536 }],
  },
];

const DEMO_AGENTS: AgentInfo[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    description: 'Anthropic ACP coding agent with workspace editing & shell tools.',
    version: '1.4.2',
    installedVersion: '1.4.2',
    installed: true,
    installing: false,
    auth: 'ok',
    ready: true,
    featured: true,
    updateAvailable: false,
    models: [
      { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', contextWindow: 200000 },
      { id: 'claude-opus-4', name: 'Claude Opus 4', contextWindow: 200000 },
    ],
  },
  {
    id: 'codex-cli',
    name: 'Codex CLI',
    description: 'OpenAI ACP agent for repo analysis and fast patching.',
    version: '0.28.0',
    installedVersion: '0.26.1',
    installed: true,
    installing: false,
    auth: 'required',
    ready: false,
    updateAvailable: true,
    models: [{ id: 'codex-mini', name: 'Codex Mini', contextWindow: 128000 }],
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    description: 'Google ACP agent with long-context understanding.',
    version: '0.9.1',
    installed: false,
    installing: false,
    auth: 'unknown',
    ready: false,
    models: [{ id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', contextWindow: 1000000 }],
  },
];

const DEMO_FAVORITES: FavoriteModel[] = [
  { kind: 'acp', agentId: 'claude-code', model: 'claude-sonnet-4' },
  { kind: 'api', provider: 'openai', model: 'gpt-4.1' },
];

const TERMINAL_FLOW_STATES = new Set<LoginFlow['state']>(['succeeded', 'failed', 'cancelled']);

function mergeProviders(serverProviders: ProviderInfo[]): ProviderInfo[] {
  const seen = new Set(serverProviders.map((p) => p.id));
  const seenKinds = new Set(serverProviders.map((p) => p.kind));
  const merged = [...serverProviders];
  for (const canonical of CANONICAL_PROVIDERS) {
    if (!seen.has(canonical.id) && !seenKinds.has(canonical.kind)) {
      merged.push({
        id: canonical.id,
        name: canonical.name,
        kind: canonical.kind,
        purpose: canonical.purpose,
        configured: false,
        models: [],
      });
    }
  }
  return merged;
}

function favKey(fav: FavoriteModel): string {
  return fav.kind === 'acp' ? `acp:${fav.agentId ?? ''}:${fav.model}` : `api:${fav.provider ?? ''}:${fav.model}`;
}

function brainSpecValue(spec: BrainSpec | null): string {
  if (!spec) return '';
  if (spec.kind === 'acp') return `acp|${spec.agentId ?? ''}|${spec.model ?? ''}`;
  return `api|${spec.provider ?? ''}|${spec.model ?? ''}`;
}

function parseBrainSpecValue(val: string): BrainSpec | null {
  if (!val) return null;
  const [kind, owner, model] = val.split('|');
  if (kind === 'acp') {
    return { kind: 'acp', agentId: owner || undefined, model: model || undefined };
  }
  if (kind === 'api') {
    return { kind: 'api', provider: owner || undefined, model: model || undefined };
  }
  return null;
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function BrainsSetupView({ client, demoMode, onBrainsChanged }: BrainsSetupViewProps) {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [favorites, setFavorites] = useState<FavoriteModel[]>([]);
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [turnSettings, setTurnSettings] = useState<TurnSettings>({ fallback: null, autoResume: true });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Provider inline edit state
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [editApiKey, setEditApiKey] = useState('');
  const [editBaseUrl, setEditBaseUrl] = useState('');
  const [editName, setEditName] = useState('');

  // Custom endpoint form state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customId, setCustomId] = useState('');
  const [customName, setCustomName] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');

  // Login flow modal state
  const [loginFlow, setLoginFlow] = useState<LoginFlow | null>(null);
  const [loginAgentName, setLoginAgentName] = useState('');
  const [loginInput, setLoginInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const pollRef = useRef<number | null>(null);
  const demoTimerRef = useRef<number | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    if (demoMode) {
      setProviders(DEMO_PROVIDERS);
      setAgents(DEMO_AGENTS);
      setFavorites(DEMO_FAVORITES);
      setAutoUpdate(true);
      setTurnSettings({
        fallback: { kind: 'api', provider: 'openai', model: 'gpt-4.1' },
        autoResume: true,
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [provRes, agentRes, agentSettingsRes, turnRes, brainsRes] = await Promise.all([
        client.getProviders(),
        client.getAgents(),
        client.getAgentSettings(),
        client.getTurnSettings(),
        client.getBrainsRaw(),
      ]);
      setProviders(mergeProviders(provRes));
      setAgents(agentRes);
      setAutoUpdate(agentSettingsRes.autoUpdate);
      setTurnSettings(turnRes);
      setFavorites(brainsRes.favorites ?? []);
    } catch (err) {
      setError(`Failed to load brains configuration: ${errMsg(err)}`);
    } finally {
      setLoading(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      if (demoTimerRef.current !== null) window.clearTimeout(demoTimerRef.current);
    };
  }, []);

  // Poll LoginFlow every 1.5s while active
  useEffect(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!loginFlow || demoMode || TERMINAL_FLOW_STATES.has(loginFlow.state)) return;

    const flowId = loginFlow.id;
    pollRef.current = window.setInterval(() => {
      void (async () => {
        try {
          const next = await client.getLoginFlow(flowId);
          setLoginFlow(next);
          if (TERMINAL_FLOW_STATES.has(next.state)) {
            if (pollRef.current !== null) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            if (next.state === 'succeeded') {
              await loadAll();
              onBrainsChanged?.();
            }
          }
        } catch (err) {
          setLoginError(`Polling login status failed: ${errMsg(err)}`);
        }
      })();
    }, 1500);

    return () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [loginFlow?.id, loginFlow?.state, demoMode, client, loadAll, onBrainsChanged]);

  const startEditProvider = (provider: ProviderInfo) => {
    setError(null);
    setEditingProviderId(provider.id);
    setEditApiKey('');
    setEditBaseUrl(provider.baseUrl ?? '');
    setEditName(provider.name);
  };

  const handleSaveProvider = async (provider: ProviderInfo) => {
    setError(null);
    setBusyId(`prov:${provider.id}`);
    try {
      const body: { apiKey?: string; baseUrl?: string; name?: string; enabled: boolean } = {
        enabled: true,
      };
      if (editApiKey.trim()) body.apiKey = editApiKey.trim();
      if (editBaseUrl.trim()) body.baseUrl = editBaseUrl.trim();
      if (editName.trim() && editName.trim() !== provider.name) body.name = editName.trim();

      if (demoMode) {
        const hint = body.apiKey ? `${body.apiKey.slice(0, 4)}•••${body.apiKey.slice(-4)}` : provider.keyHint ?? 'configured';
        setProviders((prev) =>
          prev.map((p) =>
            p.id === provider.id
              ? {
                  ...p,
                  name: body.name ?? p.name,
                  baseUrl: body.baseUrl ?? p.baseUrl,
                  configured: true,
                  keyHint: hint,
                }
              : p,
          ),
        );
      } else {
        await client.putProvider(provider.id, body);
        await loadAll();
      }
      setEditingProviderId(null);
      setEditApiKey('');
      onBrainsChanged?.();
    } catch (err) {
      setError(`Failed to save provider ${provider.name}: ${errMsg(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProvider = async (provider: ProviderInfo) => {
    setError(null);
    setBusyId(`prov:${provider.id}`);
    try {
      if (demoMode) {
        if (provider.kind === 'openai_compatible') {
          setProviders((prev) => prev.filter((p) => p.id !== provider.id));
        } else {
          setProviders((prev) =>
            prev.map((p) => (p.id === provider.id ? { ...p, configured: false, keyHint: null } : p)),
          );
        }
      } else {
        await client.deleteProvider(provider.id);
        await loadAll();
      }
      if (editingProviderId === provider.id) setEditingProviderId(null);
      onBrainsChanged?.();
    } catch (err) {
      setError(`Failed to remove provider ${provider.name}: ${errMsg(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCustomEndpoint = async () => {
    setError(null);
    const id = customId.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const name = customName.trim();
    const baseUrl = customBaseUrl.trim();
    if (!id || !name || !baseUrl) {
      setError('Custom endpoint requires an ID, name, and base URL.');
      return;
    }
    setBusyId('custom-add');
    try {
      const apiKey = customApiKey.trim();
      if (demoMode) {
        setProviders((prev) => [
          ...prev.filter((p) => p.id !== id),
          {
            id,
            name,
            kind: 'openai_compatible',
            purpose: 'brain',
            configured: true,
            baseUrl,
            keyHint: apiKey ? `${apiKey.slice(0, 3)}•••${apiKey.slice(-3)}` : 'no-key',
            models: [{ id: 'default', name: 'default' }],
          },
        ]);
      } else {
        await client.putProvider(id, {
          name,
          baseUrl,
          apiKey: apiKey || undefined,
          enabled: true,
        });
        await loadAll();
      }
      setCustomId('');
      setCustomName('');
      setCustomBaseUrl('');
      setCustomApiKey('');
      setShowCustomForm(false);
      onBrainsChanged?.();
    } catch (err) {
      setError(`Failed to add custom endpoint: ${errMsg(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAgentAction = async (
    agent: AgentInfo,
    action: 'install' | 'update' | 'logout' | 'uninstall',
  ) => {
    setError(null);
    setBusyId(`agent:${agent.id}`);
    try {
      if (demoMode) {
        setAgents((prev) =>
          prev.map((a) => {
            if (a.id !== agent.id) return a;
            if (action === 'install') return { ...a, installed: true, installedVersion: a.version, auth: 'required' };
            if (action === 'update') return { ...a, installedVersion: a.version, updateAvailable: false };
            if (action === 'logout') return { ...a, auth: 'required', ready: false };
            return { ...a, installed: false, auth: 'unknown', ready: false, updateAvailable: false };
          }),
        );
      } else {
        if (action === 'install') await client.installAgent(agent.id);
        else if (action === 'update') await client.updateAgent(agent.id);
        else if (action === 'logout') await client.logoutAgent(agent.id);
        else await client.uninstallAgent(agent.id);
        await loadAll();
      }
      onBrainsChanged?.();
    } catch (err) {
      setError(`Agent ${action} failed for ${agent.name}: ${errMsg(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckUpdates = async () => {
    setError(null);
    setBusyId('check-updates');
    try {
      if (demoMode) {
        setAgents((prev) =>
          prev.map((a) => (a.installed ? { ...a, updateAvailable: a.id === 'codex-cli' } : a)),
        );
      } else {
        const updated = await client.checkAgentUpdates();
        setAgents(updated);
      }
    } catch (err) {
      setError(`Checking agent updates failed: ${errMsg(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAutoUpdate = async (checked: boolean) => {
    setError(null);
    const prev = autoUpdate;
    setAutoUpdate(checked);
    if (demoMode) return;
    try {
      const res = await client.putAgentSettings(checked);
      setAutoUpdate(res.autoUpdate);
    } catch (err) {
      setAutoUpdate(prev);
      setError(`Failed to update auto-update setting: ${errMsg(err)}`);
    }
  };

  const handleStartLogin = async (agent: AgentInfo) => {
    setError(null);
    setLoginError(null);
    setLoginInput('');
    setCopiedCode(false);
    setLoginAgentName(agent.name);
    setBusyId(`agent:${agent.id}`);
    try {
      if (demoMode) {
        setLoginFlow({
          id: `demo-login-${Date.now()}`,
          agentId: agent.id,
          state: 'waiting_user',
          url: 'https://auth.example.com/device',
          userCode: 'ACRN-4821',
          needsInput: true,
          inputPrompt: 'Paste the authorization code (or click Cancel):',
          output: `$ ${agent.id} login\nOpening device authorization...\nCode: ACRN-4821\nWaiting for confirmation...`,
          message: 'Simulated login flow in Demo Mode.',
          startedAt: new Date().toISOString(),
        });
      } else {
        const flow = await client.loginAgent(agent.id);
        setLoginFlow(flow);
      }
    } catch (err) {
      setError(`Failed to start login for ${agent.name}: ${errMsg(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSendLoginInput = async () => {
    if (!loginFlow || !loginInput.trim()) return;
    setLoginError(null);
    setLoginBusy(true);
    try {
      const text = loginInput.trim();
      if (demoMode) {
        setLoginFlow((prev) =>
          prev
            ? {
                ...prev,
                state: 'verifying',
                output: `${prev.output}\n> ${text}\nVerifying code...`,
                needsInput: false,
              }
            : null,
        );
        setLoginInput('');
        const targetAgentId = loginFlow.agentId;
        demoTimerRef.current = window.setTimeout(() => {
          setLoginFlow((prev) =>
            prev
              ? {
                  ...prev,
                  state: 'succeeded',
                  output: `${prev.output}\nAuthenticated successfully!`,
                  message: 'Signed in (Demo Mode).',
                }
              : null,
          );
          setAgents((prev) =>
            prev.map((a) => (a.id === targetAgentId ? { ...a, auth: 'ok', ready: true } : a)),
          );
          onBrainsChanged?.();
        }, 700);
      } else {
        await client.sendLoginFlowInput(loginFlow.id, text);
        setLoginInput('');
        const next = await client.getLoginFlow(loginFlow.id);
        setLoginFlow(next);
      }
    } catch (err) {
      setLoginError(`Failed to send input: ${errMsg(err)}`);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCancelLogin = async () => {
    if (!loginFlow) return;
    setLoginError(null);
    if (TERMINAL_FLOW_STATES.has(loginFlow.state)) {
      setLoginFlow(null);
      return;
    }
    setLoginBusy(true);
    try {
      if (demoMode) {
        setLoginFlow((prev) =>
          prev
            ? { ...prev, state: 'cancelled', output: `${prev.output}\nCancelled by user.`, message: 'Cancelled.' }
            : null,
        );
      } else {
        await client.cancelLoginFlow(loginFlow.id);
        setLoginFlow((prev) => (prev ? { ...prev, state: 'cancelled', message: 'Cancelled.' } : null));
      }
    } catch (err) {
      setLoginError(`Failed to cancel login: ${errMsg(err)}`);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!loginFlow?.userCode) return;
    try {
      await navigator.clipboard.writeText(loginFlow.userCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch (err) {
      setLoginError(`Could not copy code: ${errMsg(err)}`);
    }
  };

  const allModels = useMemo(() => {
    const entries: { key: string; fav: FavoriteModel; label: string; source: string; ready: boolean }[] = [];
    for (const a of agents) {
      const models = a.models.length > 0 ? a.models : [{ id: 'default', name: 'default' }];
      for (const m of models) {
        const fav: FavoriteModel = { kind: 'acp', agentId: a.id, model: m.id };
        entries.push({
          key: favKey(fav),
          fav,
          label: m.name || m.id,
          source: `${a.name} (ACP)`,
          ready: a.ready,
        });
      }
    }
    for (const p of providers) {
      if (p.purpose !== 'brain') continue;
      for (const m of p.models) {
        const fav: FavoriteModel = { kind: 'api', provider: p.id, model: m.id };
        entries.push({
          key: favKey(fav),
          fav,
          label: m.name || m.id,
          source: `${p.name} (API)`,
          ready: p.configured,
        });
      }
    }
    return entries;
  }, [agents, providers]);

  const favoriteSet = useMemo(() => new Set(favorites.map(favKey)), [favorites]);

  const handleToggleFavorite = async (fav: FavoriteModel) => {
    setError(null);
    const key = favKey(fav);
    const nextFavorite = !favoriteSet.has(key);
    try {
      if (demoMode) {
        setFavorites((prev) =>
          nextFavorite ? [...prev, fav] : prev.filter((f) => favKey(f) !== key),
        );
      } else {
        const res = await client.putFavoriteModel({ ...fav, favorite: nextFavorite });
        setFavorites(res.favorites ?? []);
      }
      onBrainsChanged?.();
    } catch (err) {
      setError(`Failed to update favorite model: ${errMsg(err)}`);
    }
  };

  const handleUpdateTurnSettings = async (patch: Partial<TurnSettings>) => {
    setError(null);
    const next: TurnSettings = { ...turnSettings, ...patch };
    const prev = turnSettings;
    setTurnSettings(next);
    if (demoMode) return;
    try {
      const saved = await client.putTurnSettings(next);
      setTurnSettings(saved);
    } catch (err) {
      setTurnSettings(prev);
      setError(`Failed to save turn settings: ${errMsg(err)}`);
    }
  };

  const flowTerminal = loginFlow ? TERMINAL_FLOW_STATES.has(loginFlow.state) : false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <Cpu size={20} color="var(--accent)" />
          <div>
            <h2>Brains, Providers &amp; Agents</h2>
            <div className="stage-subtitle">
              {demoMode
                ? 'Demo Mode — simulated providers, ACP agents & favorites'
                : 'Configure API-key providers, ACP coding agents, fallback brain & favorites'}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
      </header>

      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error ? (
          <div className="error-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} /> {error}
            </span>
            <button type="button" className="btn btn-sm" onClick={() => setError(null)}>
              <X size={13} />
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="panel-card" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            Loading providers and agents…
          </div>
        ) : (
          <>
            {/* API-Key Providers */}
            <section className="panel-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <KeyRound size={15} color="var(--accent)" /> API-Key Providers
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Anthropic, OpenAI, OpenRouter, Google, ElevenLabs, Voice Server &amp; custom OpenAI-compatible endpoints
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowCustomForm((v) => !v)}
                >
                  <Plus size={14} /> Add Custom Endpoint
                </button>
              </div>

              {showCustomForm ? (
                <div
                  style={{
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    padding: 14,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>New OpenAI-Compatible Endpoint</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="custom-ep-id">Endpoint ID</label>
                      <input
                        id="custom-ep-id"
                        className="text-input"
                        placeholder="e.g. local-ollama"
                        value={customId}
                        onChange={(e) => setCustomId(e.target.value)}
                      />
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="custom-ep-name">Display Name</label>
                      <input
                        id="custom-ep-name"
                        className="text-input"
                        placeholder="e.g. Ollama Local"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                      />
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="custom-ep-url">Base URL</label>
                      <input
                        id="custom-ep-url"
                        className="text-input"
                        placeholder="http://127.0.0.1:11434/v1"
                        value={customBaseUrl}
                        onChange={(e) => setCustomBaseUrl(e.target.value)}
                      />
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="custom-ep-key">API Key (optional)</label>
                      <input
                        id="custom-ep-key"
                        type="password"
                        className="text-input"
                        placeholder="sk-..."
                        value={customApiKey}
                        onChange={(e) => setCustomApiKey(e.target.value)}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-sm" onClick={() => setShowCustomForm(false)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === 'custom-add'}
                      onClick={() => void handleAddCustomEndpoint()}
                    >
                      Save Endpoint
                    </button>
                  </div>
                </div>
              ) : null}

              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Provider</th>
                      <th>Status</th>
                      <th>Base URL</th>
                      <th>Models</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {providers.map((p) => {
                      const isEditing = editingProviderId === p.id;
                      const isBusy = busyId === `prov:${p.id}`;
                      return (
                        <tr key={p.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <strong>{p.name}</strong>
                              <span className="chip" style={{ cursor: 'default' }}>{p.purpose}</span>
                              {p.kind === 'openai_compatible' ? (
                                <span className="chip" style={{ cursor: 'default' }}>custom</span>
                              ) : null}
                            </div>
                            {p.lastError ? (
                              <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 2 }}>{p.lastError}</div>
                            ) : null}
                            {isEditing ? (
                              <div
                                style={{
                                  marginTop: 10,
                                  padding: 12,
                                  borderRadius: 'var(--radius-sm)',
                                  border: '1px solid var(--border)',
                                  background: 'var(--bg-subtle)',
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                                  gap: 8,
                                }}
                              >
                                <div className="form-field" style={{ marginBottom: 0 }}>
                                  <label>API Key</label>
                                  <input
                                    type="password"
                                    className="text-input"
                                    placeholder={p.configured ? 'Leave blank to keep existing' : 'Enter API key'}
                                    value={editApiKey}
                                    onChange={(e) => setEditApiKey(e.target.value)}
                                  />
                                </div>
                                <div className="form-field" style={{ marginBottom: 0 }}>
                                  <label>Base URL (optional)</label>
                                  <input
                                    className="text-input"
                                    placeholder="https://..."
                                    value={editBaseUrl}
                                    onChange={(e) => setEditBaseUrl(e.target.value)}
                                  />
                                </div>
                                {p.kind === 'openai_compatible' ? (
                                  <div className="form-field" style={{ marginBottom: 0 }}>
                                    <label>Name</label>
                                    <input
                                      className="text-input"
                                      value={editName}
                                      onChange={(e) => setEditName(e.target.value)}
                                    />
                                  </div>
                                ) : null}
                                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={isBusy}
                                    onClick={() => void handleSaveProvider(p)}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => setEditingProviderId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              <span className={`status-dot ${p.configured ? '' : 'warn'}`} />
                              {p.configured ? (
                                <code style={{ fontSize: 12 }}>{p.keyHint || 'Configured'}</code>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Not configured</span>
                              )}
                            </div>
                          </td>
                          <td style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                            {p.baseUrl || '—'}
                          </td>
                          <td>{p.models.length}</td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => (isEditing ? setEditingProviderId(null) : startEditProvider(p))}
                              >
                                {p.configured ? 'Edit' : 'Set Key'}
                              </button>
                              {p.configured || p.kind === 'openai_compatible' ? (
                                <button
                                  type="button"
                                  className="btn-quiet-danger btn-sm"
                                  style={{ padding: '4px 9px', fontSize: 12 }}
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteProvider(p)}
                                >
                                  <Trash2 size={12} /> Remove
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* ACP Coding Agents */}
            <section className="panel-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Terminal size={15} color="var(--accent)" /> ACP Coding Agents
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Install, update, sign in, and manage local agentic coding runtimes
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={autoUpdate}
                      onChange={(e) => void handleToggleAutoUpdate(e.target.checked)}
                    />
                    Auto-Update
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyId === 'check-updates'}
                    onClick={() => void handleCheckUpdates()}
                  >
                    <RefreshCw size={13} /> Check Updates
                  </button>
                </div>
              </div>

              {agents.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No ACP agents reported by the server.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {agents.map((a) => {
                    const isBusy = busyId === `agent:${a.id}` || a.installing || a.updating;
                    return (
                      <div
                        key={a.id}
                        style={{
                          border: '1px solid var(--border)',
                          background: 'var(--bg-subtle)',
                          borderRadius: 'var(--radius-sm)',
                          padding: 12,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ minWidth: 220, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className={`status-dot ${a.ready ? '' : a.installed ? 'warn' : 'fail'}`} />
                            <strong>{a.name}</strong>
                            <code style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              v{a.installedVersion || a.version}
                            </code>
                            {a.featured ? <span className="chip active" style={{ cursor: 'default' }}>featured</span> : null}
                            {a.updateAvailable ? (
                              <span className="chip" style={{ borderColor: 'var(--accent)', color: 'var(--accent)', cursor: 'default' }}>
                                update {a.version}
                              </span>
                            ) : null}
                            {a.installing ? <span className="chip" style={{ cursor: 'default' }}>installing…</span> : null}
                            {a.updating ? <span className="chip" style={{ cursor: 'default' }}>updating…</span> : null}
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                            {a.description}
                          </div>
                          <div className="badge-row" style={{ marginTop: 6 }}>
                            <span className="chip" style={{ cursor: 'default' }}>
                              {a.installed ? 'installed' : 'not installed'}
                            </span>
                            <span className="chip" style={{ cursor: 'default' }}>
                              auth: {a.auth}
                            </span>
                            <span className="chip" style={{ cursor: 'default' }}>
                              {a.models.length} model{a.models.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          {a.lastError || a.updateError ? (
                            <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 6 }}>
                              {a.lastError || a.updateError}
                            </div>
                          ) : null}
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          {!a.installed ? (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={isBusy}
                              onClick={() => void handleAgentAction(a, 'install')}
                            >
                              Install
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => void handleAgentAction(a, 'update')}
                              >
                                {a.updateAvailable ? 'Update Now' : 'Update'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-caramel btn-sm"
                                style={{ padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                disabled={isBusy}
                                onClick={() => void handleStartLogin(a)}
                              >
                                <LogIn size={12} /> {a.auth === 'ok' ? 'Re-Sign In' : 'Sign In'}
                              </button>
                              {a.auth === 'ok' ? (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={isBusy}
                                  onClick={() => void handleAgentAction(a, 'logout')}
                                >
                                  <LogOut size={12} /> Logout
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="btn-quiet-danger btn-sm"
                                style={{ padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                disabled={isBusy}
                                onClick={() => void handleAgentAction(a, 'uninstall')}
                              >
                                <Trash2 size={12} /> Uninstall
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Favorites & Fallback / Auto-Resume */}
            <section className="panel-card">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Star size={15} color="var(--accent)" /> Favorites, Fallback &amp; Auto-Resume
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, marginBottom: 16 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="fallback-brain-select">Fallback Brain</label>
                  <select
                    id="fallback-brain-select"
                    className="text-input"
                    value={brainSpecValue(turnSettings.fallback)}
                    onChange={(e) => void handleUpdateTurnSettings({ fallback: parseBrainSpecValue(e.target.value) })}
                  >
                    <option value="">None</option>
                    {allModels.map((entry) => {
                      const val =
                        entry.fav.kind === 'acp'
                          ? `acp|${entry.fav.agentId ?? ''}|${entry.fav.model}`
                          : `api|${entry.fav.provider ?? ''}|${entry.fav.model}`;
                      return (
                        <option key={entry.key} value={val}>
                          {entry.label} — {entry.source}{entry.ready ? '' : ' (not ready)'}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', paddingTop: 18 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={turnSettings.autoResume}
                      onChange={(e) => void handleUpdateTurnSettings({ autoResume: e.target.checked })}
                    />
                    Auto-resume interrupted turns on recovery
                  </label>
                </div>
              </div>

              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
                Favorite Models
              </div>
              {allModels.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Configure a provider or install an ACP agent to star models.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
                  {allModels.map((entry) => {
                    const starred = favoriteSet.has(entry.key);
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        className="btn"
                        style={{
                          justifyContent: 'space-between',
                          padding: '8px 11px',
                          background: starred ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          borderColor: starred ? 'var(--accent)' : 'var(--border)',
                          textAlign: 'left',
                        }}
                        onClick={() => void handleToggleFavorite(entry.fav)}
                      >
                        <div style={{ minWidth: 0, overflow: 'hidden' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {entry.label}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>
                            {entry.source}
                          </div>
                        </div>
                        <Star
                          size={15}
                          color={starred ? 'var(--accent)' : 'var(--text-muted)'}
                          fill={starred ? 'var(--accent)' : 'none'}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Interactive LoginFlow Modal */}
      {loginFlow ? (
        <div className="modal-backdrop" onClick={() => (flowTerminal ? setLoginFlow(null) : undefined)}>
          <div className="modal-panel" style={{ width: 'min(620px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <LogIn size={17} color="var(--accent)" />
                <strong style={{ fontSize: 16 }}>Sign In — {loginAgentName || loginFlow.agentId}</strong>
                <span
                  className={`chip ${loginFlow.state === 'succeeded' ? 'active' : ''}`}
                  style={{ cursor: 'default' }}
                >
                  {loginFlow.state.replace('_', ' ')}
                </span>
              </div>
              {flowTerminal ? (
                <button type="button" className="btn btn-sm" onClick={() => setLoginFlow(null)}>
                  <X size={14} />
                </button>
              ) : null}
            </div>

            {loginError ? <div className="error-banner">{loginError}</div> : null}

            {loginFlow.message ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>{loginFlow.message}</div>
            ) : null}

            {loginFlow.url ? (
              <div
                style={{
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 12px',
                  marginBottom: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    Authorization URL
                  </div>
                  <div style={{ fontSize: 12.5, fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {loginFlow.url}
                  </div>
                </div>
                <a
                  href={loginFlow.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={13} /> Open Link
                </a>
              </div>
            ) : null}

            {loginFlow.userCode ? (
              <div
                style={{
                  border: '1px solid var(--accent)',
                  background: 'var(--accent-soft)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 12px',
                  marginBottom: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                    Device Code
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>
                    {loginFlow.userCode}
                  </div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => void handleCopyCode()}>
                  {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            ) : null}

            <div className="form-field">
              <label>Terminal Output</label>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  minHeight: 110,
                  maxHeight: 220,
                  overflowY: 'auto',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {loginFlow.output || 'Waiting for agent output…'}
              </pre>
            </div>

            {!flowTerminal ? (
              <div className="form-field">
                <label htmlFor="login-flow-input">
                  {loginFlow.inputPrompt || (loginFlow.needsInput ? 'Enter verification code' : 'Paste code / input (if prompted)')}
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="login-flow-input"
                    className="text-input"
                    placeholder="Paste authorization code…"
                    value={loginInput}
                    onChange={(e) => setLoginInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSendLoginInput();
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={loginBusy || !loginInput.trim()}
                    onClick={() => void handleSendLoginInput()}
                  >
                    <Send size={13} /> Send
                  </button>
                </div>
              </div>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              {flowTerminal ? (
                <button type="button" className="btn btn-primary" onClick={() => setLoginFlow(null)}>
                  Done
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={loginBusy}
                  onClick={() => void handleCancelLogin()}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
