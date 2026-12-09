import { STORAGE_KEYS, type Handoff, type HistoryEntry, type Prefs } from '../core/domain';
import { parseApiKey, parseHandoff, parseHistory, parsePrefs, parseStyleSamples } from '../core/storage';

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

export async function takeHandoff(raw: unknown): Promise<Handoff | null> {
  const handoff = parseHandoff(raw);
  if (!handoff) return null;
  const win = await chrome.windows.getCurrent();
  if (handoff.windowId !== win.id) return null;
  await chrome.storage.session.remove(STORAGE_KEYS.handoff);
  return handoff;
}
