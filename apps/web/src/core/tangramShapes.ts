/**
 * Port of AcornTangram/TangramShapes.swift and TangramFigure.swift.
 * Contains the 7 classic tangram tiles, all 16 figure silhouettes, 7 poses,
 * palette shade computation, and figure bounds calculation.
 * Zero DOM/Node dependencies.
 */

export const TANGRAM_SHAPES = [
  'fox',
  'owl',
  'cat',
  'rabbit',
  'dog',
  'fish',
  'whale',
  'bird',
  'rocket',
  'boat',
  'house',
  'acorn',
  'mug',
  'scholar',
  'crown',
  'gem',
] as const;

export type TangramShape = (typeof TANGRAM_SHAPES)[number];

export const TANGRAM_POSES = [
  'square',
  'book',
  'pencil',
  'laptop',
  'alert',
  'heap',
  'orbit',
] as const;

export type TangramPose = (typeof TANGRAM_POSES)[number];

export type Vec2 = [number, number];

export interface PiecePlacement {
  x: number;
  y: number;
  /** Degrees counter-clockwise in Y-up coordinates (or matching WebGPU shader convention). */
  angle: number;
  flipX?: boolean;
}

export type TangramPieceIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Local corner vertices for the 7 classic tangram tiles (centered around origin):
 * 0: largeA (triangle, area 1)
 * 1: largeB (triangle, area 1)
 * 2: medium (triangle, area 0.5)
 * 3: smallA (triangle, area 0.25)
 * 4: smallB (triangle, area 0.25)
 * 5: square (quad, area 0.5)
 * 6: parallelogram (quad, area 0.5)
 */
const S = Math.SQRT2;
export const TILE_CORNERS: readonly (readonly Vec2[])[] = [
  // 0: largeA — right triangle legs = 2, centroid offset
  [
    [-0.5, -0.5],
    [1.0, 0.0],
    [-0.5, 0.5],
  ].map(([x, y]): Vec2 => [x * 0.92, y * 1.32]),
  // 1: largeB
  [
    [-0.5, -0.5],
    [1.0, 0.0],
    [-0.5, 0.5],
  ].map(([x, y]): Vec2 => [x * 0.92, y * 1.32]),
  // 2: medium — right triangle
  [
    [-0.45, -0.45],
    [0.9, 0.0],
    [-0.45, 0.45],
  ].map(([x, y]): Vec2 => [x * 0.72, y * 1.0]),
  // 3: smallA
  [
    [-0.33, -0.33],
    [0.66, 0.0],
    [-0.33, 0.33],
  ].map(([x, y]): Vec2 => [x * 0.62, y * 0.88]),
  // 4: smallB
  [
    [-0.33, -0.33],
    [0.66, 0.0],
    [-0.33, 0.33],
  ].map(([x, y]): Vec2 => [x * 0.62, y * 0.88]),
  // 5: square (rotated diamond / classic square)
  [
    [0, -0.34],
    [0.34, 0],
    [0, 0.34],
    [-0.34, 0],
  ],
  // 6: parallelogram
  [
    [-0.48, -0.22],
    [0.18, -0.22],
    [0.48, 0.22],
    [-0.18, 0.22],
  ].map(([x, y]): Vec2 => [x * (S / 1.414), y]),
];

/** Canonical triangulations into triangle vertex lists for WebGPU/Canvas2D. */
export function tileTriangles(index: number): [Vec2, Vec2, Vec2][] {
  const corners = TILE_CORNERS[index % TILE_CORNERS.length];
  if (corners.length === 3) {
    return [[corners[0], corners[1], corners[2]]];
  }
  return [
    [corners[0], corners[1], corners[2]],
    [corners[0], corners[2], corners[3]],
  ];
}

const P = (x: number, y: number, angle: number, flipX = false): PiecePlacement => ({
  x,
  y,
  angle,
  flipX,
});

/** 16 recognizable tangram silhouettes (7 placements each). */
export const FIGURE_PLACEMENTS: Record<TangramShape, readonly PiecePlacement[]> = {
  fox: [
    P(-0.22, -0.22, -135),
    P(0.28, -0.18, 45),
    P(-0.08, 0.38, -45),
    P(-0.34, 0.72, 90),
    P(0.18, 0.72, 90),
    P(-0.08, 0.1, 0),
    P(0.68, -0.45, -35, true),
  ],
  owl: [
    P(-0.3, -0.05, 135),
    P(0.3, -0.05, 45),
    P(0, -0.35, -90),
    P(-0.32, 0.62, 110),
    P(0.32, 0.62, 70),
    P(0, 0.38, 0),
    P(0, -0.68, 0),
  ],
  cat: [
    P(-0.2, -0.15, -150),
    P(0.22, -0.25, 30),
    P(-0.25, 0.35, -60),
    P(-0.46, 0.68, 90),
    P(-0.04, 0.68, 90),
    P(-0.25, 0.08, 0),
    P(0.65, 0.15, 70),
  ],
  rabbit: [
    P(-0.15, -0.28, -130),
    P(0.25, -0.35, -10),
    P(0.05, 0.15, 45),
    P(-0.18, 0.68, 82),
    P(0.04, 0.7, 98),
    P(-0.08, 0.34, 0),
    P(-0.56, -0.58, 25),
  ],
  dog: [
    P(-0.28, -0.15, 180),
    P(0.22, -0.25, 45),
    P(-0.35, 0.28, -90),
    P(0.45, 0.56, -90),
    P(-0.42, -0.62, 180),
    P(0.28, 0.28, 0),
    P(-0.68, 0.15, 120),
  ],
  fish: [
    P(-0.18, 0.28, 135),
    P(-0.18, -0.28, -135),
    P(0.32, 0.0, 180),
    P(-0.68, 0.26, 45),
    P(-0.68, -0.26, -45),
    P(0.06, 0.0, 0),
    P(0.56, 0.0, 90),
  ],
  whale: [
    P(-0.22, -0.1, 180),
    P(0.26, -0.02, -45),
    P(-0.68, 0.12, 135),
    P(-0.88, 0.42, 45),
    P(-0.68, -0.45, -90),
    P(0.46, 0.18, 0),
    P(0.08, -0.38, 10),
  ],
  bird: [
    P(-0.18, 0.0, -45),
    P(0.2, 0.26, 110),
    P(-0.38, -0.38, 45),
    P(0.36, -0.52, -90),
    P(-0.74, -0.55, 160),
    P(0.18, -0.08, 0),
    P(-0.52, 0.45, 35),
  ],
  rocket: [
    P(-0.22, 0.0, 180),
    P(0.22, 0.0, 0),
    P(0, 0.56, 90),
    P(-0.48, -0.48, 135),
    P(0.48, -0.48, 45),
    P(0, -0.42, 0),
    P(0, -0.78, 0),
  ],
  boat: [
    P(-0.12, 0.22, 90),
    P(0.28, 0.18, -90),
    P(-0.35, -0.35, -45),
    P(0.35, -0.35, -135),
    P(0.0, -0.38, -90),
    P(0.05, 0.62, 0),
    P(-0.18, -0.52, 0),
  ],
  house: [
    P(-0.24, 0.34, 90),
    P(0.24, 0.34, 90),
    P(-0.32, -0.28, 180),
    P(0.32, -0.28, 0),
    P(0.0, -0.34, 90),
    P(0.36, 0.54, 45),
    P(-0.08, -0.62, 0),
  ],
  acorn: [
    P(-0.28, 0.12, 135),
    P(0.28, 0.12, 45),
    P(0.0, -0.26, -90),
    P(-0.26, 0.48, 45),
    P(0.26, 0.48, 135),
    P(0.0, 0.44, 0),
    P(0.0, -0.64, 10),
  ],
  mug: [
    P(-0.16, -0.1, 180),
    P(0.18, -0.1, 0),
    P(0.0, 0.34, 180),
    P(-0.08, 0.66, 90),
    P(0.22, 0.66, 90),
    P(0.02, 0.12, 45),
    P(0.56, -0.05, 70),
  ],
  scholar: [
    P(-0.2, -0.35, 135),
    P(0.2, -0.35, 45),
    P(0.0, 0.15, -90),
    P(-0.28, -0.72, 180),
    P(0.28, -0.72, 0),
    P(0.0, 0.46, 0),
    P(0.0, 0.78, 0),
  ],
  crown: [
    P(-0.46, 0.18, 90),
    P(0.46, 0.18, 90),
    P(0.0, 0.28, 90),
    P(-0.34, -0.34, 45),
    P(0.34, -0.34, 135),
    P(0.0, -0.36, 45),
    P(0.0, -0.58, 0),
  ],
  gem: [
    P(-0.26, 0.08, 135),
    P(0.26, 0.08, 45),
    P(0.0, -0.36, -90),
    P(-0.44, 0.42, 45),
    P(0.44, 0.42, 135),
    P(0.0, 0.42, 0),
    P(0.0, 0.0, 45),
  ],
};

/** 7 live status poses matching Acorn's agent states. */
export const POSE_PLACEMENTS: Record<TangramPose, readonly PiecePlacement[]> = {
  square: [
    P(-0.34, 0.0, 0),
    P(0.0, 0.34, -90),
    P(0.34, -0.34, 135),
    P(0.34, 0.16, 180),
    P(-0.02, -0.16, 90),
    P(0.16, -0.02, 0),
    P(-0.34, -0.42, 0),
  ],
  book: [
    P(-0.38, 0.0, 180),
    P(0.38, 0.0, 0),
    P(-0.18, -0.34, 90),
    P(0.18, -0.34, 90),
    P(0.0, 0.36, -90),
    P(0.0, -0.04, 45),
    P(0.0, -0.56, 0),
  ],
  pencil: [
    P(-0.18, 0.1, 45),
    P(0.18, -0.1, -135),
    P(0.42, 0.42, 45),
    P(-0.56, -0.56, -135),
    P(-0.42, -0.38, 45),
    P(0.0, 0.0, 45),
    P(0.56, 0.56, 45),
  ],
  laptop: [
    P(-0.24, 0.24, 90),
    P(0.24, 0.24, 90),
    P(-0.32, -0.28, -90),
    P(0.32, -0.28, -90),
    P(0.0, -0.3, 90),
    P(0.0, 0.26, 45),
    P(0.0, -0.52, 0),
  ],
  alert: [
    P(-0.18, 0.14, 90),
    P(0.18, 0.14, 90),
    P(0.0, 0.56, 90),
    P(-0.34, -0.32, 45),
    P(0.34, -0.32, 135),
    P(0.0, -0.64, 0),
    P(0.0, -0.1, 90),
  ],
  heap: [
    P(-0.34, -0.34, 15),
    P(0.32, -0.28, -155),
    P(-0.08, -0.12, 82),
    P(-0.48, -0.02, -40),
    P(0.46, -0.04, 128),
    P(0.12, -0.44, 14),
    P(-0.16, 0.18, -12),
  ],
  orbit: [
    P(-0.54, 0.0, 0),
    P(0.54, 0.0, 180),
    P(0.0, 0.58, -90),
    P(-0.42, -0.48, 45),
    P(0.42, -0.48, 135),
    P(0.0, 0.0, 0),
    P(0.0, -0.62, 0),
  ],
};

/** Parses a tangram shape name, supporting the legacy `"boot"` -> `"acorn"` alias. */
export function parseTangramShape(name: string | null | undefined): TangramShape | null {
  if (!name) return null;
  const lower = name.trim().toLowerCase();
  if (lower === 'boot') return 'acorn';
  return (TANGRAM_SHAPES as readonly string[]).includes(lower) ? (lower as TangramShape) : null;
}

/** Deterministically maps any integer seed to one of the 16 tangram shapes. */
export function shapeFromSeed(seed: number): TangramShape {
  const n = Math.abs(Math.trunc(seed));
  return TANGRAM_SHAPES[n % TANGRAM_SHAPES.length];
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const TANGRAM_DEEP: RgbColor = { r: 0.12, g: 0.08, b: 0.09 };
const TANGRAM_WHITE: RgbColor = { r: 1, g: 1, b: 1 };
const TANGRAM_PAD_GRAY: RgbColor = { r: 0.6, g: 0.6, b: 0.6 };

function parseHexColor(hex: string): RgbColor {
  const cleaned = hex.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    return { ...TANGRAM_PAD_GRAY };
  }
  return {
    r: parseInt(expanded.slice(0, 2), 16) / 255,
    g: parseInt(expanded.slice(2, 4), 16) / 255,
    b: parseInt(expanded.slice(4, 6), 16) / 255,
  };
}

function toHexColor(c: RgbColor): string {
  const byteHex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${byteHex(c.r)}${byteHex(c.g)}${byteHex(c.b)}`;
}

function mixed(a: RgbColor, b: RgbColor, m: number): RgbColor {
  return {
    r: a.r + (b.r - a.r) * m,
    g: a.g + (b.g - a.g) * m,
    b: a.b + (b.b - a.b) * m,
  };
}

/**
 * Generates 7 harmonious uppercase hex shades (`#RRGGBB`) for the 7 tangram tiles
 * matching `AcornTangram/TangramDrawing.swift` bit-for-bit.
 */
export function computeShades(colors: readonly string[]): string[] {
  const padded: RgbColor[] = colors.map(parseHexColor);
  while (padded.length < 3) {
    padded.push({ ...TANGRAM_PAD_GRAY });
  }
  const [a, b, d] = padded;
  const palette: RgbColor[] = [
    a,
    b,
    d,
    mixed(b, TANGRAM_DEEP, 0.2),
    mixed(d, TANGRAM_WHITE, 0.35),
    mixed(a, d, 0.5),
    mixed(a, b, 0.5),
  ];
  return palette.map(toHexColor);
}

/** Transforms a tile's local corner into world space for the given placement. */
export function transformCorner(corner: Vec2, placement: PiecePlacement): Vec2 {
  const rad = (placement.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lx = placement.flipX ? -corner[0] : corner[0];
  const ly = corner[1];
  return [placement.x + lx * cos - ly * sin, placement.y + lx * sin + ly * cos];
}

/** Computes bounding circle `{ center, radius }` across all 7 placed tangram pieces. */
export function computeFigureBounds(pieces: readonly PiecePlacement[]): {
  center: Vec2;
  radius: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const worldVerts: Vec2[] = [];
  for (let i = 0; i < Math.min(pieces.length, TILE_CORNERS.length); i += 1) {
    const corners = TILE_CORNERS[i];
    const placement = pieces[i];
    for (let j = 0; j < corners.length; j += 1) {
      const [wx, wy] = transformCorner(corners[j], placement);
      worldVerts.push([wx, wy]);
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
    }
  }

  if (worldVerts.length === 0) {
    return { center: [0, 0], radius: 1 };
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  let maxDistSq = 0;
  for (let i = 0; i < worldVerts.length; i += 1) {
    const dx = worldVerts[i][0] - cx;
    const dy = worldVerts[i][1] - cy;
    const dSq = dx * dx + dy * dy;
    if (dSq > maxDistSq) maxDistSq = dSq;
  }

  return {
    center: [cx, cy],
    radius: Math.sqrt(maxDistSq),
  };
}

/** Returns a pose or shape placement array. */
export function getPlacementsForShape(shape: TangramShape): readonly PiecePlacement[] {
  return FIGURE_PLACEMENTS[shape];
}

export function getPlacementsForPose(pose: TangramPose): readonly PiecePlacement[] {
  return POSE_PLACEMENTS[pose];
}
