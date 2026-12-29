import { useEffect, useRef, useState } from 'react';
import './acorn-tangram.ts';
import type { AcornTangramElement } from './acorn-tangram.ts';

export interface TangramAvatarProps {
  shape?: string;
  state?: string;
  colors?: string[];
  seed?: number;
  size?: number;
  className?: string;
  onRendererMode?: (mode: 'webgpu' | 'canvas2d') => void;
}

export function TangramAvatar({
  shape,
  state = 'idle',
  colors,
  seed,
  size = 44,
  className,
  onRendererMode,
}: TangramAvatarProps) {
  const ref = useRef<AcornTangramElement | null>(null);
  const [mode, setMode] = useState<'webgpu' | 'canvas2d'>('canvas2d');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode: 'webgpu' | 'canvas2d' }>).detail;
      if (detail?.mode) {
        setMode(detail.mode);
        onRendererMode?.(detail.mode);
      }
    };
    el.addEventListener('renderer-mode-change', handler);
    const current = el.getAttribute('renderer-mode');
    if (current === 'webgpu' || current === 'canvas2d') {
      setMode(current);
      onRendererMode?.(current);
    }
    return () => {
      el.removeEventListener('renderer-mode-change', handler);
    };
  }, [onRendererMode]);

  return (
    <acorn-tangram
      ref={ref}
      className={className}
      shape={shape}
      state={state}
      colors={colors?.join(',')}
      seed={seed !== undefined ? String(seed) : undefined}
      size={String(size)}
      title={`Tangram avatar (${mode.toUpperCase()})`}
    />
  );
}
