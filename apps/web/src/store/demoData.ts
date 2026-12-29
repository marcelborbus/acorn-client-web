import type {
  AgentStatus,
  AudioDevice,
  Bot,
  Brain,
  ChatSummary,
  Group,
  Item,
  Meeting,
  MemoryItem,
  Page,
  QueuedMessage,
  Routine,
  ServerCheck,
  Skill,
  UsageReport,
} from '../api/types.ts';

export const DEMO_BOTS: Bot[] = [
  {
    id: 'bot-pip',
    name: 'Pip',
    handle: '@pip',
    description: 'Personal assistant',
    shape: 'acorn',
    colors: ['#E6A63C', '#C97B2C', '#F7D786'],
    seed: 11,
    state: 'idle',
    brainId: 'brain-claude',
    brainProvider: 'Claude Agent',
    brainLabel: 'Claude Opus 5 5 · high',
    voiceId: 'bright-tenor',
  },
  {
    id: 'bot-hazel',
    name: 'Scout',
    handle: '@scout',
    description: 'Research & restaurant finder',
    shape: 'fox',
    colors: ['#C96D33', '#E3A45B', '#6A3F2B'],
    seed: 0,
    state: 'idle',
    brainId: 'brain-claude',
    brainProvider: 'Claude Agent',
    brainLabel: 'Claude Opus 5 5 · medium',
    voiceId: 'warm-alto',
  },
  {
    id: 'bot-bramble',
    name: 'Juniper',
    handle: '@juniper',
    description: 'Systems engineering & inbox triage',
    shape: 'owl',
    colors: ['#9B5DE5', '#C89BF5', '#5A3288'],
    seed: 1,
    state: 'working',
    brainId: 'brain-gpt',
    brainProvider: 'OpenAI Codex',
    brainLabel: 'gpt-5-mini',
    voiceId: 'crisp-baritone',
  },
];

export const DEMO_GROUPS: Group[] = [
  {
    id: 'group-studio',
    name: 'Dinner crew',
    memberBotIds: ['bot-pip', 'bot-hazel'],
    description: 'Pip and Scout',
  },
];

export const DEMO_CHATS: ChatSummary[] = [
  {
    id: 'thread-studio',
    kind: 'group',
    targetId: 'group-studio',
    title: 'Dinner crew',
    preview: 'Pip and Scout',
    updatedAt: new Date(Date.now() - 2 * 60_000).toISOString(),
  },
  {
    id: 'thread-pip',
    kind: 'bot',
    targetId: 'bot-pip',
    title: 'Pip',
    preview: 'Book Lume and tell Lena 7:…',
    updatedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
    awaitingApproval: true,
    activeState: 'idle',
  },
  {
    id: 'thread-hazel',
    kind: 'bot',
    targetId: 'bot-hazel',
    title: 'Scout',
    preview: 'Trattoria Lume has a free table…',
    updatedAt: new Date(Date.now() - 60 * 60_000).toISOString(),
    activeState: 'idle',
  },
  {
    id: 'thread-bramble',
    kind: 'bot',
    targetId: 'bot-bramble',
    title: 'Juniper',
    preview: 'Three mails need an answer.',
    updatedAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
    unreadCount: 1,
    queuedCount: 1,
    activeState: 'working',
  },
];

export const DEMO_ITEMS: Record<string, Item[]> = {
  'thread-hazel': [
    {
      id: 'item-h1',
      threadId: 'thread-hazel',
      role: 'user',
      text: 'Summarize our cross-platform migration checklist and show me the exact `computeServerProof` formula.',
      createdAt: '2026-12-29T12:58:00.000Z',
      status: 'completed',
    },
    {
      id: 'item-h2',
      threadId: 'thread-hazel',
      role: 'assistant',
      botId: 'bot-hazel',
      thinking:
        'Cross-checking PROTOCOL.md invariants against the new TypeScript core. Verifying that server proof uses lowercase hex SHA-256 of the device token as the HMAC key.',
      text: `Here is the current migration status across the workspace:

- **Shared TS Core**: \`codeFence\`, \`rfc3339\`, \`screenGeometry\`, \`keyCombo\`, \`tangramShapes\`, and \`proof\` all run cleanly under Node 24.
- **WebGPU Avatars**: \`<acorn-tangram>\` renders all 7 classic tiles with spring transitions and automatic Canvas2D fallback.
- **Companion Safety**: \`acorn-linux-agent\` enforces the kill switch, 30 s cooldown, and self-PID guard.

\`\`\`ts
// Exact server-proof formula verified against Swift & Rust:
const keyHex = sha256HexLower(deviceToken);
const proof = base64(hmacSha256(keyHex, "acorn-server-proof-v1\\n" + nonceB64));
\`\`\`

I also queued one approval and one secret prompt below so you can test both interactive cards.`,
      toolCalls: [
        {
          id: 'tc-1',
          name: 'read_file',
          args: '{"path":"docs/MIGRATION_PLAN.md"}',
          result: 'Loaded 69 lines (Phase 0-3 complete, Phase 4 roadmap verified).',
          status: 'completed',
          durationMs: 42,
        },
        {
          id: 'tc-2',
          name: 'verify_vectors',
          args: '{"suite":"swift_golden"}',
          result: 'All differential checks passed.',
          status: 'completed',
          durationMs: 118,
        },
      ],
      createdAt: '2026-12-29T12:59:12.000Z',
      status: 'completed',
    },
    {
      id: 'item-h3',
      threadId: 'thread-hazel',
      role: 'assistant',
      botId: 'bot-hazel',
      text: 'Approval needed before launching the local Wayland screen capture test:',
      approval: {
        id: 'apr-1',
        kind: 'action',
        title: 'Capture desktop screenshot via grim',
        description: 'Takes one frame scaled to maxLongEdge = 1568 px and stores it in memory only.',
        command: 'grim -t png - | scale --max-long-edge 1568',
        status: 'pending',
        createdAt: '2026-12-29T13:01:00.000Z',
      },
      createdAt: '2026-12-29T13:01:00.000Z',
      status: 'completed',
    },
    {
      id: 'item-h4',
      threadId: 'thread-hazel',
      role: 'assistant',
      botId: 'bot-hazel',
      text: 'Optional: enter a LiveKit API token to connect to your live voice room instead of Demo simulation.',
      approval: {
        id: 'apr-2',
        kind: 'secret',
        title: 'Store LiveKit room token',
        description: 'Saved strictly in server vault; never written to logs or message history.',
        secretLabel: 'LiveKit Access Token',
        secretPlaceholder: 'eyJhbGciOiJIUzI1NiIs...',
        status: 'pending',
        createdAt: '2026-12-29T13:02:00.000Z',
      },
      createdAt: '2026-12-29T13:02:00.000Z',
      status: 'completed',
    },
  ],
  'thread-bramble': [
    {
      id: 'item-b1',
      threadId: 'thread-bramble',
      role: 'user',
      text: 'Double-check `ScreenGeometry` clamping on a 3456×2234 Retina display with origin (100, 50).',
      createdAt: '2026-12-29T12:45:00.000Z',
      status: 'completed',
    },
    {
      id: 'item-b2',
      threadId: 'thread-bramble',
      role: 'assistant',
      botId: 'bot-bramble',
      text: `Checked! On a \`1728×1117\` logical display at \`2×\` scale:

1. \`nativePixelSize\` = \`[3456, 2234]\`
2. \`imageSize\` = \`[1568, 1014]\` (long edge clamped to \`1568\`, never upscaling smaller displays)
3. \`screenPoint(x, y)\` uses pixel center \`+0.5\` and clamps strictly inside \`[100, 1827] × [50, 1166]\`.

~~~sh
cargo test -p acorn-core -- screen_geometry
~~~`,
      toolCalls: [
        {
          id: 'tc-b1',
          name: 'shell',
          args: '{"cmd":"cargo test -p acorn-core"}',
          result: 'test result: ok. 24 passed; 0 failed.',
          status: 'completed',
          durationMs: 410,
        },
      ],
      createdAt: '2026-12-29T12:48:00.000Z',
      status: 'completed',
    },
  ],
  'thread-pip': [
    {
      id: 'item-p-user1',
      threadId: 'thread-pip',
      role: 'user',
      text: 'What does Thursday look like?',
      createdAt: '2026-12-29T11:48:00.000Z',
      status: 'completed',
    },
    {
      id: 'item-p-tool1',
      threadId: 'thread-pip',
      role: 'assistant',
      botId: 'bot-pip',
      text: '',
      toolCalls: [
        {
          id: 'tc-cal',
          name: 'Search calendar',
          args: '{"day":"2026-12-31"}',
          result: 'Found 2 events: Design review (09:30), Lunch with Sam (13:00).',
          status: 'completed',
          durationMs: 140,
        },
      ],
      createdAt: '2026-12-29T11:48:05.000Z',
      status: 'completed',
    },
    {
      id: 'item-p-div',
      threadId: 'thread-pip',
      role: 'system',
      text: '',
      dividerLabel: 'New messages',
      createdAt: '2026-12-29T11:48:10.000Z',
      status: 'completed',
    },
    {
      id: 'item-p-table',
      threadId: 'thread-pip',
      role: 'assistant',
      botId: 'bot-pip',
      text: `Here's your **Thursday**:

| Time | What |
| --- | --- |
| 09:30 | Design review |
| 13:00 | Lunch with Sam |

Quiet afternoon.`,
      turnSummary: {
        durationLabel: '48s',
        toolCount: 4,
        modelLabel: 'Claude Opus 5 5',
        tokensLabel: '19.5k tokens',
      },
      createdAt: '2026-12-29T11:48:48.000Z',
      status: 'completed',
    },
    {
      id: 'item-p-user2',
      threadId: 'thread-pip',
      role: 'user',
      text: 'Book Lume and tell Lena 7:30 works.',
      createdAt: '2026-12-29T11:58:00.000Z',
      status: 'completed',
    },
    {
      id: 'item-p-apr',
      threadId: 'thread-pip',
      role: 'assistant',
      botId: 'bot-pip',
      text: '',
      approval: {
        id: 'apr-pip-1',
        kind: 'action',
        title: 'Pip wants to send email to Lena',
        description: 'Send reservation confirmation email.',
        risk: 'medium',
        details: 'To: lena@example.com\nSubject: Thursday\n\nHi Lena, Thursday at 7:30 works great.',
        timeLeftLabel: '27 min left',
        status: 'pending',
        createdAt: '2026-12-29T11:58:10.000Z',
      },
      createdAt: '2026-12-29T11:58:10.000Z',
      status: 'completed',
    },
  ],
  'thread-studio': [
    {
      id: 'item-g1',
      threadId: 'thread-studio',
      role: 'assistant',
      botId: 'bot-hazel',
      text: 'Welcome to the **Workshop Council** group thread. All three tangram bots can chime in here with shared thread context.',
      createdAt: '2026-12-29T10:12:00.000Z',
      status: 'completed',
    },
    {
      id: 'item-g2',
      threadId: 'thread-studio',
      role: 'assistant',
      botId: 'bot-bramble',
      text: 'Reminder: in live mode, the web client pairs with `platform: "macos"` so the unmodified Go server enables desktop presence seamlessly.',
      createdAt: '2026-12-29T10:15:00.000Z',
      status: 'completed',
    },
  ],
};

export const DEMO_QUEUE: Record<string, QueuedMessage[]> = {
  'thread-bramble': [
    {
      id: 'q-1',
      text: 'After tests finish, inspect PipeWire default sink sample rate.',
      createdAt: '2026-12-29T12:49:00.000Z',
    },
  ],
};

export const DEMO_BRAINS: Brain[] = [
  { id: 'brain-claude', name: 'Primary Reasoning', provider: 'Anthropic', model: 'claude-sonnet-4', isDefault: true, status: 'ok' },
  { id: 'brain-gpt', name: 'Fast Coding', provider: 'OpenAI', model: 'gpt-5-mini', status: 'ok' },
  { id: 'brain-local', name: 'Local Companion', provider: 'Ollama', model: 'qwen3:14b', status: 'degraded' },
];

export const DEMO_MEMORIES: MemoryItem[] = [
  { id: 'mem-p1', key: 'core', content: 'Prefers short answers.', botId: 'bot-pip', pinned: true, updatedAt: '2026-12-29T08:00:00.000Z' },
  { id: 'mem-p2', key: 'fact', content: 'Lena likes pasta.', botId: 'bot-pip', updatedAt: '2026-12-28T19:22:00.000Z' },
  { id: 'mem-p3', key: 'fact', content: 'Lives in Berlin.', botId: 'bot-pip', updatedAt: '2026-12-27T14:10:00.000Z' },
  { id: 'mem-1', key: 'preferred_theme', content: 'Uses Acorn warm paper light theme during daytime and Quiet dark at night.', botId: 'bot-hazel', updatedAt: '2026-12-29T08:00:00.000Z' },
  { id: 'mem-2', key: 'linux_display', content: 'Fedora workstation running Wayland with PipeWire audio stack.', botId: 'bot-bramble', updatedAt: '2026-12-28T19:22:00.000Z' },
];

export const DEMO_ROUTINES: Routine[] = [
  { id: 'rt-1', name: 'Morning briefing', schedule: 'Schedule', nextRunLabel: 'in 1d', botId: 'bot-pip', enabled: true, lastRunAt: '2026-12-29T07:00:00.000Z', nextRunAt: '2026-12-30T07:00:00.000Z', prompt: 'Summarize open priorities and meetings.' },
  { id: 'rt-2', name: 'Nightly Doctor Check', schedule: '30 23 * * *', botId: 'bot-bramble', enabled: true, lastRunAt: '2026-12-28T22:30:00.000Z', nextRunAt: '2026-12-29T22:30:00.000Z', prompt: 'Run server health checks and report warnings.' },
  { id: 'rt-3', name: 'Weekly Notes Rollup', schedule: '0 16 * * 5', botId: 'bot-hazel', enabled: false, prompt: 'Consolidate meeting action items into a Markdown page.' },
];

export const DEMO_SKILLS: Skill[] = [
  { id: 'sk-1', name: 'code-fence-review', description: 'Validates fenced code blocks and diff formatting', enabled: true, version: '1.2.0' },
  { id: 'sk-2', name: 'wayland-screen', description: 'Captures displays clamped to 1568px long edge', enabled: true, version: '0.9.1' },
  { id: 'sk-3', name: 'meeting-scribe', description: 'Turns dual-track recordings into structured action items', enabled: true, version: '1.0.4' },
  { id: 'sk-4', name: 'page-sandbox', description: 'Publishes interactive HTML dashboards via iframe bridge', enabled: true, version: '1.1.0' },
];

export const DEMO_PAGES: Page[] = [
  {
    id: 'page-overview',
    title: 'Client Architecture Notes',
    kind: 'markdown',
    updatedAt: '2026-12-29T12:15:00.000Z',
    content: `# Acorn Web Client Architecture

All shared protocol math lives in pure TypeScript under \`src/core/\` with **zero DOM dependencies** so Node 24 can execute \`scripts/diff-cli.ts\` directly.

\`\`\`acorn
{"widget":"status-summary","coreModules":6,"themes":3,"renderer":"webgpu+canvas2d"}
\`\`\`

## Security Boundaries
- Markdown output is rendered as safe React elements — raw HTML is never injected.
- HTML pages run inside \`<iframe sandbox="allow-scripts">\` with strict Content-Security-Policy meta rules.
- Linux computer use enforces a kill switch, 30 s cooldown, and self-PID guard.`,
  },
  {
    id: 'page-dashboard',
    title: 'Interactive Task Board (HTML Sandbox)',
    kind: 'html',
    updatedAt: '2026-12-29T11:25:00.000Z',
    data: { completed: 5, total: 6, mode: 'Demo Mode' },
    content: `<!doctype html>
<html>
<head>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #fbf8f3; color: #2b2118; }
    .card { background: #fff; border: 1px solid #e4d8c8; border-radius: 14px; padding: 18px; box-shadow: 0 2px 10px rgba(0,0,0,.04); }
    h2 { margin: 0 0 8px; font-size: 18px; }
    .bar { height: 10px; background: #efe6d8; border-radius: 99px; overflow: hidden; margin: 12px 0; }
    .fill { height: 100%; background: linear-gradient(90deg, #c96d33, #e3a45b); width: 83%; transition: width 0.3s; }
    button { background: #c96d33; color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
    button:hover { background: #b15b25; }
    .log { margin-top: 12px; font-size: 12px; color: #6e5a47; font-family: monospace; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Acorn Migration Progress</h2>
    <p id="status">Loading page data via postMessage bridge…</p>
    <div class="bar"><div class="fill" id="fill"></div></div>
    <button id="ping">Send acorn.action('refresh_status')</button>
    <div class="log" id="log"></div>
  </div>
  <script>
    const status = document.getElementById('status');
    const log = document.getElementById('log');
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'acorn.data.snapshot') {
        const d = e.data.payload || {};
        status.textContent = d.completed + ' / ' + d.total + ' milestones done (' + (d.mode || 'Live') + ')';
        document.getElementById('fill').style.width = Math.round((d.completed / Math.max(1, d.total)) * 100) + '%';
      }
      if (e.data && e.data.type === 'acorn.action.ack') {
        log.textContent = 'Host replied: ' + JSON.stringify(e.data.payload);
      }
    });
    window.parent.postMessage({ type: 'acorn.data.get' }, '*');
    document.getElementById('ping').addEventListener('click', () => {
      window.parent.postMessage({ type: 'acorn.action', name: 'refresh_status', payload: { at: new Date().toISOString() } }, '*');
    });
  </script>
</body>
</html>`,
  },
];

export const DEMO_MEETINGS: Meeting[] = [
  {
    id: 'mtg-1',
    title: 'Web Client & Linux Companion Sync',
    startedAt: '2026-12-29T09:30:00.000Z',
    durationSec: 1840,
    notes: 'Agreed to ship the Web Client with Shoelace Web Components, a WebGPU `<acorn-tangram>` custom element (with Canvas2D fallback), and same-origin proxying through `acorn-linux-agent` to avoid CORS friction with the unmodified Go server.',
    transcript: [
      { speaker: 'Marcel', time: '00:12', text: 'Let us keep the TypeScript core dependency-free so Node can run diff-cli directly.' },
      { speaker: 'Hazel', time: '00:28', text: 'Confirmed — codeFence, rfc3339, screenGeometry, keyCombo, tangramShapes, and proof stay pure.' },
      { speaker: 'Bramble', time: '01:04', text: 'For Wayland capture, we will clamp the long edge to 1568 pixels and enforce a 30-second emergency stop cooldown.' },
    ],
    actions: [
      { id: 'act-1', text: 'Add WebGPU shader + Canvas2D fallback to <acorn-tangram>', owner: 'Pip', done: true },
      { id: 'act-2', text: 'Wire dual-track browser meeting recorder to /api/meetings/*', owner: 'Hazel', done: true },
      { id: 'act-3', text: 'Run differential verification against Swift golden vectors', owner: 'Bramble', done: false },
    ],
  },
];

export const DEMO_USAGE: UsageReport = {
  period: 'December 2026',
  totalInputTokens: 1_248_900,
  totalOutputTokens: 312_400,
  totalCostUsd: 8.42,
  byModel: [
    { model: 'claude-sonnet-4', inputTokens: 780_000, outputTokens: 210_000, costUsd: 5.49, turns: 164 },
    { model: 'gpt-5-mini', inputTokens: 390_500, outputTokens: 84_200, costUsd: 2.93, turns: 229 },
    { model: 'qwen3:14b (local)', inputTokens: 78_400, outputTokens: 18_200, costUsd: 0.0, turns: 48 },
  ],
};

export const DEMO_DOCTOR: ServerCheck[] = [
  { name: 'Go Acorn Server Reachability', status: 'pass', detail: 'Simulated in Demo Mode (proxy target http://127.0.0.1:7780)' },
  { name: 'Server Proof (HMAC-SHA256)', status: 'pass', detail: 'Web Crypto SubtleCrypto available and verified' },
  { name: 'Tangram Renderer', status: 'pass', detail: 'WebGPU adapter probed at runtime with automatic Canvas2D fallback' },
  { name: 'LiveKit Voice Transport', status: 'warn', detail: 'No live room configured — Voice Mode will use interactive Demo simulation' },
];

export const DEMO_AGENT_STATUS: AgentStatus = {
  online: true,
  platform: 'linux',
  displayServer: 'wayland',
  isEnabled: true,
  cooldownRemainingMs: 0,
  allowedActions: ['screenshot', 'click', 'move', 'scroll', 'type', 'key', 'shell', 'read_file'],
  pid: 41820,
  recentLog: [
    { id: 'log-1', timestamp: '2026-12-29T13:01:12.000Z', action: 'screenshot', summary: 'Captured 1568×1014 frame via grim', outcome: 'allowed' },
    { id: 'log-2', timestamp: '2026-12-29T12:57:04.000Z', action: 'type', summary: 'Typed 18 characters (content redacted)', outcome: 'allowed' },
    { id: 'log-3', timestamp: '2026-12-29T12:50:41.000Z', action: 'focus_pid', summary: 'Refused self-PID target (41820)', outcome: 'blocked' },
  ],
};

export const DEMO_AUDIO_DEVICES: AudioDevice[] = [
  { id: 'alsa_input.usb-acorn-mic', name: 'USB Condenser Microphone (PipeWire)', kind: 'source', isDefault: true, description: '48 kHz • Mono • Echo-cancelled' },
  { id: 'alsa_output.pci-analog', name: 'Built-in Audio Analog Stereo', kind: 'sink', isDefault: true, description: '48 kHz • Stereo' },
  { id: 'bluez_output.headphones', name: 'Bluetooth Studio Headphones', kind: 'sink', isDefault: false, description: 'AAC • Standby' },
];
