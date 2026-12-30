import { afterEach, describe, expect, it, vi } from 'vitest';
import { AcornClient, reconcileThreadItem } from '../../api/client.ts';
import type { Item } from '../../api/types.ts';

function mockJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('AcornClient PROTOCOL.md alignment', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('calls GET /api/info and POST /api/prove with a 32-byte nonce', async () => {
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/info')) {
        return mockJsonResponse({ name: 'Acorn', version: '0.4.4' });
      }
      if (url.endsWith('/api/prove')) {
        const body = JSON.parse(String(init?.body));
        const decodedLen = globalThis.atob(body.nonce).length;
        expect(decodedLen).toBe(32);
        return mockJsonResponse({ proof: 'fake' });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const client = new AcornClient({ baseUrl: 'http://localhost:7780', token: 'tok' });
    const info = await client.getServerInfo();
    expect(info.version).toBe('0.4.4');

    const proof = await client.proveServer('dev-1', 'tok');
    expect(proof.ok).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('uses /api/chat-list and unwraps /api/threads/{id}/items { items, hasMore }', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.endsWith('/api/chat-list')) {
        return mockJsonResponse({ pins: ['b1'], sections: [], chats: {} });
      }
      if (url.includes('/api/threads/t1/items')) {
        return mockJsonResponse({
          items: [
            {
              id: 'i1',
              threadId: 't1',
              seq: 1,
              kind: 'user_message',
              author: { type: 'user', id: null, name: null },
              text: 'Hello',
              status: 'done',
              createdAt: '2026-12-29T12:00:00Z',
            },
          ],
          hasMore: false,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const client = new AcornClient({ token: 'tok' });
    const chatList = await client.getChatList();
    expect(chatList.pins).toEqual(['b1']);

    const items = await client.getThreadItems('t1');
    expect(items).toHaveLength(1);
    expect(items[0].role).toBe('user');
    expect(items[0].text).toBe('Hello');
  });

  it('uses exact queue, approval, voice, transcribe, meeting, and agent routes', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
      if (url.includes('/agent/status')) {
        return mockJsonResponse({
          sessionType: 'wayland',
          hostname: 'linux',
          capabilities: {},
          safety: { enabled: true, stopped: false, cooldownRemainingMs: 0, runningCount: 0, allowedActions: [], log: [] },
          audioAvailable: true,
          connectedToken: false,
          upstreamUrl: 'http://127.0.0.1:7777',
        });
      }
      if (url.includes('/api/voice/transcribe')) {
        return mockJsonResponse({ text: 'hello world' });
      }
      if (url.includes('/api/meetings/m1/audio/mix')) {
        return mockJsonResponse({ received: 4 });
      }
      if (url.includes('/api/threads/t1/voice')) {
        return mockJsonResponse({ url: 'ws://localhost:7880', token: 'lk', room: 'r1' });
      }
      return mockJsonResponse({});
    }) as unknown as typeof fetch;

    const client = new AcornClient({ token: 'tok' });
    await client.queueOps('t1', 'delete', 'q1');
    await client.queueOps('t1', 'steer', 'q2');
    await client.queueOps('t1', 'send_now', 'q3');
    await client.decideApproval('apr-1', 'allow_once');
    await client.startVoice('t1');
    const audio = new Blob(['test'], { type: 'audio/webm' });
    await client.transcribeAudio(audio, 'note.webm');
    await client.uploadMeetingAudioChunk('m1', 'mix', audio, 0, 4);
    await client.setAgentSafety({ enabled: false });

    expect(calls[0]).toMatchObject({ url: '/api/threads/t1/queue/q1', method: 'DELETE' });
    expect(calls[1]).toMatchObject({ url: '/api/threads/t1/queue/q2/steer', method: 'POST' });
    expect(calls[2]).toMatchObject({ url: '/api/threads/t1/queue/q3/send-now', method: 'POST' });
    expect(calls[3]).toMatchObject({
      url: '/api/approvals/apr-1',
      method: 'POST',
      body: JSON.stringify({ decision: 'allow_once' }),
    });
    expect(calls[4]).toMatchObject({ url: '/api/threads/t1/voice', method: 'POST' });
    expect(calls[5].url).toBe('/api/voice/transcribe?name=note.webm');
    expect(calls[5].body).toBeInstanceOf(Blob);
    expect(calls[6]).toMatchObject({
      url: '/api/meetings/m1/audio/mix?offset=0&total=4',
      method: 'PUT',
    });
    expect(calls[7]).toMatchObject({
      url: '/agent/safety',
      method: 'PATCH',
      body: JSON.stringify({ enabled: false }),
    });
  });

  it('reconciles optimistic, HTTP, and WS user messages without duplicating', () => {
    const optimistic: Item = {
      id: 'optimistic-cid-1',
      clientId: 'cid-1',
      threadId: 't1',
      role: 'user',
      text: 'Hello agent',
      createdAt: '2026-12-30T10:00:00Z',
      status: 'completed',
    };
    const wsMessage: Item = {
      id: 'srv-msg-1',
      clientId: 'cid-1',
      threadId: 't1',
      seq: 7,
      role: 'user',
      text: 'Hello agent',
      createdAt: '2026-12-30T10:00:00Z',
      status: 'completed',
    };
    const wsWithoutClientId: Item = {
      id: 'srv-msg-2',
      threadId: 't1',
      seq: 8,
      role: 'user',
      text: 'Hello agent',
      createdAt: '2026-12-30T10:00:00Z',
      status: 'completed',
    };

    // WS arrives with clientId before HTTP response
    let list = reconcileThreadItem([optimistic], wsMessage);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('srv-msg-1');
    expect(list[0].seq).toBe(7);

    // HTTP response arrives afterwards with same server id
    list = reconcileThreadItem(list, wsMessage);
    expect(list).toHaveLength(1);

    // Fallback text match when server omits clientId on optimistic item
    const fallback = reconcileThreadItem([{ ...optimistic, clientId: undefined }], wsWithoutClientId);
    expect(fallback).toHaveLength(1);
    expect(fallback[0].id).toBe('srv-msg-2');

    // Distinct message appends normally
    const reply: Item = {
      id: 'srv-asst-1',
      threadId: 't1',
      seq: 9,
      role: 'assistant',
      text: 'Hi!',
      createdAt: '2026-12-30T10:00:01Z',
      status: 'completed',
    };
    expect(reconcileThreadItem(list, reply)).toHaveLength(2);
  });
});
