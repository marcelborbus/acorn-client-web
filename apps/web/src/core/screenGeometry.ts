/**
 * Port of AcornComputer/ScreenGeometry.swift.
 * Maps display point bounds and backing scale to downscaled screenshot coordinates
 * and back to clamped screen coordinates.
 * Zero DOM/Node dependencies.
 */

export const MAX_LONG_EDGE = 1568;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export class ScreenGeometry {
  readonly displayBounds: Rect;
  readonly backingScale: number;
  readonly maxLongEdge: number;

  constructor(displayBounds: Rect, backingScale: number, maxLongEdge: number = MAX_LONG_EDGE) {
    this.displayBounds = displayBounds;
    this.backingScale = backingScale > 0 ? backingScale : 1;
    this.maxLongEdge = maxLongEdge >= 1 ? Math.trunc(maxLongEdge) : MAX_LONG_EDGE;
  }

  get nativePixelSize(): Size {
    return {
      width: Math.max(1, Math.round(this.displayBounds.width * this.backingScale)),
      height: Math.max(1, Math.round(this.displayBounds.height * this.backingScale)),
    };
  }

  /** Never upscales small displays; downscales the long edge to <= maxLongEdge (min 1x1). */
  get imageSize(): Size {
    const native = this.nativePixelSize;
    const longEdge = Math.max(native.width, native.height);
    if (longEdge <= this.maxLongEdge) {
      return native;
    }
    const scale = this.maxLongEdge / longEdge;
    return {
      width: Math.max(1, Math.round(native.width * scale)),
      height: Math.max(1, Math.round(native.height * scale)),
    };
  }

  get imagePixelsPerPoint(): number {
    if (this.displayBounds.width <= 0) {
      return 1;
    }
    return this.imageSize.width / this.displayBounds.width;
  }

  /**
   * Maps image pixel coordinates to screen point coordinates using pixel center (+0.5),
   * clamped strictly to `[originX, originX + width - 1] × [originY, originY + height - 1]`.
   */
  screenPoint(imageX: number, imageY: number): Point {
    const img = this.imageSize;
    const minX = this.displayBounds.x;
    const minY = this.displayBounds.y;
    const maxX = minX + Math.max(0, this.displayBounds.width - 1);
    const maxY = minY + Math.max(0, this.displayBounds.height - 1);

    const rawX = minX + ((imageX + 0.5) / img.width) * this.displayBounds.width;
    const rawY = minY + ((imageY + 0.5) / img.height) * this.displayBounds.height;

    return {
      x: Math.min(maxX, Math.max(minX, rawX)),
      y: Math.min(maxY, Math.max(minY, rawY)),
    };
  }

  /** Returns whether `(imageX, imageY)` lies within the generous bounds `[-1, size]`. */
  contains(imageX: number, imageY: number): boolean {
    const img = this.imageSize;
    return imageX >= -1 && imageX <= img.width && imageY >= -1 && imageY <= img.height;
  }
}
