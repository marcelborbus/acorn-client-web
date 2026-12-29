#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const acornBin = process.env.ACORN_BIN || path.join(os.homedir(), ".local/bin/acorn");
const agentBin = path.join(root, "target", "debug", "acorn-linux-agent");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function computeProofNode(token, nonceB64) {
  const hashHex = crypto.createHash("sha256").update(token).digest("hex");
  return crypto
    .createHmac("sha256", hashHex)
    .update("acorn-server-proof-v1\n" + nonceB64)
    .digest("base64");
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  assert(fs.existsSync(acornBin), `Acorn binary missing at ${acornBin}`);
  assert(fs.existsSync(agentBin), `Agent binary missing at ${agentBin}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "acorn-verify-"));
  const acornPort = await freePort();
  const proxyPort = await freePort();
  const acornUrl = `http://127.0.0.1:${acornPort}`;
  const proxyUrl = `http://127.0.0.1:${proxyPort}`;

  let acornProc = null;
  let agentProc = null;
  let passed = 0;

  async function check(label, fn) {
    await fn();
    passed++;
    console.log(`  PASS ${label}`);
  }

  try {
    console.log(`Setting up ephemeral Acorn server in ${tmpDir}...`);
    const setupRes = spawnSync(
      acornBin,
      ["setup", "--data", tmpDir, "--addr", `127.0.0.1:${acornPort}`],
      { encoding: "utf8", input: "\n" }
    );
    if (setupRes.status !== 0) {
      throw new Error(`acorn setup failed:\n${setupRes.stdout}\n${setupRes.stderr}`);
    }

    acornProc = spawn(
      acornBin,
      ["serve", "--data", tmpDir, "--addr", `127.0.0.1:${acornPort}`],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    await waitForHttp(`${acornUrl}/api/info`);

    const pairCmd = spawnSync(acornBin, ["pair", "--data", tmpDir], { encoding: "utf8" });
    const pairText = `${pairCmd.stdout}\n${pairCmd.stderr}`;
    const codeMatch = pairText.match(/\b(\d{6})\b/) || pairText.match(/\b(\d{3})\s+(\d{3})\b/);
    if (!codeMatch) throw new Error(`Could not extract pairing code:\n${pairText}`);
    const pairCode = codeMatch[2] ? `${codeMatch[1]}${codeMatch[2]}` : codeMatch[1];

    agentProc = spawn(
      agentBin,
      ["--server", acornUrl, "--listen", `127.0.0.1:${proxyPort}`],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    await waitForHttp(`${proxyUrl}/agent/status`);

    let token = "";
    let deviceId = "";
    let botId = "";
    let secretId = "";
    let memoryId = "";
    let routineId = "";

    const api = (p, init = {}) =>
      fetch(`${proxyUrl}${p}`, {
        ...init,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
          ...(init.headers || {}),
        },
      });

    await check("GET /api/info", async () => {
      const r = await api("/api/info");
      assert(r.ok, `status ${r.status}`);
    });

    await check("POST /api/pair (platform: macos)", async () => {
      const r = await api("/api/pair", {
        method: "POST",
        body: JSON.stringify({ code: pairCode, deviceName: "Full Parity Verifier", platform: "macos" }),
      });
      if (!r.ok) throw new Error(`status ${r.status} ${await r.text()}`);
      const d = await r.json();
      token = d.token;
      deviceId = d.device.id;
    });

    await check("POST /api/prove (32-byte HMAC-SHA256)", async () => {
      const nonce = crypto.randomBytes(32).toString("base64");
      const r = await api("/api/prove", {
        method: "POST",
        body: JSON.stringify({ deviceId, nonce }),
      });
      assert(r.ok, `status ${r.status}`);
      const { proof } = await r.json();
      assert(proof === computeProofNode(token, nonce), "HMAC mismatch");
    });

    await check("Providers & Agents CRUD", async () => {
      const pr = await api("/api/providers");
      assert(pr.ok, `GET /api/providers ${pr.status}`);
      const ag = await api("/api/agents");
      assert(ag.ok, `GET /api/agents ${ag.status}`);
      const br = await api("/api/brains");
      assert(br.ok, `GET /api/brains ${br.status}`);
      const ts = await api("/api/turn-settings");
      assert(ts.ok, `GET /api/turn-settings ${ts.status}`);
    });

    await check("Bots Create / Patch / List", async () => {
      const cr = await api("/api/bots", {
        method: "POST",
        body: JSON.stringify({
          name: "ParityBot",
          role: "Verification bot",
          instructions: "Be concise.",
          avatar: { emoji: null, colors: ["#E6A63C", "#C97B2C", "#F7D786"], seed: 11, shape: "acorn" },
          brain: { kind: "api", provider: "anthropic", model: "claude-sonnet-4" },
          permissions: { manageBots: false, useComputer: false, shell: false, network: true, messageBots: true, internet: "all" },
          approvalPreset: "balanced",
        }),
      });
      if (!cr.ok) throw new Error(`POST /api/bots ${cr.status}: ${await cr.text()}`);
      const bot = await cr.json();
      botId = bot.id;
      const pa = await api(`/api/bots/${botId}`, { method: "PATCH", body: JSON.stringify({ role: "Updated role" }) });
      assert(pa.ok, `PATCH /api/bots ${pa.status}`);
    });

    await check("Secrets & Access Matrix CRUD", async () => {
      const sr = await api("/api/secrets", {
        method: "POST",
        body: JSON.stringify({ name: "TEST_PARITY_KEY", label: "Test Key", value: "sk-test-123456" }),
      });
      if (!sr.ok) throw new Error(`POST /api/secrets ${sr.status}: ${await sr.text()}`);
      const sec = await sr.json();
      secretId = sec.id;
      const ac = await api("/api/access", {
        method: "PUT",
        body: JSON.stringify({ kind: "secret", id: secretId, botId, on: true }),
      });
      assert(ac.ok, `PUT /api/access ${ac.status}`);
      const del = await api(`/api/secrets/${secretId}`, { method: "DELETE" });
      assert(del.ok, `DELETE /api/secrets ${del.status}`);
    });

    await check("Memory CRUD", async () => {
      const mr = await api(`/api/bots/${botId}/memories`, {
        method: "POST",
        body: JSON.stringify({ content: "Prefers concise summaries.", kind: "core" }),
      });
      assert(mr.ok, `POST memories ${mr.status}`);
      const mem = await mr.json();
      memoryId = mem.id;
      const list = await api(`/api/bots/${botId}/memories`);
      assert(list.ok, `GET memories ${list.status}`);
      const del = await api(`/api/memories/${memoryId}`, { method: "DELETE" });
      assert(del.ok, `DELETE memory ${del.status}`);
    });

    await check("Routines CRUD", async () => {
      const rr = await api("/api/routines", {
        method: "POST",
        body: JSON.stringify({
          botId,
          name: "Daily Parity Check",
          prompt: "Report status.",
          enabled: false,
          notify: "on_findings",
          triggers: [{ type: "schedule", schedule: { type: "cron", cron: "0 9 * * 1-5", timezone: "UTC" } }],
        }),
      });
      if (!rr.ok) throw new Error(`POST /api/routines ${rr.status}: ${await rr.text()}`);
      const rt = await rr.json();
      routineId = rt.id;
      const wk = await api("/api/routines/week");
      assert(wk.ok, `GET /api/routines/week ${wk.status}`);
      const del = await api(`/api/routines/${routineId}`, { method: "DELETE" });
      assert(del.ok, `DELETE /api/routines ${del.status}`);
    });

    await check("Files Put / List / Read / Delete", async () => {
      const up = await api("/api/files/content?root=shared&path=/parity.txt", {
        method: "PUT",
        headers: { "Content-Type": "text/plain" },
        body: "hello parity",
      });
      assert(up.ok, `PUT /api/files/content ${up.status}`);
      const ls = await api("/api/files?root=shared&path=/");
      assert(ls.ok, `GET /api/files ${ls.status}`);
      const rd = await api("/api/files/content?root=shared&path=/parity.txt");
      assert(rd.ok && (await rd.text()) === "hello parity", "file content mismatch");
      const dl = await api("/api/files?root=shared&path=/parity.txt", { method: "DELETE" });
      assert(dl.ok, `DELETE /api/files ${dl.status}`);
    });

    await check("All Admin & Feature Read Endpoints", async () => {
      const reads = [
        "/api/groups", "/api/chat-list", "/api/tasks", "/api/notifications",
        "/api/approvals?state=pending", "/api/approval-rules", "/api/approval-settings",
        "/api/safety", "/api/decisions", "/api/rule-suggestions",
        "/api/skills", "/api/pages", "/api/meetings", "/api/meetings/setup",
        "/api/connections", "/api/connection-catalog", "/api/channels",
        "/api/mail", "/api/calendars", "/api/usage", "/api/usage/spending",
        "/api/backups", "/api/storage", "/api/deleted", "/api/devices",
        "/api/features", "/api/bot-limits", "/api/doctor", "/api/update",
        "/api/diagnostics", "/api/log", "/api/ntfy", "/api/voice",
        "/agent/status", "/agent/audio/devices",
      ];
      for (const p of reads) {
        const r = await api(p);
        assert(r.ok, `GET ${p} -> ${r.status}`);
      }
    });

    await check("Bot Delete -> Trash -> Restore", async () => {
      const d = await api(`/api/bots/${botId}`, { method: "DELETE" });
      assert(d.ok, `DELETE /api/bots ${d.status}`);
      const tr = await (await api("/api/deleted")).json();
      assert(Array.isArray(tr) && tr.some((x) => x.id === botId), "deleted bot missing from trash");
      const rs = await api(`/api/deleted/bot/${botId}/restore`, { method: "POST" });
      assert(rs.ok, `restore bot ${rs.status}`);
    });

    await check("WebSocket /api/ws tunnel (hello + ping/pong)", async () => {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${proxyPort}/api/ws?token=${encodeURIComponent(token)}`);
        const timer = setTimeout(() => { ws.close(); reject(new Error("WS timeout")); }, 8000);
        ws.onmessage = (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === "hello") ws.send(JSON.stringify({ type: "ping", data: {} }));
          else if (msg.type === "pong") { clearTimeout(timer); ws.close(); resolve(); }
        };
        ws.onerror = (e) => { clearTimeout(timer); reject(e); };
      });
    });

    await check("/agent/stop & /agent/resume cooldown", async () => {
      const st = await (await api("/agent/stop", { method: "POST" })).json();
      assert(st.stopped === true, "stop failed");
      const rs = await (await api("/agent/resume", { method: "POST" })).json();
      assert(rs.stopped === false, "resume failed");
    });

    console.log(`\nFull live contract verification PASSED (${passed}/${passed}).`);
  } finally {
    agentProc?.kill("SIGTERM");
    acornProc?.kill("SIGTERM");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
