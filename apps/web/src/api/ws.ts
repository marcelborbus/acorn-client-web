import { normalizeApproval, normalizeBot, normalizeItem, normalizeMeeting, normalizeRoutine } from './client.ts';
import type {
  AgentInfo,
  BotState,
  Channel,
  ChatList,
  Connection,
  LoginFlow,
  NotificationItem,
  Page,
  ProviderLimits,
  TaskItem,
  WsEvent,
} from './types.ts';

export type WsConnectionState = 'disconnected' | 'connecting' | 'connected';

export interface AcornWebSocketOptions {
  baseUrl?: string;
  token: string;
  onEvent: (event: WsEvent) => void;
  onResync?: (reason: string) => void;
  onStateChange?: (state: WsConnectionState) => void;
}

export class AcornWebSocket {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly onEvent: (event: WsEvent) => void;
  private readonly onResync?: (reason: string) => void;
  private readonly onStateChange?: (state: WsConnectionState) => void;

  private ws: WebSocket | null = null;
  private closedManually = false;
  private attempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastSeq = 0;
  private lastBootId: string | null = null;
  private lastRestoreId: string | null = null;

  constructor(options: AcornWebSocketOptions) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.token = options.token;
    this.onEvent = options.onEvent;
    this.onResync = options.onResync;
    this.onStateChange = options.onStateChange;
  }

  private buildUrl(): string {
    const origin = this.baseUrl || window.location.origin;
    const wsOrigin = origin.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    const params = new URLSearchParams({ token: this.token, since: String(this.lastSeq) });
    return `${wsOrigin}/api/ws?${params.toString()}`;
  }

  connect(): void {
    this.closedManually = false;
    this.clearTimers();
    this.onStateChange?.('connecting');

    try {
      const ws = new WebSocket(this.buildUrl());
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.attempt = 0;
        this.onStateChange?.('connected');
        this.startHeartbeat();
      });

      ws.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ev.data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (typeof parsed.seq === 'number' && parsed.seq > this.lastSeq) this.lastSeq = parsed.seq;

        const type = String(parsed.type ?? '');
        const data = parsed.data && typeof parsed.data === 'object' ? (parsed.data as Record<string, unknown>) : parsed;

        switch (type) {
          case 'hello': {
            const bootId = typeof data.bootId === 'string' ? data.bootId : null;
            const restoreId = typeof data.restoreId === 'string' ? data.restoreId : null;
            const eventSeq = typeof data.eventSeq === 'number' ? data.eventSeq : undefined;
            if (eventSeq !== undefined && eventSeq > this.lastSeq) this.lastSeq = eventSeq;
            if ((this.lastBootId && bootId && this.lastBootId !== bootId) || (this.lastRestoreId && restoreId && this.lastRestoreId !== restoreId)) {
              this.lastSeq = 0;
              this.onResync?.('Server restarted or restored; resynchronizing.');
            }
            if (bootId) this.lastBootId = bootId;
            if (restoreId) this.lastRestoreId = restoreId;
            this.onEvent({ type: 'hello', bootId: bootId ?? undefined, restoreId: restoreId ?? undefined, eventSeq });
            break;
          }
          case 'resync': {
            const reason = typeof data.reason === 'string' ? data.reason : 'resync';
            this.onResync?.(reason);
            this.onEvent({ type: 'resync', reason });
            break;
          }
          case 'item.delta':
            this.onEvent({
              type: 'item.delta',
              threadId: String(data.threadId ?? ''),
              itemId: String(data.itemId ?? ''),
              delta: typeof data.textDelta === 'string' ? data.textDelta : typeof data.delta === 'string' ? data.delta : '',
              field: data.field === 'thinking' ? 'thinking' : 'text',
            });
            break;
          case 'item.created':
          case 'item.updated':
          case 'item.upsert':
            this.onEvent({ type: 'item.upsert', item: normalizeItem(data.item ?? data) });
            break;
          case 'bot.status': {
            const stObj = data.status && typeof data.status === 'object' ? (data.status as Record<string, unknown>) : {};
            const rawState = stObj.state ?? data.state;
            if (typeof data.botId === 'string' && typeof rawState === 'string') {
              this.onEvent({ type: 'bot.state', botId: data.botId, state: rawState as BotState });
            }
            break;
          }
          case 'bot.updated':
            this.onEvent({ type: 'bot.updated', bot: normalizeBot(data) });
            break;
          case 'approval.requested':
          case 'approval.resolved':
            this.onEvent({ type: 'approval.upsert', approval: normalizeApproval(data) });
            break;
          case 'chat_list.updated':
            this.onEvent({ type: 'chat_list.updated', chatList: data as unknown as ChatList });
            break;
          case 'agent.updated':
            this.onEvent({ type: 'agent.updated', agent: data as unknown as AgentInfo });
            break;
          case 'login.updated':
            this.onEvent({ type: 'login.updated', login: data as unknown as LoginFlow });
            break;
          case 'task.updated':
            this.onEvent({ type: 'task.updated', task: data as unknown as TaskItem });
            break;
          case 'task.deleted':
            this.onEvent({ type: 'task.deleted', id: String(data.id ?? '') });
            break;
          case 'routine.updated':
            this.onEvent({ type: 'routine.updated', routine: normalizeRoutine(data) });
            break;
          case 'routine.deleted':
            this.onEvent({ type: 'routine.deleted', id: String(data.id ?? '') });
            break;
          case 'notification':
            this.onEvent({ type: 'notification', notification: data as unknown as NotificationItem });
            break;
          case 'notification.updated':
            this.onEvent({ type: 'notification.updated', notification: data as unknown as NotificationItem });
            break;
          case 'notification.deleted':
            this.onEvent({ type: 'notification.deleted', id: String(data.id ?? '') });
            break;
          case 'page.updated':
            this.onEvent({ type: 'page.updated', page: { ...(data as unknown as Page), kind: data.format === 'html' ? 'html' : 'markdown' } });
            break;
          case 'page.deleted':
            this.onEvent({ type: 'page.deleted', id: String(data.id ?? '') });
            break;
          case 'page.data':
            this.onEvent({ type: 'page.data', data });
            break;
          case 'meeting.updated':
            this.onEvent({ type: 'meeting.updated', meeting: normalizeMeeting(data) });
            break;
          case 'meeting.segments':
            this.onEvent({ type: 'meeting.segments', data });
            break;
          case 'connection.updated':
            this.onEvent({ type: 'connection.updated', connection: data as unknown as Connection });
            break;
          case 'channel.updated':
            this.onEvent({ type: 'channel.updated', channel: data as unknown as Channel });
            break;
          case 'deleted.changed':
            this.onEvent({ type: 'deleted.changed' });
            break;
          case 'features.updated':
            this.onEvent({ type: 'features.updated', off: Array.isArray(data.off) ? data.off.map(String) : [] });
            break;
          case 'backups.changed':
            this.onEvent({ type: 'backups.changed' });
            break;
          case 'usage.limits':
            this.onEvent({ type: 'usage.limits', providers: Array.isArray(data.providers) ? (data.providers as ProviderLimits[]) : [] });
            break;
          case 'chief.updated':
            this.onEvent({ type: 'chief.updated', botId: String(data.botId ?? '') });
            break;
          case 'pong':
            this.onEvent({ type: 'pong', ts: typeof data.ts === 'number' ? data.ts : undefined });
            break;
          default:
            break;
        }
      });

      ws.addEventListener('close', () => {
        this.stopHeartbeat();
        this.ws = null;
        this.onStateChange?.('disconnected');
        if (!this.closedManually) this.scheduleReconnect();
      });

      ws.addEventListener('error', () => {});
    } catch {
      this.onStateChange?.('disconnected');
      if (!this.closedManually) this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStateChange?.('disconnected');
  }

  sendPing(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ping', data: {} }));
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => this.sendPing(), 25_000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    const delay = Math.min(30_000, 1000 * Math.pow(2, this.attempt));
    this.attempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.closedManually) this.connect();
    }, delay);
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
