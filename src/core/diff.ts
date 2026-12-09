import { diffArrays, diffChars } from 'diff';

export interface Segment {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

interface Word {
  text: string;
  end: number;
}

const words = (text: string): Word[] =>
  [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], end: m.index + m[0].length }));

const squash = (text: string) => text.replace(/\s+/g, '');

const leadingSpace = (text: string) => /^\s*/.exec(text)![0];

export function diffSegments(before: string, after: string): Segment[] {
  const a = words(before);
  const b = words(after);
  const out: Segment[] = [];
  const push = (kind: Segment['kind'], text: string) => {
    if (!text) return;
    const last = out.at(-1);
    if (last?.kind === kind) last.text += text;
    else out.push({ kind, text });
  };

  let cursorA = 0;
  let cursorB = 0;
  const emit = (endA: number, endB: number) => {
    const old = before.slice(cursorA, endA);
    const next = after.slice(cursorB, endB);
    cursorA = endA;
    cursorB = endB;
    if (old === next) return push('same', old);
    if (squash(old) === squash(next)) {
      for (const c of diffChars(old, next)) push(c.added ? 'added' : c.removed ? 'removed' : 'same', c.value);
      return;
    }
    const leadOld = leadingSpace(old);
    const leadNew = leadingSpace(next);
    if (leadOld === leadNew) push('same', leadOld);
    else {
      push('removed', leadOld);
      push('added', leadNew);
    }
    push('removed', old.slice(leadOld.length));
    push('added', next.slice(leadNew.length));
  };

  let i = 0;
  let j = 0;
  const changes = diffArrays(
    a.map((w) => w.text),
    b.map((w) => w.text),
  );
  for (let k = 0; k < changes.length; ) {
    const change = changes[k]!;
    if (!change.added && !change.removed) {
      for (let n = 0; n < change.count; n++) emit(a[i++]!.end, b[j++]!.end);
      k++;
      continue;
    }
    const startI = i;
    const startJ = j;
    for (; k < changes.length && (changes[k]!.added || changes[k]!.removed); k++) {
      if (changes[k]!.removed) i += changes[k]!.count;
      else j += changes[k]!.count;
    }
    for (const [endI, endJ] of groups(a.slice(startI, i), b.slice(startJ, j))) {
      emit(endI === 0 ? cursorA : a[startI + endI - 1]!.end, endJ === 0 ? cursorB : b[startJ + endJ - 1]!.end);
    }
  }
  emit(before.length, after.length);
  return out;
}

/** Splits a changed run into the smallest word groups whose letters (spaces ignored) have equal length, so a re-spaced word lines up with its original. */
function groups(olds: Word[], news: Word[]): [number, number][] {
  const out: [number, number][] = [];
  let p = 0;
  let r = 0;
  while (p < olds.length && r < news.length) {
    let lenOld = olds[p++]!.text.length;
    let lenNew = news[r++]!.text.length;
    while (lenOld !== lenNew) {
      if (lenOld < lenNew && p < olds.length) lenOld += olds[p++]!.text.length;
      else if (lenNew < lenOld && r < news.length) lenNew += news[r++]!.text.length;
      else return [...out, [olds.length, news.length]];
    }
    out.push([p, r]);
  }
  if (p < olds.length || r < news.length) out.push([olds.length, news.length]);
  return out;
}
