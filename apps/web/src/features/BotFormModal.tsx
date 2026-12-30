import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CopyPlus,
  Download,
  Edit3,
  Globe,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  AgentInfo,
  Bot,
  BotInput,
  BotInternetInfo,
  BotLimits,
  BotPermissions,
  BotTemplate,
  BrainSpec,
  ChiefState,
  InstructionVersion,
  ModelInfo,
  ProviderInfo,
  ToldItem,
  WorkItem,
} from '../api/types.ts';
import { TangramAvatar } from '../components/TangramAvatar.tsx';
import { TANGRAM_SHAPES } from '../core/tangramShapes.ts';

export interface BotFormModalProps {
  open: boolean;
  bot: Bot | null;
  client: AcornClient;
  demoMode: boolean;
  onClose: () => void;
  onSaved: (bot: Bot) => void;
  onDeleted?: (botId: string) => void;
}

type ModalTab = 'general' | 'permissions' | 'limits' | 'chief';

const COLOR_PRESETS: { label: string; colors: string[] }[] = [
  { label: 'Acorn', colors: ['#C96D33', '#E3A45B', '#6A3F2B'] },
  { label: 'Forest', colors: ['#3E8E56', '#7CC28D', '#244F34'] },
  { label: 'Ocean', colors: ['#2F5E8E', '#6AA1D6', '#1B3654'] },
  { label: 'Plum', colors: ['#8C5EB8', '#C39BE8', '#4A2E66'] },
  { label: 'Berry', colors: ['#B4342D', '#E87E78', '#5E1B18'] },
  { label: 'Amber', colors: ['#C4842D', '#F0C06D', '#664112'] },
];

const DEFAULT_PERMISSIONS: BotPermissions = {
  manageBots: false,
  useComputer: false,
  shell: true,
  network: true,
  messageBots: true,
  internet: 'all',
  sites: [],
};

const DEMO_TEMPLATES: BotTemplate[] = [
  {
    id: 'coder',
    name: 'Code Partner',
    role: 'Reviews PRs, writes code & fixes CI',
    instructions: 'Be concise, cite exact file paths, and ask before destructive shell commands.',
    avatar: { shape: 'fox', colors: ['#C96D33', '#E3A45B', '#6A3F2B'], seed: 1 },
    permissions: { ...DEFAULT_PERMISSIONS, shell: true, network: true },
  },
  {
    id: 'researcher',
    name: 'Research Analyst',
    role: 'Synthesizes docs, notes & web sources',
    instructions: 'Always link sources and highlight open questions.',
    avatar: { shape: 'owl', colors: ['#2F5E8E', '#6AA1D6', '#1B3654'], seed: 2 },
    permissions: { ...DEFAULT_PERMISSIONS, shell: false, internet: 'all' },
  },
  {
    id: 'ops',
    name: 'Chief of Staff',
    role: 'Tracks open work, briefings & priorities',
    instructions: 'Keep updates brief and surface blockers early.',
    avatar: { shape: 'crown', colors: ['#8C5EB8', '#C39BE8', '#4A2E66'], seed: 3 },
    permissions: { ...DEFAULT_PERMISSIONS, messageBots: true },
  },
];

function brainSpecValue(spec: BrainSpec | undefined): string {
  if (!spec) return '';
  if (spec.kind === 'acp') return `acp|${spec.agentId ?? ''}|${spec.model ?? ''}`;
  return `api|${spec.provider ?? ''}|${spec.model ?? ''}`;
}

function parseBrainSpecValue(val: string): BrainSpec | undefined {
  if (!val) return undefined;
  const [kind, owner, model] = val.split('|');
  if (kind === 'acp') return { kind: 'acp', agentId: owner || undefined, model: model || undefined };
  if (kind === 'api') return { kind: 'api', provider: owner || undefined, model: model || undefined };
  return undefined;
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function BotFormModal({
  open,
  bot,
  client,
  demoMode,
  onClose,
  onSaved,
  onDeleted,
}: BotFormModalProps) {
  const isEdit = bot !== null;
  const [tab, setTab] = useState<ModalTab>('general');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reference data
  const [templates, setTemplates] = useState<BotTemplate[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);

  // General fields
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [instructions, setInstructions] = useState('');
  const [shape, setShape] = useState<string>('acorn');
  const [colors, setColors] = useState<string[]>(COLOR_PRESETS[0].colors);
  const [seed, setSeed] = useState<number>(0);
  const [brainVal, setBrainVal] = useState('');
  const [approvalPreset, setApprovalPreset] = useState<'careful' | 'balanced' | 'autonomous'>('balanced');

  // Permissions & Internet
  const [permissions, setPermissions] = useState<BotPermissions>(DEFAULT_PERMISSIONS);
  const [newSite, setNewSite] = useState('');
  const [internetInfo, setInternetInfo] = useState<BotInternetInfo | null>(null);

  // Limits & History
  const [limits, setLimits] = useState<BotLimits>({});
  const [history, setHistory] = useState<InstructionVersion[]>([]);

  // Chief of Staff
  const [chief, setChief] = useState<ChiefState | null>(null);
  const [openWork, setOpenWork] = useState<WorkItem[]>([]);
  const [closedWork, setClosedWork] = useState<WorkItem[]>([]);
  const [lessons, setLessons] = useState<{ id: string; text: string }[]>([]);
  const [toldItems, setToldItems] = useState<ToldItem[]>([]);
  const [newWorkWhat, setNewWorkWhat] = useState('');
  const [newWorkWho, setNewWorkWho] = useState('');
  const [newWorkOwner, setNewWorkOwner] = useState<'user' | 'other' | 'bot'>('user');
  const [newWorkDue, setNewWorkDue] = useState('');
  const [editingWorkId, setEditingWorkId] = useState<string | null>(null);
  const [editWorkDraft, setEditWorkDraft] = useState<{ what: string; who: string; owner: 'user' | 'other' | 'bot'; due: string }>({
    what: '',
    who: '',
    owner: 'user',
    due: '',
  });

  const initializeForm = useCallback(() => {
    setTab('general');
    setError(null);
    setNotice(null);
    setConfirmDelete(false);
    setNewSite('');
    setNewWorkWhat('');
    setNewWorkWho('');
    setNewWorkDue('');
    setEditingWorkId(null);

    if (bot) {
      setName(bot.name);
      setRole(bot.description ?? '');
      setInstructions(bot.systemPrompt ?? '');
      setShape(bot.shape || 'acorn');
      setColors(bot.colors?.length ? bot.colors : COLOR_PRESETS[0].colors);
      setSeed(bot.seed ?? 0);
      setBrainVal(brainSpecValue(bot.brain));
      setApprovalPreset(bot.approvalPreset ?? 'balanced');
      setPermissions({
        ...DEFAULT_PERMISSIONS,
        ...(bot.permissions ?? {}),
        sites: bot.permissions?.sites ? [...bot.permissions.sites] : [],
      });
      setLimits(bot.limits ? { ...bot.limits } : {});
    } else {
      setName('');
      setRole('');
      setInstructions('');
      setShape('acorn');
      setColors(COLOR_PRESETS[0].colors);
      setSeed(Math.floor(Math.random() * 1000));
      setBrainVal('');
      setApprovalPreset('balanced');
      setPermissions({ ...DEFAULT_PERMISSIONS, sites: [] });
      setLimits({});
      setInternetInfo(null);
      setHistory([]);
      setChief(null);
      setOpenWork([]);
      setClosedWork([]);
      setLessons([]);
      setToldItems([]);
    }
  }, [bot]);

  useEffect(() => {
    if (!open) return;
    initializeForm();

    let cancelled = false;
    const loadMeta = async () => {
      if (demoMode) {
        setTemplates(DEMO_TEMPLATES);
        setAgents([
          {
            id: 'claude-code',
            name: 'Claude Code',
            description: 'Anthropic ACP agent',
            version: '1.4.2',
            installed: true,
            installing: false,
            auth: 'ok',
            ready: true,
            models: [{ id: 'claude-sonnet-4', name: 'Claude Sonnet 4' }],
          },
        ]);
        setProviders([
          {
            id: 'openai',
            name: 'OpenAI',
            kind: 'openai',
            purpose: 'brain',
            configured: true,
            models: [{ id: 'gpt-4.1', name: 'GPT-4.1' }],
          },
        ]);
        if (bot) {
          setInternetInfo({ commands: true, brain: ['api.anthropic.com'], brainKnown: true });
          setHistory([
            {
              version: 2,
              text: bot.systemPrompt || 'Current instructions.',
              author: { kind: 'user', name: 'You' },
              createdAt: new Date().toISOString(),
            },
            {
              version: 1,
              text: 'Initial assistant instructions.',
              author: { kind: 'system', name: 'Template' },
              createdAt: new Date(Date.now() - 86400000).toISOString(),
            },
          ]);
          setChief({
            botId: bot.id,
            on: false,
            workList: true,
            briefAt: '09:00',
            budget: 5,
            quietFrom: '22:00',
            quietTo: '07:30',
            mail: 0,
            calendar: false,
            open: 1,
          });
          setOpenWork([
            {
              id: 'demo-work-1',
              botId: bot.id,
              what: 'Review quarterly summary draft',
              who: 'Team',
              owner: 'user',
              due: 'Fri',
              state: 'open',
            },
          ]);
          setClosedWork([]);
          setLessons([
            { id: 'demo-lesson-1', text: 'Send morning briefs as concise bullet points before 09:00.' },
          ]);
          setToldItems([
            {
              id: 'demo-told-1',
              title: 'Daily brief delivered',
              text: '3 open PRs need review before release.',
              state: 'brief',
              at: new Date().toISOString(),
            },
          ]);
        }
        return;
      }

      try {
        const [tplRes, brainsRes] = await Promise.all([
          client.getBotTemplates(),
          client.getBrainsRaw(),
        ]);
        if (!cancelled) {
          setTemplates(tplRes);
          setAgents(brainsRes.agents ?? []);
          setProviders(brainsRes.providers ?? []);
        }
      } catch (err) {
        if (!cancelled) setError(`Failed to load templates/brains: ${errMsg(err)}`);
      }

      if (bot) {
        const [inetRes, histRes, chiefRes, workRes, toldRes] = await Promise.allSettled([
          client.getBotInternet(bot.id),
          client.getInstructionHistory(bot.id),
          client.getChief(bot.id),
          client.getChiefWork(bot.id),
          client.getChiefTold(bot.id),
        ]);
        if (cancelled) return;
        if (inetRes.status === 'fulfilled') setInternetInfo(inetRes.value);
        if (histRes.status === 'fulfilled') setHistory(histRes.value);
        if (chiefRes.status === 'fulfilled') {
          setChief(chiefRes.value);
          const rawLessons = (chiefRes.value as ChiefState & { lessons?: unknown[] }).lessons;
          if (Array.isArray(rawLessons)) {
            setLessons(
              rawLessons.map((l, idx) => {
                const rec = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
                return {
                  id: String(rec.id ?? `lesson-${idx}`),
                  text: String(rec.text ?? rec.lesson ?? rec.summary ?? rec.content ?? JSON.stringify(l)),
                };
              }),
            );
          } else {
            setLessons([]);
          }
        }
        if (workRes.status === 'fulfilled') {
          setOpenWork(workRes.value.open ?? []);
          setClosedWork(workRes.value.closed ?? []);
        }
        if (toldRes.status === 'fulfilled') {
          setToldItems(toldRes.value.told ?? []);
        }
      }
    };

    void loadMeta();
    return () => {
      cancelled = true;
    };
  }, [open, bot, client, demoMode, initializeForm]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const brainOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    for (const a of agents) {
      if (!a.installed && !a.ready) continue;
      const models = a.models.length > 0 ? a.models : [{ id: 'default', name: 'default' }];
      for (const m of models) {
        opts.push({
          value: `acp|${a.id}|${m.id}`,
          label: `${a.name} · ${m.name || m.id} (ACP)`,
        });
      }
    }
    for (const p of providers) {
      if (p.purpose !== 'brain' || !p.configured) continue;
      for (const m of p.models) {
        opts.push({
          value: `api|${p.id}|${m.id}`,
          label: `${p.name} · ${m.name || m.id} (API)`,
        });
      }
    }
    return opts;
  }, [agents, providers]);

  if (!open) return null;

  const applyTemplate = (tpl: BotTemplate) => {
    setName(tpl.name);
    setRole(tpl.role);
    setInstructions(tpl.instructions);
    if (tpl.avatar.shape) setShape(tpl.avatar.shape);
    if (tpl.avatar.colors?.length) setColors(tpl.avatar.colors);
    if (typeof tpl.avatar.seed === 'number') setSeed(tpl.avatar.seed);
    if (tpl.permissions) {
      setPermissions({
        ...DEFAULT_PERMISSIONS,
        ...tpl.permissions,
        sites: tpl.permissions.sites ? [...tpl.permissions.sites] : [],
      });
    }
  };

  const buildInput = (): BotInput => ({
    name: name.trim(),
    role: role.trim(),
    instructions,
    avatar: { shape, colors, seed },
    brain: parseBrainSpecValue(brainVal),
    permissions,
    approvalPreset,
    limits,
  });

  const handleSave = async () => {
    setError(null);
    if (!name.trim()) {
      setTab('general');
      setError('Bot name is required.');
      return;
    }
    setSaving(true);
    try {
      const input = buildInput();
      if (demoMode) {
        const saved: Bot = {
          id: bot?.id ?? `demo-bot-${Date.now()}`,
          name: input.name || 'New Bot',
          description: input.role,
          systemPrompt: input.instructions,
          shape,
          colors,
          seed,
          state: bot?.state ?? 'idle',
          brain: input.brain,
          brainLabel: input.brain?.model,
          brainProvider: input.brain?.agentId ?? input.brain?.provider,
          permissions,
          approvalPreset,
          limits,
          lastActivityAt: new Date().toISOString(),
        };
        onSaved(saved);
        onClose();
        return;
      }

      const saved = bot
        ? await client.updateBot(bot.id, input)
        : await client.createBot(input);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(`Failed to save bot: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!bot) return;
    setError(null);
    setSaving(true);
    try {
      if (demoMode) {
        onSaved({ ...bot, id: `demo-bot-${Date.now()}`, name: `${bot.name} Copy` });
        onClose();
        return;
      }
      const dup = await client.duplicateBot(bot.id, `${bot.name} Copy`, true);
      onSaved(dup);
      onClose();
    } catch (err) {
      setError(`Failed to duplicate bot: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!bot) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (!demoMode) await client.deleteBot(bot.id);
      onDeleted?.(bot.id);
      onClose();
    } catch (err) {
      setError(`Failed to delete bot: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSaving(true);
    try {
      if (demoMode) {
        const importedBot: Bot = {
          id: `demo-import-${Date.now()}`,
          name: file.name.replace(/\.acornbot$/i, '') || 'Imported Bot',
          description: 'Imported from .acornbot archive (Demo)',
          shape: 'gem',
          colors: COLOR_PRESETS[2].colors,
          seed: 42,
          state: 'idle',
        };
        onSaved(importedBot);
        onClose();
        return;
      }
      const preview = await client.importBotFile(file);
      const installed = await client.installBotImport(preview.id, {});
      onSaved(installed);
      onClose();
    } catch (err) {
      setError(`Failed to import .acornbot: ${errMsg(err)}`);
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddSite = () => {
    const cleaned = newSite.trim();
    if (!cleaned) return;
    setPermissions((prev) => ({
      ...prev,
      sites: Array.from(new Set([...(prev.sites ?? []), cleaned])),
    }));
    setNewSite('');
  };

  const handleRestoreVersion = async (version: number) => {
    if (!bot) return;
    setError(null);
    setSaving(true);
    try {
      if (demoMode) {
        const hit = history.find((h) => h.version === version);
        if (hit) setInstructions(hit.text);
        return;
      }
      const updated = await client.restoreInstructions(bot.id, version);
      setInstructions(updated.systemPrompt ?? '');
      const hist = await client.getInstructionHistory(bot.id);
      setHistory(hist);
    } catch (err) {
      setError(`Failed to restore version ${version}: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChief = async () => {
    if (!bot || !chief) return;
    setError(null);
    setSaving(true);
    try {
      if (!demoMode) {
        const updated = await client.putChief(bot.id, {
          on: chief.on,
          workList: chief.workList,
          briefAt: chief.briefAt,
          budget: chief.budget,
          quietFrom: chief.quietFrom,
          quietTo: chief.quietTo,
        });
        setChief(updated);
      }
    } catch (err) {
      setError(`Failed to save Chief of Staff settings: ${errMsg(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportBot = async () => {
    if (!bot) return;
    setError(null);
    setNotice(null);
    if (demoMode) {
      setNotice(`Demo mode: would export "${bot.name}.acornbot".`);
      return;
    }
    setExporting(true);
    try {
      await client.previewBotShare(bot.id);
      const blob = await client.shareBot(bot.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = bot.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-|-$/g, '') || 'bot';
      a.href = url;
      a.download = `${safeName}.acornbot`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${safeName}.acornbot.`);
    } catch (err) {
      setError(`Failed to export bot: ${errMsg(err)}`);
    } finally {
      setExporting(false);
    }
  };

  const mapModels = (raw: Record<string, unknown>[]): ModelInfo[] =>
    raw.map((m) => ({
      id: String(m.id ?? m.model ?? m.name ?? ''),
      name: String(m.name ?? m.id ?? m.model ?? ''),
      description: typeof m.description === 'string' ? m.description : null,
      contextWindow: typeof m.contextWindow === 'number' ? m.contextWindow : null,
    })).filter((m) => m.id.length > 0);

  const handleRefreshModels = async () => {
    setError(null);
    setNotice(null);
    if (demoMode) {
      setNotice('Demo mode: models refreshed.');
      return;
    }
    const spec = parseBrainSpecValue(brainVal);
    setRefreshingModels(true);
    try {
      if (spec?.kind === 'acp' && spec.agentId) {
        const models = mapModels(await client.getAgentModels(spec.agentId));
        setAgents((prev) => prev.map((a) => (a.id === spec.agentId ? { ...a, models } : a)));
        setNotice(`Refreshed ${models.length} model(s) for ${spec.agentId}.`);
      } else if (spec?.kind === 'api' && spec.provider) {
        const models = mapModels(await client.getProviderModels(spec.provider));
        setProviders((prev) => prev.map((p) => (p.id === spec.provider ? { ...p, models } : p)));
        setNotice(`Refreshed ${models.length} model(s) for ${spec.provider}.`);
      } else {
        const acpTargets = agents.filter((a) => a.installed || a.ready);
        const apiTargets = providers.filter((p) => p.purpose === 'brain' && p.configured);
        const [acpRes, apiRes] = await Promise.all([
          Promise.allSettled(acpTargets.map(async (a) => ({ id: a.id, models: mapModels(await client.getAgentModels(a.id)) }))),
          Promise.allSettled(apiTargets.map(async (p) => ({ id: p.id, models: mapModels(await client.getProviderModels(p.id)) }))),
        ]);
        const acpMap = new Map<string, ModelInfo[]>();
        for (const r of acpRes) if (r.status === 'fulfilled') acpMap.set(r.value.id, r.value.models);
        const apiMap = new Map<string, ModelInfo[]>();
        for (const r of apiRes) if (r.status === 'fulfilled') apiMap.set(r.value.id, r.value.models);
        setAgents((prev) => prev.map((a) => (acpMap.has(a.id) ? { ...a, models: acpMap.get(a.id)! } : a)));
        setProviders((prev) => prev.map((p) => (apiMap.has(p.id) ? { ...p, models: apiMap.get(p.id)! } : p)));
        setNotice(`Refreshed models for ${acpMap.size + apiMap.size} brain(s).`);
      }
    } catch (err) {
      setError(`Failed to refresh models: ${errMsg(err)}`);
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleToggleWorkState = async (item: WorkItem) => {
    if (!bot) return;
    const nextState: WorkItem['state'] = item.state === 'done' ? 'open' : 'done';
    setError(null);
    try {
      const updated = demoMode
        ? { ...item, state: nextState }
        : await client.patchChiefWork(bot.id, item.id, { state: nextState });
      if (nextState === 'done') {
        setOpenWork((prev) => prev.filter((w) => w.id !== item.id));
        setClosedWork((prev) => [updated, ...prev.filter((w) => w.id !== item.id)]);
      } else {
        setClosedWork((prev) => prev.filter((w) => w.id !== item.id));
        setOpenWork((prev) => [updated, ...prev.filter((w) => w.id !== item.id)]);
      }
    } catch (err) {
      setError(`Failed to update work item: ${errMsg(err)}`);
    }
  };

  const handleSaveWorkEdit = async (item: WorkItem) => {
    if (!bot || !editWorkDraft.what.trim()) return;
    setError(null);
    const patch = {
      what: editWorkDraft.what.trim(),
      who: editWorkDraft.who.trim() || undefined,
      owner: editWorkDraft.owner,
      due: editWorkDraft.due.trim() || undefined,
    };
    try {
      const updated = demoMode
        ? { ...item, ...patch }
        : await client.patchChiefWork(bot.id, item.id, patch);
      setOpenWork((prev) => prev.map((w) => (w.id === item.id ? updated : w)));
      setEditingWorkId(null);
    } catch (err) {
      setError(`Failed to save work item: ${errMsg(err)}`);
    }
  };

  const handleDeleteWork = async (workId: string) => {
    if (!bot) return;
    setError(null);
    try {
      if (!demoMode) await client.deleteChiefWork(bot.id, workId);
      setOpenWork((prev) => prev.filter((w) => w.id !== workId));
      setClosedWork((prev) => prev.filter((w) => w.id !== workId));
    } catch (err) {
      setError(`Failed to delete work item: ${errMsg(err)}`);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!bot) return;
    setError(null);
    try {
      if (!demoMode) await client.deleteChiefLesson(bot.id, lessonId);
      setLessons((prev) => prev.filter((l) => l.id !== lessonId));
    } catch (err) {
      setError(`Failed to delete lesson: ${errMsg(err)}`);
    }
  };

  const handleToldFeedback = async (toldId: string, up: boolean) => {
    setError(null);
    const value = up ? 'up' : 'down';
    try {
      if (!demoMode) {
        await client.sendChiefFeedback(toldId, { helpful: up, feedback: value });
      }
      setToldItems((prev) => prev.map((t) => (t.id === toldId ? { ...t, feedback: value } : t)));
    } catch (err) {
      setError(`Failed to send feedback: ${errMsg(err)}`);
    }
  };

  const handleAddWork = async () => {
    if (!bot || !newWorkWhat.trim()) return;
    setError(null);
    try {
      if (demoMode) {
        setOpenWork((prev) => [
          {
            id: `demo-work-${Date.now()}`,
            botId: bot.id,
            what: newWorkWhat.trim(),
            who: newWorkWho.trim() || undefined,
            owner: newWorkOwner,
            due: newWorkDue.trim() || undefined,
            state: 'open',
          },
          ...prev,
        ]);
      } else {
        const created = await client.addChiefWork(bot.id, {
          what: newWorkWhat.trim(),
          who: newWorkWho.trim() || undefined,
          owner: newWorkOwner,
          due: newWorkDue.trim() || undefined,
        });
        setOpenWork((prev) => [created, ...prev]);
      }
      setNewWorkWhat('');
      setNewWorkWho('');
      setNewWorkDue('');
    } catch (err) {
      setError(`Failed to add work item: ${errMsg(err)}`);
    }
  };

  const tabs: { id: ModalTab; label: string }[] = [
    { id: 'general', label: 'General' },
    { id: 'permissions', label: 'Permissions & Internet' },
    { id: 'limits', label: 'Limits & History' },
    { id: 'chief', label: 'Chief of Staff' },
  ];

  const updateLimitNum = (key: 'memory' | 'processes' | 'cpu' | 'disk', raw: string) => {
    setLimits((prev) => {
      if (!raw.trim()) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      const n = Number(raw);
      return Number.isFinite(n) ? { ...prev, [key]: n } : prev;
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ width: 'min(740px, 100%)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <TangramAvatar shape={shape} colors={colors} seed={seed} size={34} />
            <div>
              <strong style={{ fontSize: 16 }}>{isEdit ? `Edit Bot — ${bot.name}` : 'Create New Bot'}</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {isEdit ? 'Update personality, brain, permissions & Chief of Staff' : 'Start blank, pick a template, or import .acornbot'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".acornbot,.zip,.json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
            {isEdit ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={exporting}
                onClick={() => void handleExportBot()}
              >
                <Download size={13} /> {exporting ? 'Exporting…' : 'Export .acornbot'}
              </button>
            ) : null}
            <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
              <Upload size={13} /> Import .acornbot
            </button>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Plain React tab buttons */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 20px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            flexWrap: 'wrap',
          }}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`chip ${tab === t.id ? 'active' : ''}`}
              style={{ padding: '6px 12px', fontSize: 12, textTransform: 'none' }}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px' }}>
          {error ? (
            <div className="error-banner" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={14} /> {error}
            </div>
          ) : null}
          {notice ? (
            <div
              style={{
                padding: '8px 12px',
                marginBottom: 12,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--border)',
                fontSize: 12.5,
              }}
            >
              {notice}
            </div>
          ) : null}

          {tab === 'general' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {!isEdit && templates.length > 0 ? (
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Sparkles size={13} color="var(--accent)" /> Starter Template (optional)
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {templates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => applyTemplate(tpl)}
                      >
                        {tpl.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="bot-name-input">Name</label>
                  <input
                    id="bot-name-input"
                    className="text-input"
                    placeholder="e.g. Hazel"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="bot-role-input">Role</label>
                  <input
                    id="bot-role-input"
                    className="text-input"
                    placeholder="Short description of what this bot does"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="bot-instructions-input">Instructions</label>
                <textarea
                  id="bot-instructions-input"
                  className="text-input"
                  rows={4}
                  style={{ resize: 'vertical' }}
                  placeholder="How should this bot think, respond, and collaborate?"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="bot-brain-select">Brain</label>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <select
                      id="bot-brain-select"
                      className="text-input"
                      style={{ flex: 1 }}
                      value={brainVal}
                      onChange={(e) => setBrainVal(e.target.value)}
                    >
                      <option value="">Server default</option>
                      {brainVal && !brainOptions.some((o) => o.value === brainVal) ? (
                        <option value={brainVal}>Current ({bot?.brainLabel || brainVal})</option>
                      ) : null}
                      {brainOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={refreshingModels}
                      onClick={() => void handleRefreshModels()}
                      title="Refresh models"
                    >
                      <RefreshCw size={12} /> {refreshingModels ? 'Refreshing…' : 'Refresh Models'}
                    </button>
                  </div>
                </div>

                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label>Approval Preset</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {(['careful', 'balanced', 'autonomous'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`chip ${approvalPreset === preset ? 'active' : ''}`}
                        style={{ flex: 1, padding: '7px 8px', fontSize: 12 }}
                        onClick={() => setApprovalPreset(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Tangram Avatar & Color Picker */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: 12,
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 96 }}>
                  <TangramAvatar shape={shape} colors={colors} seed={seed} size={76} />
                  <span style={{ fontSize: 12, fontWeight: 600, textTransform: 'capitalize' }}>{shape}</span>
                </div>
                <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                      Tangram Shape (16 silhouettes)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {TANGRAM_SHAPES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`chip ${shape === s ? 'active' : ''}`}
                          onClick={() => setShape(s)}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                      Color Palette
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {COLOR_PRESETS.map((preset) => {
                        const active = preset.colors.join(',') === colors.join(',');
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                            style={{ gap: 6 }}
                            onClick={() => setColors(preset.colors)}
                          >
                            <span style={{ display: 'inline-flex', gap: 2 }}>
                              {preset.colors.map((c) => (
                                <span
                                  key={c}
                                  style={{ width: 9, height: 9, borderRadius: '50%', background: c, display: 'inline-block' }}
                                />
                              ))}
                            </span>
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'permissions' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Shield size={15} color="var(--accent)" /> Capabilities
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                  {(
                    [
                      ['shell', 'Shell commands'],
                      ['useComputer', 'Computer use (GUI)'],
                      ['network', 'Network access'],
                      ['messageBots', 'Message other bots'],
                      ['manageBots', 'Manage bots'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '9px 11px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(permissions[key])}
                        onChange={(e) => setPermissions((prev) => ({ ...prev, [key]: e.target.checked }))}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Globe size={14} color="var(--accent)" /> Internet Mode
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['all', 'sites', 'off'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`chip ${(permissions.internet || 'all') === mode ? 'active' : ''}`}
                      style={{ padding: '6px 14px', fontSize: 12 }}
                      onClick={() => setPermissions((prev) => ({ ...prev, internet: mode }))}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 0 }}>
                <label>Allowed Sites</label>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    className="text-input"
                    placeholder="e.g. github.com"
                    value={newSite}
                    onChange={(e) => setNewSite(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSite();
                      }
                    }}
                  />
                  <button type="button" className="btn btn-sm" onClick={handleAddSite}>
                    <Plus size={13} /> Add
                  </button>
                </div>
                {(permissions.sites ?? []).length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    No site allow-list entries.
                  </div>
                ) : (
                  <div className="badge-row">
                    {(permissions.sites ?? []).map((site) => (
                      <span
                        key={site}
                        className="chip"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textTransform: 'none' }}
                      >
                        {site}
                        <button
                          type="button"
                          style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', display: 'inline-flex' }}
                          onClick={() =>
                            setPermissions((prev) => ({
                              ...prev,
                              sites: (prev.sites ?? []).filter((s) => s !== site),
                            }))
                          }
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {isEdit && internetInfo ? (
                <div className="panel-card" style={{ background: 'var(--bg-subtle)' }}>
                  <h3 style={{ marginBottom: 6 }}>Live Internet Status</h3>
                  <div className="badge-row">
                    <span className="chip" style={{ cursor: 'default' }}>
                      commands: {internetInfo.commands ? 'restricted' : 'open'}
                    </span>
                    <span className="chip" style={{ cursor: 'default' }}>
                      brainKnown: {internetInfo.brainKnown ? 'yes' : 'no'}
                    </span>
                  </div>
                  {internetInfo.why ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>{internetInfo.why}</div>
                  ) : null}
                  {internetInfo.brain.length > 0 ? (
                    <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', marginTop: 6 }}>
                      Brain hosts: {internetInfo.brain.join(', ')}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'limits' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>Resource Limits</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="limit-memory">Memory (MB)</label>
                    <input
                      id="limit-memory"
                      type="number"
                      className="text-input"
                      placeholder="Default"
                      value={limits.memory ?? ''}
                      onChange={(e) => updateLimitNum('memory', e.target.value)}
                    />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="limit-processes">Processes</label>
                    <input
                      id="limit-processes"
                      type="number"
                      className="text-input"
                      placeholder="Default"
                      value={limits.processes ?? ''}
                      onChange={(e) => updateLimitNum('processes', e.target.value)}
                    />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="limit-cpu">CPU (%)</label>
                    <input
                      id="limit-cpu"
                      type="number"
                      className="text-input"
                      placeholder="Default"
                      value={limits.cpu ?? ''}
                      onChange={(e) => updateLimitNum('cpu', e.target.value)}
                    />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="limit-disk">Disk (MB)</label>
                    <input
                      id="limit-disk"
                      type="number"
                      className="text-input"
                      placeholder="Default"
                      value={limits.disk ?? ''}
                      onChange={(e) => updateLimitNum('disk', e.target.value)}
                    />
                  </div>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(limits.diskStop)}
                    onChange={(e) => setLimits((prev) => ({ ...prev, diskStop: e.target.checked }))}
                  />
                  Stop bot if disk limit is reached
                </label>
              </div>

              <div>
                <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <History size={15} color="var(--accent)" /> Instruction History
                </h3>
                {!isEdit ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    Save the bot first to track instruction versions.
                  </div>
                ) : history.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No saved versions yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {history.map((h) => (
                      <div
                        key={h.version}
                        style={{
                          border: '1px solid var(--border)',
                          background: 'var(--bg-subtle)',
                          borderRadius: 'var(--radius-sm)',
                          padding: 10,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 12,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                            <strong>v{h.version}</strong>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {h.author?.name || h.author?.kind} · {new Date(h.createdAt).toLocaleString()}
                            </span>
                            {h.restoredFrom ? (
                              <span className="chip" style={{ cursor: 'default' }}>from v{h.restoredFrom}</span>
                            ) : null}
                          </div>
                          <div
                            style={{
                              fontSize: 12.5,
                              color: 'var(--text-muted)',
                              whiteSpace: 'pre-wrap',
                              maxHeight: 68,
                              overflow: 'hidden',
                            }}
                          >
                            {h.text || '(empty)'}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={saving}
                          onClick={() => void handleRestoreVersion(h.version)}
                        >
                          <RotateCcw size={12} /> Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'chief' ? (
            !isEdit ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Create this bot first to configure Chief of Staff mode and work items.
              </div>
            ) : !chief ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Chief of Staff data unavailable for this bot.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={chief.on}
                      onChange={(e) => setChief((prev) => (prev ? { ...prev, on: e.target.checked } : prev))}
                    />
                    Chief of Staff Enabled
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={chief.workList}
                      onChange={(e) => setChief((prev) => (prev ? { ...prev, workList: e.target.checked } : prev))}
                    />
                    Track Work List
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="chief-brief">Brief At</label>
                    <input
                      id="chief-brief"
                      type="time"
                      className="text-input"
                      value={chief.briefAt}
                      onChange={(e) => setChief((prev) => (prev ? { ...prev, briefAt: e.target.value } : prev))}
                    />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="chief-budget">Daily Budget</label>
                    <input
                      id="chief-budget"
                      type="number"
                      className="text-input"
                      value={chief.budget}
                      onChange={(e) => setChief((prev) => (prev ? { ...prev, budget: Number(e.target.value) || 0 } : prev))}
                    />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="chief-qfrom">Quiet From</label>
                    <input
                      id="chief-qfrom"
                      type="time"
                      className="text-input"
                      value={chief.quietFrom}
                      onChange={(e) => setChief((prev) => (prev ? { ...prev, quietFrom: e.target.value } : prev))}
                    />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="chief-qto">Quiet To</label>
                    <input
                      id="chief-qto"
                      type="time"
                      className="text-input"
                      value={chief.quietTo}
                      onChange={(e) => setChief((prev) => (prev ? { ...prev, quietTo: e.target.value } : prev))}
                    />
                  </div>
                </div>

                <div>
                  <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleSaveChief()}>
                    Save Chief Settings
                  </button>
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>Open Work List ({openWork.length})</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: 6, marginBottom: 10 }}>
                    <input
                      className="text-input"
                      placeholder="What needs tracking?"
                      value={newWorkWhat}
                      onChange={(e) => setNewWorkWhat(e.target.value)}
                    />
                    <input
                      className="text-input"
                      placeholder="Who"
                      value={newWorkWho}
                      onChange={(e) => setNewWorkWho(e.target.value)}
                    />
                    <select
                      className="text-input"
                      value={newWorkOwner}
                      onChange={(e) => setNewWorkOwner(e.target.value as 'user' | 'other' | 'bot')}
                    >
                      <option value="user">You</option>
                      <option value="bot">Bot</option>
                      <option value="other">Other</option>
                    </select>
                    <input
                      className="text-input"
                      placeholder="Due"
                      value={newWorkDue}
                      onChange={(e) => setNewWorkDue(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!newWorkWhat.trim()}
                      onClick={() => void handleAddWork()}
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>

                  {openWork.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No open work items.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {openWork.map((item) => {
                        const isEditingItem = editingWorkId === item.id;
                        return (
                          <div
                            key={item.id}
                            style={{
                              border: '1px solid var(--border)',
                              background: 'var(--bg-subtle)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '8px 10px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                              fontSize: 13,
                            }}
                          >
                            {isEditingItem ? (
                              <>
                                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 6 }}>
                                  <input
                                    className="text-input"
                                    value={editWorkDraft.what}
                                    onChange={(e) => setEditWorkDraft((d) => ({ ...d, what: e.target.value }))}
                                  />
                                  <input
                                    className="text-input"
                                    placeholder="Who"
                                    value={editWorkDraft.who}
                                    onChange={(e) => setEditWorkDraft((d) => ({ ...d, who: e.target.value }))}
                                  />
                                  <select
                                    className="text-input"
                                    value={editWorkDraft.owner}
                                    onChange={(e) => setEditWorkDraft((d) => ({ ...d, owner: e.target.value as 'user' | 'other' | 'bot' }))}
                                  >
                                    <option value="user">You</option>
                                    <option value="bot">Bot</option>
                                    <option value="other">Other</option>
                                  </select>
                                  <input
                                    className="text-input"
                                    placeholder="Due"
                                    value={editWorkDraft.due}
                                    onChange={(e) => setEditWorkDraft((d) => ({ ...d, due: e.target.value }))}
                                  />
                                </div>
                                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                  <button type="button" className="btn btn-sm" onClick={() => setEditingWorkId(null)}>
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    disabled={!editWorkDraft.what.trim()}
                                    onClick={() => void handleSaveWorkEdit(item)}
                                  >
                                    Save
                                  </button>
                                </div>
                              </>
                            ) : (
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <strong>{item.what}</strong>
                                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                    owner: {item.owner}{item.who ? ` · ${item.who}` : ''}{item.due ? ` · due ${item.due}` : ''}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ padding: '3px 7px' }}
                                    title="Edit work item"
                                    onClick={() => {
                                      setEditingWorkId(item.id);
                                      setEditWorkDraft({
                                        what: item.what,
                                        who: item.who ?? '',
                                        owner: item.owner,
                                        due: item.due ?? '',
                                      });
                                    }}
                                  >
                                    <Edit3 size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ padding: '3px 7px' }}
                                    title="Mark done"
                                    onClick={() => void handleToggleWorkState(item)}
                                  >
                                    <Check size={12} /> Done
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-quiet-danger"
                                    style={{ padding: '3px 6px' }}
                                    title="Delete work item"
                                    onClick={() => void handleDeleteWork(item.id)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {closedWork.length > 0 ? (
                    <div style={{ marginTop: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                        Closed ({closedWork.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {closedWork.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              border: '1px solid var(--border)',
                              background: 'var(--bg-subtle)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '6px 10px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 12.5,
                              opacity: 0.78,
                            }}
                          >
                            <span style={{ textDecoration: 'line-through' }}>{item.what}</span>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: '2px 7px', fontSize: 11.5 }}
                                onClick={() => void handleToggleWorkState(item)}
                              >
                                Reopen
                              </button>
                              <button
                                type="button"
                                className="btn-quiet-danger"
                                style={{ padding: '2px 6px' }}
                                title="Delete work item"
                                onClick={() => void handleDeleteWork(item.id)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>Lessons ({lessons.length})</h3>
                  {lessons.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No saved lessons yet.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {lessons.map((lesson) => (
                        <div
                          key={lesson.id}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--bg-subtle)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '8px 10px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            fontSize: 13,
                          }}
                        >
                          <span>{lesson.text}</span>
                          <button
                            type="button"
                            className="btn-quiet-danger"
                            style={{ padding: '3px 6px' }}
                            title="Delete lesson"
                            onClick={() => void handleDeleteLesson(lesson.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>Recent Briefs &amp; Told Items ({toldItems.length})</h3>
                  {toldItems.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No told items yet.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {toldItems.map((told) => (
                        <div
                          key={told.id}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--bg-subtle)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '8px 10px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 10,
                            fontSize: 13,
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 600 }}>{told.title}</div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>{told.text}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                              {told.state} · {new Date(told.at).toLocaleString()}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className={`btn btn-sm ${told.feedback === 'up' ? 'btn-primary' : ''}`}
                              style={{ padding: '3px 7px' }}
                              title="Helpful"
                              onClick={() => void handleToldFeedback(told.id, true)}
                            >
                              <ThumbsUp size={12} />
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${told.feedback === 'down' ? 'btn-danger' : ''}`}
                              style={{ padding: '3px 7px' }}
                              title="Not helpful"
                              onClick={() => void handleToldFeedback(told.id, false)}
                            >
                              <ThumbsDown size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          ) : null}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '12px 20px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            {isEdit ? (
              <>
                <button type="button" className="btn btn-sm" disabled={saving} onClick={() => void handleDuplicate()}>
                  <CopyPlus size={13} /> Duplicate
                </button>
                <button
                  type="button"
                  className={confirmDelete ? 'btn btn-danger btn-sm' : 'btn-quiet-danger btn-sm'}
                  style={!confirmDelete ? { padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 } : undefined}
                  disabled={saving}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 size={13} /> {confirmDelete ? 'Confirm Delete' : 'Delete'}
                </button>
              </>
            ) : null}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void handleSave()}>
              {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Bot'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
