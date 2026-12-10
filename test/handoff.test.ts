import { describe, expect, it } from 'vitest';
import type { Surface } from '../src/core/domain';
import { canInject, channelForPage, handoffFromClick, isAddressedTo, surfaceForTab } from '../src/core/handoff';

describe('channelForPage', () => {
  it.each([
    ['https://mail.google.com/mail/u/0/#inbox', 'email'],
    ['https://outlook.live.com/mail/0/', 'email'],
    ['https://outlook.office.com/mail/inbox', 'email'],
    ['https://outlook.office365.com/mail/', 'email'],
    ['https://mail.naver.com/v2/folders/0/all', 'email'],
    ['https://mail.daum.net/', 'email'],
    ['https://mail.kakao.com/top/INBOX', 'email'],
    ['https://app.slack.com/client/T01/C02', 'slack'],
    ['https://myteam.slack.com/archives/C02', 'slack'],
  ])('maps %s to %s', (url, channel) => {
    expect(channelForPage(url)).toBe(channel);
  });

  it.each([
    'https://www.google.com/search?q=mail',
    'https://naver.com/',
    'https://notslack.com/',
    'https://mail.google.com.evil.example/',
    'chrome://extensions',
    'not a url',
    undefined,
  ])('leaves the channel alone for %s', (url) => {
    expect(channelForPage(url)).toBeUndefined();
  });
});

const SIDE: Surface = { kind: 'side', windowId: 7 };

describe('handoffFromClick', () => {
  it('carries the channel of a mapped page', () => {
    expect(
      handoffFromClick(
        { menuItemId: 'dadeum-draft', selectionText: '자료 보낼께요', pageUrl: 'https://mail.google.com/mail/u/0/' },
        SIDE,
      ),
    ).toEqual({ to: SIDE, field: 'draft', text: '자료 보낼께요', channel: 'email' });
  });

  it('omits the channel on unknown pages', () => {
    const handoff = handoffFromClick(
      { menuItemId: 'dadeum-context', selectionText: '받은 메시지', pageUrl: 'https://example.com/' },
      SIDE,
    );
    expect(handoff).toEqual({ to: SIDE, field: 'context', text: '받은 메시지' });
    expect(handoff && 'channel' in handoff).toBe(false);
  });

  it('ignores other menu items and empty selections', () => {
    expect(handoffFromClick({ menuItemId: 'other', selectionText: 'x' }, SIDE)).toBeNull();
    expect(handoffFromClick({ menuItemId: 'dadeum-draft' }, SIDE)).toBeNull();
  });
});

describe('canInject', () => {
  it.each(['https://example.com/a', 'http://127.0.0.1:5173/', 'https://mail.google.com/mail/u/0/', 'https://example.com/doc.pdf'])(
    'injects into %s',
    (url) => expect(canInject(url)).toBe(true),
  );

  it.each([
    undefined,
    'chrome://extensions',
    'chrome-extension://abc/panel/panel.html',
    'file:///Users/me/a.html',
    'about:blank',
    'https://chromewebstore.google.com/detail/x',
    'https://chrome.google.com/webstore/detail/x',
    'not a url',
  ])('falls back to the side panel for %s', (url) => expect(canInject(url)).toBe(false));
});

describe('surfaceForTab', () => {
  it('addresses the overlay of an injectable tab and the side panel of its window otherwise', () => {
    expect(surfaceForTab({ id: 3, windowId: 7, url: 'https://example.com/' })).toEqual({ kind: 'overlay', tabId: 3 });
    expect(surfaceForTab({ id: 3, windowId: 7 })).toEqual(SIDE);
    expect(surfaceForTab({ id: 3, windowId: 7, url: 'chrome://settings' })).toEqual(SIDE);
    expect(surfaceForTab({ windowId: 7, url: 'https://example.com/' })).toEqual(SIDE);
  });
});

describe('isAddressedTo', () => {
  const to = (surface: Surface) => ({ to: surface, field: 'draft' as const, text: 'x' });

  it('delivers to exactly the addressed surface', () => {
    expect(isAddressedTo(to({ kind: 'overlay', tabId: 3 }), { kind: 'overlay', tabId: 3 })).toBe(true);
    expect(isAddressedTo(to({ kind: 'overlay', tabId: 3 }), { kind: 'overlay', tabId: 4 })).toBe(false);
    expect(isAddressedTo(to({ kind: 'overlay', tabId: 3 }), { kind: 'side', windowId: 3 })).toBe(false);
    expect(isAddressedTo(to(SIDE), SIDE)).toBe(true);
    expect(isAddressedTo(to(SIDE), { kind: 'side', windowId: 8 })).toBe(false);
    expect(isAddressedTo(to(SIDE), { kind: 'overlay', tabId: 7 })).toBe(false);
  });
});
