import { overlayTokenKey, STORAGE_KEYS, type OverlayInit, type Surface, type TabMessage } from './core/domain';
import { handoffFromClick, MENU_ITEMS, surfaceForTab } from './core/handoff';
import type { Offset, OverlayCommand } from './core/overlay';
import { parseMessage, parseOffset, parseToken } from './core/messages';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.error);
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id, { title }] of Object.entries(MENU_ITEMS)) {
    chrome.contextMenus.create({ id, title, contexts: ['selection'] });
  }
});

function show(to: Surface, command: OverlayCommand) {
  if (to.kind === 'side') chrome.sidePanel.open({ windowId: to.windowId }).catch(console.error);
  else commandOverlay(to.tabId, command).catch(console.error);
}

async function commandOverlay(tabId: number, command: OverlayCommand) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['overlay.js'] });
  const message: TabMessage = { type: 'overlay-command', command };
  await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
}

async function overlayInit(tabId: number): Promise<OverlayInit> {
  const [token, offset] = await Promise.all([overlayToken(tabId), loadOffset()]);
  return { token, offset };
}

async function overlayToken(tabId: number): Promise<string> {
  const key = overlayTokenKey(tabId);
  const { [key]: raw } = await chrome.storage.session.get(key);
  const existing = parseToken(raw);
  if (existing) return existing;
  const token = crypto.randomUUID();
  await chrome.storage.session.set({ [key]: token });
  return token;
}

async function loadOffset(): Promise<Offset> {
  const { [STORAGE_KEYS.overlayPosition]: raw } = await chrome.storage.local.get(STORAGE_KEYS.overlayPosition);
  return parseOffset(raw);
}

async function embeddedSurface(token: string, sender: chrome.runtime.MessageSender): Promise<Surface | null> {
  const tabId = sender.tab?.id;
  if (tabId === undefined || !sender.frameId || sender.origin !== self.location.origin) return null;
  const key = overlayTokenKey(tabId);
  const { [key]: raw } = await chrome.storage.session.get(key);
  return parseToken(raw) === token ? { kind: 'overlay', tabId } : null;
}

chrome.action.onClicked.addListener((tab) => show(surfaceForTab(tab), 'toggle'));

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-panel' && tab) show(surfaceForTab(tab), 'toggle');
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  const to = surfaceForTab(tab);
  const handoff = handoffFromClick(info, to);
  if (!handoff) return;
  show(to, 'expand');
  chrome.storage.session.set({ [STORAGE_KEYS.handoff]: handoff }).catch(console.error);
});

chrome.runtime.onMessage.addListener((raw, sender, reply) => {
  const message = parseMessage(raw);
  const answer = (pending: Promise<unknown>) => {
    pending.then(reply, (err: unknown) => {
      console.error(err);
      reply(null);
    });
    return true;
  };
  if (message?.type === 'overlay-surface') return answer(embeddedSurface(message.token, sender));
  if (message?.type === 'overlay-init' && sender.tab?.id !== undefined && sender.frameId === 0) {
    return answer(overlayInit(sender.tab.id));
  }
  if (message?.type === 'overlay-offset' && sender.tab) {
    chrome.storage.local.set({ [STORAGE_KEYS.overlayPosition]: message.offset }).catch(console.error);
  }
  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(overlayTokenKey(tabId)).catch(console.error);
});
