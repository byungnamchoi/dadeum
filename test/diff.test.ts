import { describe, expect, it } from 'vitest';
import { diffSegments, type Segment } from '../src/core/diff';

const side = (segments: Segment[], drop: Segment['kind']) =>
  segments
    .filter((s) => s.kind !== drop)
    .map((s) => s.text)
    .join('');

describe('diffSegments', () => {
  it('marks nothing when the text is unchanged', () => {
    expect(diffSegments('자료는 오전 중에 보낼게요.', '자료는 오전 중에 보낼게요.')).toEqual([
      { kind: 'same', text: '자료는 오전 중에 보낼게요.' },
    ]);
  });

  it('shows a spacing-only fix as one added space, not a replaced word', () => {
    expect(diffSegments('할것', '할 것')).toEqual([
      { kind: 'same', text: '할' },
      { kind: 'added', text: ' ' },
      { kind: 'same', text: '것' },
    ]);
    expect(diffSegments('내일 할것 같아요', '내일 할 것 같아요')).toEqual([
      { kind: 'same', text: '내일 할' },
      { kind: 'added', text: ' ' },
      { kind: 'same', text: '것 같아요' },
    ]);
  });

  it('shows a removed space as removed', () => {
    expect(diffSegments('보내 드릴게요', '보내드릴게요')).toEqual([
      { kind: 'same', text: '보내' },
      { kind: 'removed', text: ' ' },
      { kind: 'same', text: '드릴게요' },
    ]);
  });

  it('replaces a misspelled eojeol whole', () => {
    expect(diffSegments('자료는 보낼께요', '자료는 보낼게요')).toEqual([
      { kind: 'same', text: '자료는 ' },
      { kind: 'removed', text: '보낼께요' },
      { kind: 'added', text: '보낼게요' },
    ]);
  });

  it('keeps a spacing fix and a spelling fix next to each other apart', () => {
    expect(diffSegments('자료는 오전중에 보낼께요', '자료는 오전 중에 보낼게요')).toEqual([
      { kind: 'same', text: '자료는 오전' },
      { kind: 'added', text: ' ' },
      { kind: 'same', text: '중에 ' },
      { kind: 'removed', text: '보낼께요' },
      { kind: 'added', text: '보낼게요' },
    ]);
  });

  it('handles words added and removed outright', () => {
    expect(diffSegments('회의 3시로 옮겨요', '회의를 3시로 꼭 옮겨요')).toEqual([
      { kind: 'removed', text: '회의' },
      { kind: 'added', text: '회의를' },
      { kind: 'same', text: ' 3시로' },
      { kind: 'added', text: ' 꼭' },
      { kind: 'same', text: ' 옮겨요' },
    ]);
    expect(diffSegments('정말 고마워요', '고마워요')).toEqual([
      { kind: 'removed', text: '정말 ' },
      { kind: 'same', text: '고마워요' },
    ]);
  });

  it('shows a line break turned into a space', () => {
    expect(diffSegments('네\n알겠어요', '네 알겠어요')).toEqual([
      { kind: 'same', text: '네' },
      { kind: 'removed', text: '\n' },
      { kind: 'added', text: ' ' },
      { kind: 'same', text: '알겠어요' },
    ]);
  });

  it.each([
    ['', ''],
    ['', '새 문장'],
    ['지울 문장', ''],
    ['내일 회의 3시로 옮겨도 될까요 자료는 오전중에 보낼께요', '내일 회의를 3시로 옮겨도 될까요?\n자료는 오전 중에 보낼게요.'],
    ['  앞뒤 공백  ', '앞뒤 공백'],
    ['a b c d', 'x b y d z'],
    ['몇일 안되요', '며칠 안 돼요'],
  ])('rebuilds both texts exactly: %j -> %j', (before, after) => {
    const segments = diffSegments(before, after);
    expect(side(segments, 'added')).toBe(before);
    expect(side(segments, 'removed')).toBe(after);
    expect(segments.every((s) => s.text !== '')).toBe(true);
    for (let i = 1; i < segments.length; i++) expect(segments[i]!.kind).not.toBe(segments[i - 1]!.kind);
  });
});
