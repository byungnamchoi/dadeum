import { describe, expect, it } from 'vitest';
import { parseInit, parseMessage, parseOffset, parseTabMessage, parseToken } from '../src/core/messages';
import { DEFAULT_OFFSET } from '../src/core/overlay';

const TOKEN = crypto.randomUUID();

describe('parseOffset', () => {
  it('keeps a finite saved position and falls back to the default', () => {
    expect(parseOffset({ right: 40, bottom: 200 })).toEqual({ right: 40, bottom: 200 });
    expect(parseOffset({ right: Number.NaN, bottom: 0 })).toEqual(DEFAULT_OFFSET);
    expect(parseOffset({ right: '40', bottom: 0 })).toEqual(DEFAULT_OFFSET);
    expect(parseOffset(undefined)).toEqual(DEFAULT_OFFSET);
  });

  it('puts a position saved by 0.2 (measured from the top) back at the default', () => {
    expect(parseOffset({ right: 20, top: 88 })).toEqual(DEFAULT_OFFSET);
  });
});

describe('parseMessage', () => {
  it('accepts the three overlay messages and nothing else', () => {
    expect(parseMessage({ type: 'overlay-surface', token: 't' })).toEqual({ type: 'overlay-surface', token: 't' });
    expect(parseMessage({ type: 'overlay-init', token: 'ignored' })).toEqual({ type: 'overlay-init' });
    expect(parseMessage({ type: 'overlay-offset', offset: { right: 1, bottom: 2 } })).toEqual({
      type: 'overlay-offset',
      offset: { right: 1, bottom: 2 },
    });
    expect(parseMessage({ type: 'overlay-offset', offset: { right: 1, top: 2 } })).toBeNull();
    expect(parseMessage({ type: 'overlay-surface' })).toBeNull();
    expect(parseMessage({ type: 'get-key' })).toBeNull();
    expect(parseMessage('overlay-surface')).toBeNull();
  });
});

describe('parseTabMessage', () => {
  it('accepts only the toggle and expand commands', () => {
    expect(parseTabMessage({ type: 'overlay-command', command: 'toggle' })).toEqual({ type: 'overlay-command', command: 'toggle' });
    expect(parseTabMessage({ type: 'overlay-command', command: 'expand' })).toEqual({ type: 'overlay-command', command: 'expand' });
    expect(parseTabMessage({ type: 'overlay-command', command: 'close' })).toBeNull();
    expect(parseTabMessage({ type: 'overlay-init' })).toBeNull();
    expect(parseTabMessage(null)).toBeNull();
  });
});

describe('parseInit', () => {
  it('needs a full token and falls back to the default position', () => {
    expect(parseInit({ token: TOKEN, offset: { right: 30, bottom: 40 } })).toEqual({
      token: TOKEN,
      offset: { right: 30, bottom: 40 },
    });
    expect(parseInit({ token: TOKEN, offset: { right: 30, top: 40 } })).toEqual({ token: TOKEN, offset: DEFAULT_OFFSET });
    expect(parseInit({ token: 'short', offset: DEFAULT_OFFSET })).toBeNull();
    expect(parseInit(null)).toBeNull();
    expect(parseInit(undefined)).toBeNull();
  });
});

describe('parseToken', () => {
  it('accepts only a full-length token string', () => {
    expect(parseToken(TOKEN)).toBe(TOKEN);
    expect(parseToken('short')).toBeNull();
    expect(parseToken(42)).toBeNull();
  });
});
