import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const sharedRoot = path.resolve(root, '..', 'shared');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '0.0.0.0';
const publicSiteMode = process.env.PUBLIC_SITE_MODE?.trim().toLowerCase() === 'app' ? 'app' : 'capture';
const internalPassword = process.env.TRINCA_PREVIEW_PASSWORD?.trim() || '';
const internalSecret = process.env.TRINCA_PREVIEW_SECRET?.trim() || internalPassword;
const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, '') || '';
const supabaseServiceRoleKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const sheetsWebhookUrl = process.env.WAITLIST_GOOGLE_SHEETS_WEBHOOK_URL?.trim() || '';
const internalCookieName = 'tarot_ori_internal_access';
const requestBuckets = new Map();
const appRouteRoots = new Set(['splash','welcome','auth','listen','home','read','draw','reading','library','card','journal','history','campaign','journey','profile','about','billing']);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

function resolveRequest(pathname) {
  if (pathname.startsWith('/shared/')) {
    const file = path.resolve(sharedRoot, `.${pathname.slice('/shared'.length)}`);
    if (!(file === sharedRoot || file.startsWith(sharedRoot + path.sep))) {
      throw Error('Forbidden');
    }
    return file;
  }

  const relative = pathname === '/config.js' || pathname.startsWith('/assets/') || pathname.startsWith('/capture-assets/')
    ? `public${pathname}`
    : pathname === '/'
      ? publicSiteMode === 'app' ? 'index.html' : 'capture.html'
      : `.${pathname}`;
  const file = path.resolve(root, relative);
  if (!(file === root || file.startsWith(root + path.sep))) {
    throw Error('Forbidden');
  }
  return file;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}

function sendJson(res, status, payload) {
  send(res, status, JSON.stringify(payload), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 100_000) reject(new Error('payload_too_large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => {
    const [key, ...value] = part.trim().split('=');
    return [key, value.join('=')];
  }).filter(([key]) => key));
}

function internalToken() {
  if (!internalSecret) return '';
  return crypto.createHmac('sha256', internalSecret).update('tarot-ori-internal').digest('hex');
}

function hasInternalAccess(req) {
  const expected = internalToken();
  const supplied = parseCookies(req.headers.cookie)[internalCookieName] || '';
  if (!expected || supplied.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

async function renderInternalAccess(res, error = '') {
  const file = path.resolve(root, 'internal-access.html');
  const html = (await readFile(file, 'utf8')).replace('{{ERROR}}', error ? 'Senha incorreta. Tente novamente.' : '');
  send(res, 200, html, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
}

function sameSecret(received, expected) {
  if (typeof received !== 'string' || !expected || received.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

function withinRateLimit(req) {
  const address = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = requestBuckets.get(address) || { count: 0, resetAt: now + 60_000 };
  if (bucket.resetAt <= now) { bucket.count = 0; bucket.resetAt = now + 60_000; }
  bucket.count += 1;
  requestBuckets.set(address, bucket);
  return bucket.count <= 8;
}

function isPublicAppRoute(pathname) {
  if (publicSiteMode !== 'app' || !pathname.startsWith('/') || pathname.startsWith('/assets/') || pathname.startsWith('/shared/') || pathname.startsWith('/capture-assets/')) return false;
  const rootSegment = pathname.slice(1).split('/')[0];
  return appRouteRoots.has(rootSegment);
}

function normalizeLead(body) {
  const name = typeof body?.nome === 'string' ? body.nome.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body?.celular === 'string' ? body.celular.replace(/\D/g, '') : '';
  const consent = body?.consent === true || body?.consent === 'true';
  const emailOk = /^\S+@[^@\s]+\.\w+$/.test(email);
  return { name, email, phone, consent, emailOk };
}

async function saveWaitlistLead(lead) {
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    console.error('[waitlist] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured.');
    return false;
  }
  const response = await fetch(`${supabaseUrl}/rest/v1/waitlist_leads?on_conflict=email`, {
    method: 'POST',
    headers: {
      apikey: supabaseServiceRoleKey,
      Authorization: `Bearer ${supabaseServiceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify({
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      source: 'landing_page',
      consent_at: new Date().toISOString()
    })
  });
  if (!response.ok) {
    console.error('[waitlist] Supabase insert failed:', response.status, await response.text());
    return false;
  }
  if (sheetsWebhookUrl) {
    try {
      const sheetResponse = await fetch(sheetsWebhookUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({name: lead.name, email: lead.email, phone: lead.phone, source: 'landing_page', createdAt: new Date().toISOString()})
      });
      if (!sheetResponse.ok) console.error('[waitlist] Google Sheets sync failed:', sheetResponse.status);
    } catch (error) {
      console.error('[waitlist] Google Sheets sync failed:', error?.message || 'network_error');
    }
  }
  return true;
}

http
  .createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname === '/health') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Tarot-Ori': '1'
        });
        res.end(JSON.stringify({ status: 'ok', service: 'tarot-ori-web' }));
        return;
      }
      if (pathname === '/internal-access' && req.method === 'POST') {
        const raw = await readBody(req);
        const body = req.headers['content-type']?.includes('application/json') ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw));
        if (sameSecret(body.password, internalPassword)) {
          send(res, 303, '', {Location: '/trinca', 'Set-Cookie': `${internalCookieName}=${internalToken()}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`});
        } else {
          await renderInternalAccess(res, 'invalid');
        }
        return;
      }
      if (pathname === '/internal-logout') {
        send(res, 303, '', {Location: '/', 'Set-Cookie': `${internalCookieName}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`});
        return;
      }
      if (pathname === '/api/waitlist' && req.method === 'POST') {
        if (!withinRateLimit(req)) return sendJson(res, 429, {ok: false, code: 'rate_limited'});
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        const lead = normalizeLead(body);
        if (body.website || !lead.name || lead.name.length > 120 || !lead.emailOk || lead.email.length > 254 || !/^\d{10,13}$/.test(lead.phone) || !lead.consent) {
          return sendJson(res, 400, {ok: false, code: 'invalid_input'});
        }
        const saved = await saveWaitlistLead(lead);
        return sendJson(res, saved ? 200 : 503, saved ? {ok: true} : {ok: false, code: 'waitlist_unavailable'});
      }
      if (pathname === '/trinca' || pathname === '/trinca/' || pathname.startsWith('/trinca/') || (pathname === '/index.html' && publicSiteMode !== 'app')) {
        if (!hasInternalAccess(req)) return renderInternalAccess(res, new URL(req.url, 'http://localhost').searchParams.get('error') || '');
        const body = await readFile(path.resolve(root, 'index.html'));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (isPublicAppRoute(pathname)) {
        const body = await readFile(path.resolve(root, 'index.html'));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      const file = resolveRequest(pathname);
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'X-Tarot-Ori': '1'
      });
      res.end(body);
    } catch (error) {
      if (error?.message === 'payload_too_large') return sendJson(res, 413, {ok: false, code: 'payload_too_large'});
      console.error('[web]', error?.message || 'request_failed');
      send(res, 404, 'Nao encontrado', {'Content-Type': 'text/plain; charset=utf-8'});
    }
  })
  .listen(port, host, () => {
    console.log(`Tarot Ori: http://${host}:${port}`);
  });
