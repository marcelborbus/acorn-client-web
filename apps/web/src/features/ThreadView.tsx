import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  AudioLines,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Hand,
  KeyRound,
  MessageSquare,
  Mic,
  PanelRight,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  ApprovalDecision,
  ApprovalRequest,
  Attachment,
  Bot,
  ChatSummary,
  Item,
  LinkPreview,
  QueuedMessage,
  Skill,
  ToolCallItem,
} from '../api/types.ts';
import { MarkdownView } from '../components/MarkdownView.tsx';
import { TangramAvatar } from '../components/TangramAvatar.tsx';
import { parseRFC3339 } from '../core/rfc3339.ts';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏', '👎'] as const;

interface ReplyTarget {
  itemId: string;
  seq?: number;
  excerpt: string;
  authorLabel: string;
}

interface ComposerSuggestion {
  id: string;
  insertText: string;
  label: string;
  description: string;
}

const SLASH_COMMANDS: ComposerSuggestion[] = [
  { id: 'cmd-compact', insertText: '/compact ', label: '/compact', description: 'Summarize session context' },
  { id: 'cmd-fresh', insertText: '/fresh ', label: '/fresh', description: 'Start a fresh session' },
  { id: 'cmd-side', insertText: '/side ', label: '/side', description: 'Ask a quick side question' },
  { id: 'cmd-voice', insertText: '/voice', label: '/voice', description: 'Start voice mode' },
  { id: 'cmd-search', insertText: '/search ', label: '/search', description: 'Search inside this thread' },
  { id: 'cmd-export', insertText: '/export', label: '/export', description: 'Export this thread' },
];

export interface ThreadViewProps {
  chat: ChatSummary | null;
  bot: Bot | null;
  bots: Bot[];
  items: Item[];
  queue: QueuedMessage[];
  isStreaming: boolean;
  inspectorOpen: boolean;
  skills?: Skill[];
  client?: AcornClient;
  demoMode?: boolean;
  onToggleInspector: () => void;
  onSendMessage: (
    text: string,
    files: File[],
    replyTo?: { itemId: string; quote?: string },
  ) => Promise<void>;
  onCancelTurn: () => void;
  onQueueOp: (op: 'steer' | 'delete' | 'send_now', messageId?: string) => void;
  onDecideApproval: (approvalId: string, decision: ApprovalDecision) => void;
  onSubmitSecret: (approvalId: string, value: string) => void;
  onTranscribeAudio: (blob: Blob) => Promise<string>;
  onOpenVoice: () => void;
  onOpenBrains: () => void;
  onReactItem?: (itemId: string, emoji: string) => void;
  onStopItem?: (itemId: string) => void;
  onRetryItem?: (itemId: string) => void;
  onExportThread?: () => void;
  onSuggestNext?: () => Promise<string | null>;
  onReorderQueue?: (itemIds: string[]) => void;
  onActRoutineSuggestion?: (itemId: string, action: 'add' | 'dismiss') => void;
  onDismissSignIn?: (itemId: string) => void;
}

function formatTime(iso: string): string {
  const ms = parseRFC3339(iso);
  if (ms === null) return '';
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function buildExcerpt(item: Item): string {
  const raw = item.text || item.approval?.title || item.toolCalls?.[0]?.name || '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length > 90 ? `${clean.slice(0, 89)}…` : clean || 'Message';
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>()]+/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:"'>\]]+$/, '');
    if (cleaned && !seen.has(cleaned)) {
      try {
        // Validate URL syntax
        void new URL(cleaned);
        seen.add(cleaned);
        urls.push(cleaned);
      } catch {
        // Ignore malformed URLs
      }
    }
    if (urls.length >= 3) break;
  }
  return urls;
}

function isImageAttachment(att: Attachment): boolean {
  if (att.mimeType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(att.name ?? '');
}

function AttachmentItem({
  att,
  client,
  demoMode,
}: {
  att: Attachment;
  client?: AcornClient;
  demoMode?: boolean;
}) {
  const isImage = isImageAttachment(att);
  const directUrl =
    att.url && (att.url.startsWith('blob:') || att.url.startsWith('data:') || demoMode)
      ? att.url
      : null;
  const [blobUrl, setBlobUrl] = useState<string | null>(directUrl);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!isImage) return;
    if (directUrl) {
      setBlobUrl(directUrl);
      return;
    }
    if (!client || demoMode || !att.id) return;
    let active = true;
    let created: string | null = null;
    client
      .getUploadBlob(att.id)
      .then((blob) => {
        if (!active) return;
        created = URL.createObjectURL(blob);
        setBlobUrl(created);
      })
      .catch(() => {
        // Fall back to file chip on error
      });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [att.id, directUrl, client, demoMode, isImage]);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      let href = blobUrl ?? directUrl;
      let revoke = false;
      if (!href && client && !demoMode && att.id) {
        const blob = await client.getUploadBlob(att.id);
        href = URL.createObjectURL(blob);
        revoke = true;
      } else if (!href && att.url) {
        href = att.url;
      }
      if (!href) return;
      const a = document.createElement('a');
      a.href = href;
      a.download = att.name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revoke) {
        window.setTimeout(() => URL.revokeObjectURL(href!), 1000);
      }
    } catch {
      // Ignore download errors silently
    } finally {
      setDownloading(false);
    }
  };

  if (isImage && blobUrl) {
    return (
      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          gap: 4,
          padding: 4,
          borderRadius: 10,
          border: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
          maxWidth: 260,
        }}
      >
        <img
          src={blobUrl}
          alt={att.name}
          style={{
            maxWidth: '100%',
            maxHeight: 200,
            borderRadius: 7,
            objectFit: 'cover',
            display: 'block',
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '0 4px',
            fontSize: 11,
            color: 'var(--text-muted)',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {att.name}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Download ${att.name}`}
            title={`Download ${att.name}`}
            onClick={() => void handleDownload()}
            style={{ width: 20, height: 20, padding: 0, flexShrink: 0 }}
          >
            <Download size={11} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        padding: '5px 9px',
        borderRadius: 9,
        border: '1px solid var(--border)',
        background: 'var(--bg-elevated)',
        fontSize: 12,
        maxWidth: 260,
      }}
    >
      <FileText size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: 'var(--text)',
        }}
        title={att.name}
      >
        {att.name}
      </span>
      {att.size ? (
        <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
          {formatBytes(att.size)}
        </span>
      ) : null}
      <button
        type="button"
        className="icon-btn"
        aria-label={`Download ${att.name}`}
        title={`Download ${att.name}`}
        disabled={downloading}
        onClick={() => void handleDownload()}
        style={{ width: 20, height: 20, padding: 0, flexShrink: 0 }}
      >
        <Download size={11} />
      </button>
    </div>
  );
}

function AttachmentList({
  attachments,
  alignRight,
  client,
  demoMode,
}: {
  attachments?: Attachment[];
  alignRight?: boolean;
  client?: AcornClient;
  demoMode?: boolean;
}) {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 6,
        justifyContent: alignRight ? 'flex-end' : 'flex-start',
      }}
    >
      {attachments.map((att) => (
        <AttachmentItem key={att.id || att.name} att={att} client={client} demoMode={demoMode} />
      ))}
    </div>
  );
}

const linkPreviewCache = new Map<string, LinkPreview | null>();

function normalizeLinkPreview(url: string, raw: Record<string, unknown>): LinkPreview | null {
  const title = typeof raw.title === 'string' ? raw.title : undefined;
  const site = typeof raw.site === 'string' ? raw.site : typeof raw.siteName === 'string' ? raw.siteName : undefined;
  const description = typeof raw.description === 'string' ? raw.description : undefined;
  const key = typeof raw.key === 'string' ? raw.key : '';
  if (!title && !site && !description) return null;
  return {
    key,
    url: typeof raw.url === 'string' ? raw.url : url,
    title,
    description,
    site,
    hasIcon: Boolean(raw.hasIcon),
  };
}

function LinkPreviewChips({
  text,
  client,
  demoMode,
}: {
  text: string;
  client?: AcornClient;
  demoMode?: boolean;
}) {
  const urls = useMemo(() => extractUrls(text), [text]);
  const [previews, setPreviews] = useState<LinkPreview[]>([]);

  useEffect(() => {
    if (!client || demoMode || urls.length === 0) {
      setPreviews([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      urls.map(async (url) => {
        if (linkPreviewCache.has(url)) {
          return linkPreviewCache.get(url) ?? null;
        }
        try {
          const raw = await client.getLinkPreview(url);
          const parsed = normalizeLinkPreview(url, raw);
          linkPreviewCache.set(url, parsed);
          return parsed;
        } catch {
          linkPreviewCache.set(url, null);
          return null;
        }
      }),
    ).then((results) => {
      if (!cancelled) {
        setPreviews(results.filter((p): p is LinkPreview => p !== null));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [urls, client, demoMode]);

  if (previews.length === 0) return null;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {previews.map((p) => {
        let hostname = '';
        try {
          hostname = new URL(p.url).hostname.replace(/^www\./, '');
        } catch {
          hostname = p.site ?? '';
        }
        return (
          <a
            key={p.url}
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            title={p.description ?? p.url}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 9px',
              borderRadius: 99,
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
              color: 'var(--text)',
              textDecoration: 'none',
              fontSize: 11.5,
              maxWidth: 260,
            }}
          >
            {p.hasIcon && p.key && client ? (
              <img
                src={client.linkPreviewIconUrl(p.key)}
                alt=""
                width={13}
                height={13}
                style={{ borderRadius: 3, flexShrink: 0 }}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <ExternalLink size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            )}
            <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {p.title || p.site || hostname}
            </span>
            {p.title && hostname ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 10.5, flexShrink: 0 }}>
                {hostname}
              </span>
            ) : null}
          </a>
        );
      })}
    </div>
  );
}

function RoutineSuggestionCard({
  itemId,
  data,
  client,
  demoMode,
  onAct,
}: {
  itemId: string;
  data: Record<string, unknown>;
  client?: AcornClient;
  demoMode?: boolean;
  onAct?: (itemId: string, action: 'add' | 'dismiss') => void;
}) {
  const initialState =
    data.state === 'added' || data.status === 'added'
      ? 'added'
      : data.state === 'dismissed' || data.status === 'dismissed'
        ? 'dismissed'
        : null;
  const [resolved, setResolved] = useState<'added' | 'dismissed' | null>(initialState);
  const [busy, setBusy] = useState(false);

  const name =
    typeof data.name === 'string'
      ? data.name
      : typeof data.title === 'string'
        ? data.title
        : 'Suggested Routine';
  const schedule =
    typeof data.humanSchedule === 'string'
      ? data.humanSchedule
      : typeof data.schedule === 'string'
        ? data.schedule
        : undefined;
  const description =
    typeof data.description === 'string'
      ? data.description
      : typeof data.prompt === 'string'
        ? data.prompt
        : undefined;

  const act = async (action: 'add' | 'dismiss') => {
    if (busy || resolved) return;
    setBusy(true);
    try {
      if (onAct) {
        onAct(itemId, action);
      } else if (client && !demoMode) {
        await client.actRoutineSuggestion(itemId, action, data);
      }
      setResolved(action === 'add' ? 'added' : 'dismissed');
    } catch {
      // Keep card interactive on error
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="approval-card" style={{ marginTop: 6 }}>
      <div className="approval-head">
        <span className="approval-title">
          <CalendarClock size={15} className="approval-hand" />
          {name}
        </span>
        {resolved ? (
          <span className={`approval-status-pill ${resolved === 'added' ? 'approved' : 'denied'}`}>
            {resolved}
          </span>
        ) : null}
      </div>
      {schedule ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Clock size={11} />
          <span>{schedule}</span>
        </div>
      ) : null}
      {description ? (
        <div style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>{description}</div>
      ) : null}
      {!resolved ? (
        <div className="approval-actions">
          <button
            type="button"
            className="btn-caramel"
            disabled={busy}
            onClick={() => void act('add')}
          >
            Add Routine
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            style={{ borderRadius: 9, padding: '6px 12px', fontSize: 13 }}
            onClick={() => void act('dismiss')}
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SignInPromptCard({
  itemId,
  data,
  client,
  demoMode,
  onDismiss,
}: {
  itemId: string;
  data: Record<string, unknown>;
  client?: AcornClient;
  demoMode?: boolean;
  onDismiss?: (itemId: string) => void;
}) {
  const initialDismissed = Boolean(data.dismissed || data.state === 'dismissed' || data.status === 'dismissed');
  const [dismissed, setDismissed] = useState(initialDismissed);
  const [busy, setBusy] = useState(false);

  const title =
    typeof data.title === 'string'
      ? data.title
      : typeof data.service === 'string'
        ? `Sign in to ${data.service}`
        : typeof data.provider === 'string'
          ? `Sign in to ${data.provider}`
          : typeof data.name === 'string'
            ? `Sign in to ${data.name}`
            : 'Sign-in required';
  const message =
    typeof data.message === 'string'
      ? data.message
      : typeof data.description === 'string'
        ? data.description
        : typeof data.reason === 'string'
          ? data.reason
          : undefined;
  const rawUrl = typeof data.url === 'string' ? data.url : undefined;
  const safeUrl = rawUrl && /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined;

  const dismiss = async () => {
    if (busy || dismissed) return;
    setBusy(true);
    try {
      if (onDismiss) {
        onDismiss(itemId);
      } else if (client && !demoMode) {
        await client.dismissSignInItem(itemId);
      }
      setDismissed(true);
    } catch {
      // Keep interactive on error
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="approval-card" style={{ marginTop: 6 }}>
      <div className="approval-head">
        <span className="approval-title">
          <KeyRound size={15} className="approval-hand" />
          {title}
        </span>
        {dismissed ? <span className="approval-status-pill denied">dismissed</span> : null}
      </div>
      {message ? (
        <div style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>{message}</div>
      ) : null}
      {!dismissed ? (
        <div className="approval-actions">
          {safeUrl ? (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-caramel"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              Sign in
              <ExternalLink size={12} />
            </a>
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            style={{ borderRadius: 9, padding: '6px 12px', fontSize: 13 }}
            onClick={() => void dismiss()}
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ToolCallPill({
  tc,
  itemId,
  onStopItem,
}: {
  tc: ToolCallItem;
  itemId: string;
  onStopItem?: (itemId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="tool-pill-wrap">
      <div className="tool-pill" style={{ gap: 8 }}>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            flex: 1,
            minWidth: 0,
            border: 'none',
            background: 'transparent',
            padding: 0,
            cursor: 'pointer',
            textAlign: 'left',
            font: 'inherit',
            color: 'inherit',
          }}
        >
          <Search size={13} className="tool-pill-ico" />
          <span className="tool-pill-name">{tc.name}</span>
          <span className={`tool-pill-status ${tc.status}`}>
            {tc.status === 'failed' ? <X size={10} /> : <Check size={10} />}
          </span>
          {expanded ? (
            <ChevronDown size={13} className="tool-pill-chev" />
          ) : (
            <ChevronRight size={13} className="tool-pill-chev" />
          )}
        </button>
        {tc.canStop ? (
          <button
            type="button"
            className="tool-stop-btn"
            title="Stop tool call"
            aria-label={`Stop ${tc.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onStopItem?.(itemId);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 7px',
              borderRadius: 99,
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
              color: 'var(--danger)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Square size={9} fill="currentColor" />
            Stop
          </button>
        ) : null}
      </div>
      {expanded ? (
        <div className="tool-pill-body">
          {tc.args ? `args: ${tc.args}` : ''}
          {tc.result ? `\n\nresult: ${tc.result}` : ''}
        </div>
      ) : null}
    </div>
  );
}

function ApprovalCard({
  approval,
  onDecide,
  onSubmitSecret,
}: {
  approval: ApprovalRequest;
  onDecide: (approvalId: string, decision: ApprovalDecision) => void;
  onSubmitSecret: (approvalId: string, value: string) => void;
}) {
  const [secretValue, setSecretValue] = useState('');
  const [copied, setCopied] = useState(false);

  const resolved = approval.status !== 'pending';
  const detailText = approval.details ?? approval.command ?? approval.description;

  const copyDetails = () => {
    if (!detailText) return;
    void navigator.clipboard?.writeText(detailText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="approval-card">
      <div className="approval-head">
        <span className="approval-title">
          {approval.kind === 'secret' ? (
            <KeyRound size={15} className="approval-hand" />
          ) : (
            <Hand size={15} className="approval-hand" />
          )}
          {approval.title}
        </span>
        {resolved ? (
          <span className={`approval-status-pill ${approval.status}`}>{approval.status}</span>
        ) : null}
      </div>

      {approval.risk ? (
        <span className={`risk-badge risk-${approval.risk}`}>
          {approval.risk === 'high'
            ? 'High risk'
            : approval.risk === 'low'
              ? 'Low risk'
              : 'Medium risk'}
        </span>
      ) : null}

      {detailText ? (
        <div className="approval-details-well">
          <div className="approval-details-top">
            <span>Details</span>
            <button type="button" className="approval-copy-btn" onClick={copyDetails}>
              <Copy size={11} />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre>{detailText}</pre>
        </div>
      ) : null}

      {!resolved && approval.kind === 'action' ? (
        <div className="approval-actions">
          <button
            type="button"
            className="btn-caramel"
            onClick={() => onDecide(approval.id, 'allow_once')}
          >
            Allow Once
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ borderRadius: 9, padding: '6px 12px', fontSize: 13 }}
            onClick={() => onDecide(approval.id, 'allow_always')}
          >
            Allow Always
          </button>
          <button
            type="button"
            className="btn-quiet-danger"
            onClick={() => onDecide(approval.id, 'deny')}
          >
            Deny
          </button>
          <span className="approval-comment-ico" title="Add note">
            <MessageSquare size={14} />
          </span>
        </div>
      ) : null}

      {!resolved && approval.kind === 'secret' ? (
        <form
          className="approval-actions"
          onSubmit={(e) => {
            e.preventDefault();
            if (secretValue.trim()) {
              onSubmitSecret(approval.id, secretValue.trim());
              setSecretValue('');
            }
          }}
        >
          <input
            type="password"
            className="text-input approval-secret-input"
            placeholder={approval.secretPlaceholder ?? 'Enter secret value…'}
            aria-label={approval.secretLabel ?? 'Secret value'}
            value={secretValue}
            onChange={(e) => setSecretValue(e.target.value)}
          />
          <button type="submit" className="btn-caramel" disabled={!secretValue.trim()}>
            Save Secret
          </button>
        </form>
      ) : null}

      {!resolved && approval.timeLeftLabel ? (
        <div className="approval-timer">
          <Clock size={11} />
          <span>{approval.timeLeftLabel}</span>
        </div>
      ) : null}
    </div>
  );
}

function ReactionBar({
  item,
  alignRight,
  hovered,
  onReactItem,
  onReply,
}: {
  item: Item;
  alignRight?: boolean;
  hovered: boolean;
  onReactItem?: (itemId: string, emoji: string) => void;
  onReply: () => void;
}) {
  const grouped = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of item.reactions ?? []) {
      counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [item.reactions]);

  return (
    <div
      className="msg-meta-actions"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: alignRight ? 'flex-end' : 'flex-start',
        gap: 4,
        minHeight: grouped.length > 0 || hovered ? 24 : 0,
      }}
    >
      {grouped.length > 0 ? (
        <div
          className="reaction-chips"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 4,
            justifyContent: alignRight ? 'flex-end' : 'flex-start',
          }}
        >
          {grouped.map(([emoji, count]) => (
            <button
              key={emoji}
              type="button"
              className="reaction-chip"
              onClick={() => onReactItem?.(item.id, emoji)}
              title={`React with ${emoji}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '1px 7px',
                borderRadius: 99,
                border: '1px solid var(--border)',
                background: 'var(--bg-elevated)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <span>{emoji}</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{count}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div
        className="msg-hover-toolbar"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: '2px 4px',
          borderRadius: 99,
          border: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          opacity: hovered ? 1 : 0,
          pointerEvents: hovered ? 'auto' : 'none',
          transition: 'opacity 0.12s ease',
        }}
      >
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="msg-react-btn"
            title={`React ${emoji}`}
            aria-label={`React ${emoji}`}
            onClick={() => onReactItem?.(item.id, emoji)}
            style={{
              border: 'none',
              background: 'transparent',
              padding: '2px 4px',
              borderRadius: 99,
              fontSize: 13,
              lineHeight: 1,
              cursor: 'pointer',
            }}
          >
            {emoji}
          </button>
        ))}
        <span style={{ width: 1, height: 14, background: 'var(--border)', margin: '0 2px' }} />
        <button
          type="button"
          className="msg-reply-btn"
          title="Reply"
          aria-label="Reply to message"
          onClick={onReply}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            border: 'none',
            background: 'transparent',
            color: 'var(--text-muted)',
            padding: '2px 6px',
            borderRadius: 99,
            fontSize: 11.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Reply size={12} />
          Reply
        </button>
      </div>
    </div>
  );
}

export function ThreadView({
  chat,
  bot,
  bots,
  items,
  queue,
  isStreaming,
  inspectorOpen,
  skills,
  client,
  demoMode,
  onToggleInspector,
  onSendMessage,
  onCancelTurn,
  onQueueOp,
  onDecideApproval,
  onSubmitSecret,
  onTranscribeAudio,
  onOpenVoice,
  onOpenBrains,
  onReactItem,
  onStopItem,
  onRetryItem,
  onExportThread,
  onSuggestNext,
  onReorderQueue,
  onActRoutineSuggestion,
  onDismissSignIn,
}: ThreadViewProps) {
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dictating, setDictating] = useState(false);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [popoverDismissedFor, setPopoverDismissedFor] = useState<string | null>(null);
  const [popoverIndex, setPopoverIndex] = useState(0);
  const [speakingItemId, setSpeakingItemId] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);

  const threadPaneRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const stopSpeech = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setSpeakingItemId(null);
  };

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  useEffect(() => {
    stopSpeech();
  }, [chat?.id]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [items.length, isStreaming, searchQuery]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(160, Math.max(24, el.scrollHeight))}px`;
  }, [draft]);

  useEffect(() => {
    setReplyTarget(null);
    setSearchOpen(false);
    setSearchQuery('');
  }, [chat?.id]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        const active = document.activeElement;
        if (threadPaneRef.current?.contains(active) || active === document.body) {
          e.preventDefault();
          setSearchOpen(true);
          window.setTimeout(() => searchInputRef.current?.focus(), 10);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const triggerMatch = useMemo(() => {
    const m = draft.match(/^([/@$])(\S*)$/);
    if (!m) return null;
    return { sigil: m[1] as '/' | '@' | '$', token: m[2].toLowerCase() };
  }, [draft]);

  const suggestions = useMemo<ComposerSuggestion[]>(() => {
    if (!triggerMatch) return [];
    const { sigil, token } = triggerMatch;
    if (sigil === '/') {
      return SLASH_COMMANDS.filter(
        (cmd) =>
          cmd.label.toLowerCase().includes(token) ||
          cmd.description.toLowerCase().includes(token),
      );
    }
    if (sigil === '@') {
      return bots
        .filter(
          (b) =>
            b.name.toLowerCase().includes(token) ||
            (b.handle ?? '').toLowerCase().includes(token),
        )
        .map((b) => ({
          id: `bot-${b.id}`,
          insertText: `${b.handle ?? `@${b.name}`} `,
          label: b.name,
          description: b.handle ?? b.description ?? 'Bot',
        }));
    }
    const list = skills ?? [];
    return list
      .filter(
        (s) =>
          s.name.toLowerCase().includes(token) ||
          s.description.toLowerCase().includes(token),
      )
      .map((s) => ({
        id: `skill-${s.id}`,
        insertText: `$${s.name} `,
        label: `$${s.name}`,
        description: s.description || 'Skill',
      }));
  }, [bots, skills, triggerMatch]);

  const showPopover =
    Boolean(triggerMatch) &&
    suggestions.length > 0 &&
    popoverDismissedFor !== draft;

  useEffect(() => {
    setPopoverIndex(0);
    if (popoverDismissedFor !== null && popoverDismissedFor !== draft) {
      setPopoverDismissedFor(null);
    }
  }, [draft, popoverDismissedFor]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const visibleItems = useMemo(() => {
    if (!trimmedSearch) return items;
    return items.filter((it) => {
      const hay = [
        it.text,
        it.thinking,
        it.dividerLabel,
        it.approval?.title,
        it.approval?.description,
        it.approval?.details,
        ...(it.toolCalls?.map((t) => `${t.name} ${t.args} ${t.result ?? ''}`) ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(trimmedSearch);
    });
  }, [items, trimmedSearch]);

  if (!chat) {
    return (
      <div className="empty-thread">
        Select a bot or group chat to begin.
      </div>
    );
  }

  const submit = async () => {
    const text = draft.trim();
    if (!text && files.length === 0) return;
    const pendingReply = replyTarget
      ? { itemId: replyTarget.itemId, quote: replyTarget.excerpt }
      : undefined;
    setDraft('');
    setReplyTarget(null);
    const pendingFiles = [...files];
    setFiles([]);
    await onSendMessage(text, pendingFiles, pendingReply);
  };

  const applySuggestion = (sug: ComposerSuggestion) => {
    setDraft(sug.insertText);
    setPopoverDismissedFor(sug.insertText);
    textareaRef.current?.focus();
  };

  const startReply = (item: Item, authorLabel: string) => {
    setReplyTarget({
      itemId: item.id,
      seq: item.seq,
      excerpt: buildExcerpt(item),
      authorLabel,
    });
    textareaRef.current?.focus();
  };

  const speakWithBrowserFallback = (itemId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeakingItemId(null);
      return;
    }
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.onend = () => setSpeakingItemId((curr) => (curr === itemId ? null : curr));
      utterance.onerror = () => setSpeakingItemId((curr) => (curr === itemId ? null : curr));
      setSpeakingItemId(itemId);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeakingItemId(null);
    }
  };

  const toggleReadAloud = async (item: Item) => {
    const text = item.text.trim();
    if (!text) return;
    if (speakingItemId === item.id) {
      stopSpeech();
      return;
    }
    stopSpeech();

    if (client && !demoMode) {
      setSpeakingItemId(item.id);
      try {
        const blob = await client.getSpeech(text, bot?.voiceId);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          stopSpeech();
        };
        audio.onerror = () => {
          if (audioUrlRef.current === url) {
            URL.revokeObjectURL(url);
            audioUrlRef.current = null;
          }
          audioRef.current = null;
          speakWithBrowserFallback(item.id, text);
        };
        await audio.play();
        return;
      } catch {
        speakWithBrowserFallback(item.id, text);
        return;
      }
    }

    speakWithBrowserFallback(item.id, text);
  };

  const handleSuggestReply = async () => {
    if (suggesting) return;
    setSuggesting(true);
    try {
      let suggestion: string | null = null;
      if (onSuggestNext) {
        suggestion = await onSuggestNext();
      } else if (client && !demoMode) {
        const res = await client.suggestNext(chat.id);
        suggestion = res?.text ?? null;
      } else if (demoMode) {
        suggestion = 'Thanks — can you walk me through the next steps?';
      }
      if (suggestion && suggestion.trim()) {
        setDraft(suggestion.trim());
        textareaRef.current?.focus();
      }
    } catch {
      // Silently ignore suggestion failures
    } finally {
      setSuggesting(false);
    }
  };

  const handleReorderQueue = async (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= queue.length || fromIdx === toIdx) return;
    const next = [...queue];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    const nextIds = next.map((q) => q.id);
    if (onReorderQueue) {
      onReorderQueue(nextIds);
      return;
    }
    if (client && !demoMode) {
      try {
        await client.reorderQueue(chat.id, nextIds);
      } catch {
        // Ignore reorder errors silently
      }
    }
  };

  const toggleDictation = async () => {
    setDictationError(null);
    if (dictating && recorderRef.current) {
      recorderRef.current.stop();
      setDictating(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setDictationError('Microphone dictation is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        try {
          const text = await onTranscribeAudio(blob);
          if (text) {
            setDraft((prev) => (prev ? `${prev} ${text}` : text));
          }
        } catch (err) {
          setDictationError(err instanceof Error ? err.message : 'Transcription failed.');
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setDictating(true);
    } catch (err) {
      setDictationError(err instanceof Error ? err.message : 'Microphone access denied.');
    }
  };

  const hasDraft = draft.trim().length > 0 || files.length > 0;
  const modelPillLabel = (bot?.brainLabel ?? 'Claude Opus 5 5').split('·')[0].trim();

  return (
    <div className="thread-pane" ref={threadPaneRef}>
      {/* Centered floating pill header — no unstyled idle badge */}
      <header className="thread-header">
        <div className="thread-header-spacer" />
        <div className="thread-header-pill">
          <TangramAvatar
            shape={chat.kind === 'group' ? 'crown' : bot?.shape ?? 'acorn'}
            colors={bot?.colors ?? ['#C96D33', '#E3A45B', '#6A3F2B']}
            seed={bot?.seed ?? 0}
            state={isStreaming ? 'thinking' : bot?.state ?? 'idle'}
            size={22}
          />
          <span>{chat.title}</span>
        </div>
        <div className="thread-header-right" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className={`icon-btn ${searchOpen ? 'active' : ''}`}
            onClick={() => setSearchOpen((o) => !o)}
            title="Search in thread (Ctrl+F)"
            aria-label="Search in thread"
          >
            <Search size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onExportThread?.()}
            title="Export thread"
            aria-label="Export thread"
          >
            <Download size={15} />
          </button>
          <button
            type="button"
            className={`icon-btn ${inspectorOpen ? 'active' : ''}`}
            onClick={onToggleInspector}
            title="Toggle Inspector"
            aria-label="Toggle Inspector"
          >
            <PanelRight size={16} />
          </button>
        </div>
      </header>

      {searchOpen ? (
        <div
          className="thread-search-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            maxWidth: 720,
            width: 'calc(100% - 48px)',
            margin: '0 auto 6px',
            padding: '6px 10px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--bg-elevated)',
          }}
        >
          <Search size={14} color="var(--text-muted)" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search messages in this thread…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchQuery('');
                setSearchOpen(false);
              }
            }}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              outline: 'none',
              fontSize: 13,
              color: 'var(--text)',
            }}
          />
          {trimmedSearch ? (
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', flexShrink: 0 }}>
              {visibleItems.length} {visibleItems.length === 1 ? 'match' : 'matches'}
            </span>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            aria-label="Close thread search"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            style={{ width: 22, height: 22 }}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}

      <div className="thread-scroll">
        <div className="thread-column">
          {trimmedSearch && visibleItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)', fontSize: 13 }}>
              No messages matching &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : null}

          {visibleItems.map((item) => {
            const senderBot = item.botId ? bots.find((b) => b.id === item.botId) : bot;
            const authorLabel = item.role === 'user' ? 'You' : senderBot?.name ?? chat.title;
            const isHovered = hoveredItemId === item.id;
            const highlightStyle = trimmedSearch
              ? {
                  borderRadius: 14,
                  outline: '1px solid var(--accent)',
                  outlineOffset: 4,
                }
              : undefined;

            if (item.dividerLabel) {
              return (
                <div key={item.id} className="thread-divider">
                  <span>{item.dividerLabel}</span>
                </div>
              );
            }

            if (item.role === 'user') {
              return (
                <div
                  key={item.id}
                  className="user-msg-wrap"
                  style={highlightStyle}
                  onMouseEnter={() => setHoveredItemId(item.id)}
                  onMouseLeave={() => setHoveredItemId((curr) => (curr === item.id ? null : curr))}
                >
                  {item.replyTo?.excerpt ? (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        borderRight: '2px solid var(--accent)',
                        paddingRight: 8,
                        maxWidth: '65%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.replyTo.excerpt}
                    </div>
                  ) : null}
                  <div className="user-msg-pill">
                    <MarkdownView content={item.text} />
                    <AttachmentList
                      attachments={item.attachments}
                      alignRight
                      client={client}
                      demoMode={demoMode}
                    />
                  </div>
                  <div className="user-msg-time">{formatTime(item.createdAt)}</div>
                  <ReactionBar
                    item={item}
                    alignRight
                    hovered={isHovered}
                    onReactItem={onReactItem}
                    onReply={() => startReply(item, authorLabel)}
                  />
                </div>
              );
            }

            if (
              item.turnSummary &&
              !item.text &&
              !item.approval &&
              !item.toolCalls?.length &&
              !item.errorRecovery
            ) {
              const parts = [
                item.turnSummary.durationLabel,
                item.turnSummary.toolCount ? `${item.turnSummary.toolCount} tools` : undefined,
                item.turnSummary.modelLabel,
                item.turnSummary.tokensLabel,
              ].filter(Boolean);
              return (
                <div key={item.id} className="turn-summary-line">
                  <Check size={11} /> {parts.join(' · ')}
                </div>
              );
            }

            return (
              <div
                key={item.id}
                className="assistant-msg-block"
                style={highlightStyle}
                onMouseEnter={() => setHoveredItemId(item.id)}
                onMouseLeave={() => setHoveredItemId((curr) => (curr === item.id ? null : curr))}
              >
                <div className="assistant-msg-row">
                  <div className="assistant-avatar-col">
                    <TangramAvatar
                      shape={senderBot?.shape ?? 'acorn'}
                      colors={senderBot?.colors ?? ['#C96D33', '#E3A45B', '#6A3F2B']}
                      seed={senderBot?.seed ?? 0}
                      state={item.status === 'streaming' ? 'speaking' : 'idle'}
                      size={28}
                    />
                  </div>
                  <div className="assistant-content-col">
                    {item.replyTo?.excerpt ? (
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-muted)',
                          borderLeft: '2px solid var(--accent)',
                          paddingLeft: 8,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.replyTo.excerpt}
                      </div>
                    ) : null}

                    {item.thinking ? (
                      <details className="thinking-box">
                        <summary>Thinking</summary>
                        <div className="thinking-body">{item.thinking}</div>
                      </details>
                    ) : null}

                    {item.toolCalls?.map((tc) => (
                      <ToolCallPill
                        key={tc.id}
                        tc={tc}
                        itemId={item.id}
                        onStopItem={onStopItem}
                      />
                    ))}

                    {item.text ? <MarkdownView content={item.text} /> : null}

                    <AttachmentList
                      attachments={item.attachments}
                      client={client}
                      demoMode={demoMode}
                    />

                    {item.text ? (
                      <LinkPreviewChips text={item.text} client={client} demoMode={demoMode} />
                    ) : null}

                    {item.routineSuggestion ? (
                      <RoutineSuggestionCard
                        itemId={item.id}
                        data={item.routineSuggestion}
                        client={client}
                        demoMode={demoMode}
                        onAct={onActRoutineSuggestion}
                      />
                    ) : null}

                    {item.signInPrompt ? (
                      <SignInPromptCard
                        itemId={item.id}
                        data={item.signInPrompt}
                        client={client}
                        demoMode={demoMode}
                        onDismiss={onDismissSignIn}
                      />
                    ) : null}

                    {item.errorRecovery?.canRetry ? (
                      <div
                        className="error-recovery-bar"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '9px 12px',
                          borderRadius: 10,
                          border: '1px solid rgba(190, 52, 45, 0.35)',
                          background: 'rgba(190, 52, 45, 0.08)',
                          fontSize: 12.5,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--danger)' }}>
                          <AlertCircle size={14} />
                          <span>
                            {item.errorRecovery.cause ?? 'This turn hit an error and can be retried.'}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onRetryItem?.(item.id)}
                          style={{ flexShrink: 0 }}
                        >
                          <RotateCcw size={12} />
                          Retry
                        </button>
                      </div>
                    ) : null}

                    {item.approval ? (
                      <ApprovalCard
                        approval={item.approval}
                        onDecide={onDecideApproval}
                        onSubmitSecret={onSubmitSecret}
                      />
                    ) : null}

                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, flexWrap: 'wrap' }}>
                      <ReactionBar
                        item={item}
                        hovered={isHovered}
                        onReactItem={onReactItem}
                        onReply={() => startReply(item, authorLabel)}
                      />
                      {item.text.trim() ? (
                        <button
                          type="button"
                          className="icon-btn"
                          title={speakingItemId === item.id ? 'Stop reading aloud' : 'Read aloud'}
                          aria-label={speakingItemId === item.id ? 'Stop reading aloud' : 'Read aloud'}
                          aria-pressed={speakingItemId === item.id}
                          onClick={() => void toggleReadAloud(item)}
                          style={{
                            width: 24,
                            height: 24,
                            padding: 0,
                            opacity: speakingItemId === item.id || isHovered ? 1 : 0.45,
                            color: speakingItemId === item.id ? 'var(--accent)' : 'var(--text-muted)',
                            transition: 'opacity 0.12s ease',
                          }}
                        >
                          {speakingItemId === item.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {item.turnSummary ? (
                  <div className="turn-summary-line">
                    <Check size={11} />{' '}
                    {[
                      item.turnSummary.durationLabel,
                      item.turnSummary.toolCount ? `${item.turnSummary.toolCount} tools` : undefined,
                      item.turnSummary.modelLabel,
                      item.turnSummary.tokensLabel,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                ) : null}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {queue.length > 0 ? (
        <div
          className="queue-bar"
          style={
            queue.length > 1
              ? { flexDirection: 'column', alignItems: 'stretch', gap: 6 }
              : undefined
          }
        >
          {queue.map((q, idx) => (
            <div
              key={q.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                width: '100%',
              }}
            >
              <div className="queue-bar-text">
                <strong>{idx === 0 ? `Queued (${queue.length}):` : `#${idx + 1}:`}</strong> {q.text}
              </div>
              <div className="queue-bar-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={idx === 0}
                  onClick={() => void handleReorderQueue(idx, idx - 1)}
                  title="Move up"
                  aria-label="Move queued message up"
                  style={{ padding: '3px 5px' }}
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={idx === queue.length - 1}
                  onClick={() => void handleReorderQueue(idx, idx + 1)}
                  title="Move down"
                  aria-label="Move queued message down"
                  style={{ padding: '3px 5px' }}
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onQueueOp('steer', q.id)}
                >
                  Send now
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onQueueOp('delete', q.id)}
                  title="Remove queued message"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* 2-row floating rounded composer matching hero-light.png / hero-dark.png */}
      <div className="composer-wrap">
        <div className="composer-column" style={{ position: 'relative' }}>
          {dictationError ? <div className="error-banner">{dictationError}</div> : null}

          {showPopover ? (
            <div
              className="composer-autocomplete"
              role="listbox"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 'calc(100% + 8px)',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--bg-elevated)',
                boxShadow: 'var(--shadow)',
                padding: 4,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                maxHeight: 220,
                overflowY: 'auto',
                zIndex: 30,
              }}
            >
              {suggestions.map((sug, idx) => (
                <button
                  key={sug.id}
                  type="button"
                  role="option"
                  aria-selected={idx === popoverIndex}
                  className={`chat-row ${idx === popoverIndex ? 'active' : ''}`}
                  style={{ padding: '6px 10px' }}
                  onMouseEnter={() => setPopoverIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(sug);
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13 }}>{sug.label}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                    {sug.description}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          {replyTarget ? (
            <div
              className="composer-reply-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 12px',
                marginBottom: 6,
                borderRadius: 10,
                border: '1px solid var(--border)',
                borderLeft: '3px solid var(--accent)',
                background: 'var(--bg-subtle)',
                fontSize: 12,
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <strong>Replying to {replyTarget.authorLabel}:</strong>{' '}
                <span style={{ color: 'var(--text-muted)' }}>{replyTarget.excerpt}</span>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Cancel reply"
                onClick={() => setReplyTarget(null)}
                style={{ width: 20, height: 20, flexShrink: 0 }}
              >
                <X size={12} />
              </button>
            </div>
          ) : null}

          {files.length > 0 ? (
            <div className="attach-chips">
              {files.map((file, idx) => (
                <span key={`${file.name}-${idx}`} className="attach-chip">
                  {file.name}{' '}
                  <button
                    type="button"
                    className="attach-chip-remove"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <div className="composer-card">
            <textarea
              ref={textareaRef}
              rows={1}
              className="composer-input"
              placeholder={`Message ${chat.title}...`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (showPopover) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setPopoverIndex((i) => (i + 1) % suggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setPopoverIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setPopoverDismissedFor(draft);
                    return;
                  }
                  if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                    e.preventDefault();
                    applySuggestion(suggestions[popoverIndex]);
                    return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />

            <div className="composer-toolbar">
              <div className="composer-toolbar-left">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    if (list.length > 0) setFiles((prev) => [...prev, ...list]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="composer-plus-btn"
                  title="Attach files"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={16} />
                </button>

                <button
                  type="button"
                  className="composer-model-pill"
                  onClick={onOpenBrains}
                  title="Switch brain/model"
                >
                  <Sparkles size={12} className="composer-model-ico" />
                  <span>{modelPillLabel}</span>
                </button>

                <button
                  type="button"
                  className="composer-model-pill"
                  onClick={() => void handleSuggestReply()}
                  disabled={suggesting}
                  title="Suggest reply"
                  aria-label="Suggest reply"
                  style={{
                    color: suggesting ? 'var(--text-muted)' : 'var(--accent)',
                    opacity: suggesting ? 0.65 : 1,
                  }}
                >
                  <Sparkles size={12} />
                  <span>{suggesting ? 'Thinking…' : 'Suggest reply'}</span>
                </button>
              </div>

              <div className="composer-toolbar-right">
                <button
                  type="button"
                  className={`composer-mic-btn ${dictating ? 'recording' : ''}`}
                  title={dictating ? 'Stop dictation' : 'Voice dictation'}
                  onClick={() => void toggleDictation()}
                >
                  <Mic size={16} />
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    className="composer-circle-btn stop"
                    onClick={onCancelTurn}
                    title="Stop turn"
                  >
                    <Square size={13} />
                  </button>
                ) : hasDraft ? (
                  <button
                    type="button"
                    className="composer-circle-btn"
                    onClick={() => void submit()}
                    title="Send message"
                  >
                    <Send size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="composer-circle-btn"
                    onClick={onOpenVoice}
                    title="Start Voice Mode"
                  >
                    <AudioLines size={15} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
