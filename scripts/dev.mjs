import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const withApi = process.argv.includes('--api');
const port = withApi ? 3000 : 4173;
const apiHandlers = withApi ? {
  '/api/config': (await import('../api/config.js')).default,
  '/api/work-items': (await import('../api/work-items.js')).default,
  '/api/session': (await import('../api/session.js')).default,
  '/api/tasks': (await import('../api/tasks.js')).default,
  '/api/tasks-stream': (await import('../api/tasks-stream.js')).default,
  '/api/dl': (await import('../api/dl.js')).default,
  '/api/idl': (await import('../api/idl.js')).default,
  '/api/staffing': (await import('../api/staffing.js')).default,
  '/api/modules': (await import('../api/training.js')).default,
  '/api/seed-instructors': (await import('../api/training.js')).default,
  '/api/training-plan': (await import('../api/training.js')).default,
  '/api/training': (await import('../api/training.js')).default,
  '/api/visas': (await import('../api/visas.js')).default,
  '/api/idl-turnover': (await import('../api/idl-turnover.js')).default,
  '/api/relations-summary': (await import('../api/training.js')).default,
  '/api/relations-cases': (await import('../api/training.js')).default,
} : {};
const root = resolve('.');
const allowed = ['/index.html', '/css/', '/js/', '/data/', '/assets/', '/config/app.config.js'];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png' };
createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (Object.hasOwn(apiHandlers, pathname)) {
      res.status = code => { res.statusCode = code; return res; };
      res.json = body => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); return res; };
      try { await apiHandlers[pathname](req, res); }
      catch { if (!res.headersSent) { res.statusCode = 500; res.json({ code: 'INTERNAL_SERVER_ERROR' }); } else res.end(); }
      return;
    }
    const path = pathname === '/' ? '/index.html' : pathname;
    if (!allowed.some(p => p.endsWith('/') ? path.startsWith(p) : path === p)) throw new Error();
    const file = resolve(root, `.${path}`);
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error();
    res.writeHead(200, { 'Content-Type': `${types[extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`VN-HR ${withApi ? 'local app + API' : 'local demo'}: http://localhost:${port}`));
