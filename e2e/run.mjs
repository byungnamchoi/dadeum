import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const extensionPath = new URL('../dist', import.meta.url).pathname;
const API_KEY = 'sk-ant-e2e-0000-test';
const DRAFT = '내일 회의 3시로 옮겨도 될까요 자료는 오전중에 보낼께요';
const RESULT = {
  text: '내일 회의를 3시로 옮겨도 될까요?\n자료는 오전 중에 보낼게요.',
  corrections: [{ before: '보낼께요', after: '보낼게요', reason: '‘-ㄹ게요’가 표준어예요' }],
};
const REVISED = {
  text: '내일 회의 3시로 옮겨도 될까요? 자료는 오전에 보낼게요.',
  corrections: [{ before: '보낼께요', after: '보낼게요', reason: '‘-ㄹ게요’가 표준어예요' }],
};
const canned = (result) => ({
  id: 'msg_e2e',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [{ type: 'text', text: JSON.stringify(result) }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  stop_details: null,
  usage: { input_tokens: 812, output_tokens: 64 },
});

const step = (name) => console.log(`  ok  ${name}`);

async function until(check, what, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

const ARTICLE = await readFile(new URL('./fixtures/article.html', import.meta.url));
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/strict') {
    const csp = "default-src 'none'; frame-src 'none'";
    const unstyled = ARTICLE.toString().replace(/<style>[\s\S]*?<\/style>/, '');
    return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp }).end(unstyled);
  }
  if (url.pathname === '/frame') {
    const src = url.searchParams.get('src') ?? '';
    return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<iframe src="${src.replaceAll('"', '&quot;')}"></iframe>`);
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(ARTICLE);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const site = `http://127.0.0.1:${server.address().port}`;

const userDataDir = await mkdtemp(path.join(tmpdir(), 'dadeum-e2e-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  channel: 'chromium',
  headless: true,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
    '--enable-unsafe-extension-debugging',
  ],
});

try {
  let worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const extensionId = new URL(worker.url()).host;
  step(`extension loaded, service worker running (id ${extensionId})`);

  const wiring = await worker.evaluate(async () => {
    const exists = (id) => chrome.contextMenus.update(id, {}).then(() => true, () => false);
    const ids = ['dadeum-draft', 'dadeum-context'];
    for (let tries = 0; tries < 50 && !(await Promise.all(ids.map(exists))).every(Boolean); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const menus = [];
    for (const id of ids) if (await exists(id)) menus.push(id);
    const behavior = await chrome.sidePanel.getPanelBehavior();
    const commands = await chrome.commands.getAll();
    return { menus, openOnClick: behavior.openPanelOnActionClick, commands: commands.map((c) => c.name) };
  });
  assert.deepEqual(wiring.menus, ['dadeum-draft', 'dadeum-context']);
  assert.equal(wiring.openOnClick, false, 'the action shows the overlay; the side panel opens only as the fallback');
  assert.ok(wiring.commands.includes('open-panel'));
  step('both context menu items exist, action click reaches the overlay handler, shortcut command registered');

  const requests = [];
  let gate = null;
  await context.route('https://api.anthropic.com/**', async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    requests.push({ url: request.url(), headers: await request.allHeaders(), body });
    await gate?.promise;
    const result = body.messages[0].content.includes('<revision>') ? REVISED : RESULT;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(canned(result)) });
  });

  const origin = `chrome-extension://${extensionId}`;
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => msg.type() === 'error' && consoleErrors.push(msg.text()));
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  await page.goto(`${origin}/panel/panel.html`);

  await page.getByRole('button', { name: '이메일' }).waitFor({ state: 'attached' });
  assert.equal(await page.locator('#settings').isVisible(), true, 'settings open when no key is saved');
  step('panel renders; settings open because no key is saved');

  await page.getByLabel('내 초안').fill(DRAFT);
  await page.getByRole('button', { name: '다듬기' }).click();
  const alert = page.getByRole('alert');
  await alert.waitFor();
  assert.match(await alert.innerText(), /API 키가 아직 없어요/);
  assert.equal(await alert.getByRole('button', { name: '설정 열기' }).count(), 1);
  assert.equal(requests.length, 0, 'no API call without a key');
  step('no-key error shows with a "설정 열기" action and no API call');

  await page.getByLabel('Claude API 키').fill(API_KEY);
  await page.getByRole('button', { name: '저장' }).click();
  await page.getByText('저장된 키: ...test').waitFor({ state: 'attached' });
  assert.equal(await alert.count(), 0, 'no-key error clears after saving a key');
  step('key saved; no-key error cleared');

  await page.getByRole('button', { name: '카카오톡' }).click();
  await page.getByRole('button', { name: '친근하게' }).click();
  await page.getByRole('button', { name: '다듬기' }).click();
  const resultText = page.locator('#result-text');
  await resultText.waitFor();
  assert.equal(await resultText.innerText(), RESULT.text);
  const correction = page.locator('.corrections li').first();
  assert.match(await correction.innerText(), /보낼께요\s*→\s*보낼게요/);
  assert.match(await correction.innerText(), /표준어/);
  step('다듬기 renders the result text and the correction');

  assert.equal(requests.length, 1);
  const [{ url, headers, body }] = requests;
  assert.equal(new URL(url).pathname, '/v1/messages');
  assert.equal(headers.authorization, `Bearer ${API_KEY}`);
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.effort, 'low');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.deepEqual(body.output_config.format.schema.required.sort(), ['corrections', 'text']);
  assert.equal('thinking' in body, false);
  assert.equal(body.messages.length, 1);
  assert.match(body.messages[0].content, /<draft>\n내일 회의 3시로/);
  assert.match(body.messages[0].content, /카카오톡 메시지입니다/);
  assert.match(body.messages[0].content, /친근하게:/);
  step('request: opus 5.5, effort low, json_schema format, default fallbacks, kakao + friendly guidance');

  const copy = page.getByRole('button', { name: '복사' });
  await copy.click();
  await page.getByRole('button', { name: '복사됨' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), RESULT.text);
  step('복사 confirms visibly and puts the result text on the clipboard');

  const windowId = await page.evaluate(async () => (await chrome.windows.getCurrent()).id);
  await worker.evaluate(
    (handoff) => chrome.storage.session.set({ handoff }),
    { to: { kind: 'side', windowId }, field: 'context', text: '팀장님: 내일 회의 시간 조정 가능할까요?' },
  );
  await page.waitForFunction(() => document.querySelector('#context').value.startsWith('팀장님'));
  const leftover = await worker.evaluate(() => chrome.storage.session.get('handoff'));
  assert.deepEqual(leftover, {}, 'panel clears the hand-off after consuming it');
  step('context-menu hand-off fills 받은 메시지 and is cleared');

  await page.reload();
  await page.getByRole('button', { name: '카카오톡' }).waitFor({ state: 'attached' });
  assert.equal(await page.getByRole('button', { name: '카카오톡' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('button', { name: '친근하게' }).getAttribute('aria-pressed'), 'true');
  step('channel and tone choice persist across reloads');

  await page.getByRole('button', { name: '주간업무' }).click();
  await page.getByRole('button', { name: '친근하게' }).waitFor({ state: 'detached' });
  assert.equal(await page.getByLabel('내 초안').getAttribute('placeholder'), '이번 주에 한 일을 편하게 적어 주세요');
  await page.getByRole('button', { name: '카카오톡' }).click();
  assert.equal(await page.getByRole('button', { name: '친근하게' }).getAttribute('aria-pressed'), 'true');
  step('주간업무 channel hides the tone choice and changes the draft hint; the tone comes back with another channel');

  await page.getByRole('button', { name: '설정' }).click();
  await page.getByLabel('모델').click();
  await page.getByRole('option', { name: 'Haiku 5.5 · 빠르고 저렴' }).click();
  await page.getByLabel('내 초안').fill(DRAFT);
  await page.getByRole('button', { name: '다듬기' }).click();
  await until(() => requests.length === 2, 'the Haiku request');
  await resultText.waitFor();
  const haiku = requests[1];
  assert.equal(haiku.body.model, 'claude-haiku-5-5');
  assert.equal(haiku.body.output_config.effort, 'low');
  assert.equal(haiku.body.output_config.format.type, 'json_schema');
  assert.equal('fallbacks' in haiku.body, false, 'Haiku 5.5 has no server-side fallback');
  assert.doesNotMatch(haiku.headers['anthropic-beta'] ?? '', /server-side-fallback/);
  assert.deepEqual(haiku.body.thinking, { type: 'disabled' });
  assert.deepEqual(haiku.body.system[0].cache_control, { type: 'ephemeral' });
  await page.reload();
  await page.getByRole('button', { name: '설정' }).click();
  assert.match(await page.getByLabel('모델').innerText(), /Haiku 5\.5/);
  await page.getByLabel('모델').click();
  await page.getByRole('option', { name: 'Opus 5.5 · 품질 우선' }).click();
  await page.getByRole('button', { name: '설정' }).click();
  step('model choice: Haiku request has its model id, thinking off, a cached system prompt, no fallbacks and no fallback beta; choice persists');

  const SAMPLES = '넵 확인했어요!\n내일 오전까지 공유드릴게요~';
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByLabel('내 말투 샘플').fill(SAMPLES);
  await page.getByText(`${SAMPLES.length} / 2,000`).waitFor();
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByLabel('내 초안').fill(DRAFT);
  await page.getByRole('button', { name: '다듬기' }).click();
  await until(() => requests.length === 3, 'the rewrite request with samples');
  assert.ok(requests[2].body.messages[0].content.includes(`<style_samples>\n${SAMPLES}\n</style_samples>`));
  await resultText.waitFor();
  await page.getByRole('button', { name: '맞춤법만' }).click();
  await until(() => requests.length === 4, 'the proofread request');
  assert.ok(!requests[3].body.messages[0].content.includes(SAMPLES), 'proofread does not send style samples');
  assert.equal(requests[3].body.model, 'claude-haiku-5-5', 'proofread goes to Haiku 5.5 while Opus 5.5 is chosen');
  await page.locator('#result-diff').waitFor();
  await page.reload();
  await page.getByRole('button', { name: '설정' }).click();
  assert.equal(await page.getByLabel('내 말투 샘플').inputValue(), SAMPLES);
  await page.getByRole('button', { name: '비우기' }).click();
  assert.equal(await page.getByLabel('내 말투 샘플').inputValue(), '');
  await page.waitForFunction(() => chrome.storage.local.get('styleSamples').then((r) => !('styleSamples' in r)));
  await page.getByRole('button', { name: '설정' }).click();
  step('style samples: sent with 다듬기, not with 맞춤법만, persist, and 비우기 removes them');

  assert.equal(await page.getByRole('button', { name: '카카오톡' }).getAttribute('aria-pressed'), 'true');
  await worker.evaluate(
    (handoff) => chrome.storage.session.set({ handoff }),
    { to: { kind: 'side', windowId }, field: 'draft', text: '자료 오전 중에 보낼께요', channel: 'email' },
  );
  const autoNote = page.getByRole('status').filter({ hasText: '이메일 채널을 골랐어요' });
  await autoNote.waitFor();
  assert.equal(await page.getByLabel('내 초안').inputValue(), '자료 오전 중에 보낼께요');
  assert.equal(await page.getByRole('button', { name: '이메일' }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: '카카오톡' }).click();
  assert.equal(await autoNote.count(), 0, 'the notice goes away once the user picks a channel');
  step('hand-off from a mail page selects 이메일 and says so in a status line');

  await page.getByRole('button', { name: '다듬기' }).click();
  await until(() => requests.length === 5, 'the rewrite before the revision');
  await page.getByText(RESULT.text.split('\n')[0]).waitFor();
  gate = Promise.withResolvers();
  const shorter = page.getByRole('button', { name: '더 짧게', exact: true });
  await shorter.click();
  await shorter.locator('[data-slot=spinner]').waitFor();
  assert.equal(await page.getByRole('button', { name: '다듬기' }).locator('[data-slot=spinner]').count(), 0);
  assert.equal(await resultText.innerText(), RESULT.text, 'the old result stays while revising');
  gate.resolve();
  gate = null;
  await page.waitForFunction((text) => document.querySelector('#result-text')?.textContent === text, REVISED.text);
  const revision = requests[5].body.messages[0].content;
  assert.equal(requests[5].body.messages.length, 1, 'no replayed assistant turn');
  assert.match(revision, /<draft>\n자료 오전 중에 보낼께요\n<\/draft>/);
  assert.ok(revision.includes(`<previous_result>\n${RESULT.text}\n</previous_result>`));
  assert.match(revision, /<revision>\n더 짧게 줄여 주세요/);
  await page.getByLabel('직접 요청').fill('마감일을 맨 앞에');
  await page.getByLabel('직접 요청').press('Enter');
  await until(() => requests.length === 7, 'the free-form revision');
  const custom = requests[6].body.messages[0].content;
  assert.ok(custom.includes(`<previous_result>\n${REVISED.text}\n</previous_result>`), 'revises the latest result');
  assert.match(custom, /<revision>\n마감일을 맨 앞에\n<\/revision>/);
  await page.getByRole('button', { name: '맞춤법만' }).click();
  await until(() => requests.length === 8, 'the proofread request');
  await page.locator('#result-diff').waitFor();
  assert.equal(await page.getByRole('group', { name: '다시 고치기' }).count(), 0, 'no revisions on proofread results');
  step('revision chip sends the previous result and the instruction, keeps the old result while loading, then updates');

  const marks = page.getByRole('button', { name: '바뀐 부분' });
  await page.getByLabel('내 초안').fill(DRAFT);
  await page.getByRole('button', { name: '다듬기' }).click();
  await resultText.waitFor();
  assert.equal(await marks.getAttribute('aria-pressed'), 'false', 'rewrite results start as plain text');
  await page.getByRole('button', { name: '맞춤법만' }).click();
  const diffView = page.locator('#result-diff');
  await diffView.waitFor();
  assert.equal(await marks.getAttribute('aria-pressed'), 'true', 'proofread results start marked');
  assert.equal(await diffView.locator('del').filter({ hasText: '보낼께요' }).count(), 1);
  assert.equal(await diffView.locator('ins').filter({ hasText: '보낼게요' }).count(), 1);
  assert.match(await diffView.locator('ins').filter({ hasText: '보낼게요' }).innerText(), /\[추가\]/);
  assert.ok((await diffView.locator('ins').allInnerTexts()).some((t) => t.includes('띄어쓰기 추가')));
  const struck = await diffView.locator('del:not([title])').evaluateAll((els) =>
    els.map((el) => getComputedStyle(el).textDecorationLine.includes('line-through')),
  );
  assert.ok(struck.length > 0 && struck.every(Boolean), 'removed words are struck through');
  await page.getByRole('button', { name: '복사', exact: true }).click();
  await page.getByRole('button', { name: '복사됨' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), RESULT.text, '복사 copies the plain result');
  await marks.click();
  assert.equal(await resultText.innerText(), RESULT.text);
  assert.equal(await diffView.count(), 0);
  step('바뀐 부분 marks additions and removals (not by color alone) and 복사 still copies plain text');

  await page.getByLabel('받은 메시지 / 상황').fill('거래처: 견적서 언제 받을 수 있을까요?');
  await page.getByLabel('내 초안').fill('견적서 내일 오전중에 보낼께요');
  await page.getByRole('button', { name: '이메일' }).click();
  await page.getByRole('button', { name: '정중하게', exact: true }).click();
  await page.getByRole('button', { name: '다듬기' }).click();
  await until(() => requests.length === 11, 'the request to remember');
  await resultText.waitFor();
  const historyToggle = page.getByRole('button', { name: /최근 결과/ });
  await historyToggle.click();
  const entries = page.getByRole('list', { name: '최근 결과 목록' }).getByRole('listitem');
  await entries.first().waitFor();
  assert.equal(await entries.count(), 10, 'keeps the last 10 results');
  assert.match(await entries.first().innerText(), /다듬기 · 이메일 · 정중하게/, 'newest first');
  await page.getByText('Chrome을 닫으면 지워져요').waitFor();
  const stored = await worker.evaluate(async () => ({
    session: (await chrome.storage.session.get('history')).history,
    local: await chrome.storage.local.get(null),
  }));
  assert.equal(stored.session.length, 10);
  assert.equal(stored.session[0].context, '거래처: 견적서 언제 받을 수 있을까요?');
  assert.deepEqual(Object.keys(stored.local).sort(), ['apiKey', 'prefs'], 'history never reaches chrome.storage.local');
  assert.ok(!JSON.stringify(stored.local).includes(RESULT.text.slice(0, 10)), 'no result text in chrome.storage.local');

  await page.getByRole('button', { name: '카카오톡', exact: true }).click();
  await page.getByRole('button', { name: '친근하게', exact: true }).click();
  await page.getByLabel('받은 메시지 / 상황').fill('');
  await page.getByLabel('내 초안').fill('다른 초안');
  await page.getByRole('button', { name: '맞춤법만', exact: true }).click();
  await until(() => requests.length === 12, 'a newer result');
  await page.locator('#result-diff').waitFor();
  await entries.nth(1).getByRole('button').first().click();
  assert.equal(await page.getByLabel('내 초안').inputValue(), '견적서 내일 오전중에 보낼께요');
  assert.equal(await page.getByLabel('받은 메시지 / 상황').inputValue(), '거래처: 견적서 언제 받을 수 있을까요?');
  assert.equal(await page.getByRole('button', { name: '이메일', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('button', { name: '정중하게', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await resultText.innerText(), RESULT.text, 'restores the result as a rewrite result');
  assert.equal(await page.getByRole('group', { name: '다시 고치기' }).count(), 1);
  assert.equal(requests.length, 12, 'restoring makes no request');

  await entries.first().getByRole('button', { name: /^삭제: / }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="최근 결과 목록"]')?.children.length === 9);
  assert.match(await entries.first().innerText(), /다듬기 · 이메일 · 정중하게/, 'the deleted entry is gone, the rest keep their order');
  await page.getByRole('button', { name: '모두 지우기' }).click();
  await historyToggle.waitFor({ state: 'detached' });
  assert.deepEqual(await worker.evaluate(() => chrome.storage.session.get('history')), {});
  step('최근 결과 lists results newest first, restores one, deletes one and all, and lives only in chrome.storage.session');

  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '키 삭제' }).click();
  await page.getByText('저장된 키가 없어요.').waitFor();
  assert.equal(await page.getByRole('button', { name: '키 삭제' }).count(), 0, 'delete button hides once no key is saved');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get('apiKey')), {}, 'key removed from storage');
  await page.reload();
  await page.getByText('저장된 키가 없어요.').waitFor();
  step('키 삭제 removes the saved key and it stays removed after reload');

  const bootPage = await context.newPage();
  await bootPage.addInitScript(() => {
    const local = chrome.storage.local;
    const get = local.get.bind(local);
    let failures = 1;
    local.get = (...args) => (failures-- > 0 ? Promise.reject(new Error('e2e: storage unavailable')) : get(...args));
  });
  await bootPage.goto(`${origin}/panel/panel.html`);
  const bootAlert = bootPage.getByRole('alert');
  await bootAlert.waitFor();
  assert.match(await bootAlert.innerText(), /패널을 불러오지 못했어요/);
  await bootAlert.getByRole('button', { name: '다시 시도' }).click();
  await bootPage.getByLabel('내 초안').waitFor();
  assert.equal(await bootPage.getByRole('alert').count(), 0);
  await bootPage.close();
  step('boot failure shows an error whose "다시 시도" loads the panel');

  const browserCdp = await context.browser().newBrowserCDPSession();
  async function clickAction(tab) {
    await tab.bringToFront();
    const { targetInfos } = await browserCdp.send('Target.getTargets', { filter: [{}] });
    const target = targetInfos.find((t) => t.type === 'tab' && t.url === tab.url());
    assert.ok(target, `a tab target for ${tab.url()}`);
    await browserCdp.send('Extensions.triggerAction', { id: extensionId, targetId: target.targetId });
  }
  const overlayState = (tab) => tab.evaluate(() => [...document.querySelectorAll('dadeum-overlay')].map((el) => el.dataset.state));
  const waitState = (tab, state) =>
    tab.waitForFunction((want) => document.querySelector('dadeum-overlay')?.dataset.state === want, state);
  const isPanelFrame = (frame) => frame.url().startsWith(`${origin}/panel/panel.html#overlay=`);
  const settled = async (frame) => {
    const box = async () => JSON.stringify(await (await frame.frameElement()).boundingBox());
    let last = null;
    for (let current = await box(); current !== last; current = await box()) {
      last = current;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };
  const panelFrame = async (tab) => {
    let frame;
    await until(() => (frame = tab.frames().find(isPanelFrame)), 'the overlay panel frame');
    await frame.getByLabel('내 초안').waitFor();
    await settled(frame);
    return frame;
  };
  const geometry = (tab) =>
    tab.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyWidth: document.body.getBoundingClientRect().width,
      scrollY: window.scrollY,
    }));
  const watchErrors = (tab) => {
    tab.on('console', (msg) => msg.type() === 'error' && consoleErrors.push(`${tab.url()}: ${msg.text()}`));
    tab.on('pageerror', (err) => consoleErrors.push(`${tab.url()}: ${err}`));
  };
  // Centre of the round button, `right`/`bottom` px in from the viewport corner (default 20/20, 44px wide).
  const buttonPoint = (tab, right = 20, bottom = 20) =>
    tab.evaluate(([r, b]) => ({ x: document.documentElement.clientWidth - r - 22, y: innerHeight - b - 22 }), [right, bottom]);
  const hits = (tab, { x, y }) => tab.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName === 'DADEUM-OVERLAY', [x, y]);

  await worker.evaluate((apiKey) => chrome.storage.local.set({ apiKey }), API_KEY);
  const tabA = await context.newPage();
  watchErrors(tabA);
  await tabA.goto(`${site}/article?tab=a`);
  await waitState(tabA, 'collapsed');
  const button = await buttonPoint(tabA);
  assert.deepEqual(await overlayState(tabA), ['collapsed']);
  assert.equal(await hits(tabA, button), true, 'the round button sits at the bottom-right');
  assert.equal(tabA.frames().some(isPanelFrame), false, 'no panel frame before the first expand');
  step('a plain page load shows the round button at the bottom-right, collapsed, with no click and no panel frame yet');

  await tabA.mouse.click(button.x, button.y);
  await waitState(tabA, 'expanded');
  const frameA = await panelFrame(tabA);
  const layerA = await (await frameA.frameElement()).boundingBox();
  assert.equal(Math.round(layerA.x + layerA.width), Math.round(button.x + 22), 'the layer lines up with the button on the right');
  assert.equal(Math.round(layerA.y + layerA.height), Math.round(button.y - 22 - 8), 'the layer ends just above the button');
  assert.ok(layerA.y >= 12 && layerA.height > 400);
  step('clicking the button expands the layer above it');

  await frameA.getByRole('button', { name: '다듬 닫기' }).click();
  await waitState(tabA, 'collapsed');
  assert.deepEqual(await overlayState(tabA), ['collapsed']);
  assert.equal(await hits(tabA, button), true, 'the button stays');
  assert.equal(await hits(tabA, { x: layerA.x + 100, y: layerA.y + 100 }), false, 'the layer is gone');
  assert.ok(!frameA.isDetached(), 'closing keeps the panel frame mounted for the next open');
  assert.equal(await frameA.evaluate(() => document.querySelectorAll('[aria-label="다듬 접기"]').length), 0, 'one close control');
  step('closing the layer leaves only the button');

  await tabA.evaluate(() => window.scrollTo(0, 300));
  const before = await geometry(tabA);
  await clickAction(tabA);
  await waitState(tabA, 'expanded');
  await clickAction(tabA);
  await waitState(tabA, 'collapsed');
  assert.deepEqual(await overlayState(tabA), ['collapsed'], 'one overlay host after two invocations, toggled to collapsed');
  assert.ok(tabA.frames().includes(frameA) && !frameA.isDetached(), 'collapsing keeps the panel frame mounted');
  await clickAction(tabA);
  await waitState(tabA, 'expanded');
  await settled(frameA);
  assert.equal(await frameA.evaluate(() => document.activeElement?.id), 'draft', 'focus moves into the layer on expand');
  await frameA.locator('#draft').press('Escape');
  await waitState(tabA, 'collapsed');
  assert.equal(await frameA.evaluate(() => document.hasFocus()), false, 'Esc takes focus out of the layer');
  assert.equal(await tabA.evaluate(() => document.activeElement?.tagName), 'DADEUM-OVERLAY', 'focus returns to the overlay button');
  await clickAction(tabA);
  await waitState(tabA, 'expanded');
  await settled(frameA);
  assert.deepEqual(await geometry(tabA), before, 'page width and scroll position unchanged with the layer open');
  await tabA.mouse.click(300, 300);
  await waitState(tabA, 'collapsed');
  assert.notEqual(await tabA.evaluate(() => document.activeElement?.tagName), 'DADEUM-OVERLAY', 'an outside click leaves focus with the page');
  await clickAction(tabA);
  await waitState(tabA, 'expanded');
  await settled(frameA);
  await tabA.mouse.click(300, 300, { button: 'right' });
  assert.deepEqual(await overlayState(tabA), ['expanded'], 'a right click on the page keeps the layer open for the context menu');
  await tabA.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await waitState(tabA, 'collapsed');
  await clickAction(tabA);
  await waitState(tabA, 'expanded');
  await settled(frameA);
  step('toolbar action toggles the layer; focus moves in and back; Esc collapses from the layer and from the page; an outside click collapses; layout unchanged');

  const sent = requests.length;
  await frameA.getByLabel('내 초안').fill(DRAFT);
  await frameA.getByRole('button', { name: '다듬기' }).click();
  await until(() => requests.length === sent + 1, 'the overlay request');
  await frameA.locator('#result-text').waitFor();
  assert.equal(await frameA.locator('#result-text').innerText(), RESULT.text);
  await tabA.evaluate(() => navigator.clipboard.writeText('before copy'));
  await frameA.getByRole('button', { name: '복사', exact: true }).click();
  await frameA.getByRole('button', { name: '복사됨' }).waitFor();
  assert.equal(await tabA.evaluate(() => navigator.clipboard.readText()), RESULT.text);
  step('the layer frame is the extension panel; 다듬기 → result → 복사 works inside it and fills the clipboard');

  await tabA.reload();
  await waitState(tabA, 'collapsed');
  assert.equal(tabA.frames().some(isPanelFrame), false, 'a reload starts collapsed with no panel frame');
  await clickAction(tabA);
  await waitState(tabA, 'expanded');
  const reopenedA = await panelFrame(tabA);
  assert.equal(await reopenedA.getByLabel('내 초안').inputValue(), DRAFT, 'draft back after reloading the page');
  const tabB = await context.newPage();
  watchErrors(tabB);
  await tabB.goto(`${site}/article?tab=b`);
  await waitState(tabB, 'collapsed');
  await clickAction(tabB);
  const frameB = await panelFrame(tabB);
  assert.equal(await frameB.getByLabel('내 초안').inputValue(), DRAFT, 'draft follows to another tab');
  await frameB.getByLabel('내 초안').fill('다른 탭에서 고친 초안');
  await reopenedA.waitForFunction(() => document.querySelector('#draft').value === '다른 탭에서 고친 초안');
  const draftStore = await worker.evaluate(async () => ({
    session: (await chrome.storage.session.get('draft')).draft,
    local: await chrome.storage.local.get(null),
  }));
  assert.equal(draftStore.session.draft, '다른 탭에서 고친 초안');
  assert.ok(!('draft' in draftStore.local), 'the draft never reaches chrome.storage.local');
  step('draft survives a page reload, follows to another tab, stays in sync, and lives only in storage.session');

  const tabIdOf = (frame) => frame.evaluate(() => chrome.tabs.getCurrent().then((tab) => tab.id));
  const [idA, idB] = [await tabIdOf(reopenedA), await tabIdOf(frameB)];
  assert.notEqual(idA, idB);
  const channelOf = (surface) =>
    surface.evaluate(() => document.querySelector('[aria-pressed="true"]')?.textContent);
  const noted = (surface) => surface.getByRole('status').filter({ hasText: '채널을 골랐어요' }).count();
  const [channelB, channelSide] = [await channelOf(frameB), await channelOf(page)];
  assert.notEqual(channelB, '슬랙');
  await worker.evaluate(
    (handoff) => chrome.storage.session.set({ handoff }),
    { to: { kind: 'overlay', tabId: idA }, field: 'context', text: '탭 A에서 고른 글', channel: 'slack' },
  );
  await reopenedA.waitForFunction(() => document.querySelector('#context').value === '탭 A에서 고른 글');
  await reopenedA.getByRole('status').filter({ hasText: '슬랙 채널을 골랐어요' }).waitFor();
  assert.equal(await reopenedA.evaluate(() => document.activeElement?.id), 'draft', 'tab A takes focus for the hand-off');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.session.get('handoff')), {}, 'tab A consumed the hand-off');
  assert.equal(await noted(frameB), 0, 'tab B does not apply it');
  assert.equal(await channelOf(frameB), channelB, "tab B's channel is untouched");
  assert.equal(await noted(page), 0, 'the window-addressed panel does not apply it');
  assert.equal(await channelOf(page), channelSide);
  step("a hand-off addressed to tab A is taken and applied by tab A's overlay only, not tab B's or the window's panel");

  const strict = await context.newPage();
  watchErrors(strict);
  await strict.goto(`${site}/strict`);
  await waitState(strict, 'collapsed');
  await clickAction(strict);
  await waitState(strict, 'expanded');
  const strictFrame = await panelFrame(strict);
  assert.equal(await strictFrame.getByRole('button', { name: '다듬기' }).isVisible(), true);
  const strictBox = await (await strictFrame.frameElement()).boundingBox();
  assert.equal(strictBox.width, 380, 'the layer keeps its styles under the strict CSP');
  assert.ok(strictBox.height > 400);
  step("a page with CSP default-src 'none'; frame-src 'none' still shows the button and a working overlay");

  const overlayUrl = reopenedA.url();
  const hostile = await context.newPage();
  for (const src of [`${origin}/panel/panel.html`, overlayUrl]) {
    await hostile.goto(`${site}/frame?src=${encodeURIComponent(src)}`);
    await hostile.waitForLoadState('load');
    const framed = hostile.frames()[1];
    assert.ok(!framed.url().startsWith(origin), `the browser refuses to frame ${src} from a web page`);
  }
  const probe = await context.newPage();
  await probe.goto(`${origin}/panel/panel.html`);
  await probe.getByLabel('내 초안').waitFor();
  const beforeProbe = requests.length;
  for (const hash of ['', '#overlay=forged-token', new URL(overlayUrl).hash]) {
    await probe.evaluate((src) => {
      document.querySelector('iframe')?.remove();
      const frame = document.createElement('iframe');
      frame.src = src;
      document.body.append(frame);
      return new Promise((resolve) => frame.addEventListener('load', resolve));
    }, `${origin}/panel/panel.html${hash}`);
    const inner = probe.frames()[1];
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(await inner.evaluate(() => document.getElementById('root').childElementCount), 0, `inert with "${hash}"`);
    assert.equal(await inner.evaluate(() => document.querySelectorAll('button, textarea, input').length), 0);
  }
  assert.equal(requests.length, beforeProbe, 'an inert panel sends nothing');
  await probe.close();
  await hostile.close();
  step("framing the panel is refused by the browser; a panel framed without its tab's token renders nothing");

  await worker.evaluate(() => chrome.storage.local.set({ overlayPosition: { right: 20, top: 5000 } }));
  await tabB.reload();
  await waitState(tabB, 'collapsed');
  const home = await buttonPoint(tabB);
  assert.equal(await hits(tabB, home), true, 'a position saved from the top by 0.2 falls back to the bottom-right');
  await tabB.mouse.move(home.x, home.y);
  await tabB.mouse.down();
  await tabB.mouse.move(home.x - 100, home.y - 60, { steps: 5 });
  await tabB.mouse.up();
  const savedPosition = () => worker.evaluate(() => chrome.storage.local.get('overlayPosition').then((r) => r.overlayPosition));
  let saved;
  for (let tries = 0; tries < 40 && (saved = await savedPosition())?.right !== 120; tries++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(saved, { right: 120, bottom: 80 }, 'the position is saved from the right and bottom edges');
  assert.deepEqual(await overlayState(tabB), ['collapsed'], 'dragging does not toggle the layer');
  await tabB.reload();
  await waitState(tabB, 'collapsed');
  const moved = await buttonPoint(tabB, 120, 80);
  assert.equal(await hits(tabB, moved), true, 'the button comes back where it was dragged');
  assert.equal(await hits(tabB, home), false);
  step('dragging moves the button and saves its distance from the right and bottom; an old top-based position falls back to the corner');

  await tabB.emulateMedia({ media: 'print' });
  assert.equal(await hits(tabB, moved), false, 'hidden in print');
  await tabB.emulateMedia({ media: 'screen' });
  assert.equal(await hits(tabB, moved), true);
  // Headless Chromium refuses element fullscreen ("not granted"), so stand in for it inside the
  // content script's isolated world: report the page element as fullscreen and fire the event.
  const tabCdp = await context.newCDPSession(tabB);
  const worlds = [];
  tabCdp.on('Runtime.executionContextCreated', ({ context: c }) => worlds.push(c));
  await tabCdp.send('Runtime.enable');
  const isolated = worlds.find((c) => c.auxData?.type === 'isolated' && c.name === '다듬');
  assert.ok(isolated, `the extension's content script world among ${JSON.stringify(worlds.map((c) => [c.name, c.origin]))}`);
  const fakeFullscreen = (element) =>
    tabCdp.send('Runtime.evaluate', {
      contextId: isolated.id,
      expression: `Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => ${element} });
        document.dispatchEvent(new Event('fullscreenchange'));`,
    });
  await fakeFullscreen('document.documentElement');
  assert.equal(await hits(tabB, moved), false, 'hidden while the page is fullscreen');
  await fakeFullscreen('null');
  assert.equal(await hits(tabB, moved), true, 'back after leaving fullscreen');
  await tabCdp.detach();
  step('the button hides in print and while the page is fullscreen (fullscreen simulated in the content script world)');

  const restarted = context.waitForEvent('serviceworker');
  assert.equal((await browserCdp.send('Extensions.loadUnpacked', { path: extensionPath })).id, extensionId);
  worker = await restarted;
  await worker.evaluate(async () => {
    while (!(await chrome.contextMenus.update('dadeum-draft', {}).then(() => true, () => false))) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
  assert.deepEqual(await overlayState(tabB), ['collapsed'], "the old content script's button is still on the page");
  await clickAction(tabB);
  await tabB.waitForFunction(() => document.querySelector('dadeum-overlay')?.dataset.state === 'expanded');
  const injected = await panelFrame(tabB);
  assert.equal(await injected.getByRole('button', { name: '다듬기' }).isVisible(), true);
  assert.deepEqual(await overlayState(tabB), ['expanded'], 'one button: the injected one replaces the stale one');
  await clickAction(tabB);
  await waitState(tabB, 'collapsed');
  step('after an extension reload, a tab without a live content script still works through the toolbar action, with one button');

  const internal = await context.newPage();
  await internal.goto('chrome://version');
  const sidePanels = () => worker.evaluate(() => chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] }).then((c) => c.length));
  assert.equal(await sidePanels(), 0);
  await clickAction(internal);
  let opened = 0;
  for (let tries = 0; tries < 40 && !(opened = await sidePanels()); tries++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(opened, 1, 'the side panel opens on chrome:// pages');
  step('on a chrome:// page the action opens the side panel instead');

  assert.deepEqual(consoleErrors, [], 'no console errors on the panel page');
  step('no console errors');
  console.log('\ne2e passed');
} finally {
  await context.close();
  server.close();
  await rm(userDataDir, { recursive: true, force: true });
}
