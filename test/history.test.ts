import { describe, expect, it } from 'vitest';
import { HISTORY_MAX, type RewriteRequest } from '../src/core/domain';
import { addHistory, historyEntry, removeHistory } from '../src/core/history';
import { parseHistory } from '../src/core/storage';

const request: RewriteRequest = {
  mode: 'rewrite',
  draft: '내일 회의 3시로 옮겨도 될까요',
  context: '팀장님: 회의 시간 조정 가능할까요?',
  channel: 'kakao',
  tone: 'friendly',
  concise: false,
  model: 'claude-haiku-5-5',
  styleSamples: '넵 확인했어요!',
  revision: { previous: '이전 결과', instruction: '더 짧게' },
};
const result = { text: '내일 회의를\n3시로 옮겨도 될까요?', corrections: [] };
const entry = (n: number) => historyEntry(request, { ...result, text: `결과 ${n}` }, `id-${n}`, 1_000 + n);

describe('historyEntry', () => {
  it('keeps what is needed to restore the draft, context, settings and result, and nothing else', () => {
    expect(historyEntry(request, result, 'a', 42)).toEqual({
      id: 'a',
      time: 42,
      mode: 'rewrite',
      channel: 'kakao',
      tone: 'friendly',
      concise: false,
      excerpt: '내일 회의를 3시로 옮겨도 될까요?',
      draft: request.draft,
      context: request.context,
      result,
    });
  });

  it('cuts long results to a one-line excerpt', () => {
    const long = historyEntry(request, { text: '가'.repeat(200), corrections: [] }, 'a', 1);
    expect(long.excerpt).toBe(`${'가'.repeat(60)}…`);
  });
});

describe('addHistory and removeHistory', () => {
  it('puts the newest first and keeps at most HISTORY_MAX', () => {
    let list = [entry(0)];
    for (let n = 1; n <= HISTORY_MAX + 2; n++) list = addHistory(list, entry(n));
    expect(list).toHaveLength(HISTORY_MAX);
    expect(list[0]!.id).toBe(`id-${HISTORY_MAX + 2}`);
    expect(list.at(-1)!.id).toBe('id-3');
  });

  it('removes one entry by id and leaves the rest in order', () => {
    const list = [entry(3), entry(2), entry(1)];
    expect(removeHistory(list, 'id-2').map((e) => e.id)).toEqual(['id-3', 'id-1']);
    expect(removeHistory(list, 'missing')).toEqual(list);
  });
});

describe('parseHistory', () => {
  it('keeps valid entries in order and drops malformed ones', () => {
    const good = [entry(2), entry(1)];
    expect(parseHistory(good)).toEqual(good);
    expect(parseHistory([entry(2), { ...entry(1), mode: 'shout' }, { id: 'x' }, null, entry(0)])).toEqual([
      entry(2),
      entry(0),
    ]);
  });

  it('reads anything that is not a list as empty, and caps the length', () => {
    expect(parseHistory(undefined)).toEqual([]);
    expect(parseHistory({ 0: entry(0) })).toEqual([]);
    expect(parseHistory(Array.from({ length: 15 }, (_, n) => entry(n)))).toHaveLength(HISTORY_MAX);
  });
});
