import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getPublicBillingCatalog } from '../../backend/src/billing-config.js';

const root = new URL('../', import.meta.url);
const files = new Map([
  ['/', [new URL('lib/commercial-preview.html', root), 'text/html; charset=utf-8']],
  ['/benefits', [new URL('lib/benefits-preview.html', root), 'text/html; charset=utf-8']],
  ['/src/benefits-view.js', [new URL('src/benefits-view.js', root), 'text/javascript; charset=utf-8']],
  ['/src/styles.css', [new URL('src/styles.css', root), 'text/css; charset=utf-8']],
  ['/src/billing-view.js', [new URL('src/billing-view.js', root), 'text/javascript; charset=utf-8']],
  ['/shared/html.js', [new URL('../../shared/html.js', import.meta.url), 'text/javascript; charset=utf-8']],
  ['/shared/core.js', [new URL('../../shared/core.js', import.meta.url), 'text/javascript; charset=utf-8']],
  ['/shared/catalog.js', [new URL('../../shared/catalog.js', import.meta.url), 'text/javascript; charset=utf-8']],
  ['/shared/editorial-catalog.js', [new URL('../../shared/editorial-catalog.js', import.meta.url), 'text/javascript; charset=utf-8']],
  ['/shared/oraculo-catalog.json', [new URL('../../shared/oraculo-catalog.json', import.meta.url), 'application/json']],
  ['/assets/serif.ttf', [new URL('public/assets/serif.ttf', root), 'font/ttf']],
  ['/assets/sans.ttf', [new URL('public/assets/sans.ttf', root), 'font/ttf']],
  ['/capture-assets/logo.png', [new URL('public/capture-assets/logo.png', root), 'image/png']]
]);

// This server is loopback-only and has no authentication, database, payment,
// webhook, or email integration. Its checkout buttons only simulate selection.
export function createCommercialPreviewServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'commercial-local-preview', readOnly: true }));
      return;
    }
    if (url.pathname === '/api/catalog') {
      const scenario = url.searchParams.get('scenario');
      if (scenario === 'error') { res.writeHead(503); res.end(); return; }
      const date = scenario === 'regular' ? '2027-02-02T12:00:00Z' : '2027-01-15T12:00:00Z';
      const catalog = getPublicBillingCatalog({
        now: new Date(date), env: { BILLING_SALES_ENABLED: scenario === 'closed' ? 'false' : 'true' }
      });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(catalog));
      return;
    }
    const file = files.get(url.pathname);
    if (!file) { res.writeHead(404); res.end(); return; }
    try {
      const body = await readFile(file[0]);
      res.writeHead(200, { 'content-type': file[1] }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.COMMERCIAL_PREVIEW_PORT || 4180);
  const server = createCommercialPreviewServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`Prévia comercial local: http://127.0.0.1:${server.address().port}/`);
  });
}
