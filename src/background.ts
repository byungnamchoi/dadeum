import { STORAGE_KEYS } from './core/domain';
import { handoffFromClick, MENU_ITEMS } from './core/handoff';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id, { title }] of Object.entries(MENU_ITEMS)) {
    chrome.contextMenus.create({ id, title, contexts: ['selection'] });
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  const handoff = handoffFromClick(info, tab.windowId);
  if (!handoff) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  chrome.storage.session.set({ [STORAGE_KEYS.handoff]: handoff }).catch(console.error);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'open-panel' || !tab) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
});
