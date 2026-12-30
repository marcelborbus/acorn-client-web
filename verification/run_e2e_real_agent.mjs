import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ACORN_BIN = process.env.ACORN_BIN || path.join(os.homedir(), '.local/bin/acorn');
const AGENT_BIN = process.env.AGENT_BIN || path.join(ROOT, 'target/debug/acorn-linux-agent');
const STATIC_DIR = process.env.STATIC_DIR || path.join(ROOT, 'apps/web/dist');
const SOURCE_DATA = process.env.ACORN_SOURCE_DATA || path.join(os.homedir(), '.acorn');
const COPY_DATA = process.env.ACORN_E2E_DATA || path.join(os.tmpdir(), 'acorn-e2e-live');
const ACORN_ADDR = '127.0.0.1:17777';
const PROXY_ADDR = '127.0.0.1:17780';
const BASE_URL = `http://${PROXY_ADDR}`;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function computeProofNode(deviceToken, nonceB64) {
  const keyHex = crypto.createHash('sha256').update(deviceToken, 'utf8').digest('hex');
  return crypto
    .createHmac('sha256', keyHex)
    .update(`acorn-server-proof-v1\n${nonceB64}`, 'utf8')
    .digest('base64');
}

function execCollect(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('exit', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} ${args.join(' ')} exited ${code}: ${stderr || stdout}`));
    });
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  if (!fs.existsSync(COPY_DATA)) {
    throw new Error(`Missing copied data dir at ${COPY_DATA}. Copy from ${SOURCE_DATA} first.`);
  }
  assert(
    path.resolve(COPY_DATA) !== path.resolve(SOURCE_DATA),
    'Refusing to run E2E directly against live ~/.acorn data dir!',
  );

  // Strip server.lock and ensure bin symlink stays untouched safely
  const lockPath = path.join(COPY_DATA, 'server.lock');
  if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);

  console.log(`Starting isolated acorn serve on ${ACORN_ADDR} (data: ${COPY_DATA})...`);
  const acornProc = spawn(ACORN_BIN, ['serve', '--data', COPY_DATA, '--addr', ACORN_ADDR], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let acornLogs = '';
  acornProc.stdout.on('data', (d) => (acornLogs += d.toString()));
  acornProc.stderr.on('data', (d) => (acornLogs += d.toString()));

  console.log(`Starting acorn-linux-agent proxy on ${PROXY_ADDR}...`);
  const agentProc = spawn(
    AGENT_BIN,
    ['--server', `http://${ACORN_ADDR}`, '--listen', PROXY_ADDR, '--static-dir', STATIC_DIR],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let agentLogs = '';
  agentProc.stdout.on('data', (d) => (agentLogs += d.toString()));
  agentProc.stderr.on('data', (d) => (agentLogs += d.toString()));

  const results = [];
  let token = '';
  let deviceId = '';
  let tempBotId = '';
  let tempThreadId = '';
  let ws = null;

  async function api(p, opts = {}) {
    return fetch(`${BASE_URL}${p}`, {
      ...opts,
      headers: {
        ...(opts.body && typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    });
  }

  async function check(name, fn) {
    try {
      const detail = await fn();
      results.push({ name, ok: true, detail });
      console.log(`  PASS ${name}${detail ? ` — ${detail}` : ''}`);
    } catch (err) {
      results.push({ name, ok: false, detail: err.message });
      console.log(`  FAIL ${name} — ${err.message}`);
    }
  }

  try {
    await waitForHttp(`${BASE_URL}/api/info`, 20000);
    const { stdout: pairOut } = await execCollect(ACORN_BIN, ['pair', '--data', COPY_DATA]);
    const codeMatch = pairOut.match(/\b(\d{3})\s+(\d{3})\b/);
    assert(codeMatch, 'Could not parse pairing code from acorn pair output');
    const pairCode = codeMatch[1] + codeMatch[2];

    await check('Pair + HMAC /api/prove', async () => {
      const r = await api('/api/pair', {
        method: 'POST',
        body: JSON.stringify({ code: pairCode, deviceName: 'E2E Real Agent Verifier', platform: 'macos' }),
      });
      if (!r.ok) throw new Error(`pair failed ${r.status}: ${await r.text()}`);
      const d = await r.json();
      token = d.token;
      deviceId = d.device.id;

      const nonce = crypto.randomBytes(32).toString('base64');
      const pr = await api('/api/prove', {
        method: 'POST',
        body: JSON.stringify({ deviceId, nonce }),
      });
      if (!pr.ok) throw new Error(`prove failed ${pr.status}`);
      const { proof } = await pr.json();
      assert(proof === computeProofNode(token, nonce), 'HMAC mismatch');
      return `device=${deviceId}`;
    });

    await check('Copied providers & ACP agent visible (no secrets printed)', async () => {
      const [pr, ag] = await Promise.all([api('/api/providers'), api('/api/agents')]);
      assert(pr.ok && ag.ok, `providers=${pr.status} agents=${ag.status}`);
      const pJson = await pr.json();
      const aJson = await ag.json();
      const providers = Array.isArray(pJson) ? pJson : pJson.providers || [];
      const agents = Array.isArray(aJson) ? aJson : aJson.agents || [];
      const pIds = providers.filter((p) => p.configured || p.enabled).map((p) => p.id);
      const aIds = agents.filter((a) => a.installed).map((a) => a.id);
      assert(aIds.includes('claude-acp'), `claude-acp not installed in copy (saw: ${aIds.join(', ')})`);
      return `providers=[${pIds.join(',')}] installedAgents=[${aIds.join(',')}]`;
    });

    await check('Create temporary lightweight haiku bot (claude-acp)', async () => {
      const r = await api('/api/bots', {
        method: 'POST',
        body: JSON.stringify({
          name: 'E2E Haiku Probe',
          role: 'Lightweight E2E test bot',
          instructions: 'Keep replies minimal. Follow exact output instructions.',
          avatar: { emoji: null, colors: ['#E6A63C', '#C97B2C', '#F7D786'], seed: 42, shape: 'acorn' },
          brain: { kind: 'acp', agentId: 'claude-acp', model: 'haiku' },
          permissions: { manageBots: false, useComputer: false, shell: false, network: false, messageBots: false, internet: 'off' },
          approvalPreset: 'careful',
        }),
      });
      if (!r.ok) throw new Error(`POST /api/bots ${r.status}: ${await r.text()}`);
      const bot = await r.json();
      tempBotId = bot.id;
      tempThreadId = bot.threadId;
      assert(tempBotId && tempThreadId, 'Missing bot.id or bot.threadId');
      return `bot=${tempBotId} thread=${tempThreadId}`;
    });

    const wsEvents = [];
    let wsHello = false;
    ws = new WebSocket(`ws://${PROXY_ADDR}/api/ws?token=${encodeURIComponent(token)}`);
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'hello') wsHello = true;
        wsEvents.push(msg);
      } catch {
        // ignore
      }
    });
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('WS open timeout')), 5000);
      ws.addEventListener('open', () => { clearTimeout(t); res(); });
      ws.addEventListener('error', (e) => { clearTimeout(t); rej(e); });
    });

    await check('Real haiku E2E turn (WS streaming + zero duplicate user messages)', async () => {
      const clientId = crypto.randomUUID();
      const prompt = 'Reply with exactly: ACORN_E2E_OK';
      const sendRes = await api(`/api/threads/${encodeURIComponent(tempThreadId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: prompt, clientId, deliver: 'queue' }),
      });
      if (!sendRes.ok) throw new Error(`send failed ${sendRes.status}: ${await sendRes.text()}`);
      const sentItem = await sendRes.json();
      assert(sentItem.id, 'Missing sentItem.id');

      // Wait up to 90s for real claude-acp haiku reply containing ACORN_E2E_OK
      const deadline = Date.now() + 90_000;
      let assistantText = '';
      let userCount = 0;
      let deltaCount = 0;
      while (Date.now() < deadline) {
        const ir = await api(`/api/threads/${encodeURIComponent(tempThreadId)}/items?limit=50`);
        if (ir.ok) {
          const data = await ir.json();
          const items = data.items || [];
          userCount = items.filter(
            (it) => it.kind === 'user_message' && String(it.text || '').includes('ACORN_E2E_OK'),
          ).length;
          const msgs = items.filter(
            (it) =>
              (it.kind === 'assistant_message' || it.kind === 'message') &&
              it.author?.type === 'bot' &&
              it.status !== 'streaming',
          );
          assistantText = msgs.map((m) => String(m.text || '')).join('\n');
          if (assistantText.includes('ACORN_E2E_OK')) break;
          const errs = items.filter((it) => it.kind === 'error');
          if (errs.length > 0) {
            throw new Error(`Bot turn returned error: ${JSON.stringify(errs[0].text || errs[0].data)}`);
          }
        }
        deltaCount = wsEvents.filter((e) => e.type === 'item.delta').length;
        await new Promise((r) => setTimeout(r, 1500));
      }
      deltaCount = wsEvents.filter((e) => e.type === 'item.delta').length;
      assert(wsHello, 'Did not receive WS hello');
      assert(userCount === 1, `Expected exactly 1 user message, got ${userCount}`);
      assert(
        assistantText.includes('ACORN_E2E_OK'),
        `Expected ACORN_E2E_OK from haiku, got: ${JSON.stringify(assistantText.slice(0, 200))}`,
      );
      return `wsDeltas=${deltaCount} userCount=${userCount} reply="${assistantText.trim().slice(0, 40)}"`;
    });

    await check('Wave 2 routes: chat sections, pins, bot share preview, suggestion, side chat, undo fresh', async () => {
      // Sections & pins
      const sec = await api('/api/chat-list/sections', {
        method: 'POST',
        body: JSON.stringify({ name: 'E2E Section', chatIds: [tempBotId] }),
      });
      if (!sec.ok) throw new Error(`POST section ${sec.status}: ${await sec.text()}`);
      const cl = await sec.json();
      const createdSec = (cl.sections || []).find((s) => s.name === 'E2E Section');
      assert(createdSec, 'Section not created');

      const pin = await api('/api/chat-list/pins', {
        method: 'PUT',
        body: JSON.stringify({ ids: [tempBotId] }),
      });
      if (!pin.ok) throw new Error(`PUT pins ${pin.status}`);

      const delSec = await api(`/api/chat-list/sections/${encodeURIComponent(createdSec.id)}`, {
        method: 'DELETE',
      });
      if (!delSec.ok) throw new Error(`DELETE section ${delSec.status}`);

      // Share preview
      const sh = await api(`/api/bots/${encodeURIComponent(tempBotId)}/share`);
      if (!sh.ok) throw new Error(`GET share preview ${sh.status}`);

      // Next-reply suggestion
      const sug = await api(`/api/threads/${encodeURIComponent(tempThreadId)}/suggestion`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      assert(sug.ok, `POST suggestion ${sug.status}`);

      // Fresh + undo fresh
      const fr = await api(`/api/bots/${encodeURIComponent(tempBotId)}/session/fresh`, { method: 'POST' });
      assert(fr.ok, `fresh ${fr.status}`);
      const un = await api(`/api/bots/${encodeURIComponent(tempBotId)}/session/fresh/undo`, { method: 'POST' });
      assert(un.ok, `undo fresh ${un.status}`);

      // Mark unread
      const mu = await api(`/api/threads/${encodeURIComponent(tempThreadId)}/unread`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      assert(mu.ok, `mark unread ${mu.status}`);

      // Side chat lifecycle
      const sc = await api(`/api/bots/${encodeURIComponent(tempBotId)}/side`);
      assert(sc.ok, `GET side ${sc.status}`);

      // Link preview settings, event sources, usage prices
      const [lp, es, up] = await Promise.all([
        api('/api/link-previews/settings'),
        api('/api/event-sources'),
        api('/api/usage/prices'),
      ]);
      assert(lp.ok && es.ok && up.ok, `lp=${lp.status} es=${es.status} up=${up.status}`);
      return 'sections/pins/share/suggest/fresh-undo/unread/side/previews/events/prices OK';
    });

    await check('Voice Server status & TTS speech route', async () => {
      const vs = await api('/api/voice/server');
      const vInfo = await api('/api/voice');
      const sp = await api('/api/voice/speech', {
        method: 'POST',
        body: JSON.stringify({ text: 'Acorn end to end check.' }),
      });
      const vJson = vInfo.ok ? await vInfo.json() : {};
      const state = vJson?.status?.state || 'unknown';
      return `voiceServer=${vs.status} voiceState=${state} speech=${sp.status}${sp.ok ? ` (${(await sp.arrayBuffer()).byteLength} bytes)` : ''}`;
    });

    await check('Delete temporary E2E bot cleanly', async () => {
      if (!tempBotId) return 'skipped';
      const del = await api(`/api/bots/${encodeURIComponent(tempBotId)}`, { method: 'DELETE' });
      if (!del.ok) throw new Error(`DELETE bot ${del.status}`);
      tempBotId = '';
      return 'deleted';
    });

    const failed = results.filter((r) => !r.ok);
    console.log(`\nReal Agent E2E Summary: ${results.length - failed.length}/${results.length} passed.`);
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (ws) {
      try { ws.close(); } catch { /* ignore */ }
    }
    if (tempBotId && token) {
      try {
        await api(`/api/bots/${encodeURIComponent(tempBotId)}`, { method: 'DELETE' });
      } catch {
        // ignore
      }
    }
    agentProc.kill('SIGTERM');
    acornProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 800));
    if (!agentProc.killed) agentProc.kill('SIGKILL');
    if (!acornProc.killed) acornProc.kill('SIGKILL');
    if (process.exitCode) {
      console.error('--- acorn stderr tail ---\n' + acornLogs.slice(-1500));
      console.error('--- agent stderr tail ---\n' + agentLogs.slice(-800));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
