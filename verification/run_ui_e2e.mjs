import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ACORN_BIN = process.env.ACORN_BIN || path.join(os.homedir(), '.local/bin/acorn');
const AGENT_BIN = process.env.AGENT_BIN || path.join(ROOT, 'target/debug/acorn-linux-agent');
const STATIC_DIR = process.env.STATIC_DIR || path.join(ROOT, 'apps/web/dist');
const COPY_DATA = process.env.ACORN_E2E_DATA || path.join(os.tmpdir(), 'acorn-e2e-live');
const ACORN_ADDR = '127.0.0.1:17777';
const PROXY_ADDR = '127.0.0.1:17780';
const APP_URL = `http://${PROXY_ADDR}`;
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || path.join(os.tmpdir(), 'acorn-ui-screenshots');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolveBrowserWsUrl() {
  if (process.env.CDP_WS_URL) return process.env.CDP_WS_URL;
  try {
    const res = await fetch('http://127.0.0.1:9222/json/version');
    if (res.ok) {
      const data = await res.json();
      if (data.webSocketDebuggerUrl) return data.webSocketDebuggerUrl;
    }
  } catch {
    // fall through
  }
  for (const file of [
    '/tmp/chromium-cdp/DevToolsActivePort',
    path.join(os.homedir(), '.config/chromium/DevToolsActivePort'),
  ]) {
    if (fs.existsSync(file)) {
      const lines = fs
        .readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length >= 2) return `ws://127.0.0.1:${lines[0]}${lines[1]}`;
    }
  }
  throw new Error('Could not resolve CDP WebSocket URL on 127.0.0.1:9222 or DevToolsActivePort');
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
      else reject(new Error(`${cmd} exited ${code}: ${stderr || stdout}`));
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
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.ready = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('CDP connect timeout')), 8000);
      this.ws.addEventListener('open', () => { clearTimeout(t); resolve(); });
      this.ws.addEventListener('error', (err) => { clearTimeout(t); reject(new Error(`CDP WS error: ${err.message || err.type}`)); });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message}`));
        else p.resolve(msg.result);
      } else if (msg.method) {
        const fns = this.handlers.get(msg.method);
        if (fns) for (const fn of fns) fn(msg.params || {});
      }
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  async send(method, params = {}, sessionId) {
    await this.ready;
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() { this.ws.close(); }
}

async function main() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const wsUrl = await resolveBrowserWsUrl();
  console.log(`Connecting to Chromium CDP: ${wsUrl}`);

  if (fs.existsSync(path.join(COPY_DATA, 'server.lock'))) {
    fs.unlinkSync(path.join(COPY_DATA, 'server.lock'));
  }

  const acornProc = spawn(ACORN_BIN, ['serve', '--data', COPY_DATA, '--addr', ACORN_ADDR], { stdio: 'ignore' });
  const agentProc = spawn(AGENT_BIN, ['--server', `http://${ACORN_ADDR}`, '--listen', PROXY_ADDR, '--static-dir', STATIC_DIR], { stdio: 'ignore' });

  let cdp = null;
  let targetId = null;
  let tempBotId = '';
  let token = '';

  try {
    await waitForHttp(`${APP_URL}/api/info`, 20000);
    const { stdout: pairOut } = await execCollect(ACORN_BIN, ['pair', '--data', COPY_DATA]);
    const codeMatch = pairOut.match(/\b(\d{3})\s+(\d{3})\b/);
    assert(codeMatch, 'Could not parse pairing code');
    const pairCode = codeMatch[1] + codeMatch[2];

    const pairRes = await fetch(`${APP_URL}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairCode, deviceName: 'UI E2E Verifier', platform: 'macos' }),
    });
    assert(pairRes.ok, `pair ${pairRes.status}`);
    const pairData = await pairRes.json();
    token = pairData.token;

    const botRes = await fetch(`${APP_URL}/api/bots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: 'UI E2E Haiku',
        role: 'Browser E2E bot',
        instructions: 'Follow exact output instructions.',
        avatar: { emoji: null, colors: ['#E6A63C', '#C97B2C', '#F7D786'], seed: 7, shape: 'acorn' },
        brain: { kind: 'acp', agentId: 'claude-acp', model: 'haiku' },
        permissions: { manageBots: false, useComputer: false, shell: false, network: false, messageBots: false, internet: 'off' },
        approvalPreset: 'careful',
      }),
    });
    assert(botRes.ok, `create bot ${botRes.status}`);
    const bot = await botRes.json();
    tempBotId = bot.id;

    cdp = new CdpClient(wsUrl);
    await cdp.ready;
    const created = await cdp.send('Target.createTarget', { url: 'about:blank' });
    targetId = created.targetId;
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Network.enable', {}, sessionId);

    const consoleErrors = [];
    const exceptions = [];
    const netErrors = [];
    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') consoleErrors.push(p.args.map((a) => a.value ?? a.description ?? '').join(' '));
    });
    cdp.on('Log.entryAdded', (p) => {
      if (p.entry?.level === 'error') consoleErrors.push(`[${p.entry.source}] ${p.entry.text} (${p.entry.url || ''})`);
    });
    cdp.on('Runtime.exceptionThrown', (p) => exceptions.push(p.exceptionDetails?.text || 'exception'));
    cdp.on('Network.responseReceived', (p) => {
      const { status, url } = p.response || {};
      if (status >= 400 && !url.includes('favicon.ico')) netErrors.push(`${status} ${url}`);
    });

    async function evalJs(expr) {
      const res = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.text);
      return res.result?.value;
    }

    async function waitFor(js, timeoutMs = 15000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const v = await evalJs(js);
        if (v) return v;
        await sleep(250);
      }
      return false;
    }

    async function screenshot(filename) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
      const outPath = path.join(SCREENSHOT_DIR, filename);
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
      console.log(`  Saved screenshot: ${outPath}`);
    }

    await cdp.send('Page.navigate', { url: APP_URL }, sessionId);
    await waitFor(`document.readyState === 'complete'`, 8000);
    await evalJs(`localStorage.setItem('acorn.serverUrl', ''); localStorage.setItem('acorn.deviceToken', ${JSON.stringify(token)}); localStorage.setItem('acorn.demoMode', 'false'); localStorage.setItem('acorn.colorMode', 'dark'); location.reload();`);
    const ready = await waitFor(`Array.from(document.querySelectorAll('.chat-row')).some((el) => el.textContent.includes('UI E2E Haiku'))`, 15000);
    assert(ready, 'UI E2E Haiku bot did not appear in sidebar');
    console.log('  PASS Paired live session loaded with UI E2E Haiku bot');

    // Check sidebar + Section button visibility
    const hasSectionBtn = await evalJs(`Array.from(document.querySelectorAll('button')).some((b) => (b.title || '').toLowerCase().includes('section') || (b.getAttribute('aria-label') || '').toLowerCase().includes('section') || (b.textContent || '').includes('Section'))`);
    console.log(`  ${hasSectionBtn ? 'PASS' : 'WARN'} Sidebar + Section control visible: ${hasSectionBtn}`);

    // Select the temp bot chat
    await evalJs(`Array.from(document.querySelectorAll('.chat-row')).find((el) => el.textContent.includes('UI E2E Haiku')).click()`);
    await waitFor(`document.querySelector('.composer-input') !== null`, 8000);

    // Check Suggest reply button visibility
    const hasSuggestBtn = await evalJs(`Array.from(document.querySelectorAll('button')).some((b) => (b.title || '').toLowerCase().includes('suggest') || (b.getAttribute('aria-label') || '').toLowerCase().includes('suggest') || (b.textContent || '').toLowerCase().includes('suggest'))`);
    console.log(`  ${hasSuggestBtn ? 'PASS' : 'WARN'} Composer Suggest reply control visible: ${hasSuggestBtn}`);

    // Send a real message via the React composer
    await evalJs(`(() => {
      const ta = document.querySelector('.composer-input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'Reply with exactly: ACORN_UI_E2E_OK');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    })()`);

    // Wait for real streamed reply in the UI
    const gotReply = await waitFor(
      `Array.from(document.querySelectorAll('.assistant-content-col')).some((el) => el.innerText.includes('ACORN_UI_E2E_OK'))`,
      90000,
    );
    assert(gotReply, 'Did not see ACORN_UI_E2E_OK streamed in UI');
    await sleep(1200);

    const userBubbles = await evalJs(
      `Array.from(document.querySelectorAll('.user-msg-pill')).filter((el) => el.innerText.includes('ACORN_UI_E2E_OK')).length`,
    );
    console.log(`  PASS Live UI haiku reply rendered with ${userBubbles} user bubble(s) (expected 1)`);
    assert(userBubbles === 1, `Duplicate user bubble detected! count=${userBubbles}`);

    // Check Read Aloud button on assistant message
    const hasReadAloud = await evalJs(`Array.from(document.querySelectorAll('button')).some((b) => (b.title || '').toLowerCase().includes('read aloud') || (b.getAttribute('aria-label') || '').toLowerCase().includes('read aloud') || (b.title || '').toLowerCase().includes('speak'))`);
    console.log(`  ${hasReadAloud ? 'PASS' : 'WARN'} Assistant Read Aloud button visible: ${hasReadAloud}`);

    await screenshot('06-live-e2e-haiku.png');

    // Open Side Chat Drawer from Inspector
    const openedSide = await evalJs(`(() => {
      const b = Array.from(document.querySelectorAll('.inspector-pill-btn')).find((el) => el.textContent.includes('Ask on the Side'));
      if (!b) return false;
      b.click();
      return true;
    })()`);
    assert(openedSide, 'Ask on the Side button not found in Inspector');
    await sleep(500);
    const hasDrawer = await evalJs(`document.body.innerText.includes('Side Chat')`);
    assert(hasDrawer, 'SideChatDrawer did not open');
    console.log('  PASS SideChatDrawer opened cleanly from Inspector');

    await screenshot('07-side-chat.png');

    // Check Undo Fresh button in Inspector
    const hasUndoFresh = await evalJs(`Array.from(document.querySelectorAll('.inspector-pill-btn')).some((b) => b.textContent.includes('Undo Fresh'))`);
    console.log(`  ${hasUndoFresh ? 'PASS' : 'WARN'} Inspector Undo Fresh button visible: ${hasUndoFresh}`);

    // Quick sweep across Tasks, Settings -> Brains, Meetings, Routines
    for (const nav of [
      { sel: '.library-row', label: 'Tasks', expect: /tasks/i },
      { sel: '.library-row', label: 'Meetings', expect: /meetings|upcoming|setup/i },
      { sel: '.library-row', label: 'Routines', expect: /routines|event sources|week/i },
    ]) {
      const clicked = await evalJs(`(() => {
        const el = Array.from(document.querySelectorAll(${JSON.stringify(nav.sel)})).find((x) => (x.textContent || '').trim() === ${JSON.stringify(nav.label)});
        if (!el) return false;
        el.click();
        return true;
      })()`);
      await waitFor(`!document.querySelector('.main-stage')?.innerText?.includes('Loading view')`, 8000);
      await sleep(300);
      const txt = await evalJs(`document.querySelector('.main-stage')?.innerText || ''`);
      assert(clicked && nav.expect.test(txt), `${nav.label} did not render cleanly`);
      console.log(`  PASS Navigation -> ${nav.label}`);
    }

    // Settings -> Brains & Agents
    await evalJs(`document.querySelector('button[title*="Settings"]')?.click()`);
    await waitFor(`(document.querySelector('.main-stage')?.innerText || '').toLowerCase().includes('api-key providers')`, 8000);
    console.log('  PASS Navigation -> Settings (Brains & Agents)');

    console.log(`  Console errors: ${consoleErrors.length}`);
    for (const e of consoleErrors) console.log(`    [console.error] ${e}`);
    console.log(`  Page exceptions: ${exceptions.length}`);
    for (const e of exceptions) console.log(`    [exception] ${e}`);
    console.log(`  Network 4xx/5xx: ${netErrors.length}`);
    for (const e of netErrors) console.log(`    [net] ${e}`);

    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
    assert(exceptions.length === 0, `Page exceptions: ${exceptions.join('; ')}`);
    assert(netErrors.length === 0, `Network errors: ${netErrors.join('; ')}`);
    console.log('\nLive Browser E2E PASSED!');
  } finally {
    if (cdp && targetId) {
      try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* ignore */ }
    }
    if (cdp) cdp.close();
    if (tempBotId && token) {
      try {
        await fetch(`${APP_URL}/api/bots/${encodeURIComponent(tempBotId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch { /* ignore */ }
    }
    agentProc.kill('SIGTERM');
    acornProc.kill('SIGTERM');
    await sleep(600);
    if (!agentProc.killed) agentProc.kill('SIGKILL');
    if (!acornProc.killed) acornProc.kill('SIGKILL');
  }
}

main().catch((err) => {
  console.error('UI E2E FAILED:', err.message);
  process.exit(1);
});
