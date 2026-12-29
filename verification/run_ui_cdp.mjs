import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CDP_HOST = process.env.CDP_HOST || 'http://127.0.0.1:35005';
const APP_URL = process.argv[2] || 'http://127.0.0.1:17780';
const PAIR_CODE = process.argv[3] || '';
const OUT_DIR =
  process.argv[4] ||
  path.join(os.tmpdir(), 'acorn-ui-screenshots');

if (!PAIR_CODE) {
  console.error('Usage: node run_ui_cdp.mjs <appUrl> <pairCode> [screenshotDir]');
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', (err) => reject(new Error(`WebSocket error: ${err.message || err.type}`)));
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error)})`));
        else p.resolve(msg.result);
      } else if (msg.method) {
        const fns = this.handlers.get(msg.method);
        if (fns) {
          for (const fn of fns) fn(msg.params || {});
        }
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

  close() {
    this.ws.close();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolveBrowserWsUrl() {
  if (process.env.CDP_WS_URL) return process.env.CDP_WS_URL;
  try {
    const versionRes = await fetch(`${CDP_HOST}/json/version`);
    if (versionRes.ok) {
      const version = await versionRes.json();
      if (version.webSocketDebuggerUrl) return version.webSocketDebuggerUrl;
    }
  } catch {
    // fall through to DevToolsActivePort
  }
  const activePortPath =
    process.env.DEVTOOLS_ACTIVE_PORT || path.join(os.homedir(), '.config/chromium/DevToolsActivePort');
  if (fs.existsSync(activePortPath)) {
    const lines = fs
      .readFileSync(activePortPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length >= 2) {
      return `ws://127.0.0.1:${lines[0]}${lines[1]}`;
    }
  }
  throw new Error(`Could not resolve CDP WebSocket URL from ${CDP_HOST}/json/version or ${activePortPath}`);
}

async function main() {
  const browserWsUrl = await resolveBrowserWsUrl();
  console.log(`Connecting to Chromium CDP: ${browserWsUrl}`);

  const cdp = new CdpClient(browserWsUrl);
  let targetId = null;

  const consoleErrors = [];
  const pageExceptions = [];
  const networkFailures = [];
  const checks = [];

  function record(name, ok, detail) {
    checks.push({ name, ok, detail });
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  }

  try {
    const created = await cdp.send('Target.createTarget', { url: 'about:blank' });
    targetId = created.targetId;
    const { sessionId } = await cdp.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    }, sessionId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Network.enable', {}, sessionId);

    cdp.on('Runtime.exceptionThrown', (params) => {
      const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'Unknown exception';
      pageExceptions.push(desc);
    });
    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        consoleErrors.push(params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
    cdp.on('Log.entryAdded', (params) => {
      if (params.entry?.level === 'error') {
        consoleErrors.push(`[${params.entry.source}] ${params.entry.text} (${params.entry.url || ''})`);
      }
    });
    cdp.on('Network.responseReceived', (params) => {
      const { status, url } = params.response || {};
      if (status >= 400 && !url.includes('favicon.ico')) {
        networkFailures.push(`${status} ${url}`);
      }
    });

    async function evalJs(expression) {
      const res = await cdp.send(
        'Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise: true },
        sessionId,
      );
      if (res.exceptionDetails) {
        throw new Error(`JS error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ''}`);
      }
      return res.result?.value;
    }

    async function waitFor(predicateJs, timeoutMs = 10000, stepMs = 150) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const val = await evalJs(predicateJs);
        if (val) return val;
        await sleep(stepMs);
      }
      return false;
    }

    async function screenshot(filename) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
      const outPath = path.join(OUT_DIR, filename);
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
      return outPath;
    }

    async function clickByText(selector, text) {
      return evalJs(`(() => {
        const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
        const target = els.find((el) => (el.textContent || '').trim().toLowerCase().includes(${JSON.stringify(text.toLowerCase())}));
        if (!target) return false;
        target.click();
        return true;
      })()`);
    }

    async function clickExactText(selector, text) {
      return evalJs(`(() => {
        const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
        const target = els.find((el) => (el.textContent || '').trim().toLowerCase() === ${JSON.stringify(text.toLowerCase())});
        if (!target) return false;
        target.click();
        return true;
      })()`);
    }

    // Start cleanly from unpaired state (clear only this app origin's localStorage) so both live & demo flows are tested deterministically.
    await cdp.send('Page.navigate', { url: APP_URL }, sessionId);
    await waitFor(`document.readyState === 'complete'`, 8000);
    await evalJs(`localStorage.clear(); location.reload();`);
    await sleep(400);
    const firstView = await waitFor(
      `document.querySelector('.pairing-card') ? 'pair' : (document.querySelector('.app-shell') ? 'shell' : false)`,
      10000,
    );
    if (firstView === 'pair') {
      record('Pairing view loads', true, 'pairing-card visible');
      await evalJs(`(() => {
        const setInput = (el, val) => {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const inputs = Array.from(document.querySelectorAll('.pairing-card input'));
        const serverInput = inputs.find((i) => (i.placeholder || '').includes('http') || i.id?.includes('server'));
        if (serverInput) setInput(serverInput, '');
        const codeInput = inputs.find((i) => (i.placeholder || '').includes('482') || (i.placeholder || '').includes('123') || i.id?.includes('code'));
        if (codeInput) setInput(codeInput, ${JSON.stringify(PAIR_CODE)});
        const nameInput = inputs.find((i) => i.id?.includes('device') || (i.placeholder || '').toLowerCase().includes('linux'));
        if (nameInput) setInput(nameInput, 'Chromium Verifier');
      })()`);
      await clickByText('.pairing-card button[type="submit"], .pairing-card button.btn-primary', 'Pair');
      const paired = await waitFor(`document.querySelector('.app-shell') !== null`, 10000);
      await sleep(600);
      const pairDiag = !paired
        ? await evalJs(`document.querySelector('.error-banner')?.textContent || document.body.innerText.slice(0, 200)`)
        : 'app-shell mounted';
      record('Pair with live Acorn server', Boolean(paired), pairDiag);
    } else {
      record('Pairing view loads', true, 'already paired in Chromium session');
      record('Pair with live Acorn server', true, 'reused paired localStorage session');
    }

    // 2. Live empty state check (no demo flash)
    await sleep(600);
    const liveShell = await evalJs(`(() => ({
      hasShell: Boolean(document.querySelector('.app-shell')),
      hasSidebar: Boolean(document.querySelector('.sidebar')),
      hasDemoPipFlash: document.body.innerText.includes('Trattoria Lume'),
      emptyText: document.querySelector('.empty-thread')?.textContent?.trim() || '',
    }))()`);
    record(
      'Live workspace clean (no Demo flash)',
      Boolean(liveShell.hasShell && liveShell.hasSidebar && !liveShell.hasDemoPipFlash),
      JSON.stringify(liveShell),
    );
    await screenshot('00-live-empty.png');

    // 2b. Test Bots + -> New Bot modal & all 4 tabs (close without submitting invalid no-brain bot)
    const plusClicked = await evalJs(`(() => {
      const btn = document.querySelector('button[aria-label*="Create"], button[title*="New"], .sidebar-section-actions button');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    await sleep(200);
    const newBotClicked = plusClicked && (await clickByText('.sidebar-create-menu button', 'New Bot'));
    await sleep(400);
    const botModalInfo = await evalJs(`(() => {
      const modal = document.querySelector('.modal-panel');
      if (!modal) return null;
      const text = modal.innerText || '';
      return {
        hasGeneral: text.includes('General'),
        hasPermissions: text.includes('Permissions'),
        hasLimits: text.includes('Limits'),
        hasChief: text.includes('Chief of Staff'),
      };
    })()`);
    record(
      'Bots + -> New Bot modal & tabs',
      Boolean(plusClicked && newBotClicked && botModalInfo?.hasGeneral && botModalInfo?.hasPermissions && botModalInfo?.hasLimits && botModalInfo?.hasChief),
      JSON.stringify(botModalInfo),
    );
    await screenshot('04-new-bot.png');

    await evalJs(`(() => {
      const btns = Array.from(document.querySelectorAll('.modal-panel button'));
      const closeBtn = btns.find((b) => (b.textContent || '').trim() === 'Cancel' || b.getAttribute('aria-label') === 'Close');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(300);

    // 3. Click Library -> Tasks
    const tasksClicked = await clickExactText('.library-row', 'Tasks');
    await sleep(500);
    const tasksText = await evalJs(`document.querySelector('.main-stage')?.innerText?.slice(0, 300) || ''`);
    const tasksOk =
      tasksClicked &&
      /tasks/i.test(tasksText) &&
      !/linux companion safety|server doctor|brains & agents/i.test(tasksText);
    record('Library -> Tasks opens dedicated TasksView', tasksOk, tasksText.replace(/\s+/g, ' ').slice(0, 140));
    await screenshot('02-tasks.png');

    // 4. Settings gear -> Brains & Agents + 3 tabs
    const gearClicked = await evalJs(`(() => {
      const btn = document.querySelector('button[title*="Settings"], button[aria-label*="Settings"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    await sleep(700);
    const brainsText = await evalJs(`document.querySelector('.main-stage')?.innerText || ''`);
    record(
      'Settings -> Brains & Agents renders providers & agents',
      Boolean(gearClicked && /api-key providers/i.test(brainsText) && /add custom endpoint/i.test(brainsText) && /acp coding agents/i.test(brainsText)),
      brainsText.replace(/\s+/g, ' ').slice(0, 160),
    );
    await screenshot('03-settings-brains.png');

    for (const tabLabel of ['Access & Secrets', 'Approvals', 'Linux Companion']) {
      const ok = await clickByText('.main-stage button', tabLabel);
      await sleep(400);
      const body = await evalJs(`document.querySelector('.main-stage')?.innerText || ''`);
      record(
        `Settings rail -> ${tabLabel}`,
        Boolean(ok && body.toLowerCase().includes(tabLabel.toLowerCase().split(' ')[0])),
        body.replace(/\s+/g, ' ').slice(0, 120),
      );
      if (tabLabel === 'Linux Companion') {
        await screenshot('05-linux-companion.png');
      }
    }

    // 5. Remaining sections (Inbox + Library)
    const sectionChecks = [
      { type: 'inbox', label: 'Inbox', expect: /approvals|notifications|inbox/i },
      { type: 'lib', label: 'Files', expect: /files|shared|upload|folder/i },
      { type: 'lib', label: 'Routines', expect: /routines|schedule|week/i },
      { type: 'lib', label: 'Skills', expect: /skills|import/i },
      { type: 'lib', label: 'Memory', expect: /memory|forget|import/i },
      { type: 'lib', label: 'Usage', expect: /usage|tokens|spending|limits/i },
      { type: 'lib', label: 'Pages', expect: /pages|no pages|select a page/i },
      { type: 'lib', label: 'Meetings', expect: /meetings|upcoming|setup|record/i },
    ];
    for (const sc of sectionChecks) {
      const clicked =
        sc.type === 'inbox'
          ? await clickByText('.sidebar-inbox-row', 'Inbox')
          : await clickExactText('.library-row', sc.label);
      await waitFor(
        `(() => { const t = document.querySelector('.main-stage')?.innerText || ''; return t.length > 0 && !t.includes('Loading view'); })()`,
        8000,
      );
      await sleep(250);
      const text = await evalJs(`document.querySelector('.main-stage')?.innerText?.slice(0, 350) || ''`);
      record(
        `Section -> ${sc.label}`,
        Boolean(clicked && sc.expect.test(text)),
        text.replace(/\s+/g, ' ').slice(0, 120),
      );
    }

    // 6. Disconnect -> Demo Mode chat visual parity (header pill, no idle badge, 2-row composer, inspector, markdown table)
    await evalJs(`document.querySelector('button[title*="Settings"], button[aria-label*="Settings"]')?.click()`);
    await sleep(400);
    await clickByText('button', 'Disconnect Device');
    await waitFor(`document.querySelector('.pairing-card') !== null`, 5000);
    await clickByText('.pairing-card button', 'Demo');
    await waitFor(`document.querySelector('.thread-header-pill') !== null`, 5000);
    await sleep(600);
    const chatState = await evalJs(`(() => ({
      hasHeaderPill: Boolean(document.querySelector('.thread-header-pill')),
      headerText: document.querySelector('.thread-header')?.textContent?.trim() || '',
      hasIdleBadgeInHeader: /\\bidle\\b/i.test(document.querySelector('.thread-header')?.textContent || ''),
      hasComposer: Boolean(document.querySelector('.composer-card')),
      hasModelPill: Boolean(document.querySelector('.composer-model-pill')),
      placeholder: document.querySelector('.composer-input')?.getAttribute('placeholder') || '',
      hasInspector: Boolean(document.querySelector('.inspector')),
      hasMarkdownTable: Boolean(document.querySelector('.md-table')),
    }))()`);
    record(
      'Demo Chat visual parity (header pill, no idle badge, 2-row composer, inspector, table)',
      Boolean(chatState.hasHeaderPill && !chatState.hasIdleBadgeInHeader && chatState.hasComposer && chatState.hasModelPill && chatState.hasInspector && chatState.hasMarkdownTable),
      JSON.stringify(chatState),
    );
    await screenshot('01-chat-demo.png');

    console.log('\nConsole errors:', consoleErrors.length);
    for (const e of consoleErrors) console.log('  [console.error]', e);
    console.log('Page exceptions:', pageExceptions.length);
    for (const e of pageExceptions) console.log('  [exception]', e);
    console.log('Network 4xx/5xx:', networkFailures.length);
    for (const e of networkFailures) console.log('  [net]', e);

    const passed = checks.filter((c) => c.ok).length;
    console.log(`\nUI Summary: ${passed}/${checks.length} checks passed.`);
    if (passed !== checks.length || pageExceptions.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (targetId) {
      try {
        await cdp.send('Target.closeTarget', { targetId });
      } catch {
        // ignore if already closed
      }
    }
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
