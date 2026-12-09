import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const out = new URL('../icons/', import.meta.url);
await mkdir(out, { recursive: true });

const svg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#1f6f5c"/>
  <text x="64" y="66" text-anchor="middle" dominant-baseline="central" fill="#ffffff"
        font-family="'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif"
        font-weight="800" font-size="${size <= 16 ? 92 : 80}">다</text>
</svg>`;

const browser = await chromium.launch();
try {
  for (const size of [16, 48, 128]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0;background:transparent">${svg(size)}</body>`);
    await page.locator('svg').screenshot({ path: new URL(`icon-${size}.png`, out).pathname, omitBackground: true });
    await page.close();
    console.log(`icons/icon-${size}.png (${size}x${size})`);
  }
} finally {
  await browser.close();
}
