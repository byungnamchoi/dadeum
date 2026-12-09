import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, STYLE_SAMPLES_MAX } from '../src/core/domain';
import { parseApiKey, parseHandoff, parsePrefs, parseStyleSamples } from '../src/core/storage';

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
  it('accepts a well-formed hand-off and rejects anything else', () => {
    expect(parseHandoff({ windowId: 3, field: 'context', text: '받은 메시지' })).toEqual({
      windowId: 3,
      field: 'context',
      text: '받은 메시지',
    });
    expect(parseHandoff({ windowId: 3, field: 'subject', text: 'x' })).toBeNull();
    expect(parseHandoff({ windowId: 3, field: 'draft', text: 'x', channel: 'email' })).toEqual({
      windowId: 3,
      field: 'draft',
      text: 'x',
      channel: 'email',
    });
    expect(parseHandoff({ windowId: 3, field: 'draft', text: 'x', channel: 'fax' })).toEqual({
      windowId: 3,
      field: 'draft',
      text: 'x',
      channel: undefined,
    });
    expect(parseHandoff(undefined)).toBeNull();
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
