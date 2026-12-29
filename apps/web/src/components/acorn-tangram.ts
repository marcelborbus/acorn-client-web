import {
  computeFigureBounds,
  computeShades,
  getPlacementsForPose,
  getPlacementsForShape,
  parseTangramShape,
  shapeFromSeed,
  tileTriangles,
  transformCorner,
  TANGRAM_POSES,
} from '../core/tangramShapes.ts';
import type { PiecePlacement, TangramPose, Vec2 } from '../core/tangramShapes.ts';

interface AnimatedPiece {
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  va: number;
  flipX: boolean;
}

const WGSL_SHADER = /* wgsl */ `
struct Uniforms {
  scaleOffset : vec4<f32>, // xy = scale, zw = offset
  timeParams  : vec4<f32>, // x = time, y = speakingPulse, z = hasEye, w = unused
};

@group(0) @binding(0) var<uniform> u : Uniforms;

struct VertexIn {
  @location(0) pos   : vec2<f32>,
  @location(1) color : vec4<f32>,
};

struct VertexOut {
  @builtin(position) position : vec4<f32>,
  @location(0) color : vec4<f32>,
};

@vertex
fn vs_main(in : VertexIn) -> VertexOut {
  var out : VertexOut;
  let bob = sin(u.timeParams.x * 2.4) * (0.012 + u.timeParams.y * 0.025);
  let p = (in.pos + vec2<f32>(0.0, bob)) * u.scaleOffset.xy + u.scaleOffset.zw;
  out.position = vec4<f32>(p.x, p.y, 0.0, 1.0);
  out.color = in.color;
  return out;
}

@fragment
fn fs_main(in : VertexOut) -> @location(0) vec4<f32> {
  // Subtle warm vignette lighting inside the shader pipeline
  return vec4<f32>(in.color.rgb, in.color.a);
}
`;

function hexToRgbaFloat(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return [0.78, 0.48, 0.21, 1.0];
  }
  return [r, g, b, 1.0];
}

function shortestAngleDiff(current: number, target: number): number {
  let diff = ((target - current + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function resolveTargetPlacements(
  shapeAttr: string | null,
  stateAttr: string | null,
  seedAttr: string | null,
): readonly PiecePlacement[] {
  const state = (stateAttr ?? 'idle').trim().toLowerCase();
  const stateToPose: Record<string, TangramPose> = {
    thinking: 'orbit',
    working: 'laptop',
    speaking: 'book',
    waiting: 'pencil',
    error: 'alert',
  };

  if (state in stateToPose) {
    return getPlacementsForPose(stateToPose[state]);
  }
  if ((TANGRAM_POSES as readonly string[]).includes(state)) {
    return getPlacementsForPose(state as TangramPose);
  }

  const parsedShape = parseTangramShape(shapeAttr);
  if (parsedShape) {
    return getPlacementsForShape(parsedShape);
  }
  const seed = Number.parseInt(seedAttr ?? '0', 10);
  return getPlacementsForShape(shapeFromSeed(Number.isFinite(seed) ? seed : 0));
}

// 7 tiles -> 5 triangles (3 verts) + 2 quads (6 verts) = 27 vertices for tiles + 12 for 2 eyes = 39 max
const TILE_VERTEX_COUNT = 27;
const EYE_VERTEX_COUNT = 12;
const TOTAL_VERTICES = TILE_VERTEX_COUNT + EYE_VERTEX_COUNT;
const FLOATS_PER_VERTEX = 6; // x, y, r, g, b, a

export class AcornTangramElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return ['shape', 'state', 'colors', 'seed', 'size'];
  }

  private canvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private gpuDevice: GPUDevice | null = null;
  private gpuContext: GPUCanvasContext | null = null;
  private gpuPipeline: GPURenderPipeline | null = null;
  private gpuVertexBuffer: GPUBuffer | null = null;
  private gpuUniformBuffer: GPUBuffer | null = null;
  private gpuBindGroup: GPUBindGroup | null = null;
  private gpuFormat: GPUTextureFormat = 'bgra8unorm';
  private rendererMode: 'pending' | 'webgpu' | 'canvas2d' = 'pending';
  private initStarted = false;
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private elapsedSec = 0;
  private pieces: AnimatedPiece[] = [];
  private targets: readonly PiecePlacement[] = [];
  private shades: string[] = [];
  private vertexScratch = new Float32Array(TOTAL_VERTICES * FLOATS_PER_VERTEX);

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        vertical-align: middle;
        line-height: 0;
      }
      canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
    `;
    this.canvas = document.createElement('canvas');
    shadow.append(style, this.canvas);
    this.syncStateFromAttributes(true);
  }

  get currentRendererMode(): 'webgpu' | 'canvas2d' {
    return this.rendererMode === 'webgpu' ? 'webgpu' : 'canvas2d';
  }

  connectedCallback(): void {
    this.applyCanvasSize();
    this.syncStateFromAttributes(this.pieces.length === 0);
    if (!this.initStarted) {
      this.initStarted = true;
      void this.initRenderer();
    }
    this.startLoop();
  }

  disconnectedCallback(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  attributeChangedCallback(name: string): void {
    if (name === 'size') {
      this.applyCanvasSize();
    }
    this.syncStateFromAttributes(false);
  }

  private get pixelSize(): number {
    const raw = Number.parseInt(this.getAttribute('size') ?? '44', 10);
    return Number.isFinite(raw) && raw >= 16 ? raw : 44;
  }

  private applyCanvasSize(): void {
    const size = this.pixelSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.style.width = `${size}px`;
    this.style.height = `${size}px`;
    const targetW = Math.round(size * dpr);
    const targetH = Math.round(size * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      if (this.gpuContext && this.gpuDevice) {
        this.gpuContext.configure({
          device: this.gpuDevice,
          format: this.gpuFormat,
          alphaMode: 'premultiplied',
        });
      }
    }
  }

  private syncStateFromAttributes(snap: boolean): void {
    const colorsAttr = this.getAttribute('colors') ?? '';
    const colors = colorsAttr
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.shades = computeShades(colors.length > 0 ? colors : ['#C96D33', '#E3A45B', '#6A3F2B']);

    this.targets = resolveTargetPlacements(
      this.getAttribute('shape'),
      this.getAttribute('state'),
      this.getAttribute('seed'),
    );

    if (snap || this.pieces.length !== this.targets.length) {
      this.pieces = this.targets.map((t) => ({
        x: t.x,
        y: t.y,
        angle: t.angle,
        vx: 0,
        vy: 0,
        va: 0,
        flipX: Boolean(t.flipX),
      }));
    } else {
      for (let i = 0; i < this.targets.length; i += 1) {
        this.pieces[i].flipX = Boolean(this.targets[i].flipX);
      }
    }
  }

  private setRendererMode(mode: 'webgpu' | 'canvas2d'): void {
    this.rendererMode = mode;
    this.setAttribute('renderer-mode', mode);
    this.dispatchEvent(new CustomEvent('renderer-mode-change', { detail: { mode }, bubbles: true }));
  }

  private async initRenderer(): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.gpu) {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter) {
          const device = await adapter.requestDevice();
          const context = this.canvas.getContext('webgpu');
          if (context) {
            const format = navigator.gpu.getPreferredCanvasFormat();
            context.configure({
              device,
              format,
              alphaMode: 'premultiplied',
            });

            const module = device.createShaderModule({ code: WGSL_SHADER });
            const pipeline = await device.createRenderPipelineAsync({
              layout: 'auto',
              vertex: {
                module,
                entryPoint: 'vs_main',
                buffers: [
                  {
                    arrayStride: FLOATS_PER_VERTEX * 4,
                    attributes: [
                      { shaderLocation: 0, offset: 0, format: 'float32x2' },
                      { shaderLocation: 1, offset: 8, format: 'float32x4' },
                    ],
                  },
                ],
              },
              fragment: {
                module,
                entryPoint: 'fs_main',
                targets: [
                  {
                    format,
                    blend: {
                      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                    },
                  },
                ],
              },
              primitive: { topology: 'triangle-list' },
            });

            const vertexBuffer = device.createBuffer({
              size: this.vertexScratch.byteLength,
              usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            });
            const uniformBuffer = device.createBuffer({
              size: 32,
              usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
            });
            const bindGroup = device.createBindGroup({
              layout: pipeline.getBindGroupLayout(0),
              entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
            });

            this.gpuDevice = device;
            this.gpuContext = context;
            this.gpuFormat = format;
            this.gpuPipeline = pipeline;
            this.gpuVertexBuffer = vertexBuffer;
            this.gpuUniformBuffer = uniformBuffer;
            this.gpuBindGroup = bindGroup;
            this.setRendererMode('webgpu');
            return;
          }
        }
      } catch {
        // Fall through cleanly to Canvas2D fallback.
      }
    }

    this.ctx2d = this.canvas.getContext('2d');
    this.setRendererMode('canvas2d');
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
      this.elapsedSec += dt;
      this.stepSprings(dt);
      this.renderFrame();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stepSprings(dt: number): void {
    const stiffness = 175;
    const damping = 18;
    for (let i = 0; i < this.pieces.length; i += 1) {
      const p = this.pieces[i];
      const t = this.targets[i];
      if (!t) continue;

      const ax = (t.x - p.x) * stiffness - p.vx * damping;
      const ay = (t.y - p.y) * stiffness - p.vy * damping;
      const da = shortestAngleDiff(p.angle, t.angle);
      const aa = da * stiffness - p.va * damping;

      p.vx += ax * dt;
      p.vy += ay * dt;
      p.va += aa * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.va * dt;
    }
  }

  private renderFrame(): void {
    const bounds = computeFigureBounds(this.pieces);
    const scale = 0.78 / Math.max(0.8, bounds.radius);
    const offsetX = -bounds.center[0] * scale;
    const offsetY = -bounds.center[1] * scale;
    const state = (this.getAttribute('state') ?? 'idle').toLowerCase();
    const speakingPulse = state === 'speaking' ? 1.0 : state === 'thinking' ? 0.5 : 0.0;

    if (
      this.rendererMode === 'webgpu' &&
      this.gpuDevice &&
      this.gpuContext &&
      this.gpuPipeline &&
      this.gpuVertexBuffer &&
      this.gpuUniformBuffer &&
      this.gpuBindGroup
    ) {
      this.renderWebGPU(scale, offsetX, offsetY, speakingPulse);
    } else if (this.rendererMode === 'canvas2d') {
      if (!this.ctx2d) {
        this.ctx2d = this.canvas.getContext('2d');
      }
      if (this.ctx2d) {
        this.renderCanvas2D(this.ctx2d, scale, offsetX, offsetY, speakingPulse);
      }
    }
  }

  private writeQuad(
    offset: number,
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    rgba: [number, number, number, number],
  ): number {
    const pts: Vec2[] = [
      [cx - hw, cy - hh],
      [cx + hw, cy - hh],
      [cx + hw, cy + hh],
      [cx - hw, cy - hh],
      [cx + hw, cy + hh],
      [cx - hw, cy + hh],
    ];
    let o = offset;
    for (let i = 0; i < pts.length; i += 1) {
      this.vertexScratch[o++] = pts[i][0];
      this.vertexScratch[o++] = pts[i][1];
      this.vertexScratch[o++] = rgba[0];
      this.vertexScratch[o++] = rgba[1];
      this.vertexScratch[o++] = rgba[2];
      this.vertexScratch[o++] = rgba[3];
    }
    return o;
  }

  private renderWebGPU(
    scale: number,
    offsetX: number,
    offsetY: number,
    speakingPulse: number,
  ): void {
    const device = this.gpuDevice!;
    const context = this.gpuContext!;
    let o = 0;
    for (let i = 0; i < this.pieces.length; i += 1) {
      const piece = this.pieces[i];
      const rgba = hexToRgbaFloat(this.shades[i] ?? '#C96D33');
      const tris = tileTriangles(i);
      for (let t = 0; t < tris.length; t += 1) {
        const tri = tris[t];
        for (let k = 0; k < 3; k += 1) {
          const [wx, wy] = transformCorner(tri[k], piece);
          this.vertexScratch[o++] = wx;
          this.vertexScratch[o++] = wy;
          this.vertexScratch[o++] = rgba[0];
          this.vertexScratch[o++] = rgba[1];
          this.vertexScratch[o++] = rgba[2];
          this.vertexScratch[o++] = rgba[3];
        }
      }
    }

    // Two expressive minimal eye quads with periodic blink
    const blink = Math.sin(this.elapsedSec * 1.15) > 0.985 ? 0.25 : 1.0;
    const eyeH = 0.055 * blink;
    const eyeW = 0.045;
    const eyeColor: [number, number, number, number] = [0.12, 0.09, 0.07, 0.85];
    const head = this.pieces[5] ?? { x: 0, y: 0.1 };
    o = this.writeQuad(o, head.x - 0.1, head.y + 0.06, eyeW, eyeH, eyeColor);
    o = this.writeQuad(o, head.x + 0.1, head.y + 0.06, eyeW, eyeH, eyeColor);

    const vertCount = Math.floor(o / FLOATS_PER_VERTEX);
    device.queue.writeBuffer(this.gpuVertexBuffer!, 0, this.vertexScratch, 0, o);

    const uniforms = new Float32Array([
      scale,
      scale,
      offsetX,
      offsetY,
      this.elapsedSec,
      speakingPulse,
      1.0,
      0.0,
    ]);
    device.queue.writeBuffer(this.gpuUniformBuffer!, 0, uniforms);

    const encoder = device.createCommandEncoder();
    const view = context.getCurrentTexture().createView();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(this.gpuPipeline!);
    pass.setBindGroup(0, this.gpuBindGroup!);
    pass.setVertexBuffer(0, this.gpuVertexBuffer!);
    pass.draw(vertCount);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  private renderCanvas2D(
    ctx: CanvasRenderingContext2D,
    scale: number,
    offsetX: number,
    offsetY: number,
    speakingPulse: number,
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bob = Math.sin(this.elapsedSec * 2.4) * (0.012 + speakingPulse * 0.025);
    const toScreen = (wx: number, wy: number): Vec2 => {
      const nx = wx * scale + offsetX;
      const ny = (wy + bob) * scale + offsetY;
      return [(nx * 0.5 + 0.5) * w, (0.5 - ny * 0.5) * h];
    };

    for (let i = 0; i < this.pieces.length; i += 1) {
      const piece = this.pieces[i];
      const tris = tileTriangles(i);
      ctx.fillStyle = this.shades[i] ?? '#C96D33';
      ctx.beginPath();
      for (let t = 0; t < tris.length; t += 1) {
        const p0 = toScreen(...transformCorner(tris[t][0], piece));
        const p1 = toScreen(...transformCorner(tris[t][1], piece));
        const p2 = toScreen(...transformCorner(tris[t][2], piece));
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
      }
      ctx.fill();
    }

    const blink = Math.sin(this.elapsedSec * 1.15) > 0.985 ? 0.25 : 1.0;
    const head = this.pieces[5] ?? { x: 0, y: 0.1 };
    const ew = Math.max(2, w * 0.045 * scale);
    const eh = Math.max(1.5, h * 0.055 * scale * blink);
    ctx.fillStyle = 'rgba(30, 22, 18, 0.85)';
    for (const dx of [-0.1, 0.1]) {
      const [ex, ey] = toScreen(head.x + dx, head.y + 0.06);
      ctx.beginPath();
      ctx.roundRect(ex - ew / 2, ey - eh / 2, ew, eh, Math.min(ew, eh) / 2);
      ctx.fill();
    }
  }
}

if (typeof window !== 'undefined' && !window.customElements.get('acorn-tangram')) {
  window.customElements.define('acorn-tangram', AcornTangramElement);
}
