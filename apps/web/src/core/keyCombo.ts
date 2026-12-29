/**
 * Port of AcornComputer/KeyCombo.swift.
 * Parses key combos and sequences into macOS Carbon key codes and modifier flags.
 * Zero DOM/Node dependencies.
 */

export const KeyModifiers = {
  command: 1,
  shift: 2,
  option: 4,
  control: 8,
  function: 16,
} as const;

export type KeyComboErrorCode = 'empty' | 'only_modifiers' | 'unknown_key';

export class KeyComboError extends Error {
  readonly errorCode: KeyComboErrorCode;

  constructor(errorCode: KeyComboErrorCode, message: string) {
    super(message);
    this.name = 'KeyComboError';
    this.errorCode = errorCode;
  }
}

export interface KeyCombo {
  key: string;
  modifiers: number;
}

export interface ResolvedKeyCombo {
  keyCode: number;
  modifiers: number;
  description: string;
}

const KEY_CODES: Record<string, number> = {
  // Letters (US ANSI Carbon kVK_ANSI_*)
  a: 0,
  s: 1,
  d: 2,
  f: 3,
  h: 4,
  g: 5,
  z: 6,
  x: 7,
  c: 8,
  v: 9,
  b: 11,
  q: 12,
  w: 13,
  e: 14,
  r: 15,
  y: 16,
  t: 17,
  o: 31,
  u: 32,
  i: 34,
  p: 35,
  l: 37,
  j: 38,
  k: 40,
  n: 45,
  m: 46,

  // Digits
  '1': 18,
  '2': 19,
  '3': 20,
  '4': 21,
  '6': 22,
  '5': 23,
  '9': 25,
  '7': 26,
  '8': 28,
  '0': 29,

  // Punctuation
  '=': 24,
  equal: 24,
  equals: 24,
  '+': 24,
  plus: 24,
  '-': 27,
  minus: 27,
  dash: 27,
  ']': 30,
  rbracket: 30,
  rightbracket: 30,
  '[': 33,
  lbracket: 33,
  leftbracket: 33,
  "'": 39,
  quote: 39,
  apostrophe: 39,
  ';': 41,
  semicolon: 41,
  '\\': 42,
  backslash: 42,
  ',': 43,
  comma: 43,
  '/': 44,
  slash: 44,
  '.': 47,
  period: 47,
  dot: 47,
  '`': 50,
  grave: 50,
  backtick: 50,

  // Control / navigation
  return: 36,
  enter: 36,
  ret: 36,
  tab: 48,
  space: 49,
  spacebar: 49,
  delete: 51,
  backspace: 51,
  bs: 51,
  escape: 53,
  esc: 53,
  capslock: 57,
  clear: 71,
  help: 114,
  home: 115,
  pageup: 116,
  pgup: 116,
  forwarddelete: 117,
  fwddelete: 117,
  del: 117,
  end: 119,
  pagedown: 121,
  pgdn: 121,
  left: 123,
  right: 124,
  down: 125,
  up: 126,

  // Function keys
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
  f13: 105,
  f14: 107,
  f15: 113,
  f16: 106,
  f17: 64,
  f18: 79,
  f19: 80,
  f20: 90,
};

const MODIFIER_ALIASES: Record<string, number> = {
  cmd: KeyModifiers.command,
  command: KeyModifiers.command,
  super: KeyModifiers.command,
  meta: KeyModifiers.command,
  '⌘': KeyModifiers.command,
  shift: KeyModifiers.shift,
  '⇧': KeyModifiers.shift,
  opt: KeyModifiers.option,
  option: KeyModifiers.option,
  alt: KeyModifiers.option,
  '⌥': KeyModifiers.option,
  ctrl: KeyModifiers.control,
  control: KeyModifiers.control,
  ctl: KeyModifiers.control,
  '⌃': KeyModifiers.control,
  fn: KeyModifiers.function,
  function: KeyModifiers.function,
};

const DISPLAY_KEYS: Record<string, string> = {
  return: '↩',
  enter: '↩',
  ret: '↩',
  tab: '⇥',
  space: 'Space',
  spacebar: 'Space',
  delete: '⌫',
  backspace: '⌫',
  bs: '⌫',
  forwarddelete: '⌦',
  fwddelete: '⌦',
  del: '⌦',
  escape: 'Esc',
  esc: 'Esc',
  left: '←',
  right: '→',
  up: '↑',
  down: '↓',
  home: '↖',
  end: '↘',
  pageup: '⇞',
  pgup: '⇞',
  pagedown: '⇟',
  pgdn: '⇟',
  plus: '+',
  minus: '-',
  dash: '-',
  equal: '=',
  equals: '=',
  comma: ',',
  period: '.',
  dot: '.',
  slash: '/',
  backslash: '\\',
  semicolon: ';',
  quote: "'",
  apostrophe: "'",
  grave: '`',
  backtick: '`',
  lbracket: '[',
  leftbracket: '[',
  rbracket: ']',
  rightbracket: ']',
};

function tokenizeCombo(raw: string): string[] {
  const s = raw.trim();
  if (!s) return [];
  if (s === '+') return ['+'];
  if (s.endsWith('++')) {
    const prefix = s.slice(0, -2).split('+').filter((p) => p.length > 0);
    return [...prefix, '+'];
  }
  if (s.includes('+')) {
    return s.split('+').map((t) => t.trim());
  }
  if (s.length > 2 && s.includes('-') && !s.endsWith('-')) {
    const parts = s.split('-');
    const allMods = parts.slice(0, -1).every((p) => MODIFIER_ALIASES[p.toLowerCase()] !== undefined);
    if (allMods) {
      return parts.map((t) => t.trim());
    }
  }
  return [s];
}

const FUNCTION_FLAG_KEYS = new Set([
  'up', 'arrowup', 'uparrow', 'down', 'arrowdown', 'downarrow',
  'left', 'arrowleft', 'leftarrow', 'right', 'arrowright', 'rightarrow',
  'home', 'end', 'pageup', 'pgup', 'pagedown', 'pgdn',
  'forwarddelete', 'fwddelete', 'help',
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10',
  'f11', 'f12', 'f13', 'f14', 'f15', 'f16', 'f17', 'f18', 'f19', 'f20',
]);

const SHIFTED_CHARS = new Set([
  '!', '@', '#', '$', '%', '^', '&', '*', '(', ')',
  '_', '+', 'plus', '{', '}', '|', ':', '"', '<', '>', '?', '~',
]);

/**
 * Parses a key combo string such as `"cmd+shift+t"`, `"cmd++"`, `"ctrl-c"`, or `"option+shift+/"`.
 */
export function parseKeyCombo(text: string): KeyCombo {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new KeyComboError('empty', 'Key combo is empty.');
  }

  const tokens = tokenizeCombo(trimmed);
  if (tokens.length === 0) {
    throw new KeyComboError('empty', 'Key combo is empty.');
  }
  if (tokens.some((t) => t.length === 0)) {
    throw new KeyComboError(
      'unknown_key',
      `Unknown key "${trimmed}". Try a combo like "cmd+shift+t".`,
    );
  }

  let modifiers = 0;
  let key: string | null = null;

  for (let i = 0; i < tokens.length; i += 1) {
    const lower = tokens[i].toLowerCase();
    const mod = MODIFIER_ALIASES[lower];
    if (mod !== undefined && i < tokens.length - 1) {
      modifiers |= mod;
    } else if (mod !== undefined && i === tokens.length - 1 && key === null) {
      modifiers |= mod;
    } else if (key === null) {
      key = lower;
    } else if (mod !== undefined) {
      modifiers |= mod;
    } else {
      throw new KeyComboError(
        'unknown_key',
        `Unknown key "${tokens[i]}" in "${text}". Try a combo like "cmd+shift+t".`,
      );
    }
  }

  if (key === null) {
    throw new KeyComboError('only_modifiers', `Key combo "${text}" contains only modifiers.`);
  }

  if (KEY_CODES[key] === undefined) {
    throw new KeyComboError(
      'unknown_key',
      `Unknown key "${key}" in "${text}". Try a combo like "cmd+shift+t".`,
    );
  }

  return { key, modifiers };
}

/**
 * Parses a whitespace-separated sequence of key combos (e.g. `"cmd+k cmd+s"`).
 */
export function parseKeySequence(text: string): KeyCombo[] {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new KeyComboError('empty', 'Key sequence is empty.');
  }
  const parts = trimmed.split(/\s+/).filter((p) => p.length > 0);
  if (parts.length === 0) {
    throw new KeyComboError('empty', 'Key sequence is empty.');
  }
  return parts.map((part) => parseKeyCombo(part));
}

/**
 * Resolves a parsed KeyCombo into its macOS Carbon keyCode, modifier bitflags, and Swift-style description.
 */
export function resolveKeyCombo(combo: KeyCombo): ResolvedKeyCombo {
  const normalized = combo.key.toLowerCase();
  const keyCode = KEY_CODES[normalized];
  if (keyCode === undefined) {
    throw new KeyComboError(
      'unknown_key',
      `Unknown key "${combo.key}". Try a combo like "cmd+shift+t".`,
    );
  }
  let finalMods = combo.modifiers;
  if (FUNCTION_FLAG_KEYS.has(normalized)) {
    finalMods |= KeyModifiers.function;
  } else if (SHIFTED_CHARS.has(normalized)) {
    finalMods |= KeyModifiers.shift;
  }
  return {
    keyCode,
    modifiers: finalMods,
    description: formatKeyCombo(combo),
  };
}

/**
 * Formats a key combo using macOS symbol order (`⌃⌥⇧⌘` + key, e.g. `⌘A`, `⌃C`, `↩`).
 */
export function formatKeyCombo(combo: KeyCombo): string {
  let prefix = '';
  if ((combo.modifiers & KeyModifiers.control) !== 0) prefix += '⌃';
  if ((combo.modifiers & KeyModifiers.option) !== 0) prefix += '⌥';
  if ((combo.modifiers & KeyModifiers.shift) !== 0) prefix += '⇧';
  if ((combo.modifiers & KeyModifiers.command) !== 0) prefix += '⌘';
  if ((combo.modifiers & KeyModifiers.function) !== 0) prefix += 'fn ';

  const lower = combo.key.toLowerCase();
  const display = DISPLAY_KEYS[lower] ?? lower.toUpperCase();
  return `${prefix}${display}`;
}
