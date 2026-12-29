import React, { useMemo } from 'react';
import { closesCodeFence, parseCodeFence } from '../core/codeFence.ts';
import type { CodeFence } from '../core/codeFence.ts';

type Block =
  | { type: 'code'; info: string; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'blockquote'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes('-')) return false;
  const cells = splitTableRow(t);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split('|').map((c) => c.trim());
}

export function parseMarkdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let openFence: CodeFence | null = null;
  let codeLines: string[] = [];
  let paraLines: string[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushPara = () => {
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
      paraLines = [];
    }
  };

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'list', ordered: listOrdered, items: listItems });
      listItems = [];
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (openFence) {
      if (closesCodeFence(openFence, line)) {
        blocks.push({ type: 'code', info: openFence.info, text: codeLines.join('\n') });
        openFence = null;
        codeLines = [];
      } else {
        codeLines.push(line);
      }
      continue;
    }

    const fence = parseCodeFence(line);
    if (fence) {
      flushPara();
      flushList();
      openFence = fence;
      codeLines = [];
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }

    // GFM pipe table: header row followed by | --- | --- | separator row
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      flushPara();
      flushList();
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rLine = lines[i].trim();
        if (!rLine || !rLine.includes('|')) {
          i -= 1;
          break;
        }
        rows.push(splitTableRow(rLine));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      flushPara();
      flushList();
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2] });
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushPara();
      flushList();
      blocks.push({ type: 'blockquote', text: trimmed.slice(2) });
      continue;
    }

    const ulMatch = /^[-*]\s+(.*)$/.exec(trimmed);
    if (ulMatch) {
      flushPara();
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(ulMatch[1]);
      continue;
    }

    const olMatch = /^\d+\.\s+(.*)$/.exec(trimmed);
    if (olMatch) {
      flushPara();
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(olMatch[1]);
      continue;
    }

    flushList();
    paraLines.push(line);
  }

  if (openFence) {
    blocks.push({ type: 'code', info: openFence.info, text: codeLines.join('\n') });
  }
  flushPara();
  flushList();

  return blocks;
}

/** Pure React inline formatter — raw HTML is always escaped as plain text nodes (XSS-safe). */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let key = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key++} className="md-inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (match[2] && match[3]) {
      nodes.push(
        <a key={key++} href={match[3]} target="_blank" rel="noopener noreferrer">
          {match[2]}
        </a>,
      );
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export interface MarkdownViewProps {
  content: string;
  className?: string;
}

export function MarkdownView({ content, className }: MarkdownViewProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  return (
    <div className={`md-root ${className ?? ''}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code': {
            if (block.info.toLowerCase() === 'acorn') {
              return (
                <div key={idx} className="md-acorn-block">
                  <div className="md-code-header">
                    <span>acorn block</span>
                  </div>
                  <pre>
                    <code>{block.text}</code>
                  </pre>
                </div>
              );
            }
            return (
              <div key={idx} className="md-code-block">
                <div className="md-code-header">
                  <span>{block.info || 'text'}</span>
                  <button
                    type="button"
                    className="md-copy-btn"
                    onClick={() => {
                      void navigator.clipboard?.writeText(block.text);
                    }}
                  >
                    Copy
                  </button>
                </div>
                <pre>
                  <code>{block.text}</code>
                </pre>
              </div>
            );
          }
          case 'table':
            return (
              <div key={idx} className="md-table-wrap">
                <table className="md-table">
                  <thead>
                    <tr>
                      {block.headers.map((h, i) => (
                        <th key={i}>{renderInline(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {block.headers.map((_, cIdx) => (
                          <td key={cIdx}>{renderInline(row[cIdx] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'heading': {
            const Tag = `h${Math.min(4, Math.max(1, block.level))}` as 'h1' | 'h2' | 'h3' | 'h4';
            return <Tag key={idx}>{renderInline(block.text)}</Tag>;
          }
          case 'blockquote':
            return <blockquote key={idx}>{renderInline(block.text)}</blockquote>;
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag key={idx}>
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item)}</li>
                ))}
              </Tag>
            );
          }
          case 'paragraph':
            return (
              <p key={idx}>
                {block.text.split('\n').map((ln, i, arr) => (
                  <React.Fragment key={i}>
                    {renderInline(ln)}
                    {i < arr.length - 1 ? <br /> : null}
                  </React.Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
