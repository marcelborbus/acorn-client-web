import type { TangramShape } from '../core/tangramShapes.ts';

export type ThemeName = 'acorn' | 'quiet' | 'glass';
export type ColorMode = 'light' | 'dark';

export interface ServerInfo {
  name: string;
  version: string;
  setupComplete?: boolean;
  hostname?: string;
  os?: string;
  arch?: string;
  dataDir?: string;
  uptimeSeconds?: number;
  can?: string[];
  bootId?: string;
  restoreId?: string;
  livekitUrl?: string;
}

export interface Device {
  id: string;
  name: string;
  platform: 'macos' | 'ios' | 'cli';
  token?: string;
  createdAt?: string;
  lastSeenAt?: string;
  online?: boolean;
  rights?: 'all' | 'approve' | 'chat';
}

export interface PairingResponse {
  device: Device;
  token: string;
  server?: ServerInfo;
}

export type BotState =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'speaking'
  | 'waiting'
  | 'waiting_approval'
  | 'offline'
  | 'error';

export interface BrainSpec {
  kind: 'acp' | 'api';
  agentId?: string;
  provider?: string;
  model?: string;
  options?: Record<string, string>;
}

export interface BotPermissions {
  manageBots: boolean;
  useComputer: boolean;
  shell: boolean;
  network: boolean;
  messageBots: boolean;
  internet?: '' | 'all' | 'sites' | 'off';
  sites?: string[];
}

export interface BotLimits {
  memory?: number;
  processes?: number;
  cpu?: number;
  disk?: number;
  diskStop?: boolean;
}

export interface BotLimitsState {
  kind: string;
  can: string[];
  machine: { memory: number; processors: number; disk: number };
  defaults: BotLimits;
  all: BotLimits;
  usage: Record<string, { memory: number; processes: number; disk: number }>;
}

export interface Bot {
  id: string;
  name: string;
  handle?: string;
  description?: string;
  shape: TangramShape | string;
  colors: string[];
  seed?: number;
  state?: BotState;
  brain?: BrainSpec;
  brainId?: string;
  brainLabel?: string;
  brainProvider?: string;
  systemPrompt?: string;
  permissions?: BotPermissions;
  approvalPreset?: 'autonomous' | 'balanced' | 'careful';
  connectionIds?: string[];
  secretIds?: string[] | null;
  limits?: BotLimits;
  voiceId?: string;
  threadId?: string;
  unreadCount?: number;
  lastItemPreview?: string | null;
  lastActivityAt?: string;
}

export interface BotTemplate {
  id: string;
  name: string;
  role: string;
  instructions: string;
  avatar: { emoji?: string | null; colors: string[]; seed: number; shape?: string };
  permissions?: BotPermissions;
}

export interface BotInput {
  name?: string;
  role?: string;
  instructions?: string;
  avatar?: { emoji?: string | null; colors: string[]; seed: number; shape?: string };
  brain?: BrainSpec;
  permissions?: BotPermissions;
  approvalPreset?: 'autonomous' | 'balanced' | 'careful';
  connectionIds?: string[];
  secretIds?: string[] | null;
  limits?: BotLimits;
}

export interface InstructionVersion {
  version: number;
  text: string;
  author: { kind: string; id?: string; name?: string };
  restoredFrom?: number;
  createdAt: string;
}

export interface SwitchPreview {
  losesContext: boolean;
  messages: number;
  carried: number;
  contextTokens?: number;
  liveSummary: boolean;
}

export interface BotInternetInfo {
  commands: boolean;
  why?: string;
  brain: string[];
  brainKnown: boolean;
}

export interface CommandInfo {
  name: string;
  description: string;
  hint: string | null;
}

export interface Group {
  id: string;
  name: string;
  memberBotIds: string[];
  maxAnswers?: number;
  description?: string;
  threadId?: string;
  unreadCount?: number;
  lastItemPreview?: string | null;
  lastActivityAt?: string;
}

export interface ChatListSection {
  id: string;
  name: string;
  folded: boolean;
}

export interface ChatList {
  pins: string[];
  sections: ChatListSection[];
  chats: Record<string, { sectionId?: string; hidden?: boolean; muted?: boolean }>;
}

export interface ChatSummary {
  id: string;
  kind: 'bot' | 'group';
  targetId: string;
  title: string;
  preview?: string;
  updatedAt: string;
  unreadCount?: number;
  queuedCount?: number;
  activeState?: BotState;
  awaitingApproval?: boolean;
  pinned?: boolean;
  muted?: boolean;
  sectionId?: string;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url?: string;
}

export interface ToolCallItem {
  id: string;
  name: string;
  kind?: string;
  args: string;
  result?: string;
  status: 'pending' | 'in_progress' | 'running' | 'completed' | 'failed';
  durationMs?: number;
  canStop?: boolean;
}

export type ApprovalDecision = 'allow_once' | 'allow_always' | 'deny' | 'deny_always';

export interface ApprovalRuleChoice {
  id: string;
  title: string;
  detail?: string;
  wide?: boolean;
  allBots?: boolean;
}

export interface ApprovalRequest {
  id: string;
  botId?: string;
  threadId?: string;
  itemId?: string;
  kind: 'action' | 'secret' | 'question' | 'site';
  title: string;
  description: string;
  risk?: 'low' | 'medium' | 'high';
  details?: string;
  command?: string;
  timeLeftLabel?: string;
  secretLabel?: string;
  secretPlaceholder?: string;
  secretName?: string;
  ruleChoices?: ApprovalRuleChoice[];
  endChoices?: { id: string; title: string }[];
  options?: { id: string; name: string; kind?: string }[];
  review?: { decision: string; reason: string; model?: string };
  status: 'pending' | 'approved' | 'allowed' | 'denied' | 'expired' | 'cancelled' | 'submitted';
  createdAt: string;
}

export interface ReactionItem {
  emoji: string;
  author: { type: string; id?: string | null; name?: string | null };
  createdAt: string;
}

export interface TurnSummaryMeta {
  durationLabel?: string;
  toolCount?: number;
  modelLabel?: string;
  tokensLabel?: string;
}

export interface Item {
  id: string;
  clientId?: string;
  threadId: string;
  seq?: number;
  kind?: string;
  role: 'user' | 'assistant' | 'system';
  botId?: string;
  text: string;
  thinking?: string;
  toolCalls?: ToolCallItem[];
  approval?: ApprovalRequest;
  attachments?: Attachment[];
  reactions?: ReactionItem[];
  replyTo?: { itemId: string; seq?: number; excerpt?: string };
  turnSummary?: TurnSummaryMeta;
  dividerLabel?: string;
  errorRecovery?: { cause?: string; canRetry?: boolean; resumeAt?: string; state?: string };
  routineSuggestion?: Record<string, unknown>;
  signInPrompt?: Record<string, unknown>;
  createdAt: string;
  status: 'streaming' | 'completed' | 'queued' | 'error' | 'cancelled';
}

export interface QueuedMessage {
  id: string;
  text: string;
  createdAt: string;
}

export interface ModelOption {
  id: string;
  name: string;
  values: string[];
  default: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  description?: string | null;
  contextWindow?: number | null;
  options?: ModelOption[];
}

export interface AgentInfo {
  id: string;
  name: string;
  description: string;
  icon?: string | null;
  version: string;
  installed: boolean;
  installing: boolean;
  auth: 'ok' | 'required' | 'unknown';
  authMethods?: { id: string; name: string; description?: string }[];
  ready: boolean;
  featured?: boolean;
  models: ModelInfo[];
  lastError?: string | null;
  installedVersion?: string;
  updateAvailable?: boolean;
  updating?: boolean;
  updateError?: string | null;
}

export interface ProviderInfo {
  id: string;
  name: string;
  kind: 'anthropic' | 'openai' | 'openrouter' | 'google' | 'openai_compatible' | 'elevenlabs' | 'voice_server';
  purpose: 'brain' | 'voice';
  configured: boolean;
  baseUrl?: string | null;
  keyHint?: string | null;
  models: ModelInfo[];
  lastError?: string | null;
}

export interface FavoriteModel {
  kind: 'acp' | 'api';
  agentId?: string;
  provider?: string;
  model: string;
}

export interface LoginFlow {
  id: string;
  agentId: string;
  state: 'starting' | 'waiting_user' | 'verifying' | 'succeeded' | 'failed' | 'cancelled';
  url?: string | null;
  userCode?: string | null;
  needsInput: boolean;
  inputPrompt?: string | null;
  output: string;
  message?: string | null;
  startedAt: string;
}

export interface TurnSettings {
  fallback: BrainSpec | null;
  autoResume: boolean;
}

export interface Brain {
  id: string;
  name: string;
  provider: string;
  model: string;
  kind?: 'acp' | 'api';
  isDefault?: boolean;
  status?: 'ok' | 'degraded' | 'offline';
}

export interface MemoryItem {
  id: string;
  key: string;
  content: string;
  botId?: string;
  pinned?: boolean;
  source?: string;
  saidBy?: string;
  past?: string;
  updatedAt: string;
}

export interface MemoryReach {
  budget: number;
  used: number;
  always: string[];
  leftOut: (MemoryItem & { size?: number })[];
  searchOnly: number;
}

export interface MemoryImportItem {
  text: string;
  kind: 'core' | 'fact';
  known?: string;
  secret?: boolean;
}

export interface RoutineTrigger {
  id?: string;
  type: 'schedule' | 'webhook' | 'watch' | 'event';
  paused?: boolean;
  humanText?: string;
  schedule?: { type: 'cron' | 'interval' | 'once'; cron?: string; timezone?: string; everySeconds?: number; at?: string };
  webhook?: { url?: string; keyHint?: string; signed?: boolean };
  watch?: { source: { kind: 'url' | 'command' | 'file' | 'mcp'; url?: string; command?: string; path?: string; selector?: string; contains?: string }; everySeconds?: number; postNoChanges?: boolean };
  event?: { source: string; accountId?: string; events: string[]; repos?: string[]; folder?: string };
}

export interface RoutineRun {
  id: string;
  routineId: string;
  startedAt: string;
  finishedAt?: string;
  status: 'running' | 'ok' | 'error' | 'skipped';
  itemId?: string;
  trigger: string;
  detail?: string | null;
  reason?: string | null;
}

export interface RoutineReport {
  id: string;
  routineId: string;
  runId: string;
  text: string;
  createdAt: string;
}

export interface Routine {
  id: string;
  name: string;
  schedule: string;
  botId: string;
  enabled: boolean;
  notify?: 'always' | 'on_findings' | 'never';
  beside?: boolean;
  triggers?: RoutineTrigger[];
  lastRunAt?: string;
  lastStatus?: string | null;
  nextRunAt?: string;
  nextRunLabel?: string;
  running?: boolean;
  prompt?: string;
}

export interface RoutineWeek {
  from: string;
  to: string;
  timezone: string;
  runs: { routineId: string; at: string; run?: RoutineRun }[];
  bands: { routineId: string; first: string; last: string; count: number; past: boolean; failed: number }[];
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  path?: string;
  source?: string;
  enabled: boolean;
  version?: string;
  origin?: { url: string; commit?: string; hash?: string };
}

export interface SkillFile {
  path: string;
  size: number;
  program?: boolean;
  text?: boolean;
  change?: 'added' | 'changed' | 'removed';
}

export interface SkillDetail extends Skill {
  content: string;
  files: SkillFile[];
}

export interface SkillImport {
  id: string;
  origin?: { url: string; commit?: string; hash?: string };
  skills: {
    name: string;
    description: string;
    folder: string;
    files: SkillFile[];
    installed: boolean;
    same: boolean;
    edited: boolean;
  }[];
  problems: { folder: string; reason: string }[];
}

export interface TaskItem {
  id: string;
  batchId?: string;
  botId: string;
  workerId?: string;
  threadId?: string;
  kind?: 'agent' | 'command';
  title: string;
  prompt: string;
  state: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
  result?: string | null;
  error?: string | null;
  activity?: string;
  steps?: number;
  createdAt: string;
  updatedAt?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface NotificationItem {
  id: string;
  botId: string;
  title: string;
  body: string;
  itemId?: string | null;
  createdAt: string;
  read: boolean;
  snoozedUntil?: string | null;
}

export interface SecretItem {
  id: string;
  name: string;
  label: string;
  description?: string;
  botIds: string[] | null;
  valueHint?: string;
  createdAt?: string;
  updatedAt?: string;
  lastUsedAt?: string | null;
  useCount?: number;
}

export interface ApprovalRule {
  id: string;
  botId: string | null;
  match: { kind?: string; server?: string; tool?: string; pattern?: string; exact?: boolean };
  action: 'allow' | 'deny' | 'ask';
  description: string;
  createdAt?: string;
  hits?: number;
  endedAt?: string;
}

export interface RulePreview {
  days: number;
  matched: number;
  unclear: number;
  unlisted: boolean;
  requests: { id: string; at: string; botId: string; title: string; summary?: string; state: string }[];
}

export interface RuleSuggestion {
  id: string;
  botId: string | null;
  title: string;
  description: string;
  count: number;
  days: number;
}

export interface AutoDecision {
  id: string;
  at: string;
  botId: string;
  title: string;
  summary?: string;
  tool?: string;
  risk?: string;
  decision: 'allow' | 'deny';
  by: 'rule' | 'preset' | 'review';
  reason?: string;
}

export interface SafetySettings {
  review: 'off' | 'suggest' | 'decide';
  strict: boolean;
  brain: BrainSpec | null;
}

export interface ApprovalSettings {
  waitSeconds: number;
  endChoices?: { id: string; title: string }[];
}

export interface FeatureFlags {
  off: string[];
}

export interface Connection {
  id: string;
  name: string;
  transport: 'http' | 'stdio';
  url?: string;
  command?: string;
  args?: string[];
  botIds: string[] | null;
  status: 'ok' | 'needs_auth' | 'error' | 'unknown';
  auth: 'none' | 'oauth' | 'header' | 'env';
  tools: { name: string; description?: string; readOnly?: boolean | null; destructive?: boolean | null }[];
  lastError?: string | null;
}

export interface ConnectionTemplate {
  id: string;
  name: string;
  description: string;
  auth?: string;
  secrets?: string[];
  input?: Record<string, unknown>;
}

export interface Channel {
  id: string;
  kind: 'telegram' | 'slack' | 'email';
  name: string;
  botId: string;
  enabled: boolean;
  status: { state: string; message?: string | null };
  telegram?: { botUsername?: string; linkUrl?: string | null; linkCode?: string | null; chats?: { id: string; name: string }[] };
  slack?: { team?: string; linkCode?: string | null; user?: { id: string; name: string } | null; openUrl?: string | null };
  email?: { provider?: string; fromAddress?: string | null; botAddresses?: string[] };
}

export interface MailAccount {
  id: string;
  address: string;
  name?: string;
  auth: 'password' | 'microsoft';
  botIds: string[];
  status: { state: string; message?: string };
  mails?: number;
}

export interface MailOverview {
  accounts: MailAccount[];
  keepDays: number;
  keepChoices: number[];
}

export interface CalendarAccount {
  id: string;
  name: string;
  provider: string;
  server: string;
  user: string;
  botIds: string[];
  calendars: { id: string; name: string; color?: string; readOnly?: boolean }[];
  status: { state: string; message?: string };
}

export interface CalendarOverview {
  accounts: CalendarAccount[];
  providers: { id: string; name: string; server: string; userLabel: string; steps?: string[] }[];
}

export interface ChiefState {
  botId: string;
  on: boolean;
  workList: boolean;
  briefAt: string;
  budget: number;
  quietFrom: string;
  quietTo: string;
  mail: number;
  calendar: boolean;
  open: number;
}

export interface WorkItem {
  id: string;
  botId: string;
  what: string;
  who?: string;
  owner: 'user' | 'other' | 'bot';
  due?: string;
  note?: string;
  state: 'open' | 'done' | 'dropped';
  source?: string;
}

export interface ToldItem {
  id: string;
  title: string;
  text: string;
  whyNow?: string;
  state: 'sent' | 'held' | 'brief';
  at: string;
  feedback?: string;
}

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size?: number;
  mimeType?: string;
  updatedLabel?: string;
}

export interface FileHit extends FileEntry {
  root?: string;
  line?: number;
  snippet?: string;
}

export interface Page {
  id: string;
  botId?: string;
  name?: string;
  title: string;
  kind: 'markdown' | 'html';
  version?: number;
  content: string;
  updatedAt: string;
  data?: Record<string, unknown>;
}

export interface PageVersion {
  pageId: string;
  version: number;
  title: string;
  format: string;
  size: number;
  source: string;
  createdAt: string;
  content?: string;
}

export interface CollectionColumn {
  id: string;
  name: string;
  type: 'text' | 'number' | 'date' | 'choice' | 'checkbox' | 'person' | 'link';
  unit?: string;
  options?: { id: string; name: string; color: string }[];
}

export interface CollectionMeta {
  id: string;
  pageId: string;
  name: string;
  title: string;
  columns: CollectionColumn[];
  rev: number;
  rowCount: number;
  deleted?: boolean;
}

export interface CollectionRow {
  id: string;
  version: number;
  cells: Record<string, unknown>;
  position?: number;
}

export interface PageDataOverview {
  collections: CollectionMeta[];
  actions: { key: string; label: string; kind: string; target: string; does?: string; confirmed?: boolean }[];
}

export interface MeetingActionItem {
  id: string;
  text: string;
  owner?: string;
  due?: string;
  done: boolean;
  given?: boolean;
}

export interface Meeting {
  id: string;
  botId?: string;
  title: string;
  source?: string;
  platform?: string;
  state?: string;
  detail?: string;
  startedAt: string;
  durationSec: number;
  notes: string;
  hasAudio?: boolean;
  speakers?: { id: string; name: string; isMe?: boolean }[];
  transcript: { id?: string; speaker: string; speakerId?: string; time: string; startMs?: number; text: string }[];
  actions: MeetingActionItem[];
}

export interface UpcomingMeeting {
  id: string;
  title: string;
  start: string;
  end: string;
  platform: string;
  url: string;
  plan: 'send' | 'skip' | '';
  canJoin: boolean;
}

export interface MeetingSetup {
  settings: { botId?: string; joinName?: string; autoJoin?: boolean; writeNotes?: boolean; language?: string };
  joiner: { state: string; own?: boolean; url?: string; version?: string; message?: string; canInstall?: boolean };
  transcriber: { state: string; message?: string };
  cal: { connected: boolean; problem?: string };
  feeds: { id: string; name: string; readAt?: string; problem?: string }[];
  storage: { bytes: number; meetings: number };
}

export interface UsageEntry {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  turns: number;
}

export interface UsageDay {
  date: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  turns: number;
}

export interface UsageReport {
  range?: string;
  period: string;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  byModel: UsageEntry[];
  byBot?: UsageEntry[];
  byProvider?: UsageEntry[];
  byRoutine?: UsageEntry[];
  days?: UsageDay[];
}

export interface ProviderLimits {
  id: string;
  name: string;
  kind: 'acp' | 'api';
  status: 'ok' | 'not_reported' | 'error';
  plan?: string | null;
  windows: { id: string; label: string; kind: string; usedPercent: number; resetsAt?: string | null }[];
  balances: { currency: string; remaining?: number | null; limit?: number | null; used?: number | null; label: string }[];
  error?: string | null;
  hint?: string | null;
}

export interface SpendingState {
  limitUsd: number | null;
  spentUsd: number;
  resetsAt: string;
  bots: { botId: string; limitUsd: number | null; spentUsd: number; usesFallback: boolean }[];
}

export interface ServerCheck {
  id?: string;
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  hint?: string;
  canFix?: boolean;
  command?: string;
}

export interface VoiceSession {
  sessionId?: string;
  url: string;
  token: string;
  roomName: string;
  botId?: string;
}

export interface VoiceSettings {
  voiceId: string;
  voiceName: string;
  model: string;
  language: string;
  secondLanguage: string;
  speed: number;
  interruptions: boolean;
  talker: string;
  answer: 'all' | 'name';
  callWords: string[];
  listenWith: string;
  speakWith: string;
}

export interface VoiceOverview {
  status: { state: string; message?: string; hint?: string };
  settings: VoiceSettings;
  models: { id: string; name: string; description?: string }[];
  talkers: { id: string; name: string; description?: string; available: boolean }[];
  providers: { id: string; name: string; ready: boolean; exact?: boolean }[];
  voicePrint?: { taught: boolean; at?: string };
}

export interface VoiceTerm {
  id: string;
  term: string;
  say: string;
  heard: string[];
}

export interface BackupOverview {
  backups: { id: string; kind: string; createdAt: string; size: number; locked: boolean }[];
  settings: { every: 'off' | 'daily' | 'weekly'; time: string; keep: number; maxBytes: number };
  disk: { total: number; free: number; level: string };
  used: number;
  offsite?: { on: boolean; kind: 'sftp' | 's3'; host?: string; bucket?: string; state: string; message?: string };
}

export interface ServerStorage {
  total?: number;
  free?: number;
  used?: number;
  parts?: { name: string; bytes: number }[];
}

export interface DeletedItem {
  kind: 'bot' | 'group' | 'routine' | 'memory' | 'rule' | 'notification' | 'meeting';
  id: string;
  name: string;
  detail?: string;
  deletedAt: string;
  purgeAt: string | null;
}

export interface ServerUpdate {
  version: string;
  latest?: string;
  newer: boolean;
  can: boolean;
  canAuto: boolean;
  auto: boolean;
  state: string;
  message?: string;
  command?: string;
}

export interface NtfySettings {
  enabled: boolean;
  server: string;
  topic: string;
  fullText: boolean;
  approvals: boolean;
  answers: boolean;
  notes: boolean;
  errors: boolean;
  hasToken?: boolean;
  subscribeUrl?: string;
  problem?: string | null;
}

export interface SearchHit {
  botId: string;
  groupId?: string;
  groupName?: string;
  threadId: string;
  itemId: string;
  seq: number;
  kind: string;
  snippet: string;
  createdAt: string;
}

export interface AgentActionLogEntry {
  id: string;
  timestamp: string;
  action: string;
  summary: string;
  outcome: 'allowed' | 'blocked' | 'error';
}

export interface AgentStatus {
  online: boolean;
  platform: string;
  displayServer?: 'wayland' | 'x11' | 'headless';
  isEnabled: boolean;
  stopped?: boolean;
  cooldownRemainingMs: number;
  runningCount?: number;
  allowedActions: string[];
  pid?: number;
  upstreamUrl?: string;
  recentLog: AgentActionLogEntry[];
}

export interface LinkPreview {
  key: string;
  url: string;
  title?: string;
  description?: string;
  site?: string;
  hasIcon?: boolean;
}

export interface EventSourceCatalogItem {
  id: string;
  name: string;
  description?: string;
  events: { id: string; name: string; description?: string }[];
  filters?: { id: string; name: string; kind?: string }[];
}

export interface EventAccount {
  id: string;
  source: string;
  name: string;
  status?: string;
  createdAt?: string;
}

export interface EventSourcesOverview {
  sources: EventSourceCatalogItem[];
  accounts: EventAccount[];
}

export interface PriceSettings {
  refresh: boolean;
  asOf: string;
}

export interface OffsiteBackupFile {
  name: string;
  size: number;
  createdAt: string;
}

export interface SideChatState {
  id: string;
  botId: string;
  threadId?: string;
  question?: string;
  items?: Item[];
  createdAt?: string;
}

export interface AudioDevice {
  id: string;
  name: string;
  kind: 'source' | 'sink';
  isDefault?: boolean;
  description?: string;
}

export type WsEvent =
  | { type: 'hello'; bootId?: string; restoreId?: string; eventSeq?: number }
  | { type: 'resync'; reason?: string }
  | { type: 'item.delta'; threadId: string; itemId: string; delta: string; field?: 'text' | 'thinking' }
  | { type: 'item.upsert'; item: Item }
  | { type: 'approval.upsert'; approval: ApprovalRequest }
  | { type: 'bot.state'; botId: string; state: BotState }
  | { type: 'bot.updated'; bot: Bot }
  | { type: 'chat_list.updated'; chatList: ChatList }
  | { type: 'agent.updated'; agent: AgentInfo }
  | { type: 'login.updated'; login: LoginFlow }
  | { type: 'task.updated'; task: TaskItem }
  | { type: 'task.deleted'; id: string }
  | { type: 'routine.updated'; routine: Routine }
  | { type: 'routine.deleted'; id: string }
  | { type: 'notification'; notification: NotificationItem }
  | { type: 'notification.updated'; notification: NotificationItem }
  | { type: 'notification.deleted'; id: string }
  | { type: 'page.updated'; page: Page }
  | { type: 'page.deleted'; id: string }
  | { type: 'page.data'; data: Record<string, unknown> }
  | { type: 'meeting.updated'; meeting: Meeting }
  | { type: 'meeting.segments'; data: Record<string, unknown> }
  | { type: 'connection.updated'; connection: Connection }
  | { type: 'channel.updated'; channel: Channel }
  | { type: 'deleted.changed' }
  | { type: 'features.updated'; off: string[] }
  | { type: 'backups.changed' }
  | { type: 'usage.limits'; providers: ProviderLimits[] }
  | { type: 'chief.updated'; botId: string }
  | { type: 'pong'; ts?: number };
