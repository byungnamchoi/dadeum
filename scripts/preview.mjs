import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist/panel/', import.meta.url));
const PORT = Number(process.env.PORT ?? 5173);
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.map': 'application/json' };

const SHIM = `<script>${await readFile(new URL('./chrome-shim.js', import.meta.url), 'utf8')}</script>`;

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = normalize(join(ROOT, path === '/' ? 'panel.html' : path));
  if (!file.startsWith(ROOT)) return res.writeHead(403).end();
  try {
    let body = await readFile(file);
    const ext = extname(file);
    if (ext === '.html') body = body.toString().replace('<script src="panel.js"', `${SHIM}\n<script src="panel.js"`);
    res.writeHead(200, { 'content-type': `${TYPES[ext] ?? 'application/octet-stream'}; charset=utf-8` }).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`다듬 미리보기: http://localhost:${PORT}`));
