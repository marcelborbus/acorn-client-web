import type { DetailedHTMLProps, HTMLAttributes } from 'react';
import type { AcornTangramElement } from './components/acorn-tangram.ts';

type CustomEl<T = HTMLElement> = DetailedHTMLProps<HTMLAttributes<T>, T> & Record<string, unknown>;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'acorn-tangram': CustomEl<AcornTangramElement>;
      'sl-alert': CustomEl;
      'sl-badge': CustomEl;
      'sl-button': CustomEl;
      'sl-dialog': CustomEl;
      'sl-divider': CustomEl;
      'sl-input': CustomEl;
      'sl-switch': CustomEl;
      'sl-tab': CustomEl;
      'sl-tab-group': CustomEl;
      'sl-tab-panel': CustomEl;
      'sl-textarea': CustomEl;
      'sl-tooltip': CustomEl;
    }
  }
}
