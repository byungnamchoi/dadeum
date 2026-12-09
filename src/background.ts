import { STORAGE_KEYS, type Handoff, type HandoffField } from './core/domain';

const MENU_ITEMS: Record<string, { title: string; field: HandoffField }> = {
  'dadeum-draft': { title: '초안으로 다듬기', field: 'draft' },
  'dadeum-context': { title: '받은 메시지로 넣기', field: 'context' },
};

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id, { title }] of Object.entries(MENU_ITEMS)) {
    chrome.contextMenus.create({ id, title, contexts: ['selection'] });
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const item = MENU_ITEMS[String(info.menuItemId)];
  if (!item || !tab || !info.selectionText) return;
  const { windowId } = tab;
  chrome.sidePanel.open({ windowId }).catch(console.error);
  const handoff: Handoff = { windowId, field: item.field, text: info.selectionText };
  chrome.storage.session.set({ [STORAGE_KEYS.handoff]: handoff }).catch(console.error);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'open-panel' || !tab) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
});
