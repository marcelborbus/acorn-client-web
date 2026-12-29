/**
 * Port of AcornWire/CodeFence.swift.
 * Pure CommonMark-style fenced code block opening and closing detection.
 * Zero DOM/Node dependencies.
 */

export interface CodeFence {
  /** Opening fence marker characters (e.g. "```", "````", "~~~"). */
  marks: string;
  /** Trimmed info string following the opening marker (e.g. "ts", "acorn"). */
  info: string;
}

/**
 * Parses a line as the opening of a fenced code block (``` or ~~~).
 * Rejects backtick fences whose info string contains another backtick
 * (so inline code spans like ```foo``` are not treated as block openers).
 */
export function parseCodeFence(line: string): CodeFence | null {
  const trimmed = line.replace(/^[ \t]+/, '');
  if (trimmed.length < 3) {
    return null;
  }
  const ch = trimmed[0];
  if (ch !== '`' && ch !== '~') {
    return null;
  }

  let count = 0;
  while (count < trimmed.length && trimmed[count] === ch) {
    count += 1;
  }
  if (count < 3) {
    return null;
  }

  const info = trimmed.slice(count).trim();
  if (ch === '`' && info.includes('`')) {
    return null;
  }

  return {
    marks: ch.repeat(count),
    info,
  };
}

/**
 * Checks whether a line closes the given open code fence.
 * The trimmed line must start with `fence.marks` and contain only `fence.marks[0]`.
 */
export function closesCodeFence(fence: CodeFence, line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < fence.marks.length) {
    return false;
  }
  const ch = fence.marks[0];
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== ch) {
      return false;
    }
  }
  return true;
}
