import { describe, expect, it } from 'vitest';
import { parseMessage, parseOffset, parseToken } from '../src/core/messages';
import { DEFAULT_OFFSET } from '../src/core/overlay';

describe('parseOffset', () => {
  it('keeps a finite saved position and falls back to the default', () => {
    expect(parseOffset({ right: 40, top: 200 })).toEqual({ right: 40, top: 200 });
    expect(parseOffset({ right: Number.NaN, top: 0 })).toEqual(DEFAULT_OFFSET);
    expect(parseOffset({ right: '40', top: 0 })).toEqual(DEFAULT_OFFSET);
    expect(parseOffset(undefined)).toEqual(DEFAULT_OFFSET);
  });
});

describe('parseMessage', () => {
  it('accepts the two overlay messages and nothing else', () => {
    expect(parseMessage({ type: 'overlay-surface', token: 't' })).toEqual({ type: 'overlay-surface', token: 't' });
    expect(parseMessage({ type: 'overlay-offset', offset: { right: 1, top: 2 } })).toEqual({
      type: 'overlay-offset',
      offset: { right: 1, top: 2 },
    });
    expect(parseMessage({ type: 'overlay-surface' })).toBeNull();
    expect(parseMessage({ type: 'get-key' })).toBeNull();
    expect(parseMessage('overlay-surface')).toBeNull();
  });
});

describe('parseToken', () => {
  it('accepts only a full-length token string', () => {
    const token = crypto.randomUUID();
    expect(parseToken(token)).toBe(token);
    expect(parseToken('short')).toBeNull();
    expect(parseToken(42)).toBeNull();
  });
});
