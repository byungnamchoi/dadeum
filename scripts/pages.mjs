import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const OUT = path('../pages/');

const BANNER = `<p style="margin:0;padding:6px 12px;font:12px/1.4 system-ui,sans-serif;text-align:center;background:#fef3c7;color:#78350f">
      웹 미리보기예요. 우클릭 메뉴와 단축키는 Chrome 확장에서만 동작해요. 여기서 넣은 API 키는 이 브라우저에만 저장돼요.
    </p>`;

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp(path('../dist/panel/'), OUT, { recursive: true, filter: (src) => !src.endsWith('.map') });
await cp(path('./chrome-shim.js'), `${OUT}chrome-shim.js`);
await rm(`${OUT}panel.html`);

const html = (await readFile(path('../dist/panel/panel.html'), 'utf8'))
  .replace('<script src="panel.js"', '<meta name="robots" content="noindex" />\n    <script src="chrome-shim.js"></script>\n    <script src="panel.js"')
  .replace(/<body([^>]*)>/, `<body$1>\n    ${BANNER}`);
if (!html.includes('chrome-shim.js') || !html.includes('웹 미리보기')) throw new Error('panel.html layout changed; update scripts/pages.mjs');
await writeFile(`${OUT}index.html`, html);
await writeFile(`${OUT}.nojekyll`, '');
console.log('pages/ ready');
