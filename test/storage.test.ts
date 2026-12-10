import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, STYLE_SAMPLES_MAX } from '../src/core/domain';
import { parseApiKey, parseDraft, parseHandoff, parsePrefs, parseStyleSamples, parseSurface } from '../src/core/storage';

describe('parsePrefs', () => {
  it('keeps valid saved choices', () => {
    expect(parsePrefs({ channel: 'kakao', tone: 'friendly', concise: false, model: 'claude-haiku-5-5' })).toEqual({
      channel: 'kakao',
      tone: 'friendly',
      concise: false,
      model: 'claude-haiku-5-5',
    });
  });

  it('fills fields added later with defaults when reading prefs saved before them', () => {
    expect(parsePrefs({ channel: 'kakao', tone: 'friendly', concise: false })).toEqual({
      channel: 'kakao',
      tone: 'friendly',
      concise: false,
      model: DEFAULT_PREFS.model,
    });
  });

  it('falls back per field, and wholesale when nothing is stored', () => {
    expect(parsePrefs({ channel: 'fax', tone: 'polite', concise: 'yes', model: 'gpt' })).toEqual({
      ...DEFAULT_PREFS,
      tone: 'polite',
    });
    expect(parsePrefs(undefined)).toEqual(DEFAULT_PREFS);
  });
});

describe('parseHandoff', () => {
  const side = { kind: 'side', windowId: 3 };
  const overlay = { kind: 'overlay', tabId: 9 };

  it('accepts a well-formed hand-off for either surface and rejects anything else', () => {
    expect(parseHandoff({ to: side, field: 'context', text: '받은 메시지' })).toEqual({
      to: side,
      field: 'context',
      text: '받은 메시지',
    });
    expect(parseHandoff({ to: overlay, field: 'draft', text: 'x', channel: 'email' })).toEqual({
      to: overlay,
      field: 'draft',
      text: 'x',
      channel: 'email',
    });
    expect(parseHandoff({ to: side, field: 'draft', text: 'x', channel: 'fax' })).toEqual({
      to: side,
      field: 'draft',
      text: 'x',
      channel: undefined,
    });
    expect(parseHandoff({ to: side, field: 'subject', text: 'x' })).toBeNull();
    expect(parseHandoff({ to: { kind: 'overlay', windowId: 3 }, field: 'draft', text: 'x' })).toBeNull();
    expect(parseHandoff({ windowId: 3, field: 'draft', text: 'x' })).toBeNull();
    expect(parseHandoff(undefined)).toBeNull();
  });
});

describe('parseDraft', () => {
  it('keeps a saved draft and rejects malformed ones', () => {
    const saved = { draft: '자료 보낼게요', context: '', writer: 'a' };
    expect(parseDraft(saved)).toEqual(saved);
    expect(parseDraft({ draft: 'x', context: 3, writer: 'a' })).toBeNull();
    expect(parseDraft({ draft: 'x', context: '' })).toBeNull();
    expect(parseDraft(undefined)).toBeNull();
  });
});

describe('parseSurface', () => {
  it('reads either surface and rejects anything else', () => {
    expect(parseSurface({ kind: 'overlay', tabId: 4 })).toEqual({ kind: 'overlay', tabId: 4 });
    expect(parseSurface({ kind: 'side', windowId: 1 })).toEqual({ kind: 'side', windowId: 1 });
    expect(parseSurface({ kind: 'overlay', tabId: '4' })).toBeNull();
    expect(parseSurface(null)).toBeNull();
  });
});

describe('parseStyleSamples', () => {
  it('keeps text up to the cap and reads anything else as empty', () => {
    expect(parseStyleSamples('넵 알겠습니다\n')).toBe('넵 알겠습니다\n');
    expect(parseStyleSamples('가'.repeat(STYLE_SAMPLES_MAX + 5))).toHaveLength(STYLE_SAMPLES_MAX);
    expect(parseStyleSamples(undefined)).toBe('');
    expect(parseStyleSamples(42)).toBe('');
  });
});

describe('parseApiKey', () => {
  it('trims and treats blank as missing', () => {
    expect(parseApiKey('  sk-ant-abc \n')).toBe('sk-ant-abc');
    expect(parseApiKey('   ')).toBeNull();
    expect(parseApiKey(undefined)).toBeNull();
  });
});
