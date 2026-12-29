import { computeServerProof } from '../core/proof.ts';
import type {
  AgentActionLogEntry,
  AgentInfo,
  AgentStatus,
  ApprovalDecision,
  ApprovalRequest,
  ApprovalRule,
  ApprovalSettings,
  Attachment,
  AudioDevice,
  AutoDecision,
  BackupOverview,
  Bot,
  BotInput,
  BotInternetInfo,
  BotLimits,
  BotLimitsState,
  BotState,
  BotTemplate,
  Brain,
  BrainSpec,
  CalendarAccount,
  CalendarOverview,
  Channel,
  ChatList,
  ChatSummary,
  ChiefState,
  CollectionMeta,
  CollectionRow,
  CommandInfo,
  Connection,
  ConnectionTemplate,
  DeletedItem,
  Device,
  FavoriteModel,
  FeatureFlags,
  FileEntry,
  FileHit,
  Group,
  InstructionVersion,
  Item,
  LoginFlow,
  MailAccount,
  MailOverview,
  Meeting,
  MeetingSetup,
  MemoryImportItem,
  MemoryItem,
  MemoryReach,
  NotificationItem,
  NtfySettings,
  Page,
  PageDataOverview,
  PageVersion,
  PairingResponse,
  ProviderInfo,
  ProviderLimits,
  Routine,
  RoutineReport,
  RoutineRun,
  RoutineWeek,
  RulePreview,
  RuleSuggestion,
  SafetySettings,
  SearchHit,
  SecretItem,
  ServerCheck,
  ServerInfo,
  ServerStorage,
  ServerUpdate,
  Skill,
  SkillDetail,
  SkillImport,
  SpendingState,
  SwitchPreview,
  TaskItem,
  ToldItem,
  TurnSettings,
  UpcomingMeeting,
  UsageReport,
  VoiceOverview,
  VoiceSession,
  VoiceSettings,
  VoiceTerm,
  WorkItem,
} from './types.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, message: string, body = '') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export interface AcornClientOptions {
  baseUrl?: string;
  token?: string | null;
  onUnauthorized?: () => void;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function mapBotState(raw: unknown): BotState {
  if (raw === 'waiting_approval') return 'waiting_approval';
  if (raw === 'thinking' || raw === 'working' || raw === 'speaking' || raw === 'waiting' || raw === 'offline' || raw === 'error') {
    return raw;
  }
  return 'idle';
}

export function normalizeBot(raw: unknown): Bot {
  const r = asRecord(raw);
  const avatar = asRecord(r.avatar);
  const brain = asRecord(r.brain);
  const status = asRecord(r.status);
  const colors = Array.isArray(avatar.colors)
    ? avatar.colors.filter((c): c is string => typeof c === 'string')
    : Array.isArray(r.colors)
      ? r.colors.filter((c): c is string => typeof c === 'string')
      : ['#C96D33', '#E3A45B', '#6A3F2B'];
  const opts = asRecord(brain.options);
  const model = asString(brain.model);
  const effort = asString(opts.effort);
  const brainSpec: BrainSpec | undefined =
    brain.kind === 'acp' || brain.kind === 'api'
      ? {
          kind: brain.kind,
          agentId: asString(brain.agentId) || undefined,
          provider: asString(brain.provider) || undefined,
          model: model || undefined,
          options: Object.keys(opts).length > 0 ? (opts as Record<string, string>) : undefined,
        }
      : undefined;
  return {
    id: asString(r.id),
    name: asString(r.name, 'Bot'),
    handle: r.handle ? `@${String(r.handle).replace(/^@/, '')}` : undefined,
    description: asString(r.role ?? r.description),
    shape: asString(avatar.shape ?? r.shape, 'acorn'),
    colors,
    seed: typeof avatar.seed === 'number' ? avatar.seed : typeof r.seed === 'number' ? r.seed : 0,
    state: mapBotState(status.state ?? r.state),
    brain: brainSpec,
    brainId: asString(brain.agentId ?? brain.provider ?? r.brainId) || undefined,
    brainLabel: model ? (effort ? `${model} · ${effort}` : model) : asString(r.brainLabel) || undefined,
    brainProvider: asString(brain.agentId ?? brain.provider ?? r.brainProvider) || undefined,
    systemPrompt: asString(r.instructions ?? r.systemPrompt) || undefined,
    permissions: r.permissions ? (r.permissions as Bot['permissions']) : undefined,
    approvalPreset:
      r.approvalPreset === 'autonomous' || r.approvalPreset === 'careful' || r.approvalPreset === 'balanced'
        ? r.approvalPreset
        : undefined,
    connectionIds: Array.isArray(r.connectionIds) ? r.connectionIds.map(String) : undefined,
    secretIds: Array.isArray(r.secretIds) ? r.secretIds.map(String) : r.secretIds === null ? null : undefined,
    limits: r.limits ? (r.limits as BotLimits) : undefined,
    threadId: asString(r.threadId) || undefined,
    unreadCount: asNumber(r.unreadCount, 0),
    lastItemPreview: typeof r.lastItemPreview === 'string' ? r.lastItemPreview : null,
    lastActivityAt: asString(r.lastActivityAt ?? r.updatedAt ?? new Date().toISOString()),
  };
}

export function normalizeGroup(raw: unknown): Group {
  const r = asRecord(raw);
  const memberIds = Array.isArray(r.memberIds)
    ? r.memberIds.map(String)
    : Array.isArray(r.memberBotIds)
      ? r.memberBotIds.map(String)
      : [];
  return {
    id: asString(r.id),
    name: asString(r.name, 'Group'),
    memberBotIds: memberIds,
    maxAnswers: typeof r.maxAnswers === 'number' ? r.maxAnswers : undefined,
    description: asString(r.description) || undefined,
    threadId: asString(r.threadId) || undefined,
    unreadCount: asNumber(r.unreadCount, 0),
    lastItemPreview: typeof r.lastItemPreview === 'string' ? r.lastItemPreview : null,
    lastActivityAt: asString(r.lastActivityAt ?? r.updatedAt ?? new Date().toISOString()),
  };
}

export function buildChatSummaries(bots: Bot[], groups: Group[], chatList?: ChatList): ChatSummary[] {
  const pinSet = new Set(chatList?.pins ?? []);
  const chatMeta = chatList?.chats ?? {};
  const list: ChatSummary[] = [];

  for (const b of bots) {
    const meta = chatMeta[b.id];
    if (meta?.hidden) continue;
    list.push({
      id: b.threadId ?? b.id,
      kind: 'bot',
      targetId: b.id,
      title: b.name,
      preview: b.lastItemPreview ?? b.description ?? 'No messages yet',
      updatedAt: b.lastActivityAt ?? new Date().toISOString(),
      unreadCount: b.unreadCount ?? 0,
      activeState: b.state,
      awaitingApproval: b.state === 'waiting_approval',
      pinned: pinSet.has(b.id),
      muted: Boolean(meta?.muted),
      sectionId: meta?.sectionId,
    });
  }

  for (const g of groups) {
    const meta = chatMeta[g.id];
    if (meta?.hidden) continue;
    list.push({
      id: g.threadId ?? g.id,
      kind: 'group',
      targetId: g.id,
      title: g.name,
      preview: g.lastItemPreview ?? `${g.memberBotIds.length} bots`,
      updatedAt: g.lastActivityAt ?? new Date().toISOString(),
      unreadCount: g.unreadCount ?? 0,
      pinned: pinSet.has(g.id),
      muted: Boolean(meta?.muted),
      sectionId: meta?.sectionId,
    });
  }

  return list.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
  });
}

export function normalizeApproval(raw: unknown): ApprovalRequest {
  const r = asRecord(raw);
  const rawKind = asString(r.kind);
  const kind: ApprovalRequest['kind'] =
    rawKind === 'secret_request' || rawKind === 'secret'
      ? 'secret'
      : rawKind === 'question'
        ? 'question'
        : rawKind === 'site'
          ? 'site'
          : 'action';
  const state = asString(r.state ?? r.status, 'pending');
  const mappedStatus: ApprovalRequest['status'] =
    state === 'allowed' || state === 'approved'
      ? 'approved'
      : state === 'denied'
        ? 'denied'
        : state === 'expired'
          ? 'expired'
          : state === 'cancelled'
            ? 'cancelled'
            : state === 'submitted'
              ? 'submitted'
              : 'pending';
  const details =
    typeof r.preview === 'string'
      ? r.preview
      : typeof r.details === 'string'
        ? r.details
        : typeof r.command === 'string'
          ? r.command
          : r.input
            ? JSON.stringify(r.input, null, 2)
            : undefined;
  const riskRaw = asString(r.risk).toLowerCase();
  const risk = riskRaw === 'high' || riskRaw === 'medium' || riskRaw === 'low' ? riskRaw : undefined;
  const sr = asRecord(r.secretRequest);
  return {
    id: asString(r.id),
    botId: asString(r.botId) || undefined,
    threadId: asString(r.threadId) || undefined,
    itemId: asString(r.itemId) || undefined,
    kind,
    title: asString(r.summary ?? r.title, kind === 'secret' ? 'Secret requested' : 'Approval requested'),
    description: asString(r.reason ?? r.description),
    risk,
    details,
    command: typeof r.command === 'string' ? r.command : undefined,
    secretLabel: asString(sr.label ?? r.secretLabel) || undefined,
    secretName: asString(sr.name ?? r.secretName) || undefined,
    secretPlaceholder: asString(r.secretPlaceholder) || undefined,
    ruleChoices: Array.isArray(r.ruleChoices) ? (r.ruleChoices as ApprovalRequest['ruleChoices']) : undefined,
    endChoices: Array.isArray(r.endChoices) ? (r.endChoices as ApprovalRequest['endChoices']) : undefined,
    options: Array.isArray(r.options) ? (r.options as ApprovalRequest['options']) : undefined,
    review: r.review ? (r.review as ApprovalRequest['review']) : undefined,
    status: mappedStatus,
    createdAt: asString(r.createdAt, new Date().toISOString()),
  };
}

export function normalizeItem(raw: unknown): Item {
  const r = asRecord(raw);
  if (typeof r.kind !== 'string' && typeof r.role === 'string') {
    return r as unknown as Item;
  }

  const kind = asString(r.kind);
  const data = asRecord(r.data);
  const author = asRecord(r.author);
  const rawStatus = asString(r.status, 'done');
  const status: Item['status'] =
    rawStatus === 'streaming'
      ? 'streaming'
      : rawStatus === 'queued'
        ? 'queued'
        : rawStatus === 'error'
          ? 'error'
          : rawStatus === 'cancelled'
            ? 'cancelled'
            : 'completed';

  const role: Item['role'] =
    kind === 'user_message' || author.type === 'user'
      ? 'user'
      : kind === 'system' || kind === 'error'
        ? 'system'
        : 'assistant';

  const item: Item = {
    id: asString(r.id),
    threadId: asString(r.threadId),
    seq: typeof r.seq === 'number' ? r.seq : undefined,
    kind,
    role,
    botId: author.type === 'bot' ? asString(author.id) || undefined : undefined,
    text: typeof r.text === 'string' ? r.text : '',
    reactions: Array.isArray(r.reactions) ? (r.reactions as Item['reactions']) : undefined,
    replyTo: data.replyTo ? (data.replyTo as Item['replyTo']) : undefined,
    createdAt: asString(r.createdAt, new Date().toISOString()),
    status,
  };

  if (kind === 'thinking') {
    item.thinking = item.text;
    item.text = '';
  } else if (kind === 'tool_call') {
    item.text = '';
    const tcStatus = asString(data.status, 'completed');
    item.toolCalls = [
      {
        id: asString(data.toolCallId ?? r.id),
        name: asString(data.title ?? data.tool, 'Tool call'),
        kind: asString(data.kind) || undefined,
        args: data.input ? JSON.stringify(data.input, null, 2) : '',
        result: typeof data.output === 'string' ? data.output : undefined,
        canStop: Boolean(data.canStop),
        status:
          tcStatus === 'failed'
            ? 'failed'
            : tcStatus === 'in_progress' || tcStatus === 'running'
              ? 'running'
              : 'completed',
      },
    ];
  } else if (kind === 'approval') {
    item.text = '';
    item.approval = normalizeApproval(data);
  } else if (kind === 'error' && data.recovery) {
    const rec = asRecord(data.recovery);
    item.errorRecovery = {
      cause: asString(rec.cause) || undefined,
      canRetry: Boolean(rec.canRetry),
      resumeAt: asString(rec.resumeAt) || undefined,
      state: asString(rec.state) || undefined,
    };
  } else if (kind === 'turn_summary') {
    item.text = '';
    const durMs = asNumber(data.durationMs, 0);
    const toolCalls = asNumber(data.toolCalls, 0);
    const brainObj = asRecord(data.brain);
    const usageObj = asRecord(data.usage);
    const totalTok = asNumber(usageObj.inputTokens, 0) + asNumber(usageObj.outputTokens, 0);
    item.turnSummary = {
      durationLabel: durMs > 0 ? `${Math.round(durMs / 1000)}s` : undefined,
      toolCount: toolCalls > 0 ? toolCalls : undefined,
      modelLabel: asString(brainObj.model) || undefined,
      tokensLabel:
        totalTok > 0
          ? totalTok >= 1000
            ? `${(totalTok / 1000).toFixed(1)}k tokens`
            : `${totalTok} tokens`
          : undefined,
    };
  }

  return item;
}

export function normalizeRoutine(raw: unknown): Routine {
  const r = asRecord(raw);
  return {
    id: asString(r.id),
    name: asString(r.name),
    schedule: asString(r.humanSchedule ?? r.schedule, 'Manual'),
    botId: asString(r.botId),
    enabled: Boolean(r.enabled),
    notify: r.notify === 'always' || r.notify === 'on_findings' || r.notify === 'never' ? r.notify : undefined,
    beside: typeof r.beside === 'boolean' ? r.beside : undefined,
    triggers: Array.isArray(r.triggers) ? (r.triggers as Routine['triggers']) : undefined,
    lastRunAt: asString(r.lastRunAt) || undefined,
    lastStatus: typeof r.lastStatus === 'string' ? r.lastStatus : null,
    nextRunAt: asString(r.nextRunAt) || undefined,
    running: Boolean(r.running),
    prompt: asString(r.prompt) || undefined,
  };
}

export function normalizeAgentStatus(raw: unknown): AgentStatus {
  const r = asRecord(raw);
  if (typeof r.isEnabled === 'boolean' && !r.safety) {
    return r as unknown as AgentStatus;
  }
  const safety = asRecord(r.safety);
  const rawLog = Array.isArray(safety.log) ? safety.log : [];
  const recentLog: AgentActionLogEntry[] = rawLog
    .map((entry) => {
      const e = asRecord(entry);
      const outcomeObj = asRecord(e.outcome);
      const outcomeKind = asString(outcomeObj.kind, 'succeeded');
      const outcome: AgentActionLogEntry['outcome'] =
        outcomeKind === 'failed' ? 'error' : outcomeKind === 'blocked' ? 'blocked' : 'allowed';
      return {
        id: String(e.id ?? Math.random()),
        timestamp: new Date(asNumber(e.timestampMs, Date.now())).toISOString(),
        action: asString(e.action),
        summary: asString(e.summary),
        outcome,
      };
    })
    .reverse();

  return {
    online: true,
    platform: 'linux',
    displayServer:
      r.sessionType === 'x11' || r.sessionType === 'wayland' || r.sessionType === 'headless'
        ? r.sessionType
        : 'wayland',
    isEnabled: Boolean(safety.enabled),
    stopped: Boolean(safety.stopped),
    cooldownRemainingMs: asNumber(safety.cooldownRemainingMs, 0),
    runningCount: asNumber(safety.runningCount, 0),
    allowedActions: Array.isArray(safety.allowedActions) ? safety.allowedActions.map(String) : [],
    upstreamUrl: asString(r.upstreamUrl) || undefined,
    recentLog,
  };
}

export function normalizeAudioDevices(raw: unknown): AudioDevice[] {
  if (Array.isArray(raw)) return raw as AudioDevice[];
  const r = asRecord(raw);
  const sources = Array.isArray(r.sources) ? r.sources : [];
  const sinks = Array.isArray(r.sinks) ? r.sinks : [];
  const mapDev = (d: unknown, fallbackKind: 'source' | 'sink'): AudioDevice => {
    const dev = asRecord(d);
    return {
      id: String(dev.name ?? dev.id ?? dev.index ?? ''),
      name: asString(dev.description ?? dev.name, 'Audio device'),
      kind: dev.kind === 'sink' || dev.kind === 'source' ? dev.kind : fallbackKind,
      description: asString(dev.name ?? dev.state),
    };
  };
  return [...sources.map((s) => mapDev(s, 'source')), ...sinks.map((s) => mapDev(s, 'sink'))];
}

export function normalizeMeeting(raw: unknown): Meeting {
  const r = asRecord(raw);
  const notes = asRecord(r.notes);
  const actions = Array.isArray(notes.actions) ? notes.actions : [];
  return {
    id: asString(r.id),
    botId: asString(r.botId) || undefined,
    title: asString(r.title, 'Untitled meeting'),
    source: asString(r.source) || undefined,
    platform: asString(r.platform) || undefined,
    state: asString(r.state) || undefined,
    detail: asString(r.detail) || undefined,
    startedAt: asString(r.startedAt ?? r.createdAt, new Date().toISOString()),
    durationSec: Math.round(asNumber(r.durationMs, 0) / 1000),
    notes: asString(notes.markdown ?? notes.summary),
    hasAudio: Boolean(r.audio),
    speakers: Array.isArray(r.speakers) ? (r.speakers as Meeting['speakers']) : undefined,
    transcript: [],
    actions: actions.map((a) => {
      const act = asRecord(a);
      return {
        id: asString(act.id),
        text: asString(act.text),
        owner: asString(act.owner) || undefined,
        due: asString(act.due) || undefined,
        done: Boolean(act.done),
        given: Boolean(act.given),
      };
    }),
  };
}

export class AcornClient {
  private baseUrl: string;
  private token: string | null;
  private onUnauthorized?: () => void;

  constructor(options: AcornClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.token = options.token ?? null;
    this.onUnauthorized = options.onUnauthorized;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }
  getBaseUrl(): string {
    return this.baseUrl;
  }
  setToken(token: string | null): void {
    this.token = token;
  }
  getToken(): string | null {
    return this.token;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (this.token) headers.set('Authorization', `Bearer ${this.token}`);
    const isBinary =
      init.body instanceof FormData ||
      init.body instanceof Blob ||
      init.body instanceof ArrayBuffer ||
      ArrayBuffer.isView(init.body);
    if (init.body && !isBinary && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    if (res.status === 401) {
      this.onUnauthorized?.();
      throw new ApiError(401, 'Session expired. Please pair this device again.');
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      if (res.status === 404 && text.includes('There is no such API endpoint.')) {
        throw new ApiError(404, 'Your server is older than this app.', text);
      }
      throw new ApiError(res.status, text || `Request failed (${res.status})`, text);
    }
    if (res.status === 204) return undefined as T;
    const ct = res.headers.get('content-type') ?? '';
    if (ct.includes('application/json')) return (await res.json()) as T;
    return (await res.text()) as unknown as T;
  }

  // --- Server & Pairing ---
  async getServerInfo(): Promise<ServerInfo> {
    return this.request<ServerInfo>('/api/info');
  }
  async pair(code: string, deviceName: string): Promise<PairingResponse> {
    const res = await this.request<PairingResponse>('/api/pair', {
      method: 'POST',
      body: JSON.stringify({ code: code.trim(), deviceName: deviceName.trim() || 'Acorn Web Client', platform: 'macos' }),
    });
    if (res.token) this.token = res.token;
    return res;
  }
  async proveServer(deviceId: string, token: string): Promise<{ ok: boolean; nonce: string }> {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    const nonce = globalThis.btoa(binary);
    const expected = await computeServerProof(token, nonce);
    const res = await this.request<{ proof: string }>('/api/prove', {
      method: 'POST',
      body: JSON.stringify({ deviceId, nonce }),
    });
    return { ok: res.proof === expected, nonce };
  }
  async getAddresses(): Promise<{ addresses: { url: string; kind: string }[] }> {
    return this.request('/api/addresses');
  }

  // --- Devices ---
  async getDevices(): Promise<Device[]> {
    return this.request<Device[]>('/api/devices');
  }
  async patchDevice(id: string, rights: 'all' | 'approve' | 'chat'): Promise<Device> {
    return this.request<Device>(`/api/devices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ rights }),
    });
  }
  async deleteDevice(id: string): Promise<void> {
    await this.request(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async createPairingCode(rights: 'all' | 'approve' | 'chat' = 'all'): Promise<{ code: string; expiresAt: string; rights: string }> {
    return this.request('/api/devices/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ rights }),
    });
  }
  async getDeviceSettings(): Promise<{ signOutAfterDays: number }> {
    return this.request('/api/device-settings');
  }
  async putDeviceSettings(signOutAfterDays: number): Promise<{ signOutAfterDays: number }> {
    return this.request('/api/device-settings', {
      method: 'PUT',
      body: JSON.stringify({ signOutAfterDays }),
    });
  }

  // --- Agents, Providers, Brains ---
  async getAgents(): Promise<AgentInfo[]> {
    return this.request<AgentInfo[]>('/api/agents');
  }
  async installAgent(id: string): Promise<{ started: boolean }> {
    return this.request(`/api/agents/${encodeURIComponent(id)}/install`, { method: 'POST' });
  }
  async updateAgent(id: string): Promise<{ started: boolean }> {
    return this.request(`/api/agents/${encodeURIComponent(id)}/update`, { method: 'POST' });
  }
  async checkAgentUpdates(): Promise<AgentInfo[]> {
    return this.request('/api/agents/check-updates', { method: 'POST' });
  }
  async getAgentSettings(): Promise<{ autoUpdate: boolean }> {
    return this.request('/api/agent-settings');
  }
  async putAgentSettings(autoUpdate: boolean): Promise<{ autoUpdate: boolean }> {
    return this.request('/api/agent-settings', { method: 'PUT', body: JSON.stringify({ autoUpdate }) });
  }
  async loginAgent(id: string, methodId?: string): Promise<LoginFlow> {
    return this.request(`/api/agents/${encodeURIComponent(id)}/login`, {
      method: 'POST',
      body: JSON.stringify(methodId ? { methodId } : {}),
    });
  }
  async getLoginFlow(id: string): Promise<LoginFlow> {
    return this.request(`/api/login-flows/${encodeURIComponent(id)}`);
  }
  async sendLoginFlowInput(id: string, text: string): Promise<void> {
    await this.request(`/api/login-flows/${encodeURIComponent(id)}/input`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  }
  async cancelLoginFlow(id: string): Promise<void> {
    await this.request(`/api/login-flows/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async logoutAgent(id: string): Promise<void> {
    await this.request(`/api/agents/${encodeURIComponent(id)}/logout`, { method: 'POST' });
  }
  async uninstallAgent(id: string): Promise<void> {
    await this.request(`/api/agents/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getProviders(): Promise<ProviderInfo[]> {
    return this.request<ProviderInfo[]>('/api/providers');
  }
  async putProvider(
    id: string,
    body: { apiKey?: string; baseUrl?: string; name?: string; enabled?: boolean },
  ): Promise<ProviderInfo> {
    return this.request(`/api/providers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }
  async deleteProvider(id: string): Promise<void> {
    await this.request(`/api/providers/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getBrainsRaw(): Promise<{ agents: AgentInfo[]; providers: ProviderInfo[]; favorites: FavoriteModel[] }> {
    return this.request('/api/brains');
  }
  async getBrains(): Promise<Brain[]> {
    const raw = await this.request<{ agents?: unknown[]; providers?: unknown[] } | unknown[]>('/api/brains');
    if (Array.isArray(raw)) return raw as Brain[];
    const brains: Brain[] = [];
    for (const a of raw?.agents ?? []) {
      const rec = asRecord(a);
      const models = Array.isArray(rec.models) ? rec.models : [];
      const first = asRecord(models[0]);
      brains.push({ id: asString(rec.id), name: asString(rec.name, asString(rec.id)), provider: 'ACP Agent', model: asString(first.id ?? first.name, 'default'), kind: 'acp', status: rec.ready ? 'ok' : 'degraded' });
    }
    for (const p of raw?.providers ?? []) {
      const rec = asRecord(p);
      const models = Array.isArray(rec.models) ? rec.models : [];
      const first = asRecord(models[0]);
      brains.push({ id: asString(rec.id), name: asString(rec.name, asString(rec.id)), provider: asString(rec.kind, 'API'), model: asString(first.id ?? first.name, 'default'), kind: 'api', status: rec.configured ? 'ok' : 'offline' });
    }
    return brains;
  }
  async putFavoriteModel(fav: FavoriteModel & { favorite: boolean }): Promise<{ favorites: FavoriteModel[] }> {
    return this.request('/api/favorite-models', { method: 'PUT', body: JSON.stringify(fav) });
  }
  async getTurnSettings(): Promise<TurnSettings> {
    return this.request('/api/turn-settings');
  }
  async putTurnSettings(body: TurnSettings): Promise<TurnSettings> {
    return this.request('/api/turn-settings', { method: 'PUT', body: JSON.stringify(body) });
  }

  // --- Bots & Groups & ChatList ---
  async getBots(): Promise<Bot[]> {
    const raw = await this.request<unknown[]>('/api/bots');
    return Array.isArray(raw) ? raw.map(normalizeBot) : [];
  }
  async getBotTemplates(): Promise<BotTemplate[]> {
    return this.request<BotTemplate[]>('/api/bot-templates');
  }
  async createBot(input: BotInput): Promise<Bot> {
    return normalizeBot(await this.request('/api/bots', { method: 'POST', body: JSON.stringify(input) }));
  }
  async updateBot(id: string, patch: BotInput): Promise<Bot> {
    return normalizeBot(await this.request(`/api/bots/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));
  }
  async deleteBot(id: string): Promise<void> {
    await this.request(`/api/bots/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async duplicateBot(id: string, name?: string, memory = true): Promise<Bot> {
    return normalizeBot(await this.request(`/api/bots/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: JSON.stringify({ name, memory }) }));
  }
  async getInstructionHistory(botId: string): Promise<InstructionVersion[]> {
    return this.request(`/api/bots/${encodeURIComponent(botId)}/instructions/history`);
  }
  async restoreInstructions(botId: string, version: number): Promise<Bot> {
    return normalizeBot(await this.request(`/api/bots/${encodeURIComponent(botId)}/instructions/restore`, { method: 'POST', body: JSON.stringify({ version }) }));
  }
  async previewBrainSwitch(botId: string, brain: BrainSpec): Promise<SwitchPreview> {
    return this.request(`/api/bots/${encodeURIComponent(botId)}/brain/preview`, { method: 'POST', body: JSON.stringify({ brain }) });
  }
  async switchBrain(botId: string, brain: BrainSpec): Promise<Bot> {
    return normalizeBot(await this.request(`/api/bots/${encodeURIComponent(botId)}/brain`, { method: 'POST', body: JSON.stringify({ brain }) }));
  }
  async getBotCommands(botId: string): Promise<CommandInfo[]> {
    return this.request(`/api/bots/${encodeURIComponent(botId)}/commands`);
  }
  async getBotInternet(botId: string): Promise<BotInternetInfo> {
    return this.request(`/api/bots/${encodeURIComponent(botId)}/internet`);
  }
  async getGroups(): Promise<Group[]> {
    const raw = await this.request<unknown[]>('/api/groups');
    return Array.isArray(raw) ? raw.map(normalizeGroup) : [];
  }
  async createGroup(input: { name?: string; memberIds: string[]; maxAnswers?: number }): Promise<Group> {
    return normalizeGroup(await this.request('/api/groups', { method: 'POST', body: JSON.stringify(input) }));
  }
  async updateGroup(id: string, patch: { name?: string; memberIds?: string[]; maxAnswers?: number }): Promise<Group> {
    return normalizeGroup(await this.request(`/api/groups/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));
  }
  async deleteGroup(id: string): Promise<void> {
    await this.request(`/api/groups/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getChatList(): Promise<ChatList> {
    return this.request<ChatList>('/api/chat-list');
  }
  async updateChatListChat(id: string, patch: { pinned?: boolean; sectionId?: string | null; hidden?: boolean; muted?: boolean }): Promise<ChatList> {
    return this.request(`/api/chat-list/chats/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async importBotFile(file: File): Promise<{ id: string; name: string; role: string }> {
    return this.request('/api/bot-imports', { method: 'POST', body: file });
  }
  async installBotImport(id: string, body: Record<string, unknown>): Promise<Bot> {
    return normalizeBot(await this.request(`/api/bot-imports/${encodeURIComponent(id)}/install`, { method: 'POST', body: JSON.stringify(body) }));
  }

  // --- Threads, Items, Search ---
  async getThreadItems(threadId: string, limit = 50): Promise<Item[]> {
    const raw = await this.request<{ items?: unknown[] } | unknown[]>(`/api/threads/${encodeURIComponent(threadId)}/items?limit=${limit}`);
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
    return list.map(normalizeItem);
  }
  async uploadFile(file: File): Promise<Attachment> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.request<Attachment>('/api/uploads', { method: 'POST', body: form });
  }
  async sendMessage(
    threadId: string,
    text: string,
    options?: {
      attachments?: { id: string }[];
      deliver?: 'queue' | 'steer' | 'now';
      clientId?: string;
      replyTo?: { itemId: string; quote?: string };
      mentions?: { kind: string; id: string; label: string }[];
    },
  ): Promise<Item> {
    return normalizeItem(
      await this.request(`/api/threads/${encodeURIComponent(threadId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text,
          attachments: options?.attachments ?? [],
          deliver: options?.deliver ?? 'queue',
          clientId: options?.clientId,
          replyTo: options?.replyTo,
          mentions: options?.mentions,
        }),
      }),
    );
  }
  async cancelTurn(threadId: string): Promise<void> {
    await this.request(`/api/threads/${encodeURIComponent(threadId)}/cancel`, { method: 'POST' });
  }
  async markRead(threadId: string, seq: number): Promise<void> {
    await this.request(`/api/threads/${encodeURIComponent(threadId)}/read`, { method: 'POST', body: JSON.stringify({ seq }) });
  }
  async queueOps(threadId: string, op: 'steer' | 'delete' | 'send_now', itemId: string): Promise<void> {
    const tid = encodeURIComponent(threadId);
    const iid = encodeURIComponent(itemId);
    if (op === 'delete') await this.request(`/api/threads/${tid}/queue/${iid}`, { method: 'DELETE' });
    else if (op === 'steer') await this.request(`/api/threads/${tid}/queue/${iid}/steer`, { method: 'POST' });
    else await this.request(`/api/threads/${tid}/queue/${iid}/send-now`, { method: 'POST' });
  }
  async editQueuedMessage(threadId: string, itemId: string, text: string): Promise<Item> {
    return normalizeItem(await this.request(`/api/threads/${encodeURIComponent(threadId)}/queue/${encodeURIComponent(itemId)}`, { method: 'PATCH', body: JSON.stringify({ text }) }));
  }
  async searchMessages(q: string, opts?: { botId?: string; groupId?: string; limit?: number }): Promise<{ hits: SearchHit[]; hasMore: boolean }> {
    const params = new URLSearchParams({ q });
    if (opts?.botId) params.set('botId', opts.botId);
    if (opts?.groupId) params.set('groupId', opts.groupId);
    if (opts?.limit) params.set('limit', String(opts.limit));
    return this.request(`/api/search?${params.toString()}`);
  }
  async reactItem(itemId: string, emoji: string): Promise<Item> {
    return normalizeItem(await this.request(`/api/items/${encodeURIComponent(itemId)}/reactions`, { method: 'POST', body: JSON.stringify({ emoji }) }));
  }
  async unreactItem(itemId: string, emoji: string): Promise<Item> {
    return normalizeItem(await this.request(`/api/items/${encodeURIComponent(itemId)}/reactions?emoji=${encodeURIComponent(emoji)}`, { method: 'DELETE' }));
  }
  async stopItem(itemId: string): Promise<void> {
    await this.request(`/api/items/${encodeURIComponent(itemId)}/stop`, { method: 'POST' });
  }
  async retryErrorItem(itemId: string): Promise<Item> {
    return normalizeItem(await this.request(`/api/items/${encodeURIComponent(itemId)}/retry`, { method: 'POST' }));
  }
  async setItemAutoRecovery(itemId: string, auto: boolean): Promise<Item> {
    return normalizeItem(await this.request(`/api/items/${encodeURIComponent(itemId)}/recovery`, { method: 'POST', body: JSON.stringify({ auto }) }));
  }
  async compactSession(botId: string): Promise<void> {
    await this.request(`/api/bots/${encodeURIComponent(botId)}/session/compact`, { method: 'POST' });
  }
  async freshSession(botId: string): Promise<void> {
    await this.request(`/api/bots/${encodeURIComponent(botId)}/session/fresh`, { method: 'POST', body: JSON.stringify({ queued: false }) });
  }
  async openSideChat(botId: string, text: string): Promise<void> {
    await this.request(`/api/bots/${encodeURIComponent(botId)}/side`, { method: 'POST', body: JSON.stringify({ text }) });
  }
  exportThreadUrl(threadId: string): string {
    return `${this.baseUrl}/api/threads/${encodeURIComponent(threadId)}/export?files=false`;
  }

  // --- Tasks & Notifications ---
  async getTasks(opts?: { botId?: string; limit?: number }): Promise<TaskItem[]> {
    const params = new URLSearchParams();
    if (opts?.botId) params.set('botId', opts.botId);
    if (opts?.limit) params.set('limit', String(opts.limit));
    const q = params.toString();
    return this.request<TaskItem[]>(`/api/tasks${q ? `?${q}` : ''}`);
  }
  async createTask(body: { botId: string; prompt: string; title?: string }): Promise<TaskItem> {
    return this.request('/api/tasks', { method: 'POST', body: JSON.stringify(body) });
  }
  async stopTask(id: string): Promise<TaskItem> {
    return this.request(`/api/tasks/${encodeURIComponent(id)}/stop`, { method: 'POST' });
  }
  async retryTask(id: string): Promise<TaskItem> {
    return this.request(`/api/tasks/${encodeURIComponent(id)}/retry`, { method: 'POST' });
  }
  async stopAllTasks(botId?: string): Promise<{ stopped: number }> {
    return this.request('/api/tasks/stop', { method: 'POST', body: JSON.stringify(botId ? { botId } : {}) });
  }
  async deleteTask(id: string): Promise<void> {
    await this.request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getNotifications(): Promise<NotificationItem[]> {
    return this.request<NotificationItem[]>('/api/notifications');
  }
  async markNotificationsRead(body: { ids?: string[]; all?: boolean }): Promise<void> {
    await this.request('/api/notifications/read', { method: 'POST', body: JSON.stringify(body) });
  }
  async markNotificationsUnread(ids: string[]): Promise<void> {
    await this.request('/api/notifications/unread', { method: 'POST', body: JSON.stringify({ ids }) });
  }
  async snoozeNotification(id: string, until: string | null): Promise<NotificationItem> {
    return this.request(`/api/notifications/${encodeURIComponent(id)}/snooze`, { method: 'POST', body: JSON.stringify({ until }) });
  }
  async deleteNotification(id: string): Promise<void> {
    await this.request(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  // --- Approvals, Rules, Decisions, Safety ---
  async getPendingApprovals(): Promise<ApprovalRequest[]> {
    const raw = await this.request<unknown[]>('/api/approvals?state=pending');
    return Array.isArray(raw) ? raw.map(normalizeApproval) : [];
  }
  async decideApproval(approvalId: string, decision: ApprovalDecision, opts?: { note?: string; scope?: { choice?: string; allBots?: boolean; end?: string } }): Promise<void> {
    await this.request(`/api/approvals/${encodeURIComponent(approvalId)}`, { method: 'POST', body: JSON.stringify({ decision, ...opts }) });
  }
  async submitApprovalSecret(approvalId: string, value: string, allBots = false): Promise<void> {
    await this.request(`/api/approvals/${encodeURIComponent(approvalId)}/secret`, { method: 'POST', body: JSON.stringify({ value, allBots }) });
  }
  async askAgainApproval(approvalId: string): Promise<void> {
    await this.request(`/api/approvals/${encodeURIComponent(approvalId)}/again`, { method: 'POST' });
  }
  async overruleApproval(approvalId: string): Promise<void> {
    await this.request(`/api/approvals/${encodeURIComponent(approvalId)}/overrule`, { method: 'POST' });
  }
  async getSafetySettings(): Promise<SafetySettings> {
    return this.request('/api/safety');
  }
  async patchSafetySettings(patch: Partial<SafetySettings>): Promise<SafetySettings> {
    return this.request('/api/safety', { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async getApprovalSettings(): Promise<ApprovalSettings> {
    return this.request('/api/approval-settings');
  }
  async patchApprovalSettings(waitSeconds: number): Promise<ApprovalSettings> {
    return this.request('/api/approval-settings', { method: 'PATCH', body: JSON.stringify({ waitSeconds }) });
  }
  async getDecisions(limit = 50): Promise<{ decisions: AutoDecision[]; next: string | null }> {
    return this.request(`/api/decisions?limit=${limit}`);
  }
  async getApprovalRules(includeEnded = false): Promise<ApprovalRule[]> {
    return this.request(`/api/approval-rules${includeEnded ? '?ended=1' : ''}`);
  }
  async createApprovalRule(input: Omit<ApprovalRule, 'id' | 'createdAt' | 'hits'> & { end?: string }): Promise<ApprovalRule> {
    return this.request('/api/approval-rules', { method: 'POST', body: JSON.stringify(input) });
  }
  async previewApprovalRule(input: Omit<ApprovalRule, 'id' | 'createdAt' | 'hits'>): Promise<RulePreview> {
    return this.request('/api/approval-rules/preview', { method: 'POST', body: JSON.stringify(input) });
  }
  async deleteApprovalRule(id: string): Promise<void> {
    await this.request(`/api/approval-rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getRuleSuggestions(): Promise<RuleSuggestion[]> {
    return this.request('/api/rule-suggestions');
  }
  async decideRuleSuggestion(id: string, accept: boolean): Promise<void> {
    await this.request(`/api/rule-suggestions/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ accept }) });
  }

  // --- Secrets, Access, Features, Bot Limits ---
  async getSecrets(): Promise<SecretItem[]> {
    return this.request('/api/secrets');
  }
  async createSecret(body: { name: string; label: string; value: string; description?: string; botIds?: string[] | null }): Promise<SecretItem> {
    return this.request('/api/secrets', { method: 'POST', body: JSON.stringify(body) });
  }
  async patchSecret(id: string, body: { label?: string; value?: string; description?: string; botIds?: string[] | null }): Promise<SecretItem> {
    return this.request(`/api/secrets/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
  }
  async deleteSecret(id: string): Promise<void> {
    await this.request(`/api/secrets/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async setAccess(body: { kind: 'connection' | 'secret'; id: string; botId?: string; on: boolean }): Promise<void> {
    await this.request('/api/access', { method: 'PUT', body: JSON.stringify(body) });
  }
  async getFeatures(): Promise<FeatureFlags> {
    return this.request('/api/features');
  }
  async patchFeatures(patch: Record<string, boolean>): Promise<FeatureFlags> {
    return this.request('/api/features', { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async getBotLimits(): Promise<BotLimitsState> {
    return this.request('/api/bot-limits');
  }
  async putBotLimits(limits: BotLimits): Promise<BotLimitsState> {
    return this.request('/api/bot-limits', { method: 'PUT', body: JSON.stringify(limits) });
  }

  // --- Memory ---
  async getMemories(botId?: string): Promise<MemoryItem[]> {
    const path = botId ? `/api/bots/${encodeURIComponent(botId)}/memories` : '/api/memories/recent?days=30&limit=100';
    const raw = await this.request<unknown[]>(path);
    if (!Array.isArray(raw)) return [];
    return raw.map((m) => {
      const r = asRecord(m);
      return {
        id: asString(r.id),
        key: asString(r.kind ?? r.key, 'fact'),
        content: asString(r.content),
        botId: asString(r.botId) || undefined,
        pinned: Boolean(r.pinned),
        source: asString(r.source) || undefined,
        saidBy: asString(r.saidBy) || undefined,
        past: asString(r.past) || undefined,
        updatedAt: asString(r.updatedAt ?? r.createdAt, new Date().toISOString()),
      };
    });
  }
  async createMemory(botId: string, body: { content: string; kind?: string; shared?: boolean }): Promise<MemoryItem> {
    const r = asRecord(await this.request(`/api/bots/${encodeURIComponent(botId)}/memories`, { method: 'POST', body: JSON.stringify(body) }));
    return { id: asString(r.id), key: asString(r.kind, 'fact'), content: asString(r.content), botId: asString(r.botId) || undefined, pinned: Boolean(r.pinned), updatedAt: asString(r.updatedAt, new Date().toISOString()) };
  }
  async patchMemory(id: string, body: { content?: string; pinned?: boolean; kind?: string }): Promise<void> {
    await this.request(`/api/memories/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
  }
  async deleteMemory(id: string): Promise<void> {
    await this.request(`/api/memories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async searchMemories(q: string): Promise<{ memories: MemoryItem[]; hasMore: boolean }> {
    return this.request(`/api/memories/search?q=${encodeURIComponent(q)}`);
  }
  async getMemoryReach(botId: string): Promise<MemoryReach> {
    return this.request(`/api/bots/${encodeURIComponent(botId)}/memory-reach`);
  }
  async forgetWords(botId: string, words: string[], sure = false): Promise<Record<string, unknown>> {
    return this.request(`/api/bots/${encodeURIComponent(botId)}/forget`, { method: 'POST', body: JSON.stringify({ words, sure }) });
  }
  async previewMemoryImport(text: string, botId?: string | null): Promise<{ items: MemoryImportItem[]; prose: boolean; leftOut: number }> {
    return this.request('/api/memory-imports', { method: 'POST', body: JSON.stringify({ text, botId }) });
  }
  async saveMemoryImport(botId: string | null, items: { text: string; kind: string }[]): Promise<MemoryItem[]> {
    return this.request('/api/memory-imports/save', { method: 'POST', body: JSON.stringify({ botId, items }) });
  }

  // --- Routines ---
  async getRoutines(botId?: string): Promise<Routine[]> {
    const raw = await this.request<unknown[]>(`/api/routines${botId ? `?botId=${encodeURIComponent(botId)}` : ''}`);
    return Array.isArray(raw) ? raw.map(normalizeRoutine) : [];
  }
  async getRoutineWeek(start?: string): Promise<RoutineWeek> {
    return this.request(`/api/routines/week${start ? `?start=${encodeURIComponent(start)}` : ''}`);
  }
  async createRoutine(input: Record<string, unknown>): Promise<Routine> {
    return normalizeRoutine(await this.request('/api/routines', { method: 'POST', body: JSON.stringify(input) }));
  }
  async patchRoutine(id: string, patch: Record<string, unknown>): Promise<Routine> {
    return normalizeRoutine(await this.request(`/api/routines/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));
  }
  async deleteRoutine(id: string): Promise<void> {
    await this.request(`/api/routines/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async runRoutine(id: string): Promise<RoutineRun> {
    return this.request(`/api/routines/${encodeURIComponent(id)}/run`, { method: 'POST' });
  }
  async getRoutineRuns(id: string): Promise<RoutineRun[]> {
    return this.request(`/api/routines/${encodeURIComponent(id)}/runs`);
  }
  async stopRoutineRun(routineId: string, runId: string): Promise<void> {
    await this.request(`/api/routines/${encodeURIComponent(routineId)}/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' });
  }
  async getRoutineReports(id: string): Promise<RoutineReport[]> {
    return this.request(`/api/routines/${encodeURIComponent(id)}/reports`);
  }
  async deleteRoutineReports(id: string): Promise<void> {
    await this.request(`/api/routines/${encodeURIComponent(id)}/reports`, { method: 'DELETE' });
  }
  async getWebhookKey(routineId: string, triggerId: string): Promise<{ key: string; signingSecret: string | null }> {
    return this.request(`/api/routines/${encodeURIComponent(routineId)}/triggers/${encodeURIComponent(triggerId)}/key`);
  }
  async rotateWebhookKey(routineId: string, triggerId: string): Promise<{ key: string }> {
    return this.request(`/api/routines/${encodeURIComponent(routineId)}/triggers/${encodeURIComponent(triggerId)}/key`, { method: 'POST' });
  }

  // --- Skills ---
  async getSkills(): Promise<Skill[]> {
    const raw = await this.request<unknown[]>('/api/skills');
    return Array.isArray(raw)
      ? raw.map((s) => {
          const r = asRecord(s);
          return { id: asString(r.name ?? r.id), name: asString(r.name), description: asString(r.description), path: asString(r.path) || undefined, source: asString(r.source) || undefined, enabled: true, origin: r.origin as Skill['origin'] };
        })
      : [];
  }
  async getSkill(name: string): Promise<SkillDetail> {
    const r = asRecord(await this.request(`/api/skills/${encodeURIComponent(name)}`));
    return { id: asString(r.name), name: asString(r.name), description: asString(r.description), content: asString(r.content), files: Array.isArray(r.files) ? (r.files as SkillDetail['files']) : [], enabled: true, origin: r.origin as Skill['origin'] };
  }
  async createSkill(body: { content?: string; url?: string }): Promise<Skill> {
    const r = asRecord(await this.request('/api/skills', { method: 'POST', body: JSON.stringify(body) }));
    return { id: asString(r.name), name: asString(r.name), description: asString(r.description), enabled: true };
  }
  async updateSkill(name: string, content: string): Promise<Skill> {
    const r = asRecord(await this.request(`/api/skills/${encodeURIComponent(name)}`, { method: 'PUT', body: JSON.stringify({ content }) }));
    return { id: asString(r.name), name: asString(r.name), description: asString(r.description), enabled: true };
  }
  async deleteSkill(name: string): Promise<void> {
    await this.request(`/api/skills/${encodeURIComponent(name)}`, { method: 'DELETE' });
  }
  async importSkillUrl(url: string): Promise<SkillImport> {
    return this.request('/api/skill-imports', { method: 'POST', body: JSON.stringify({ url }) });
  }
  async installSkillImport(id: string, skills: string[], replace: string[] = []): Promise<Skill[]> {
    return this.request(`/api/skill-imports/${encodeURIComponent(id)}/install`, { method: 'POST', body: JSON.stringify({ skills, replace }) });
  }
  async checkSkillUpdate(name: string): Promise<SkillImport> {
    return this.request(`/api/skills/${encodeURIComponent(name)}/check-update`, { method: 'POST' });
  }

  // --- Files ---
  async getBotFiles(botId: string): Promise<FileEntry[]> {
    return this.listFiles(`bot:${botId}`, '/');
  }
  async listFiles(root: string, path = '/'): Promise<FileEntry[]> {
    const raw = await this.request<{ entries?: unknown[] } | unknown[]>(
      `/api/files?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`,
    );
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : [];
    return list.map((e) => {
      const r = asRecord(e);
      return {
        name: asString(r.name),
        path: asString(r.path),
        isDir: Boolean(r.isDir ?? r.dir),
        size: typeof r.size === 'number' ? r.size : undefined,
        mimeType: asString(r.mimeType) || undefined,
        updatedLabel: asString(r.modifiedAt ?? r.updatedAt) || undefined,
      };
    });
  }
  async getFileText(root: string, path: string): Promise<string> {
    return this.request<string>(`/api/files/content?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`);
  }
  async putFileContent(root: string, path: string, content: Blob | string): Promise<void> {
    const body = typeof content === 'string' ? new Blob([content], { type: 'text/plain;charset=utf-8' }) : content;
    await this.request(`/api/files/content?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`, {
      method: 'PUT',
      headers: { 'Content-Type': body.type || 'application/octet-stream' },
      body,
    });
  }
  async deleteFile(root: string, path: string): Promise<void> {
    await this.request(`/api/files?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`, { method: 'DELETE' });
  }
  async createFolder(root: string, path: string): Promise<FileEntry> {
    return this.request(`/api/files/folder?root=${encodeURIComponent(root)}`, { method: 'POST', body: JSON.stringify({ path }) });
  }
  async moveFiles(root: string, moves: { from: string; to: string }[], onTaken?: 'replace' | 'keep'): Promise<void> {
    await this.request(`/api/files/move?root=${encodeURIComponent(root)}`, { method: 'POST', body: JSON.stringify({ moves, onTaken }) });
  }
  async searchFiles(root: string, q: string, contents = false): Promise<{ hits: FileHit[]; truncated: boolean }> {
    const params = new URLSearchParams({ root, q });
    if (contents) params.set('contents', 'true');
    return this.request(`/api/files/search?${params.toString()}`);
  }
  fileDownloadUrl(root: string, path: string): string {
    return `${this.baseUrl}/api/files/content?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`;
  }

  // --- Pages & Page Data ---
  async getPages(botId?: string): Promise<Page[]> {
    const raw = await this.request<unknown[]>(`/api/pages${botId ? `?botId=${encodeURIComponent(botId)}` : ''}`);
    if (!Array.isArray(raw)) return [];
    return raw.map((p) => {
      const r = asRecord(p);
      return { id: asString(r.id), botId: asString(r.botId) || undefined, name: asString(r.name) || undefined, title: asString(r.title ?? r.name), kind: r.format === 'html' || r.kind === 'html' ? 'html' : 'markdown', version: typeof r.version === 'number' ? r.version : undefined, content: asString(r.content ?? r.excerpt), updatedAt: asString(r.updatedAt, new Date().toISOString()) };
    });
  }
  async getPage(id: string): Promise<Page> {
    const r = asRecord(await this.request(`/api/pages/${encodeURIComponent(id)}`));
    return { id: asString(r.id), botId: asString(r.botId) || undefined, name: asString(r.name) || undefined, title: asString(r.title ?? r.name), kind: r.format === 'html' ? 'html' : 'markdown', version: typeof r.version === 'number' ? r.version : undefined, content: asString(r.content), updatedAt: asString(r.updatedAt, new Date().toISOString()) };
  }
  async deletePage(id: string): Promise<void> {
    await this.request(`/api/pages/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getPageVersions(id: string): Promise<PageVersion[]> {
    return this.request(`/api/pages/${encodeURIComponent(id)}/versions`);
  }
  async restorePageVersion(id: string, version: number): Promise<Page> {
    return this.request(`/api/pages/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({ version }) });
  }
  async getPageData(id: string): Promise<PageDataOverview> {
    return this.request(`/api/pages/${encodeURIComponent(id)}/data`);
  }
  async getCollectionRows(pageId: string, name: string): Promise<{ collection: CollectionMeta; rows: CollectionRow[] }> {
    return this.request(`/api/pages/${encodeURIComponent(pageId)}/data/${encodeURIComponent(name)}`);
  }
  async addCollectionRows(pageId: string, name: string, rows: { cells: Record<string, unknown> }[]): Promise<void> {
    await this.request(`/api/pages/${encodeURIComponent(pageId)}/data/${encodeURIComponent(name)}/rows`, { method: 'POST', body: JSON.stringify({ rows }) });
  }
  async patchCollectionRows(pageId: string, name: string, rows: { id: string; cells: Record<string, unknown> }[]): Promise<void> {
    await this.request(`/api/pages/${encodeURIComponent(pageId)}/data/${encodeURIComponent(name)}/rows`, { method: 'PATCH', body: JSON.stringify({ rows }) });
  }
  async deleteCollectionRows(pageId: string, name: string, ids: string[]): Promise<void> {
    await this.request(`/api/pages/${encodeURIComponent(pageId)}/data/${encodeURIComponent(name)}/rows/delete`, { method: 'POST', body: JSON.stringify({ ids }) });
  }
  async undoCollectionChange(pageId: string, name: string): Promise<void> {
    await this.request(`/api/pages/${encodeURIComponent(pageId)}/data/${encodeURIComponent(name)}/undo`, { method: 'POST', body: JSON.stringify({}) });
  }
  async runPageAction(pageId: string, key: string, confirm = true): Promise<void> {
    await this.request(`/api/pages/${encodeURIComponent(pageId)}/actions/${encodeURIComponent(key)}/run`, { method: 'POST', body: JSON.stringify({ confirm }) });
  }

  // --- Connections (MCP), Channels, Mail, Calendars ---
  async getConnections(): Promise<Connection[]> {
    return this.request('/api/connections');
  }
  async getConnectionCatalog(): Promise<ConnectionTemplate[]> {
    return this.request('/api/connection-catalog');
  }
  async createConnection(input: Record<string, unknown>): Promise<Connection> {
    return this.request('/api/connections', { method: 'POST', body: JSON.stringify(input) });
  }
  async patchConnection(id: string, patch: Record<string, unknown>): Promise<Connection> {
    return this.request(`/api/connections/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async deleteConnection(id: string): Promise<void> {
    await this.request(`/api/connections/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async testConnection(id: string): Promise<Connection> {
    return this.request(`/api/connections/${encodeURIComponent(id)}/test`, { method: 'POST' });
  }
  async startConnectionOAuth(id: string, redirect?: string): Promise<{ url: string; state: string; callback: string }> {
    return this.request(`/api/connections/${encodeURIComponent(id)}/oauth/start`, { method: 'POST', body: JSON.stringify({ redirect }) });
  }
  async getChannels(): Promise<Channel[]> {
    return this.request('/api/channels');
  }
  async createChannel(input: Record<string, unknown>): Promise<Channel> {
    return this.request('/api/channels', { method: 'POST', body: JSON.stringify(input) });
  }
  async deleteChannel(id: string): Promise<void> {
    await this.request(`/api/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async testChannel(id: string): Promise<{ ok: boolean; message: string }> {
    return this.request(`/api/channels/${encodeURIComponent(id)}/test`, { method: 'POST' });
  }
  async getSlackManifest(botId: string): Promise<{ manifest: string; createUrl: string }> {
    return this.request(`/api/channels/slack-manifest?botId=${encodeURIComponent(botId)}`);
  }
  async getMailOverview(): Promise<MailOverview> {
    return this.request('/api/mail');
  }
  async lookupMail(address: string): Promise<Record<string, unknown>> {
    return this.request('/api/mail/lookup', { method: 'POST', body: JSON.stringify({ address }) });
  }
  async createMailAccount(input: Record<string, unknown>): Promise<MailAccount> {
    return this.request('/api/mail/accounts', { method: 'POST', body: JSON.stringify(input) });
  }
  async deleteMailAccount(id: string): Promise<void> {
    await this.request(`/api/mail/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async checkMailAccount(id: string): Promise<MailAccount> {
    return this.request(`/api/mail/accounts/${encodeURIComponent(id)}/check`, { method: 'POST' });
  }
  async getCalendarsOverview(): Promise<CalendarOverview> {
    return this.request('/api/calendars');
  }
  async createCalendarAccount(input: Record<string, unknown>): Promise<CalendarAccount> {
    return this.request('/api/calendars/accounts', { method: 'POST', body: JSON.stringify(input) });
  }
  async deleteCalendarAccount(id: string): Promise<void> {
    await this.request(`/api/calendars/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  // --- Chief of Staff ---
  async getChief(botId: string): Promise<ChiefState> {
    return this.request(`/api/chief/${encodeURIComponent(botId)}`);
  }
  async putChief(botId: string, patch: Partial<ChiefState>): Promise<ChiefState> {
    return this.request(`/api/chief/${encodeURIComponent(botId)}`, { method: 'PUT', body: JSON.stringify(patch) });
  }
  async getChiefWork(botId: string): Promise<{ open: WorkItem[]; closed: WorkItem[] }> {
    return this.request(`/api/chief/${encodeURIComponent(botId)}/work`);
  }
  async addChiefWork(botId: string, body: { what: string; who?: string; owner?: string; due?: string }): Promise<WorkItem> {
    return this.request(`/api/chief/${encodeURIComponent(botId)}/work`, { method: 'POST', body: JSON.stringify(body) });
  }
  async getChiefTold(botId: string): Promise<{ told: ToldItem[] }> {
    return this.request(`/api/chief/${encodeURIComponent(botId)}/told`);
  }

  // --- Meetings ---
  async getMeetings(): Promise<Meeting[]> {
    const raw = await this.request<{ meetings?: unknown[] } | unknown[]>('/api/meetings');
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.meetings) ? raw.meetings : [];
    return list.map(normalizeMeeting);
  }
  async getMeeting(id: string): Promise<Meeting> {
    return normalizeMeeting(await this.request(`/api/meetings/${encodeURIComponent(id)}`));
  }
  async joinMeeting(url: string, title?: string, botId?: string): Promise<Meeting> {
    return normalizeMeeting(await this.request('/api/meetings', { method: 'POST', body: JSON.stringify({ url, title, botId }) }));
  }
  async leaveMeeting(id: string): Promise<Meeting> {
    return normalizeMeeting(await this.request(`/api/meetings/${encodeURIComponent(id)}/leave`, { method: 'POST' }));
  }
  async deleteMeeting(id: string): Promise<void> {
    await this.request(`/api/meetings/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async retryMeeting(id: string): Promise<Meeting> {
    return normalizeMeeting(await this.request(`/api/meetings/${encodeURIComponent(id)}/retry`, { method: 'POST' }));
  }
  async transcribeMeeting(id: string): Promise<void> {
    await this.request(`/api/meetings/${encodeURIComponent(id)}/transcribe`, { method: 'POST' });
  }
  async regenerateMeetingNotes(id: string, instructions?: string): Promise<void> {
    await this.request(`/api/meetings/${encodeURIComponent(id)}/notes`, { method: 'POST', body: JSON.stringify({ instructions }) });
  }
  async getMeetingTranscript(id: string): Promise<{ segments: { id: string; speakerId: string; startMs: number; text: string }[] }> {
    return this.request(`/api/meetings/${encodeURIComponent(id)}/transcript`);
  }
  async patchMeetingAction(meetingId: string, actionId: string, patch: { done?: boolean; text?: string }): Promise<void> {
    await this.request(`/api/meetings/${encodeURIComponent(meetingId)}/actions/${encodeURIComponent(actionId)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async addMeetingAction(meetingId: string, text: string): Promise<void> {
    await this.request(`/api/meetings/${encodeURIComponent(meetingId)}/actions`, { method: 'POST', body: JSON.stringify({ text }) });
  }
  async giveMeetingAction(meetingId: string, actionId: string, botId?: string): Promise<void> {
    await this.request(`/api/meetings/${encodeURIComponent(meetingId)}/actions/${encodeURIComponent(actionId)}/give`, { method: 'POST', body: JSON.stringify({ botId }) });
  }
  async getUpcomingMeetings(): Promise<{ events: UpcomingMeeting[] }> {
    return this.request('/api/meetings/upcoming');
  }
  async planUpcomingMeeting(eventId: string, plan: 'send' | 'skip' | ''): Promise<void> {
    await this.request(`/api/meetings/upcoming/${encodeURIComponent(eventId)}`, { method: 'PUT', body: JSON.stringify({ plan }) });
  }
  async getMeetingSetup(): Promise<MeetingSetup> {
    return this.request('/api/meetings/setup');
  }
  async installMeetingJoiner(): Promise<MeetingSetup> {
    return this.request('/api/meetings/joiner/install', { method: 'POST' });
  }
  async connectMeetingJoiner(url: string, apiKey: string): Promise<MeetingSetup> {
    return this.request('/api/meetings/joiner/connect', { method: 'POST', body: JSON.stringify({ url, apiKey }) });
  }
  async addCalendarFeed(url: string, name?: string): Promise<MeetingSetup> {
    return this.request('/api/meetings/feeds', { method: 'POST', body: JSON.stringify({ url, name }) });
  }
  async createMeetingRecording(title: string): Promise<{ id: string }> {
    return this.request('/api/meetings/recordings', { method: 'POST', body: JSON.stringify({ source: 'room', title, clientId: `web-${Date.now()}-${Math.random().toString(16).slice(2)}` }) });
  }
  async uploadMeetingAudioChunk(meetingId: string, part: 'mix' | 'me' | 'others', blob: Blob, offset: number, total: number): Promise<{ received: number }> {
    return this.request(`/api/meetings/${encodeURIComponent(meetingId)}/audio/${part}?offset=${offset}&total=${total}`, { method: 'PUT', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
  }
  async finishMeetingRecording(meetingId: string, durationMs: number, totalBytes: number): Promise<Meeting> {
    return normalizeMeeting(await this.request(`/api/meetings/${encodeURIComponent(meetingId)}/finish`, { method: 'POST', body: JSON.stringify({ durationMs, parts: { mix: totalBytes }, endedAt: new Date().toISOString() }) }));
  }

  // --- Voice ---
  async getVoiceOverview(): Promise<VoiceOverview> {
    return this.request('/api/voice');
  }
  async patchVoiceSettings(patch: Partial<VoiceSettings>): Promise<VoiceSettings> {
    return this.request('/api/voice/settings', { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async getVoiceVoices(provider?: string): Promise<{ id: string; name: string; category?: string }[]> {
    return this.request(`/api/voice/voices${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`);
  }
  async testVoice(): Promise<Record<string, unknown>> {
    return this.request('/api/voice/test', { method: 'POST', body: JSON.stringify({}) });
  }
  async getVoiceTerms(): Promise<VoiceTerm[]> {
    return this.request('/api/voice/terms');
  }
  async createVoiceTerm(body: { term: string; say?: string; heard?: string[] }): Promise<VoiceTerm> {
    return this.request('/api/voice/terms', { method: 'POST', body: JSON.stringify(body) });
  }
  async deleteVoiceTerm(id: string): Promise<void> {
    await this.request(`/api/voice/terms/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async startVoice(threadId: string): Promise<VoiceSession> {
    const raw = await this.request<Record<string, unknown>>(`/api/threads/${encodeURIComponent(threadId)}/voice`, { method: 'POST', body: JSON.stringify({}) });
    return { sessionId: asString(raw.sessionId) || undefined, url: asString(raw.url), token: asString(raw.token), roomName: asString(raw.room ?? raw.roomName) };
  }
  async transcribeAudio(blob: Blob, fileName = 'dictation.webm'): Promise<{ text: string }> {
    return this.request(`/api/voice/transcribe?name=${encodeURIComponent(fileName)}`, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
  }
  async getSpeech(text: string, voiceId?: string): Promise<Blob> {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (this.token) headers.set('Authorization', `Bearer ${this.token}`);
    const res = await fetch(`${this.baseUrl}/api/voice/speech`, { method: 'POST', headers, body: JSON.stringify({ text, voiceId }) });
    if (!res.ok) throw new ApiError(res.status, `Speech synthesis failed (${res.status})`);
    return res.blob();
  }

  // --- Usage & Spending ---
  async getUsage(range: 'today' | '7d' | '30d' | 'month' = '7d'): Promise<UsageReport> {
    const raw = await this.request<Record<string, unknown>>(`/api/usage?range=${range}`);
    if (typeof raw.totalCostUsd === 'number') return raw as unknown as UsageReport;
    const totals = asRecord(raw.totals);
    const mapGroup = (arr: unknown) =>
      Array.isArray(arr)
        ? arr.map((m) => {
            const r = asRecord(m);
            return { model: asString(r.name ?? r.id, 'default'), inputTokens: asNumber(r.inputTokens, 0), outputTokens: asNumber(r.outputTokens, 0), costUsd: asNumber(r.costUsd, 0), turns: asNumber(r.turns, 0) };
          })
        : [];
    return {
      range: asString(raw.range, range),
      period: asString(raw.range, range),
      totalInputTokens: asNumber(totals.inputTokens, 0),
      totalOutputTokens: asNumber(totals.outputTokens, 0),
      totalCostUsd: asNumber(totals.costUsd, 0),
      byModel: mapGroup(raw.byModel),
      byBot: mapGroup(raw.byBot),
      byProvider: mapGroup(raw.byProvider),
      byRoutine: mapGroup(raw.byRoutine),
      days: Array.isArray(raw.days) ? (raw.days as UsageReport['days']) : undefined,
    };
  }
  async getUsageLimits(refresh = false): Promise<{ providers: ProviderLimits[] }> {
    return this.request(`/api/usage/limits${refresh ? '?refresh=1' : ''}`);
  }
  async getSpending(): Promise<SpendingState> {
    return this.request('/api/usage/spending');
  }
  async patchSpending(body: { botId?: string; limitUsd?: number | null; useFallback?: boolean }): Promise<SpendingState> {
    return this.request('/api/usage/spending', { method: 'PATCH', body: JSON.stringify(body) });
  }

  // --- Backups, Storage, Trash, Doctor, Diagnostics, Updates, ntfy ---
  async getBackups(): Promise<BackupOverview> {
    return this.request('/api/backups');
  }
  async startBackup(): Promise<BackupOverview> {
    return this.request('/api/backups', { method: 'POST' });
  }
  async patchBackupSettings(patch: Record<string, unknown>): Promise<BackupOverview> {
    return this.request('/api/backups/settings', { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async cancelBackup(): Promise<void> {
    await this.request('/api/backups/cancel', { method: 'POST' });
  }
  async deleteBackup(id: string): Promise<BackupOverview> {
    return this.request(`/api/backups/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async restoreBackup(id: string): Promise<BackupOverview> {
    return this.request(`/api/backups/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
  }
  async patchOffsite(patch: Record<string, unknown>): Promise<BackupOverview> {
    return this.request('/api/backups/offsite', { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async testOffsite(): Promise<BackupOverview> {
    return this.request('/api/backups/offsite/test', { method: 'POST' });
  }
  async copyOffsiteNow(): Promise<BackupOverview> {
    return this.request('/api/backups/offsite/copy', { method: 'POST' });
  }
  async getStorage(): Promise<ServerStorage> {
    return this.request('/api/storage');
  }
  async getDeleted(): Promise<DeletedItem[]> {
    return this.request('/api/deleted');
  }
  async restoreDeleted(kind: string, id: string): Promise<void> {
    await this.request(`/api/deleted/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/restore`, { method: 'POST' });
  }
  async purgeDeleted(kind: string, id: string): Promise<void> {
    await this.request(`/api/deleted/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getDoctor(): Promise<ServerCheck[]> {
    const raw = await this.request<{ checks?: unknown[] } | unknown[]>('/api/doctor');
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.checks) ? raw.checks : [];
    return list.map((c) => {
      const r = asRecord(c);
      const st = asString(r.state ?? r.status, 'ok');
      return { id: asString(r.id) || undefined, name: asString(r.name), status: st === 'fail' ? 'fail' : st === 'warn' ? 'warn' : 'pass', detail: asString(r.message ?? r.detail), hint: asString(r.hint) || undefined, canFix: Boolean(r.canFix), command: asString(r.command) || undefined };
    });
  }
  async fixDoctorCheck(id: string): Promise<ServerCheck[]> {
    const raw = await this.request<{ checks?: unknown[] }>(`/api/doctor/${encodeURIComponent(id)}/fix`, { method: 'POST' });
    const list = Array.isArray(raw?.checks) ? raw.checks : [];
    return list.map((c) => {
      const r = asRecord(c);
      const st = asString(r.state ?? r.status, 'ok');
      return { id: asString(r.id) || undefined, name: asString(r.name), status: st === 'fail' ? 'fail' : st === 'warn' ? 'warn' : 'pass', detail: asString(r.message ?? r.detail), canFix: Boolean(r.canFix) };
    });
  }
  async getServerUpdate(): Promise<ServerUpdate> {
    return this.request('/api/update');
  }
  async checkServerUpdate(): Promise<ServerUpdate> {
    return this.request('/api/update/check', { method: 'POST' });
  }
  async triggerServerUpdate(): Promise<ServerUpdate> {
    return this.request('/api/update', { method: 'POST', body: JSON.stringify({}) });
  }
  async putAutoUpdate(auto: boolean): Promise<ServerUpdate> {
    return this.request('/api/update', { method: 'PUT', body: JSON.stringify({ auto }) });
  }
  async getDiagnostics(): Promise<{ text: string }> {
    return this.request('/api/diagnostics');
  }
  async getLogSettings(): Promise<{ detailed: boolean }> {
    return this.request('/api/log');
  }
  async patchLogSettings(detailed: boolean): Promise<{ detailed: boolean }> {
    return this.request('/api/log', { method: 'PATCH', body: JSON.stringify({ detailed }) });
  }
  async getNtfy(): Promise<NtfySettings> {
    return this.request('/api/ntfy');
  }
  async patchNtfy(patch: Record<string, unknown>): Promise<NtfySettings> {
    return this.request('/api/ntfy', { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async testNtfy(): Promise<NtfySettings> {
    return this.request('/api/ntfy/test', { method: 'POST' });
  }

  // --- Linux Companion (`/agent/*`) ---
  async getAgentStatus(): Promise<AgentStatus> {
    return normalizeAgentStatus(await this.request('/agent/status'));
  }
  async setAgentSafety(update: { enabled?: boolean; allowedActions?: string[] }): Promise<AgentStatus> {
    await this.request('/agent/safety', { method: 'PATCH', body: JSON.stringify(update) });
    return this.getAgentStatus();
  }
  async stopAgent(): Promise<AgentStatus> {
    await this.request('/agent/stop', { method: 'POST' });
    return this.getAgentStatus();
  }
  async resumeAgent(): Promise<AgentStatus> {
    await this.request('/agent/resume', { method: 'POST' });
    return this.getAgentStatus();
  }
  async getAudioDevices(): Promise<AudioDevice[]> {
    return normalizeAudioDevices(await this.request('/agent/audio/devices'));
  }
}
