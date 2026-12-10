import type { Channel, Handoff, HandoffField, Surface } from './domain';

export const MENU_ITEMS: Record<string, { title: string; field: HandoffField }> = {
  'dadeum-draft': { title: '초안으로 다듬기', field: 'draft' },
  'dadeum-context': { title: '받은 메시지로 넣기', field: 'context' },
};

const CHANNEL_BY_HOST: Record<string, Channel> = {
  'mail.google.com': 'email',
  'outlook.live.com': 'email',
  'outlook.office.com': 'email',
  'outlook.office365.com': 'email',
  'outlook.cloud.microsoft': 'email',
  'mail.naver.com': 'email',
  'mail.daum.net': 'email',
  'mail.kakao.com': 'email',
  'slack.com': 'slack',
};

export function channelForPage(pageUrl: string | undefined): Channel | undefined {
  if (!pageUrl || !URL.canParse(pageUrl)) return undefined;
  const labels = new URL(pageUrl).hostname.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const channel = CHANNEL_BY_HOST[labels.slice(i).join('.')];
    if (channel) return channel;
  }
  return undefined;
}

interface Click {
  menuItemId: string | number;
  selectionText?: string;
  pageUrl?: string;
}

export function handoffFromClick(click: Click, to: Surface): Handoff | null {
  const item = MENU_ITEMS[String(click.menuItemId)];
  if (!item || !click.selectionText) return null;
  const channel = channelForPage(click.pageUrl);
  return { to, field: item.field, text: click.selectionText, ...(channel && { channel }) };
}

const BLOCKED_HOSTS = new Set(['chromewebstore.google.com']);

export function canInject(url: string | undefined): boolean {
  if (!url || !URL.canParse(url)) return false;
  const { protocol, hostname, pathname } = new URL(url);
  if (protocol !== 'https:' && protocol !== 'http:') return false;
  if (BLOCKED_HOSTS.has(hostname)) return false;
  return !(hostname === 'chrome.google.com' && pathname.startsWith('/webstore'));
}

interface TabRef {
  id?: number;
  windowId: number;
  url?: string;
}

export function surfaceForTab(tab: TabRef): Surface {
  return tab.id !== undefined && canInject(tab.url)
    ? { kind: 'overlay', tabId: tab.id }
    : { kind: 'side', windowId: tab.windowId };
}

export function isAddressedTo(handoff: Handoff, self: Surface): boolean {
  const { to } = handoff;
  return to.kind === 'side'
    ? self.kind === 'side' && self.windowId === to.windowId
    : self.kind === 'overlay' && self.tabId === to.tabId;
}
