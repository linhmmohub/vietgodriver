// Máy chủ API chạy thử trên máy (giả lập Vercel): node --import tsx scripts/dev-api.ts
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const port = Number(process.env.PORT || 3001);

http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  const file = join(root, url.pathname.replace(/\/$/, '') + '.ts');
  if (!url.pathname.startsWith('/api/') || url.pathname.includes('_lib') || !existsSync(file)) { res.writeHead(404).end('{"error":"not_found"}'); return; }
  let raw = ''; for await (const c of req) raw += c;
  let body: any; try { body = raw ? JSON.parse(raw) : undefined; } catch { body = raw; }
  const mod = await import(pathToFileURL(file).href);
  let code = 200;
  const r: any = {
    status(c: number) { code = c; return r; },
    setHeader(k: string, v: string) { res.setHeader(k, v); },
    json(b: unknown) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(b)); },
    end() { res.writeHead(code).end(); },
  };
  await mod.default({ method: req.method, headers: req.headers, query: Object.fromEntries(url.searchParams), body }, r);
}).listen(port, () => console.log(`API chạy thử: http://127.0.0.1:${port}`));
