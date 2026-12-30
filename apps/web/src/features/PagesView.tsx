import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Columns3,
  Database,
  Eye,
  FileCode2,
  FileText,
  History,
  List,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Table,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type {
  Bot,
  CollectionColumn,
  CollectionMeta,
  CollectionRow,
  Page,
  PageDataOverview,
  PageVersion,
} from '../api/types.ts';
import { MarkdownView } from '../components/MarkdownView.tsx';

export interface PagesViewProps {
  client: AcornClient;
  pages: Page[];
  bots: Bot[];
  demoMode: boolean;
  onPagesChanged?: () => void;
}

type TrackerViewMode = 'table' | 'board' | 'list' | 'chart';

interface StatusNotice {
  kind: 'info' | 'error';
  text: string;
}

function buildSandboxedHtml(rawHtml: string): string {
  const cspMeta =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">`;
  if (rawHtml.toLowerCase().includes('<head>')) {
    return rawHtml.replace(/<head>/i, `<head>\n${cspMeta}`);
  }
  return `<!doctype html><html><head>${cspMeta}</head><body>${rawHtml}</body></html>`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCellValue(col: CollectionColumn, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (col.type === 'checkbox') return value ? 'Yes' : 'No';
  if (col.type === 'choice') {
    const match = col.options?.find((opt) => opt.id === String(value) || opt.name === String(value));
    return match ? match.name : String(value);
  }
  if (col.type === 'number') {
    return col.unit ? `${String(value)} ${col.unit}` : String(value);
  }
  return String(value);
}

function getOptionColor(col: CollectionColumn, value: unknown): string | undefined {
  if (col.type !== 'choice' || !col.options) return undefined;
  return col.options.find((opt) => opt.id === String(value) || opt.name === String(value))?.color;
}

function renderCellBadge(col: CollectionColumn, value: unknown) {
  if (col.type === 'checkbox') {
    return (
      <span
        style={{
          fontSize: 11.5,
          fontWeight: 600,
          padding: '2px 7px',
          borderRadius: 99,
          background: value ? 'rgba(62, 142, 86, 0.16)' : 'var(--bg-subtle)',
          color: value ? 'var(--success)' : 'var(--text-muted)',
        }}
      >
        {value ? 'Done' : 'Open'}
      </span>
    );
  }
  if (col.type === 'choice' && value !== null && value !== undefined && value !== '') {
    const label = formatCellValue(col, value);
    const color = getOptionColor(col, value);
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 11.5,
          fontWeight: 600,
          padding: '2px 8px',
          borderRadius: 99,
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
        }}
      >
        {color ? (
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: color,
              flexShrink: 0,
            }}
          />
        ) : null}
        {label}
      </span>
    );
  }
  if (col.type === 'link' && typeof value === 'string' && /^https?:\/\//i.test(value)) {
    return (
      <a
        href={value}
        target="_blank"
        rel="noreferrer"
        style={{ color: 'var(--accent)', textDecoration: 'underline' }}
      >
        {value}
      </a>
    );
  }
  return <span>{formatCellValue(col, value)}</span>;
}

interface BarDatum {
  label: string;
  value: number;
}

function CollectionBarChart({
  collection,
  rows,
}: {
  collection: CollectionMeta;
  rows: CollectionRow[];
}) {
  const numCol = collection.columns.find((c) => c.type === 'number') ?? null;
  const groupCol =
    collection.columns.find((c) => c.type === 'choice') ??
    collection.columns.find((c) => c.type === 'text') ??
    null;

  const { data, chartTitle } = useMemo((): { data: BarDatum[]; chartTitle: string } => {
    if (rows.length === 0) return { data: [], chartTitle: 'No rows to plot' };

    if (numCol) {
      const labelCol =
        collection.columns.find((c) => c.id !== numCol.id && (c.type === 'text' || c.type === 'choice')) ??
        collection.columns.find((c) => c.id !== numCol.id) ??
        null;
      const items: BarDatum[] = rows.slice(0, 12).map((row, idx) => {
        const rawLabel = labelCol ? formatCellValue(labelCol, row.cells[labelCol.id]) : `Row ${idx + 1}`;
        const rawVal = Number(row.cells[numCol.id] ?? 0);
        return {
          label: rawLabel.length > 14 ? `${rawLabel.slice(0, 13)}…` : rawLabel,
          value: Number.isFinite(rawVal) ? Math.max(0, rawVal) : 0,
        };
      });
      return {
        data: items,
        chartTitle: `${numCol.name}${numCol.unit ? ` (${numCol.unit})` : ''}`,
      };
    }

    if (groupCol) {
      const counts = new Map<string, number>();
      for (const row of rows) {
        const key = formatCellValue(groupCol, row.cells[groupCol.id]);
        const bucket = key === '—' ? 'Unset' : key;
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
      }
      const items = Array.from(counts.entries())
        .slice(0, 12)
        .map(([label, value]) => ({
          label: label.length > 14 ? `${label.slice(0, 13)}…` : label,
          value,
        }));
      return { data: items, chartTitle: `Rows by ${groupCol.name}` };
    }

    return {
      data: [{ label: 'Total', value: rows.length }],
      chartTitle: 'Total rows',
    };
  }, [collection.columns, groupCol, numCol, rows]);

  if (data.length === 0) {
    return (
      <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
        Add rows to see a chart visualization.
      </div>
    );
  }

  const svgWidth = 640;
  const svgHeight = 230;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 28;
  const padBottom = 46;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const step = chartW / data.length;
  const barW = Math.min(48, Math.max(14, step * 0.62));
  const ticks = [0, Math.round(maxVal / 2), maxVal];

  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>
        {chartTitle}
      </div>
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        style={{ width: '100%', maxWidth: 680, height: 'auto', display: 'block' }}
        role="img"
        aria-label={chartTitle}
      >
        {ticks.map((t, i) => {
          const y = padTop + chartH - (t / maxVal) * chartH;
          return (
            <g key={`${t}-${i}`}>
              <line
                x1={padLeft}
                y1={y}
                x2={svgWidth - padRight}
                y2={y}
                stroke="var(--border)"
                strokeWidth={1}
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={10.5}
                fill="var(--text-muted)"
              >
                {t}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const barH = Math.max(2, (d.value / maxVal) * chartH);
          const x = padLeft + i * step + (step - barW) / 2;
          const y = padTop + chartH - barH;
          return (
            <g key={`${d.label}-${i}`}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={5}
                fill="var(--accent)"
                opacity={0.9}
              />
              <text
                x={x + barW / 2}
                y={y - 6}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={600}
                fill="var(--text)"
              >
                {d.value}
              </text>
              <text
                x={x + barW / 2}
                y={padTop + chartH + 18}
                textAnchor="middle"
                fontSize={10.5}
                fill="var(--text-muted)"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function PagesView({ client, pages, bots, demoMode, onPagesChanged }: PagesViewProps) {
  const [selectedId, setSelectedId] = useState<string>(pages[0]?.id ?? '');
  const [fullPage, setFullPage] = useState<Page | null>(null);
  const [versions, setVersions] = useState<PageVersion[]>([]);
  const [pageData, setPageData] = useState<PageDataOverview | null>(null);
  const [selectedCollectionName, setSelectedCollectionName] = useState<string>('');
  const [collectionState, setCollectionState] = useState<{
    collection: CollectionMeta;
    rows: CollectionRow[];
  } | null>(null);
  const [rowsByCollection, setRowsByCollection] = useState<Record<string, CollectionRow[]>>({});

  const [trackerView, setTrackerView] = useState<TrackerViewMode>('table');
  const [showVersions, setShowVersions] = useState(false);
  const [previewedVersion, setPreviewedVersion] = useState<(PageVersion & { content?: string }) | null>(null);
  const [loadingVersionPreview, setLoadingVersionPreview] = useState(false);
  const [showChangeLog, setShowChangeLog] = useState(false);
  const [changeLog, setChangeLog] = useState<Record<string, unknown> | null>(null);
  const [loadingChangeLog, setLoadingChangeLog] = useState(false);
  const [showAddRow, setShowAddRow] = useState(false);
  const [newRowCells, setNewRowCells] = useState<Record<string, unknown>>({});
  const [confirmDeletePage, setConfirmDeletePage] = useState(false);

  const [loadingPage, setLoadingPage] = useState(false);
  const [loadingCollection, setLoadingCollection] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState<StatusNotice | null>(null);
  const [bridgeLog, setBridgeLog] = useState<string[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const selectedSummary = useMemo(
    () => pages.find((p) => p.id === selectedId) ?? pages[0] ?? null,
    [pages, selectedId],
  );

  const activePage = useMemo(() => {
    if (!selectedSummary) return null;
    if (!demoMode && fullPage && fullPage.id === selectedSummary.id) {
      return fullPage;
    }
    return selectedSummary;
  }, [demoMode, fullPage, selectedSummary]);

  const ownerBot = useMemo(
    () => (activePage?.botId ? bots.find((b) => b.id === activePage.botId) ?? null : null),
    [activePage?.botId, bots],
  );

  const liveCollections = useMemo(
    () => (pageData?.collections ?? []).filter((c) => !c.deleted),
    [pageData?.collections],
  );

  const loadCollectionRows = useCallback(
    async (pageId: string, colName: string) => {
      if (demoMode || !pageId || !colName) return;
      setLoadingCollection(true);
      try {
        const res = await client.getCollectionRows(pageId, colName);
        setCollectionState(res);
        setRowsByCollection((prev) => ({ ...prev, [colName]: res.rows }));
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : `Failed to load collection "${colName}".`,
        });
      } finally {
        setLoadingCollection(false);
      }
    },
    [client, demoMode],
  );

  const loadPageBundle = useCallback(
    async (pageId: string) => {
      if (demoMode || !pageId) return;
      setLoadingPage(true);
      try {
        const [pageRes, versionsRes, dataRes] = await Promise.allSettled([
          client.getPage(pageId),
          client.getPageVersions(pageId),
          client.getPageData(pageId),
        ]);

        if (pageRes.status === 'fulfilled') setFullPage(pageRes.value);
        else setFullPage(null);

        if (versionsRes.status === 'fulfilled') setVersions(versionsRes.value);
        else setVersions([]);

        if (dataRes.status === 'fulfilled') {
          setPageData(dataRes.value);
          const firstCol = dataRes.value.collections.find((c) => !c.deleted);
          if (firstCol) {
            setSelectedCollectionName((prev) =>
              dataRes.value.collections.some((c) => !c.deleted && c.name === prev) ? prev : firstCol.name,
            );
          } else {
            setSelectedCollectionName('');
            setCollectionState(null);
          }
        } else {
          setPageData(null);
          setSelectedCollectionName('');
          setCollectionState(null);
        }
      } finally {
        setLoadingPage(false);
      }
    },
    [client, demoMode],
  );

  useEffect(() => {
    setConfirmDeletePage(false);
    setShowAddRow(false);
    setNewRowCells({});
    setPreviewedVersion(null);
    setShowChangeLog(false);
    setChangeLog(null);
    setNotice(null);
    setRowsByCollection({});

    if (!selectedSummary) {
      setFullPage(null);
      setVersions([]);
      setPageData(null);
      setSelectedCollectionName('');
      setCollectionState(null);
      return;
    }

    if (demoMode) {
      setFullPage(null);
      setVersions([]);
      setPageData(null);
      setSelectedCollectionName('');
      setCollectionState(null);
      return;
    }

    let cancelled = false;
    setLoadingPage(true);
    void Promise.allSettled([
      client.getPage(selectedSummary.id),
      client.getPageVersions(selectedSummary.id),
      client.getPageData(selectedSummary.id),
    ]).then(([pageRes, versionsRes, dataRes]) => {
      if (cancelled) return;
      setFullPage(pageRes.status === 'fulfilled' ? pageRes.value : null);
      setVersions(versionsRes.status === 'fulfilled' ? versionsRes.value : []);
      if (dataRes.status === 'fulfilled') {
        setPageData(dataRes.value);
        const firstCol = dataRes.value.collections.find((c) => !c.deleted);
        setSelectedCollectionName(firstCol ? firstCol.name : '');
        if (!firstCol) setCollectionState(null);
      } else {
        setPageData(null);
        setSelectedCollectionName('');
        setCollectionState(null);
      }
      setLoadingPage(false);
    });

    return () => {
      cancelled = true;
    };
  }, [client, demoMode, selectedSummary?.id]);

  useEffect(() => {
    if (demoMode || !selectedSummary?.id || !selectedCollectionName) return;
    let cancelled = false;
    setLoadingCollection(true);
    void client
      .getCollectionRows(selectedSummary.id, selectedCollectionName)
      .then((res) => {
        if (cancelled) return;
        setCollectionState(res);
        setRowsByCollection((prev) => ({ ...prev, [selectedCollectionName]: res.rows }));
      })
      .catch((err) => {
        if (cancelled) return;
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Failed to load collection rows.',
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingCollection(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, demoMode, selectedCollectionName, selectedSummary?.id]);

  const sandboxSrcDoc = useMemo(() => {
    if (!activePage || activePage.kind !== 'html') return '';
    return buildSandboxedHtml(activePage.content);
  }, [activePage]);

  useEffect(() => {
    if (!activePage || activePage.kind !== 'html') return;

    const handler = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;
      const msg = event.data as { type?: string; name?: string; collection?: string; payload?: unknown };
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'acorn.data.get') {
        const snapshot =
          activePage.data && Object.keys(activePage.data).length > 0
            ? activePage.data
            : {
                collections: liveCollections.map((c) => ({
                  name: c.name,
                  title: c.title,
                  rowCount: c.rowCount,
                  columns: c.columns,
                  rows: rowsByCollection[c.name] ?? [],
                })),
              };
        iframeWin.postMessage({ type: 'acorn.data.snapshot', payload: snapshot }, '*');
        setBridgeLog((prev) => [`Sent acorn.data.snapshot`, ...prev.slice(0, 7)]);
      } else if (msg.type === 'acorn.data.rows' && typeof msg.collection === 'string') {
        const rows = rowsByCollection[msg.collection] ?? [];
        iframeWin.postMessage(
          { type: 'acorn.data.rows', collection: msg.collection, payload: rows },
          '*',
        );
        setBridgeLog((prev) => [`Sent acorn.data.rows("${msg.collection}")`, ...prev.slice(0, 7)]);
      } else if (msg.type === 'acorn.action') {
        const entry = `acorn.action("${msg.name ?? 'unknown'}") ${JSON.stringify(msg.payload ?? {})}`;
        setBridgeLog((prev) => [entry, ...prev.slice(0, 7)]);
        iframeWin.postMessage(
          { type: 'acorn.action.ack', payload: { ok: true, name: msg.name } },
          '*',
        );
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [activePage, liveCollections, rowsByCollection]);

  const handlePreviewVersion = async (version: number) => {
    if (!activePage || demoMode) return;
    setLoadingVersionPreview(true);
    setNotice(null);
    try {
      const detail = await client.getPageVersion(activePage.id, version);
      setPreviewedVersion(detail);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : `Failed to load version ${version}.`,
      });
    } finally {
      setLoadingVersionPreview(false);
    }
  };

  const handleToggleChangeLog = async () => {
    if (!activePage || !activeCollection) return;
    if (showChangeLog) {
      setShowChangeLog(false);
      return;
    }
    setShowChangeLog(true);
    if (demoMode) {
      setChangeLog({ changes: [] });
      return;
    }
    setLoadingChangeLog(true);
    setNotice(null);
    try {
      const data = await client.getCollectionChanges(activePage.id, activeCollection.name);
      setChangeLog(data);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load change log.',
      });
    } finally {
      setLoadingChangeLog(false);
    }
  };

  const handleRestoreVersion = async (version: number) => {
    if (!activePage || demoMode) return;
    setBusyAction(true);
    setNotice(null);
    try {
      const restored = await client.restorePageVersion(activePage.id, version);
      setFullPage(restored);
      setNotice({ kind: 'info', text: `Restored page to version ${version}.` });
      await loadPageBundle(activePage.id);
      onPagesChanged?.();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to restore page version.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeletePage = async () => {
    if (!activePage || demoMode) return;
    setBusyAction(true);
    setNotice(null);
    try {
      const deletedId = activePage.id;
      await client.deletePage(deletedId);
      setConfirmDeletePage(false);
      const next = pages.find((p) => p.id !== deletedId);
      setSelectedId(next?.id ?? '');
      setFullPage(null);
      setVersions([]);
      setPageData(null);
      setCollectionState(null);
      setNotice({ kind: 'info', text: `Deleted page "${activePage.title}".` });
      onPagesChanged?.();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete page.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddRow = async () => {
    if (!activePage || !collectionState || demoMode) return;
    const cells: Record<string, unknown> = {};
    for (const col of collectionState.collection.columns) {
      const raw = newRowCells[col.id];
      if (col.type === 'checkbox') {
        cells[col.id] = Boolean(raw);
      } else if (col.type === 'number') {
        if (raw !== undefined && raw !== '') {
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) cells[col.id] = parsed;
        }
      } else if (raw !== undefined && String(raw).trim() !== '') {
        cells[col.id] = String(raw).trim();
      }
    }

    setBusyAction(true);
    setNotice(null);
    try {
      await client.addCollectionRows(activePage.id, collectionState.collection.name, [{ cells }]);
      setNewRowCells({});
      setShowAddRow(false);
      await loadCollectionRows(activePage.id, collectionState.collection.name);
      setNotice({ kind: 'info', text: 'Row added.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to add row.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteRow = async (rowId: string) => {
    if (!activePage || !collectionState || demoMode) return;
    setBusyAction(true);
    setNotice(null);
    try {
      await client.deleteCollectionRows(activePage.id, collectionState.collection.name, [rowId]);
      await loadCollectionRows(activePage.id, collectionState.collection.name);
      setNotice({ kind: 'info', text: 'Row deleted.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete row.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleUndoCollection = async () => {
    if (!activePage || !collectionState || demoMode) return;
    setBusyAction(true);
    setNotice(null);
    try {
      await client.undoCollectionChange(activePage.id, collectionState.collection.name);
      await loadCollectionRows(activePage.id, collectionState.collection.name);
      setNotice({ kind: 'info', text: 'Undid last collection change.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nothing to undo.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunPageAction = async (key: string, label: string, confirmed?: boolean) => {
    if (!activePage || demoMode) return;
    if (!confirmed && !window.confirm(`Run page action "${label}"?`)) return;
    setBusyAction(true);
    setNotice(null);
    try {
      await client.runPageAction(activePage.id, key, true);
      setNotice({ kind: 'info', text: `Triggered action "${label}".` });
      if (selectedCollectionName) {
        await loadCollectionRows(activePage.id, selectedCollectionName);
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : `Failed to run action "${label}".`,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const activeCollection = collectionState?.collection ?? null;
  const activeRows = collectionState?.rows ?? [];

  const boardGroups = useMemo(() => {
    if (!activeCollection) return [];
    const groupCol =
      activeCollection.columns.find((c) => c.type === 'choice') ??
      activeCollection.columns.find((c) => c.type === 'text') ??
      null;
    if (!groupCol) {
      return [{ key: 'all', title: 'All Rows', color: undefined, rows: activeRows }];
    }

    const buckets = new Map<string, { key: string; title: string; color?: string; rows: CollectionRow[] }>();
    if (groupCol.type === 'choice' && groupCol.options) {
      for (const opt of groupCol.options) {
        buckets.set(opt.id, { key: opt.id, title: opt.name, color: opt.color, rows: [] });
      }
    }

    const unassigned: CollectionRow[] = [];
    for (const row of activeRows) {
      const raw = row.cells[groupCol.id];
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        unassigned.push(row);
        continue;
      }
      const val = String(raw);
      if (buckets.has(val)) {
        buckets.get(val)!.rows.push(row);
      } else {
        const optionMatch =
          groupCol.options?.find((opt) => opt.name === val) ?? null;
        if (optionMatch && buckets.has(optionMatch.id)) {
          buckets.get(optionMatch.id)!.rows.push(row);
        } else {
          if (!buckets.has(val)) {
            buckets.set(val, { key: val, title: val, color: undefined, rows: [] });
          }
          buckets.get(val)!.rows.push(row);
        }
      }
    }

    const result = Array.from(buckets.values());
    if (unassigned.length > 0) {
      result.push({ key: '__unassigned__', title: 'Unassigned', color: undefined, rows: unassigned });
    }
    return result;
  }, [activeCollection, activeRows]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <FileText size={20} color="var(--accent)" />
          <div>
            <h2>Pages</h2>
            <div className="stage-subtitle">
              Markdown notes, data trackers &amp; sandboxed HTML widgets
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <sl-badge variant="success">
            <Shield size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            sandbox=&quot;allow-scripts&quot; + strict CSP
          </sl-badge>
          {activePage && !demoMode ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${showVersions ? 'btn-primary' : ''}`}
                onClick={() => setShowVersions((v) => !v)}
              >
                <History size={13} /> History{versions.length > 0 ? ` (${versions.length})` : ''}
              </button>
              {confirmDeletePage ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busyAction}
                    onClick={() => void handleDeletePage()}
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmDeletePage(false)}
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyAction}
                  onClick={() => setConfirmDeletePage(true)}
                  title="Delete page"
                >
                  <Trash2 size={13} /> Delete
                </button>
              )}
            </>
          ) : null}
        </div>
      </header>

      {notice ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '7px 20px',
            fontSize: 12.5,
            background: notice.kind === 'error' ? 'rgba(180, 52, 45, 0.12)' : 'var(--accent-soft)',
            color: notice.kind === 'error' ? 'var(--danger)' : 'var(--text)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: 2 }}
            onClick={() => setNotice(null)}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}

      <div className="split-view">
        <div className="split-list">
          {pages.map((page) => {
            const pageBot = page.botId ? bots.find((b) => b.id === page.botId) : undefined;
            return (
              <button
                key={page.id}
                type="button"
                className={`chat-row ${selectedSummary?.id === page.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedId(page.id);
                  setBridgeLog([]);
                }}
              >
                {page.kind === 'html' ? (
                  <FileCode2 size={16} color="var(--accent)" />
                ) : (
                  <FileText size={16} color="var(--accent)" />
                )}
                <div className="chat-row-meta">
                  <div className="chat-row-title">
                    <span className="chat-row-name">{page.title}</span>
                    {typeof page.version === 'number' ? (
                      <span className="chat-row-time">v{page.version}</span>
                    ) : null}
                  </div>
                  <div className="chat-row-preview">
                    {page.kind.toUpperCase()}
                    {pageBot ? ` • ${pageBot.name}` : ''}
                  </div>
                </div>
              </button>
            );
          })}
          {pages.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '8px 10px' }}>
              No pages yet.
            </div>
          ) : null}
        </div>

        <div className="split-detail">
          {activePage ? (
            <>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20 }}>{activePage.title}</h2>
                  <div className="stage-subtitle" style={{ marginTop: 2 }}>
                    {activePage.kind.toUpperCase()} page
                    {typeof activePage.version === 'number' ? ` • v${activePage.version}` : ''}
                    {ownerBot ? ` • ${ownerBot.name}` : ''}
                    {activePage.updatedAt
                      ? ` • Updated ${new Date(activePage.updatedAt).toLocaleString()}`
                      : ''}
                  </div>
                </div>
                {loadingPage ? (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading page…</span>
                ) : null}
              </div>

              {showVersions && !demoMode ? (
                <div className="panel-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <History size={15} color="var(--accent)" /> Version History
                    </h3>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowVersions(false)}
                    >
                      Close
                    </button>
                  </div>
                  {versions.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      No previous versions recorded for this page.
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Version</th>
                          <th>Title</th>
                          <th>Source</th>
                          <th>Size</th>
                          <th>Created</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {versions.map((v) => {
                          const isCurrent = activePage.version === v.version;
                          return (
                            <tr key={`${v.pageId}-${v.version}`}>
                              <td>
                                <strong>v{v.version}</strong>
                                {isCurrent ? (
                                  <span style={{ fontSize: 11, color: 'var(--success)', marginLeft: 6 }}>
                                    current
                                  </span>
                                ) : null}
                              </td>
                              <td>{v.title}</td>
                              <td>{v.source}</td>
                              <td>{formatBytes(v.size)}</td>
                              <td>{new Date(v.createdAt).toLocaleString()}</td>
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'inline-flex', gap: 6 }}>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={loadingVersionPreview}
                                    onClick={() => void handlePreviewVersion(v.version)}
                                  >
                                    <Eye size={12} /> Preview
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={busyAction || isCurrent}
                                    onClick={() => void handleRestoreVersion(v.version)}
                                  >
                                    <RotateCcw size={12} /> Restore
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                  {loadingVersionPreview ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 10 }}>
                      Loading version preview…
                    </div>
                  ) : previewedVersion ? (
                    <div
                      style={{
                        marginTop: 12,
                        padding: 12,
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <strong style={{ fontSize: 13 }}>
                          Preview — v{previewedVersion.version}: {previewedVersion.title}
                        </strong>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setPreviewedVersion(null)}
                        >
                          <X size={13} /> Close
                        </button>
                      </div>
                      {activePage.kind === 'markdown' ? (
                        <MarkdownView content={previewedVersion.content ?? ''} />
                      ) : (
                        <pre
                          style={{
                            margin: 0,
                            maxHeight: 260,
                            overflow: 'auto',
                            fontFamily: 'var(--font-mono)',
                            fontSize: 12,
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          {previewedVersion.content ?? '(empty)'}
                        </pre>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {pageData && pageData.actions.length > 0 ? (
                <div className="panel-card">
                  <h3>Page Actions</h3>
                  <div className="badge-row">
                    {pageData.actions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        className="btn btn-sm"
                        disabled={busyAction || demoMode}
                        title={action.does ?? `${action.kind}: ${action.target}`}
                        onClick={() =>
                          void handleRunPageAction(action.key, action.label, action.confirmed)
                        }
                      >
                        <Play size={12} /> {action.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {activePage.kind === 'markdown' ? (
                <div className="panel-card">
                  <MarkdownView content={activePage.content} />
                </div>
              ) : (
                <>
                  <div className="panel-card" style={{ padding: 10 }}>
                    <iframe
                      ref={iframeRef}
                      title={activePage.title}
                      className="sandbox-frame"
                      sandbox="allow-scripts"
                      srcDoc={sandboxSrcDoc}
                    />
                  </div>
                  <div className="panel-card">
                    <h3>postMessage Bridge Log</h3>
                    {bridgeLog.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        Interact with the widget above to inspect `acorn.data.*` and `acorn.action()` messages.
                      </div>
                    ) : (
                      bridgeLog.map((line, i) => (
                        <div
                          key={i}
                          style={{ fontFamily: 'var(--font-mono)', fontSize: 12, padding: '3px 0' }}
                        >
                          {line}
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {liveCollections.length > 0 ? (
                <div className="panel-card">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Database size={16} color="var(--accent)" />
                      <h3 style={{ margin: 0 }}>
                        {activeCollection?.title || 'Data Trackers'}
                      </h3>
                      {activeCollection ? (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {activeRows.length} rows • rev {activeCollection.rev}
                        </span>
                      ) : null}
                      {liveCollections.length > 1 ? (
                        <div className="theme-chips" style={{ marginLeft: 6 }}>
                          {liveCollections.map((col) => (
                            <button
                              key={col.id}
                              type="button"
                              className={`chip ${selectedCollectionName === col.name ? 'active' : ''}`}
                              onClick={() => {
                                setSelectedCollectionName(col.name);
                                setShowAddRow(false);
                                setNewRowCells({});
                                setShowChangeLog(false);
                                setChangeLog(null);
                              }}
                            >
                              {col.title || col.name} ({col.rowCount})
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <div className="theme-chips">
                        <button
                          type="button"
                          className={`chip ${trackerView === 'table' ? 'active' : ''}`}
                          onClick={() => setTrackerView('table')}
                        >
                          <Table size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          Table
                        </button>
                        <button
                          type="button"
                          className={`chip ${trackerView === 'board' ? 'active' : ''}`}
                          onClick={() => setTrackerView('board')}
                        >
                          <Columns3 size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          Board
                        </button>
                        <button
                          type="button"
                          className={`chip ${trackerView === 'list' ? 'active' : ''}`}
                          onClick={() => setTrackerView('list')}
                        >
                          <List size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          List
                        </button>
                        <button
                          type="button"
                          className={`chip ${trackerView === 'chart' ? 'active' : ''}`}
                          onClick={() => setTrackerView('chart')}
                        >
                          <BarChart3 size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          Chart
                        </button>
                      </div>

                      <button
                        type="button"
                        className={`btn btn-sm ${showChangeLog ? 'btn-primary' : ''}`}
                        disabled={!activeCollection}
                        onClick={() => void handleToggleChangeLog()}
                        title="Toggle collection change log"
                      >
                        <History size={12} /> Change Log
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyAction || !activeCollection}
                        onClick={() => void handleUndoCollection()}
                        title="Undo last collection change"
                      >
                        <Undo2 size={12} /> Undo
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyAction || !activeCollection}
                        onClick={() => setShowAddRow((open) => !open)}
                      >
                        <Plus size={12} /> Add Row
                      </button>
                    </div>
                  </div>

                  {showChangeLog ? (
                    <div
                      style={{
                        padding: 12,
                        marginBottom: 12,
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong style={{ fontSize: 12.5 }}>Change Log</strong>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setShowChangeLog(false)}
                        >
                          Close
                        </button>
                      </div>
                      {loadingChangeLog ? (
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Loading change log…</div>
                      ) : changeLog ? (
                        <pre
                          style={{
                            margin: 0,
                            maxHeight: 220,
                            overflow: 'auto',
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11.5,
                          }}
                        >
                          {JSON.stringify(changeLog, null, 2)}
                        </pre>
                      ) : (
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No changes recorded.</div>
                      )}
                    </div>
                  ) : null}

                  {showAddRow && activeCollection ? (
                    <div
                      style={{
                        padding: 12,
                        marginBottom: 12,
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-subtle)',
                      }}
                    >
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                          gap: 10,
                          marginBottom: 10,
                        }}
                      >
                        {activeCollection.columns.map((col) => (
                          <div key={col.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                              {col.name}
                            </label>
                            {col.type === 'checkbox' ? (
                              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(newRowCells[col.id])}
                                  onChange={(e) =>
                                    setNewRowCells((prev) => ({ ...prev, [col.id]: e.target.checked }))
                                  }
                                />
                                <span>{newRowCells[col.id] ? 'Yes' : 'No'}</span>
                              </label>
                            ) : col.type === 'choice' && col.options && col.options.length > 0 ? (
                              <select
                                className="text-input"
                                style={{ padding: '6px 8px', fontSize: 13 }}
                                value={String(newRowCells[col.id] ?? '')}
                                onChange={(e) =>
                                  setNewRowCells((prev) => ({ ...prev, [col.id]: e.target.value }))
                                }
                              >
                                <option value="">Select…</option>
                                {col.options.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                                className="text-input"
                                style={{ padding: '6px 8px', fontSize: 13 }}
                                placeholder={col.unit ? `${col.name} (${col.unit})` : col.name}
                                value={String(newRowCells[col.id] ?? '')}
                                onChange={(e) =>
                                  setNewRowCells((prev) => ({ ...prev, [col.id]: e.target.value }))
                                }
                              />
                            )}
                          </div>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busyAction}
                          onClick={() => void handleAddRow()}
                        >
                          Save Row
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setShowAddRow(false);
                            setNewRowCells({});
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {loadingCollection ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '8px 0' }}>
                      Loading tracker rows…
                    </div>
                  ) : activeCollection ? (
                    trackerView === 'table' ? (
                      <div style={{ overflowX: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              {activeCollection.columns.map((col) => (
                                <th key={col.id}>{col.name}</th>
                              ))}
                              <th style={{ width: 52 }} />
                            </tr>
                          </thead>
                          <tbody>
                            {activeRows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={activeCollection.columns.length + 1}
                                  style={{ color: 'var(--text-muted)', fontSize: 12.5 }}
                                >
                                  No rows yet. Click &quot;Add Row&quot; to create one.
                                </td>
                              </tr>
                            ) : (
                              activeRows.map((row) => (
                                <tr key={row.id}>
                                  {activeCollection.columns.map((col) => (
                                    <td key={col.id}>{renderCellBadge(col, row.cells[col.id])}</td>
                                  ))}
                                  <td style={{ textAlign: 'right' }}>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      title="Delete row"
                                      disabled={busyAction}
                                      onClick={() => void handleDeleteRow(row.id)}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    ) : trackerView === 'board' ? (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: `repeat(${Math.max(1, boardGroups.length)}, minmax(200px, 1fr))`,
                          gap: 10,
                          overflowX: 'auto',
                        }}
                      >
                        {boardGroups.map((group) => (
                          <div
                            key={group.key}
                            style={{
                              border: '1px solid var(--border)',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--bg-subtle)',
                              padding: 10,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: 12,
                                fontWeight: 700,
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                {group.color ? (
                                  <span
                                    style={{
                                      width: 8,
                                      height: 8,
                                      borderRadius: '50%',
                                      background: group.color,
                                    }}
                                  />
                                ) : null}
                                {group.title}
                              </span>
                              <span style={{ color: 'var(--text-muted)' }}>{group.rows.length}</span>
                            </div>
                            {group.rows.length === 0 ? (
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Empty</div>
                            ) : (
                              group.rows.map((row) => (
                                <div
                                  key={row.id}
                                  style={{
                                    border: '1px solid var(--border)',
                                    borderRadius: 'var(--radius-sm)',
                                    background: 'var(--bg-elevated)',
                                    padding: '8px 10px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 4,
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'flex-start',
                                      justifyContent: 'space-between',
                                      gap: 6,
                                    }}
                                  >
                                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                                      {activeCollection.columns[0]
                                        ? formatCellValue(
                                            activeCollection.columns[0],
                                            row.cells[activeCollection.columns[0].id],
                                          )
                                        : row.id}
                                    </div>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      style={{ width: 22, height: 22 }}
                                      title="Delete row"
                                      disabled={busyAction}
                                      onClick={() => void handleDeleteRow(row.id)}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                  {activeCollection.columns.slice(1).map((col) => (
                                    <div
                                      key={col.id}
                                      style={{
                                        fontSize: 11.5,
                                        color: 'var(--text-muted)',
                                        display: 'flex',
                                        gap: 6,
                                        alignItems: 'center',
                                      }}
                                    >
                                      <span>{col.name}:</span>
                                      <span style={{ color: 'var(--text)' }}>
                                        {renderCellBadge(col, row.cells[col.id])}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ))
                            )}
                          </div>
                        ))}
                      </div>
                    ) : trackerView === 'list' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {activeRows.length === 0 ? (
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                            No rows yet.
                          </div>
                        ) : (
                          activeRows.map((row) => (
                            <div
                              key={row.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                padding: '9px 12px',
                                border: '1px solid var(--border)',
                                borderRadius: 'var(--radius-sm)',
                                background: 'var(--bg-subtle)',
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                                  {activeCollection.columns[0]
                                    ? formatCellValue(
                                        activeCollection.columns[0],
                                        row.cells[activeCollection.columns[0].id],
                                      )
                                    : row.id}
                                </div>
                                <div
                                  style={{
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    gap: 10,
                                    marginTop: 4,
                                    fontSize: 12,
                                    color: 'var(--text-muted)',
                                  }}
                                >
                                  {activeCollection.columns.slice(1).map((col) => (
                                    <span key={col.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                      {col.name}: {renderCellBadge(col, row.cells[col.id])}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="icon-btn"
                                title="Delete row"
                                disabled={busyAction}
                                onClick={() => void handleDeleteRow(row.id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    ) : (
                      <CollectionBarChart collection={activeCollection} rows={activeRows} />
                    )
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>Select a page to view.</div>
          )}
        </div>
      </div>
    </div>
  );
}
