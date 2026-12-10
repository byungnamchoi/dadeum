import {
  STORAGE_KEYS,
  type Draft,
  type Handoff,
  type HistoryEntry,
  type Prefs,
  type RuntimeMessage,
  type Surface,
} from '../core/domain';
import { isAddressedTo } from '../core/handoff';
import {
  parseApiKey,
  parseDraft,
  parseHandoff,
  parseHistory,
  parsePrefs,
  parseStyleSamples,
  parseSurface,
} from '../core/storage';

export async function identifySurface(): Promise<Surface | null> {
  if (window.top === window) return { kind: 'side', windowId: (await chrome.windows.getCurrent()).id! };
  const token = new URLSearchParams(location.hash.slice(1)).get('overlay');
  if (!token) return null;
  const message: RuntimeMessage = { type: 'overlay-surface', token };
  const surface = parseSurface(await chrome.runtime.sendMessage(message));
  return surface?.kind === 'overlay' ? surface : null;
}

export function controlOverlay(action: 'collapse' | 'close') {
  window.parent.postMessage(`dadeum:${action}`, '*');
}

export async function loadPrefs(): Promise<Prefs> {
  const { [STORAGE_KEYS.prefs]: raw } = await chrome.storage.local.get(STORAGE_KEYS.prefs);
  return parsePrefs(raw);
}

export function savePrefs(prefs: Prefs) {
  chrome.storage.local.set({ [STORAGE_KEYS.prefs]: prefs }).catch(console.error);
}

export async function loadStyleSamples(): Promise<string> {
  const { [STORAGE_KEYS.styleSamples]: raw } = await chrome.storage.local.get(STORAGE_KEYS.styleSamples);
  return parseStyleSamples(raw);
}

export function saveStyleSamples(text: string) {
  const write = text
    ? chrome.storage.local.set({ [STORAGE_KEYS.styleSamples]: text })
    : chrome.storage.local.remove(STORAGE_KEYS.styleSamples);
  write.catch(console.error);
}

export async function loadApiKey(): Promise<string | null> {
  const { [STORAGE_KEYS.apiKey]: raw } = await chrome.storage.local.get(STORAGE_KEYS.apiKey);
  return parseApiKey(raw);
}

export async function saveApiKey(input: string): Promise<string | null> {
  const key = parseApiKey(input);
  if (key) await chrome.storage.local.set({ [STORAGE_KEYS.apiKey]: key });
  return key;
}

export async function deleteApiKey(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.apiKey);
}

export async function loadHistory(): Promise<HistoryEntry[]> {
  const { [STORAGE_KEYS.history]: raw } = await chrome.storage.session.get(STORAGE_KEYS.history);
  return parseHistory(raw);
}

export async function updateHistory(change: (list: HistoryEntry[]) => HistoryEntry[]): Promise<HistoryEntry[]> {
  const next = change(await loadHistory());
  if (next.length) await chrome.storage.session.set({ [STORAGE_KEYS.history]: next });
  else await chrome.storage.session.remove(STORAGE_KEYS.history);
  return next;
}

export async function pendingHandoff(): Promise<unknown> {
  const { [STORAGE_KEYS.handoff]: raw } = await chrome.storage.session.get(STORAGE_KEYS.handoff);
  return raw;
}

export function onHandoff(listener: (raw: unknown) => void): () => void {
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[STORAGE_KEYS.handoff];
    if (area === 'session' && change?.newValue) listener(change.newValue);
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

export async function takeHandoff(raw: unknown, self: Surface): Promise<Handoff | null> {
  const handoff = parseHandoff(raw);
  if (!handoff || !isAddressedTo(handoff, self)) return null;
  await chrome.storage.session.remove(STORAGE_KEYS.handoff);
  return handoff;
}

const WRITER = crypto.randomUUID();

export async function loadDraft(): Promise<Draft | null> {
  const { [STORAGE_KEYS.draft]: raw } = await chrome.storage.session.get(STORAGE_KEYS.draft);
  return parseDraft(raw);
}

export function saveDraft(draft: string, context: string) {
  const value: Draft = { draft, context, writer: WRITER };
  chrome.storage.session.set({ [STORAGE_KEYS.draft]: value }).catch(console.error);
}

export function onDraftFromElsewhere(listener: (draft: Draft) => void): () => void {
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const draft = area === 'session' ? parseDraft(changes[STORAGE_KEYS.draft]?.newValue) : null;
    if (draft && draft.writer !== WRITER) listener(draft);
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}
