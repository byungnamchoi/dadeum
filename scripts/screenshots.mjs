// README 스크린샷을 다시 만든다: npm run screenshots
// 빌드된 확장을 Chromium에 올리고, Claude API는 아래 SAMPLE(실제 응답을 한 번 받아 옮겨 둔 것)로 대신한다.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'dist');
const out = path.join(root, 'docs', 'screenshots');
const VIEW = { width: 1280, height: 960 };

const CONTEXT = '안녕하세요, 김지현입니다. 요청드린 3분기 견적서를 이번 주 금요일까지 받아 볼 수 있을까요?';
const DRAFT =
  '팀장님 견적서 금요일까지는 좀 힘들것 같고요 내부 검토가 아직 안끝나서 다음주 화요일까지는 꼭 보내드릴께요. 혹시 그전에 필요한 항목 있으면 먼저 알려주시면 그것부터 드릴수 있어요';
const STYLE = '넵 확인했어요!\n내일 오전까지 공유드릴게요~\n\n앗 죄송해요 지금 봤어요! 바로 처리할게요';
const SAMPLE = {
  text: '안녕하세요, 팀장님.\n\n요청하신 견적서는 내부 검토가 아직 끝나지 않아 금요일까지는 어려울 것 같습니다. 다음 주 화요일까지는 꼭 보내 드리겠습니다.\n\n혹시 그전에 먼저 필요한 항목이 있으면 알려 주세요. 그것부터 드릴 수 있습니다.\n\n감사합니다.',
  corrections: [
    { before: '힘들것 같고요', after: '힘들 것 같고요', reason: "의존 명사 '것'은 띄어 씀" },
    { before: '안끝나서', after: '안 끝나서', reason: "부정 부사 '안'은 띄어 씀" },
    { before: '다음주', after: '다음 주', reason: "'다음 주'는 띄어 씀" },
    { before: '보내드릴께요', after: '보내 드릴게요', reason: "'-ㄹ게요'가 맞는 표기" },
    { before: '알려주시면', after: '알려 주시면', reason: '보조 용언 띄어쓰기' },
    { before: '드릴수', after: '드릴 수', reason: "의존 명사 '수'는 띄어 씀" },
  ],
};
const message = {
  id: 'msg_screenshot', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
  content: [{ type: 'text', text: JSON.stringify(SAMPLE) }],
  stop_reason: 'end_turn', stop_sequence: null, stop_details: null,
  usage: { input_tokens: 900, output_tokens: 300 },
};

const article = await readFile(path.join(root, 'e2e', 'fixtures', 'article.html'));
const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(article));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await mkdir(out, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), 'dadeum-shots-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, colorScheme: 'light', reducedMotion: 'reduce', viewport: VIEW, deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
try {
  await context.route('https://api.anthropic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(message) }));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(() => chrome.storage.local.set({ apiKey: 'sk-ant-screenshot-0000' }));

  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForSelector('dadeum-overlay', { state: 'attached' });
  const shot = async (name, focus = false) => {
    if (!focus) await page.mouse.move(200, 500);
    await sleep(400);
    await page.screenshot({ path: path.join(out, name) });
  };

  await shot('01-button.png');

  await page.mouse.click(VIEW.width - 42, VIEW.height - 42);
  let frame;
  while (!(frame = page.frames().find((f) => f.url().includes('#overlay=')))) await sleep(50);
  await frame.getByLabel('내 초안').waitFor();
  await shot('02-layer.png');

  await frame.getByRole('button', { name: '설정' }).click();

  await frame.locator('#style-samples').fill(STYLE);
  await frame.locator('#api-key').scrollIntoViewIfNeeded();
  await shot('03-settings.png', true);
  await frame.getByRole('button', { name: '설정' }).click();

  await frame.locator('#context').fill(CONTEXT);
  await frame.locator('#draft').fill(DRAFT);
  await frame.getByRole('radio', { name: '이메일' }).or(frame.getByRole('button', { name: '이메일' })).first().click();
  await frame.getByRole('radio', { name: '정중하게' }).or(frame.getByRole('button', { name: '정중하게' })).first().click();
  await shot('04-input.png', true);

  await frame.getByRole('button', { name: /^다듬기/ }).click();
  const copy = frame.getByRole('button', { name: '복사' });
  await copy.waitFor();
  await frame.evaluate(() => {
    document.activeElement?.blur();
    window.scrollBy(0, 600);
  });
  await shot('05-result.png', true);
} finally {
  await context.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
console.log(`screenshots written to ${out}`);
