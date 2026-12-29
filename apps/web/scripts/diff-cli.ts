/**
 * Differential test CLI for cross-checking TypeScript core against Rust/Swift golden vectors.
 * Runs directly under Node 24 with `node --experimental-strip-types scripts/diff-cli.ts`.
 */

import { closesCodeFence, parseCodeFence } from '../src/core/codeFence.ts';
import {
  KeyComboError,
  parseKeyCombo,
  parseKeySequence,
  resolveKeyCombo,
} from '../src/core/keyCombo.ts';
import { computeServerProof } from '../src/core/proof.ts';
import { formatRFC3339, parseRFC3339 } from '../src/core/rfc3339.ts';
import { ScreenGeometry } from '../src/core/screenGeometry.ts';
import {
  computeFigureBounds,
  computeShades,
  getPlacementsForShape,
  parseTangramShape,
  shapeFromSeed,
} from '../src/core/tangramShapes.ts';

interface DiffInput {
  codeFences?: { line: string; testClose?: string }[];
  rfc3339Parse?: string[];
  rfc3339Format?: number[];
  screenGeometry?: {
    displayBounds: { x: number; y: number; width: number; height: number };
    backingScale: number;
    maxLongEdge?: number;
    points?: { x: number; y: number }[];
    contains?: { x: number; y: number }[];
  }[];
  keyCombos?: string[];
  keySequences?: string[];
  tangramShapes?: { named?: string | null; seed?: number; colors?: string[] }[];
  serverProofs?: { token: string; nonce: string }[];
}

declare const process: {
  stdin: AsyncIterable<Uint8Array | string>;
  stdout: { write(chunk: string): void };
  stderr: { write(chunk: string): void };
  exit(code: number): never;
};

async function readStdin(): Promise<string> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    chunks.push(bytes);
    total += bytes.byteLength;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return decoder.decode(merged);
}

async function main(): Promise<void> {
  const raw = (await readStdin()).trim();
  const input: DiffInput = raw ? (JSON.parse(raw) as DiffInput) : {};

  const codeFences = (input.codeFences ?? []).map((entry) => {
    const parsed = parseCodeFence(entry.line);
    if (!parsed) {
      return { ok: false };
    }
    const result: { ok: boolean; marks: string; info: string; closes?: boolean } = {
      ok: true,
      marks: parsed.marks,
      info: parsed.info,
    };
    if (entry.testClose !== undefined) {
      result.closes = closesCodeFence(parsed, entry.testClose);
    }
    return result;
  });

  const rfc3339Parse = (input.rfc3339Parse ?? []).map((s) => {
    const parsed = parseRFC3339(s);
    return parsed === null ? null : Math.round(parsed);
  });

  const rfc3339Format = (input.rfc3339Format ?? []).map((ms) => formatRFC3339(ms));

  const screenGeometry = (input.screenGeometry ?? []).map((g) => {
    const geo = new ScreenGeometry(g.displayBounds, g.backingScale, g.maxLongEdge);
    const native = geo.nativePixelSize;
    const img = geo.imageSize;
    const points = (g.points ?? []).map((pt) => {
      const sp = geo.screenPoint(pt.x, pt.y);
      return [sp.x, sp.y] as [number, number];
    });
    const contains = (g.contains ?? []).map((pt) => geo.contains(pt.x, pt.y));
    return {
      nativePixelSize: [native.width, native.height] as [number, number],
      imageSize: [img.width, img.height] as [number, number],
      imagePixelsPerPoint: geo.imagePixelsPerPoint,
      points,
      contains,
    };
  });

  const keyCombos = (input.keyCombos ?? []).map((s) => {
    try {
      const combo = parseKeyCombo(s);
      const resolved = resolveKeyCombo(combo);
      return {
        ok: true as const,
        keyCode: resolved.keyCode,
        modifiers: resolved.modifiers,
        description: resolved.description,
      };
    } catch (err) {
      const errorCode = err instanceof KeyComboError ? err.errorCode : 'unknown_key';
      return { ok: false as const, errorCode };
    }
  });

  const keySequences = (input.keySequences ?? []).map((s) => {
    try {
      const seq = parseKeySequence(s);
      const descriptions = seq.map((c) => resolveKeyCombo(c).description);
      return {
        ok: true as const,
        count: seq.length,
        descriptions,
      };
    } catch (err) {
      const errorCode = err instanceof KeyComboError ? err.errorCode : 'unknown_key';
      return { ok: false as const, errorCode };
    }
  });

  const tangramShapes = (input.tangramShapes ?? []).map((entry) => {
    let shape = parseTangramShape(entry.named);
    if (!shape && entry.seed !== undefined) {
      shape = shapeFromSeed(entry.seed);
    }
    const out: {
      shape: string | null;
      center?: [number, number];
      radius?: number;
      shades?: string[];
    } = { shape };

    if (shape) {
      const bounds = computeFigureBounds(getPlacementsForShape(shape));
      out.center = bounds.center;
      out.radius = bounds.radius;
    }
    if (entry.colors !== undefined) {
      out.shades = computeShades(entry.colors);
    }
    return out;
  });

  const serverProofs = await Promise.all(
    (input.serverProofs ?? []).map((p) => computeServerProof(p.token, p.nonce)),
  );

  const output = {
    codeFences,
    rfc3339Parse,
    rfc3339Format,
    screenGeometry,
    keyCombos,
    keySequences,
    tangramShapes,
    serverProofs,
  };

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
