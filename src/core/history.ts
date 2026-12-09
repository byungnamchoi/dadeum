import { HISTORY_MAX, type HistoryEntry, type RewriteRequest, type RewriteResult } from './domain';

const EXCERPT_LENGTH = 60;

export function historyEntry(request: RewriteRequest, result: RewriteResult, id: string, time: number): HistoryEntry {
  const flat = result.text.replace(/\s+/g, ' ').trim();
  return {
    id,
    time,
    mode: request.mode,
    channel: request.channel,
    tone: request.tone,
    concise: request.concise,
    excerpt: flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH)}…` : flat,
    draft: request.draft,
    context: request.context,
    result,
  };
}

export function addHistory(list: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [entry, ...list.filter((e) => e.id !== entry.id)].slice(0, HISTORY_MAX);
}

export function removeHistory(list: HistoryEntry[], id: string): HistoryEntry[] {
  return list.filter((e) => e.id !== id);
}
