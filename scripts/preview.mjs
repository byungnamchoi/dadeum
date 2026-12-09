import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist/panel/', import.meta.url));
const PORT = Number(process.env.PORT ?? 5173);
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.map': 'application/json' };

const SHIM = `<script>
(() => {
  const area = (store) => ({
    async get(key) {
      const raw = store.getItem('dadeum:' + key);
      return raw === null ? {} : { [key]: JSON.parse(raw) };
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) store.setItem('dadeum:' + k, JSON.stringify(v));
    },
    async remove(key) {
      store.removeItem('dadeum:' + key);
    },
  });
  globalThis.chrome = {
    storage: { local: area(localStorage), session: area(sessionStorage), onChanged: { addListener() {} } },
    windows: { getCurrent: async () => ({ id: 1 }) },
  };
})();
</script>`;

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
