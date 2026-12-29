import { describe, expect, it } from 'vitest';
import { closesCodeFence, parseCodeFence } from '../codeFence.ts';
import {
  KeyComboError,
  KeyModifiers,
  formatKeyCombo,
  parseKeyCombo,
  parseKeySequence,
  resolveKeyCombo,
} from '../keyCombo.ts';
import { computeServerProof } from '../proof.ts';
import { formatRFC3339, parseRFC3339 } from '../rfc3339.ts';
import { MAX_LONG_EDGE, ScreenGeometry } from '../screenGeometry.ts';
import {
  TANGRAM_POSES,
  TANGRAM_SHAPES,
  computeFigureBounds,
  computeShades,
  getPlacementsForPose,
  getPlacementsForShape,
  parseTangramShape,
  shapeFromSeed,
} from '../tangramShapes.ts';

describe('codeFence', () => {
  it('parses backtick and tilde fences', () => {
    expect(parseCodeFence('```typescript')).toEqual({ marks: '```', info: 'typescript' });
    expect(parseCodeFence('  ~~~~  acorn  ')).toEqual({ marks: '~~~~', info: 'acorn' });
  });

  it('rejects inline backtick info strings and short fences', () => {
    expect(parseCodeFence('```inline```')).toBeNull();
    expect(parseCodeFence('``ts')).toBeNull();
    expect(parseCodeFence('plain text')).toBeNull();
  });

  it('checks closing fences accurately', () => {
    const fence = parseCodeFence('```js');
    expect(fence).not.toBeNull();
    expect(closesCodeFence(fence!, '```')).toBe(true);
    expect(closesCodeFence(fence!, '  `````  ')).toBe(true);
    expect(closesCodeFence(fence!, '``')).toBe(false);
    expect(closesCodeFence(fence!, '```js')).toBe(false);
    expect(closesCodeFence(fence!, '~~~')).toBe(false);
  });
});

describe('rfc3339', () => {
  it('parses UTC timestamps with fractional digits and offsets', () => {
    expect(parseRFC3339('1970-01-01T00:00:00Z')).toBe(0);
    expect(parseRFC3339('2026-03-15T12:30:45.123456Z')).toBe(Date.UTC(2026, 2, 15, 12, 30, 45, 123));
    expect(parseRFC3339('2026-03-15T14:30:45+02:00')).toBe(Date.UTC(2026, 2, 15, 12, 30, 45, 0));
    expect(parseRFC3339('2026-03-15T07:30:45-05:00')).toBe(Date.UTC(2026, 2, 15, 12, 30, 45, 0));
    expect(parseRFC3339('2024-02-29T00:00:00Z')).toBe(Date.UTC(2024, 1, 29, 0, 0, 0, 0));
  });

  it('rounds sub-millisecond fractional digits', () => {
    expect(parseRFC3339('1970-01-01T00:00:00.1236Z')).toBe(124);
  });

  it('rejects invalid calendar dates', () => {
    expect(parseRFC3339('2026-02-29T00:00:00Z')).toBeNull();
    expect(parseRFC3339('2026-04-31T00:00:00Z')).toBeNull();
    expect(parseRFC3339('2026-13-01T00:00:00Z')).toBeNull();
    expect(parseRFC3339('not-a-date')).toBeNull();
  });

  it('round-trips through formatRFC3339', () => {
    const ms = Date.UTC(2026, 11, 29, 13, 14, 15, 678);
    expect(formatRFC3339(ms)).toBe('2026-12-29T13:14:15.678Z');
    expect(parseRFC3339(formatRFC3339(ms))).toBe(ms);
  });
});

describe('screenGeometry', () => {
  it('never upscales small displays', () => {
    const geo = new ScreenGeometry({ x: 0, y: 0, width: 800, height: 600 }, 1);
    expect(geo.nativePixelSize).toEqual({ width: 800, height: 600 });
    expect(geo.imageSize).toEqual({ width: 800, height: 600 });
    expect(geo.imagePixelsPerPoint).toBeCloseTo(1);
  });

  it('downscales large HiDPI displays to maxLongEdge', () => {
    const geo = new ScreenGeometry({ x: 100, y: 50, width: 1728, height: 1117 }, 2);
    expect(geo.nativePixelSize).toEqual({ width: 3456, height: 2234 });
    expect(geo.imageSize.width).toBe(MAX_LONG_EDGE);
    expect(geo.imageSize.height).toBeLessThanOrEqual(MAX_LONG_EDGE);

    const clamped = geo.screenPoint(99999, -99999);
    expect(clamped.x).toBe(100 + 1727);
    expect(clamped.y).toBe(50);

    expect(geo.contains(-1, 0)).toBe(true);
    expect(geo.contains(-1.5, 0)).toBe(false);
    expect(geo.contains(geo.imageSize.width, geo.imageSize.height)).toBe(true);
  });
});

describe('keyCombo', () => {
  it('parses tricky modifier/key combinations', () => {
    const plus = resolveKeyCombo(parseKeyCombo('cmd++'));
    expect(plus.modifiers).toBe(KeyModifiers.command | KeyModifiers.shift);
    expect(plus.keyCode).toBe(24);
    expect(plus.description).toBe('⌘+');

    const plusWord = resolveKeyCombo(parseKeyCombo('cmd+plus'));
    expect(plusWord.keyCode).toBe(24);

    const ctrlC = resolveKeyCombo(parseKeyCombo('ctrl-c'));
    expect(ctrlC.modifiers).toBe(KeyModifiers.control);
    expect(ctrlC.keyCode).toBe(8);
    expect(ctrlC.description).toBe('⌃C');

    const optShiftSlash = resolveKeyCombo(parseKeyCombo('option+shift+/'));
    expect(optShiftSlash.modifiers).toBe(KeyModifiers.option | KeyModifiers.shift);
    expect(optShiftSlash.keyCode).toBe(44);
    expect(optShiftSlash.description).toBe('⌥⇧/');
  });

  it('parses sequences and formats macOS symbols', () => {
    const seq = parseKeySequence('cmd+k return');
    expect(seq).toHaveLength(2);
    expect(formatKeyCombo(seq[0])).toBe('⌘K');
    expect(formatKeyCombo(seq[1])).toBe('↩');
  });

  it('throws typed errors for empty, only_modifiers, and unknown_key', () => {
    try {
      parseKeyCombo('   ');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(KeyComboError);
      expect((e as KeyComboError).errorCode).toBe('empty');
    }

    try {
      parseKeyCombo('cmd+shift');
      expect.unreachable();
    } catch (e) {
      expect((e as KeyComboError).errorCode).toBe('only_modifiers');
    }

    try {
      parseKeyCombo('cmd+boguskey');
      expect.unreachable();
    } catch (e) {
      expect((e as KeyComboError).errorCode).toBe('unknown_key');
      expect((e as KeyComboError).message).toContain('cmd+shift+t');
    }
  });
});

describe('tangramShapes', () => {
  it('supports all 16 shapes, boot alias, and deterministic seed', () => {
    expect(TANGRAM_SHAPES).toHaveLength(16);
    expect(TANGRAM_POSES).toHaveLength(7);
    expect(parseTangramShape('boot')).toBe('acorn');
    expect(parseTangramShape('FOX')).toBe('fox');
    expect(parseTangramShape('nonexistent')).toBeNull();
    expect(shapeFromSeed(-1)).toBe(TANGRAM_SHAPES[1]);
    expect(shapeFromSeed(16)).toBe('fox');
  });

  it('computes 7 uppercase hex shades matching TangramDrawing.swift', () => {
    const shades = computeShades(['#FF0000', '#00FF00']);
    expect(shades).toHaveLength(7);
    expect(shades[0]).toBe('#FF0000');
    expect(shades[1]).toBe('#00FF00');
    expect(shades[2]).toBe('#999999'); // padded gray (0.6 * 255 = 153 = 0x99)
    expect(shades[3]).toBe('#06D005'); // mixed(#00FF00, deep(0.12,0.08,0.09), 0.2) -> 0.816 * 255 = 208.08 = D0
    expect(shades[4]).toBe('#BDBDBD'); // mixed(0.6, 1.0, 0.35) = 0.74 * 255 = 188.7 -> 189 (BD)
    expect(shades[5]).toBe('#CC4D4D'); // mixed(red, 0.6, 0.5)
    expect(shades[6]).toBe('#808000'); // mixed(red, green, 0.5)
  });

  it('computes valid bounds for every shape and pose', () => {
    for (const shape of TANGRAM_SHAPES) {
      const bounds = computeFigureBounds(getPlacementsForShape(shape));
      expect(bounds.radius).toBeGreaterThan(0.5);
      expect(Number.isFinite(bounds.center[0])).toBe(true);
      expect(Number.isFinite(bounds.center[1])).toBe(true);
    }
    for (const pose of TANGRAM_POSES) {
      const bounds = computeFigureBounds(getPlacementsForPose(pose));
      expect(bounds.radius).toBeGreaterThan(0.3);
    }
  });
});

describe('proof', () => {
  it('computes deterministic base64 HMAC-SHA256 server proof', async () => {
    const p1 = await computeServerProof('test-device-token', 'dGVzdC1ub25jZQ==');
    const p2 = await computeServerProof('test-device-token', 'dGVzdC1ub25jZQ==');
    const p3 = await computeServerProof('other-token', 'dGVzdC1ub25jZQ==');
    expect(p1).toBe(p2);
    expect(p1).not.toBe(p3);
    expect(p1).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });
});
