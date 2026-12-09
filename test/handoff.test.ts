import { describe, expect, it } from 'vitest';
import { channelForPage, handoffFromClick } from '../src/core/handoff';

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

describe('handoffFromClick', () => {
  it('carries the channel of a mapped page', () => {
    expect(
      handoffFromClick(
        { menuItemId: 'dadeum-draft', selectionText: '자료 보낼께요', pageUrl: 'https://mail.google.com/mail/u/0/' },
        7,
      ),
    ).toEqual({ windowId: 7, field: 'draft', text: '자료 보낼께요', channel: 'email' });
  });

  it('omits the channel on unknown pages', () => {
    const handoff = handoffFromClick(
      { menuItemId: 'dadeum-context', selectionText: '받은 메시지', pageUrl: 'https://example.com/' },
      7,
    );
    expect(handoff).toEqual({ windowId: 7, field: 'context', text: '받은 메시지' });
    expect(handoff && 'channel' in handoff).toBe(false);
  });

  it('ignores other menu items and empty selections', () => {
    expect(handoffFromClick({ menuItemId: 'other', selectionText: 'x' }, 7)).toBeNull();
    expect(handoffFromClick({ menuItemId: 'dadeum-draft' }, 7)).toBeNull();
  });
});
