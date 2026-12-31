import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {normalizeSiteMode,siteModeScript} from '../shared/site-mode.js';
import {launchAnnouncementEmail} from '../backend/src/launch-announcement.js';
import {createPublicCatalogCache} from './lib/public-catalog-cache.mjs';
import { confirmationReminderEmail, createConfirmationReminderSender } from './lib/confirmation-reminder.mjs';
import {campaignClosingReminderEmail,createCampaignClosingReminderSender} from './lib/campaign-closing-reminder.mjs';
import {unconfirmedClosingReminderEmail,createUnconfirmedClosingReminderSender} from './lib/unconfirmed-closing-reminder.mjs';

const root = process.cwd();
const sharedRoot = path.resolve(root, '..', 'shared');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '0.0.0.0';
const requestedPublicSiteMode = process.env.PUBLIC_SITE_MODE?.trim().toLowerCase();
const publicSiteMode = normalizeSiteMode(requestedPublicSiteMode);
const publicAppUrl = process.env.PUBLIC_APP_URL?.trim().replace(/\/$/, '') || 'https://tarotori.com.br';
const internalPassword = process.env.TRINCA_PREVIEW_PASSWORD?.trim() || '';
const internalSecret = process.env.TRINCA_PREVIEW_SECRET?.trim() || internalPassword;
const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, '') || '';
const supabaseServiceRoleKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const sheetsWebhookUrl = process.env.WAITLIST_GOOGLE_SHEETS_WEBHOOK_URL?.trim() || '';
const resendApiKey = process.env.RESEND_API_KEY?.trim() || '';
const resendFromEmail = process.env.RESEND_FROM_EMAIL?.trim() || '';
const closingReminders=createCampaignClosingReminderSender({
  rpc:(name,body)=>supabaseAdmin(`rpc/${name}`,{method:'POST',body:JSON.stringify(body)}),
  apiKey:resendApiKey,from:resendFromEmail,appUrl:publicAppUrl
});
const unconfirmedClosingReminders=createUnconfirmedClosingReminderSender({
  rpc:(name,body)=>supabaseAdmin(`rpc/${name}`,{method:'POST',body:JSON.stringify(body)}),
  apiKey:resendApiKey,from:resendFromEmail,appUrl:publicAppUrl
});
const publicCatalogCache=createPublicCatalogCache({
  async loadVersion(){
    const rows=await supabaseAdmin('catalog_versions?select=id,version,status,published_at&status=eq.published&order=published_at.desc&limit=1');
    return rows?.[0]||null;
  },
  loadCards:id=>supabaseAdmin(`cards?select=card_id,number,official_name,cycle,editorial_title,keywords,force_text,reversed_text,cultural_attributes,art_path&catalog_version_id=eq.${encodeURIComponent(id)}&editorial_status=eq.approved&order=number.asc`)
});
const confirmationReminders = createConfirmationReminderSender({
  rpc: (name, body) => supabaseAdmin(`rpc/${name}`, {method:'POST',body:JSON.stringify(body)}),
  async getUser(id) {
    const response = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
      headers:{apikey:supabaseServiceRoleKey,Authorization:`Bearer ${supabaseServiceRoleKey}`},signal:AbortSignal.timeout(15000)
    });
    if(response.status===404)return null;
    if(!response.ok)throw Error(`supabase_auth_${response.status}`);
    return response.json();
  },
  apiKey:resendApiKey,from:resendFromEmail,appUrl:publicAppUrl
});
const launchCampaignSlug = 'jornada-2027';
const internalCookieName = 'tarot_ori_internal_access';
const requestBuckets = new Map();
const authEmailBuckets = new Map();
const appRouteRoots = new Set(['splash','welcome','auth','listen','home','read','draw','reading','library','card','journal','history','campaign','journey','profile','about','billing']);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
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
      ? ['campaign', 'app'].includes(publicSiteMode) ? 'capture-launch.html' : 'capture.html'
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
  // Shared mobile and office egress IPs can represent many legitimate users.
  // Keep an abuse guard without blocking the whole network after a few logins.
  return bucket.count <= 60;
}

function withinEmailRateLimit(email) {
  const key = String(email || '').trim().toLowerCase();
  const now = Date.now();
  const bucket = authEmailBuckets.get(key) || { count: 0, resetAt: now + 5 * 60_000 };
  if (bucket.resetAt <= now) { bucket.count = 0; bucket.resetAt = now + 5 * 60_000; }
  bucket.count += 1;
  authEmailBuckets.set(key, bucket);
  return bucket.count <= 5;
}

function isPublicAppRoute(pathname) {
  if (!pathname.startsWith('/') || pathname.startsWith('/assets/') || pathname.startsWith('/shared/') || pathname.startsWith('/capture-assets/')) return false;
  if (pathname === '/login' || pathname === '/login/' || pathname.startsWith('/login/')) return true;
  if (pathname === '/campaign' || pathname.startsWith('/campaign/')) return true;
  if (!['campaign', 'app'].includes(publicSiteMode)) return false;
  if (pathname === '/index.html') return true;
  const rootSegment = pathname.slice(1).split('/')[0];
  return appRouteRoots.has(rootSegment);
}

function normalizeLead(body) {
  const name = typeof body?.nome === 'string' ? body.nome.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body?.celular === 'string' ? body.celular.replace(/\D/g, '') : '';
  const emailOk = /^\S+@[^@\s]+\.\w+$/.test(email);
  return { name, email, phone, emailOk };
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
}

function localWaitlistDate(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function waitlistConfirmationEmail(lead, now = new Date()) {
  if (['campaign', 'app'].includes(publicSiteMode) && localWaitlistDate(now) >= '2026-12-20') return waitlistLaunchConfirmationEmail(lead);
  const name = escapeHtml(lead.name);
  const textName = lead.name;
  return {
    subject: 'Seu cadastro no Tarot Ori está confirmado',
    preheader: 'Sua jornada começa aqui.',
    text: `Oi, ${textName}. Que bom ter você por aqui.\n\nO Ori nasceu de uma ideia simples: uma leitura de tarô não precisa acabar quando as cartas voltam para o baralho. Aqui, cada carta fica junto do que você vive, sente e registra. Com o tempo, você começa a enxergar o próprio caminho.\n\nEm 20/12 você recebe o convite para entrar no Ori. Fique de olho na sua caixa de entrada (e no spam).\n\nAté lá, fica uma pergunta: o que de 2026 você quer lembrar, e o que quer deixar para trás?\n\nA gente se vê em breve.\n\nEquipe Tarot Ori\n\nA sabedoria que te habita.\n\nP.S.: Acompanhe a estreia no Instagram @ori_tarot`,
    html: `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">Sua jornada começa aqui.</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:42px 34px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px;text-transform:uppercase">TAROT ORI</p><h1 style="margin:0 0 24px;color:#50463c;font-family:Georgia,serif;font-size:32px;font-weight:400;line-height:1.2">Seu cadastro está confirmado.</h1><p style="font-size:17px;line-height:1.7">Oi, ${name}. Que bom ter você por aqui.</p><p style="font-size:16px;line-height:1.75">O Ori nasceu de uma ideia simples: uma leitura de tarô não precisa acabar quando as cartas voltam para o baralho. Aqui, cada carta fica junto do que você vive, sente e registra. Com o tempo, você começa a enxergar o próprio caminho.</p><p style="font-size:16px;line-height:1.75">Em <strong>20/12</strong> você recebe o convite para entrar no Ori. Fique de olho na sua caixa de entrada (e no spam).</p><div style="margin:30px 0;padding:22px;border-left:2px solid #b27a42;background:#f8f2e8;font-family:Georgia,serif;font-size:18px;line-height:1.6">Até lá, fica uma pergunta: o que de 2026 você quer lembrar, e o que quer deixar para trás?</div><p style="font-size:16px;line-height:1.75">A gente se vê em breve.<br><br>Equipe Tarot Ori</p><p style="margin:32px 0 0;color:#b27a42;font-family:Georgia,serif;font-style:italic">A sabedoria que te habita.</p><p style="margin:30px 0 0;color:#776b5d;font-size:14px;line-height:1.6"><strong>P.S.:</strong> Acompanhe a estreia no Instagram <a href="https://www.instagram.com/ori_tarot/" style="color:#a86837">@ori_tarot</a></p></div><p style="padding:22px 8px 0;color:#8b7d6b;text-align:center;font-size:12px">© 2026 Tarot Ori. Todos os direitos reservados.</p></div></body></html>`
  };
}

function waitlistLaunchConfirmationEmail(lead) {
  const name = escapeHtml(lead.name);
  const textName = lead.name;
  const url = `${publicAppUrl}/login`;
  const preheader = 'Sua primeira carta já está te esperando.';
  return {
    subject: 'Seu cadastro no Tarot Ori está confirmado',
    preheader,
    text: `Oi, ${textName}. Que bom ter você por aqui.\n\nO Ori nasceu de uma ideia simples: uma leitura de tarot não precisa acabar quando as cartas voltam para o baralho. Aqui, cada carta fica junto do que você vive, sente e registra. Com o tempo, você começa a enxergar o próprio caminho.\n\nO Ori já está aberto. Entre agora e tire sua primeira carta do dia: ela fica salva no seu histórico, junto com o que você registrar no diário. Depois das primeiras tiragens, o Ori mostra o que suas cartas e registros dizem sobre o seu fim de ano.\n\nAté a virada, você ainda pode:\n\n- registrar suas intenções para 2027, a partir de 26/12;\n- fazer a tiragem de encerramento do ano, em 30 e 31/12.\n\nPara começar, fica uma pergunta: o que de 2026 você quer lembrar, e o que quer deixar para trás?\n\nTirar minha primeira carta: ${url}\n\nA gente se vê lá dentro.\n\nEquipe Tarot Ori\n\nA sabedoria que te habita.\n\nP.S.: Acompanhe o Ori no Instagram @ori_tarot.`,
    html: `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>
    <div style="max-width:620px;margin:0 auto;padding:36px 22px">
      <div style="background:#fffdf8;border:1px solid #ddcfb8;padding:42px 34px">
        <p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px;text-transform:uppercase">TAROT ORI</p>
        <h1 style="margin:0 0 24px;color:#50463c;font-family:Georgia,serif;font-size:32px;font-weight:400;line-height:1.2">Seu cadastro está confirmado.</h1>
        <p style="font-size:17px;line-height:1.7">Oi, ${name}. Que bom ter você por aqui.</p>
        <p style="font-size:16px;line-height:1.75">O Ori nasceu de uma ideia simples: uma leitura de tarot não precisa acabar quando as cartas voltam para o baralho. Aqui, cada carta fica junto do que você vive, sente e registra. Com o tempo, você começa a enxergar o próprio caminho.</p>
        <p style="font-size:16px;line-height:1.75">O Ori já está aberto. Entre agora e tire sua primeira carta do dia: ela fica salva no seu histórico, junto com o que você registrar no diário. Depois das primeiras tiragens, o Ori mostra o que suas cartas e registros dizem sobre o seu fim de ano.</p>
        <p style="font-size:16px;line-height:1.75;margin-bottom:8px">Até a virada, você ainda pode:</p>
        <ul style="font-size:16px;line-height:1.8;padding-left:24px">
          <li>registrar suas intenções para 2027, a partir de 26/12;</li>
          <li>fazer a tiragem de encerramento do ano, em 30 e 31/12.</li>
        </ul>
        <div style="margin:30px 0;padding:22px;border-left:2px solid #b27a42;background:#f8f2e8;font-family:Georgia,serif;font-size:18px;line-height:1.6">Para começar, fica uma pergunta: o que de 2026 você quer lembrar, e o que quer deixar para trás?</div>
        <p style="margin:30px 0;text-align:center"><a href="${url}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none">Tirar minha primeira carta</a></p>
        <p style="font-size:16px;line-height:1.75">A gente se vê lá dentro.<br><br>Equipe Tarot Ori</p>
        <p style="margin:32px 0 0;color:#b27a42;font-family:Georgia,serif;font-style:italic">A sabedoria que te habita.</p>
        <p style="margin:30px 0 0;color:#776b5d;font-size:14px;line-height:1.6"><strong>P.S.:</strong> Acompanhe o Ori no Instagram <a href="https://www.instagram.com/ori_tarot/" style="color:#a86837">@ori_tarot</a>.</p>
      </div>
    </div>
  </body>
</html>`
  };
}

async function sendWaitlistConfirmation(lead) {
  if (!resendApiKey || !resendFromEmail) {
    console.error('[waitlist] RESEND_API_KEY or RESEND_FROM_EMAIL is not configured.');
    return false;
  }
  const email = waitlistConfirmationEmail(lead);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({from: resendFromEmail, to: [lead.email], subject: email.subject, html: email.html, text: email.text})
    });
    if (!response.ok) {
      console.error('[waitlist] Resend failed:', response.status, await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error('[waitlist] Resend failed:', error?.message || 'network_error');
    return false;
  }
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
      Prefer: 'resolution=ignore-duplicates,return=representation'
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
    return null;
  }
  const insertedRows = await response.json().catch(() => []);
  const created = Array.isArray(insertedRows) && insertedRows.length > 0;
  if (!created) return {created: false};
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
  await sendWaitlistConfirmation(lead);
  return {created: true};
}

async function supabaseAdmin(pathname, options = {}) {
  if (!supabaseUrl || !supabaseServiceRoleKey) throw Error('supabase_not_configured');
  const response = await fetch(`${supabaseUrl}/rest/v1/${pathname}`, {
    ...options,
    headers: {
      apikey: supabaseServiceRoleKey,
      Authorization: `Bearer ${supabaseServiceRoleKey}`,
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  const body = await response.text();
  if (!response.ok) throw Error(`supabase_${response.status}`);
  return body ? JSON.parse(body) : null;
}

async function campaignInviteStats() {
  const rows = await supabaseAdmin('rpc/prepare_campaign_invites', {
    method: 'POST', body: JSON.stringify({p_campaign_slug: launchCampaignSlug})
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

async function publicCampaignIsLive() {
  if (publicSiteMode !== 'campaign') return false;
  const rows = await supabaseAdmin(`campaigns?slug=eq.${encodeURIComponent(launchCampaignSlug)}&select=status,starts_at,ends_at`, {method: 'GET'});
  const campaign = rows?.[0];
  const now = Date.now();
  return Boolean(campaign?.status === 'active' && Date.parse(campaign.starts_at) <= now && now < Date.parse(campaign.ends_at));
}

function campaignInviteEmail(lead) {
  const name = escapeHtml(lead.name);
  const url = `${publicAppUrl}/login`;
  return {
    subject: 'Tarot Ori: sua primeira carta está esperando',
    preheader: 'Seu 2027 começa antes da virada.',
    text: `Oi, ${lead.name}.\n\nChegou o dia: o Tarot Ori está aberto, e você já pode entrar.\n\nA partir de hoje, você tira sua carta do dia, registra no diário o que está vivendo e guarda tudo num histórico só seu. Depois das primeiras tiragens, o Ori reúne suas cartas e registros e mostra o que eles dizem sobre o seu fim de ano.\n\nE tem mais pela frente:\n\nDepois de três Cartas do Dia, sua primeira leitura da Jornada fica disponível — a partir de 22/12 para quem começa hoje.\n30 e 31/12: tiragem de encerramento do ano.\n\nQuanto antes você começar, mais o Ori tem para te mostrar.\n\nTire sua primeira carta: ${url}\n\nA gente se vê lá dentro.\n\nEquipe Tarot Ori`,
    html: `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">Seu 2027 começa antes da virada.</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:42px 34px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px;text-transform:uppercase">TAROT ORI</p><h1 style="margin:0 0 24px;color:#50463c;font-family:Georgia,serif;font-size:32px;font-weight:400;line-height:1.2">Sua primeira carta está esperando.</h1><p style="font-size:17px;line-height:1.7">Oi, ${name}.</p><p style="font-size:16px;line-height:1.75">Chegou o dia: o Tarot Ori está aberto, e você já pode entrar.</p><p style="font-size:16px;line-height:1.75">A partir de hoje, você tira sua carta do dia, registra no diário o que está vivendo e guarda tudo num histórico só seu. Depois das primeiras tiragens, o Ori reúne suas cartas e registros e mostra o que eles dizem sobre o seu fim de ano.</p><p style="font-size:16px;line-height:1.75;margin-bottom:8px">E tem mais pela frente:</p><ul style="font-size:16px;line-height:1.8;padding-left:24px"><li><strong>Depois de três Cartas do Dia:</strong> sua primeira leitura da Jornada fica disponível, a partir de 22/12 para quem começa hoje.</li><li><strong>30 e 31/12:</strong> tiragem de encerramento do ano.</li></ul><p style="font-size:16px;line-height:1.75">Quanto antes você começar, mais o Ori tem para te mostrar.</p><p style="margin:30px 0;text-align:center"><a href="${url}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none">Tirar minha primeira carta</a></p><p style="font-size:16px;line-height:1.75">A gente se vê lá dentro.<br><br>Equipe Tarot Ori</p></div></div></body></html>`
  };
}

async function sendCampaignInviteBatch(limit = 10) {
  if (!resendApiKey || !resendFromEmail) throw Error('resend_not_configured');
  const claimed = await supabaseAdmin('rpc/claim_campaign_invite_batch', {
    method: 'POST', body: JSON.stringify({p_campaign_slug: launchCampaignSlug, p_limit: limit})
  });
  const outcomes = [];
  for (const lead of claimed || []) {
    let status = 'unknown', providerId = null, errorCode = null;
    try {
      const email = campaignInviteEmail(lead);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({from: resendFromEmail, to: [lead.email], subject: email.subject, html: email.html, text: email.text})
      });
      const responseBody = await response.json().catch(() => ({}));
      if (response.ok) { status = 'sent'; providerId = responseBody.id || null; }
      else if (response.status >= 500) { status = 'unknown'; errorCode = `resend_http_${response.status}_unknown`; }
      else { status = 'failed'; errorCode = `resend_http_${response.status}`; }
    } catch (error) {
      // A network failure can happen after provider acceptance; do not retry automatically.
      status = 'unknown';
      errorCode = error?.name === 'AbortError' ? 'resend_timeout_unknown' : 'resend_network_unknown';
    }
    try {
      await supabaseAdmin('rpc/finish_campaign_invite', {
        method: 'POST', body: JSON.stringify({p_delivery_id: lead.delivery_id, p_status: status, p_provider_id: providerId, p_error_code: errorCode})
      });
    } catch (error) {
      console.error('[campaign-invite] Delivery state update failed:', error?.message || 'database_error');
      status = 'unknown';
    }
    outcomes.push(status);
  }
  return {processed: outcomes.length, sentNow: outcomes.filter(status => status === 'sent').length, failedNow: outcomes.filter(status => status === 'failed').length, uncertainNow: outcomes.filter(status => status === 'unknown').length};
}

async function campaignFollowupStats() {
  const rows = await supabaseAdmin('rpc/prepare_campaign_followup', {
    method: 'POST', body: JSON.stringify({p_campaign_slug: launchCampaignSlug})
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

async function campaignIntentionsStats() {
  const rows = await supabaseAdmin('rpc/prepare_campaign_intentions_2027', {
    method: 'POST', body: JSON.stringify({})
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

function campaignIntentionsEmail(account) {
  const safeName = escapeHtml(account.name || '');
  const greeting = safeName ? `Oi, ${safeName},` : 'Oi,';
  const url = `${publicAppUrl}/campaign`;
  const subject = 'Suas intenções para 2027 estão abertas';
  const preheader = 'Um espaço para escrever o que você quer levar para o novo ano.';
  const text = `${greeting}\n\nA partir de hoje, o Tarot Ori abre as intenções para 2027.\n\nÉ um espaço só seu no Tarot Ori para escrever o que você quer levar para o novo ano. Pode ser uma palavra, uma frase ou um desejo. Suas intenções ficam guardadas na sua jornada e, com a sua autorização, o Ori também considera o que você escreveu na leitura do seu caminho.\n\nNão precisa ser hoje. As intenções ficam abertas até 31/12, e em 30 e 31/12 você volta a elas na tiragem de encerramento.\n\nRegistrar minhas intenções: ${url}\n\nUm abraço,\nEquipe Tarot Ori\n\nP.S.: Enquanto isso, sua carta do dia continua te esperando no Tarot Ori.`;
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:42px 34px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px;text-transform:uppercase">TAROT ORI</p><h1 style="margin:0 0 24px;color:#50463c;font-family:Georgia,serif;font-size:32px;font-weight:400;line-height:1.2">Suas intenções para 2027 estão abertas.</h1><p style="font-size:17px;line-height:1.7">${greeting}</p><p style="font-size:16px;line-height:1.75">A partir de hoje, o Tarot Ori abre as intenções para 2027.</p><p style="font-size:16px;line-height:1.75">É um espaço só seu no Tarot Ori para escrever o que você quer levar para o novo ano. Pode ser uma palavra, uma frase ou um desejo. Suas intenções ficam guardadas na sua jornada e, com a sua autorização, o Ori também considera o que você escreveu na leitura do seu caminho.</p><p style="font-size:16px;line-height:1.75">Não precisa ser hoje. As intenções ficam abertas até 31/12, e em 30 e 31/12 você volta a elas na tiragem de encerramento.</p><p style="margin:30px 0;text-align:center"><a href="${url}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none">Registrar minhas intenções</a></p><p style="font-size:16px;line-height:1.75">Um abraço,<br>Equipe Tarot Ori</p><p style="margin:24px 0 0;color:#776b5d;font-size:14px;line-height:1.6">P.S.: Enquanto isso, sua carta do dia continua te esperando no Tarot Ori.</p><p style="margin:32px 0 0;color:#b27a42;font-family:Georgia,serif;font-style:italic">A sabedoria que te habita.</p></div></div></body></html>`;
  return {subject, preheader, text, html};
}

async function sendCampaignIntentionsBatch(limit = 10) {
  if (!resendApiKey || !resendFromEmail) throw Error('resend_not_configured');
  const claimed = await supabaseAdmin('rpc/claim_campaign_intentions_2027_batch', {
    method: 'POST', body: JSON.stringify({p_limit: limit})
  });
  const outcomes = [];
  for (const account of claimed || []) {
    let status = 'unknown', providerId = null, errorCode = null;
    try {
      const email = campaignIntentionsEmail(account);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({from: resendFromEmail, to: [account.email], subject: email.subject, html: email.html, text: email.text})
      });
      const responseBody = await response.json().catch(() => ({}));
      if (response.ok) { status = 'sent'; providerId = responseBody.id || null; }
      else if (response.status >= 500) { status = 'unknown'; errorCode = `resend_http_${response.status}_unknown`; }
      else { status = 'failed'; errorCode = `resend_http_${response.status}`; }
    } catch (error) {
      status = 'unknown';
      errorCode = error?.name === 'AbortError' ? 'resend_timeout_unknown' : 'resend_network_unknown';
    }
    try {
      await supabaseAdmin('rpc/finish_campaign_intentions_2027_delivery', {
        method: 'POST', body: JSON.stringify({p_delivery_id: account.delivery_id, p_status: status, p_provider_id: providerId, p_error_code: errorCode})
      });
    } catch (error) {
      console.error('[campaign-intentions-2027] Delivery state update failed:', error?.message || 'database_error');
      status = 'unknown';
    }
    outcomes.push(status);
  }
  return {processed: outcomes.length, sentNow: outcomes.filter(status => status === 'sent').length, failedNow: outcomes.filter(status => status === 'failed').length, uncertainNow: outcomes.filter(status => status === 'unknown').length};
}

async function sendCampaignIntentionsTest(emailAddress) {
  if (!resendApiKey || !resendFromEmail) throw Error('resend_not_configured');
  const email = String(emailAddress || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw Error('invalid_test_email');
  const content = campaignIntentionsEmail({name: 'Marianne'});
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({from: resendFromEmail, to: [email], subject: `[TESTE] ${content.subject}`, html: content.html, text: content.text})
  });
  if (!response.ok) throw Error(`resend_http_${response.status}`);
  const result = await response.json().catch(() => ({}));
  return {providerId: result.id || null};
}

function campaignFollowupEmail(lead) {
  const name = escapeHtml(lead.name);
  const url = `${publicAppUrl}/login`;
  const subject = 'Qual carta saiu pra você hoje?';
  const preheader = 'Seu 2027 começa antes da virada.';
  const text = `Oi, ${lead.name}.\n\nO Tarot Ori está aberto, e a sua carta de hoje já está te esperando.\n\nTodo dia, você tira sua carta, registra no diário o que está vivendo e guarda tudo num histórico só seu. Depois das primeiras tiragens, o Ori reúne suas cartas e registros e mostra o que eles dizem sobre o seu fim de ano.\n\nE tem mais pela frente:\n\nDepois de três Cartas do Dia, sua primeira leitura da Jornada fica disponível. Nos dias 30 e 31/12, você também pode fazer uma tiragem especial de encerramento do ano.\n\nQuanto antes você começar, mais o Ori tem para te mostrar.\n\nTire sua primeira carta: ${url}\n\nA gente se vê lá dentro.\n\nEquipe Tarot Ori\n\nA sabedoria que te habita.`;
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:42px 34px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px;text-transform:uppercase">TAROT ORI</p><h1 style="margin:0 0 24px;color:#50463c;font-family:Georgia,serif;font-size:32px;font-weight:400;line-height:1.2">Qual carta saiu pra você hoje?</h1><p style="font-size:17px;line-height:1.7">Oi, ${name}.</p><p style="font-size:16px;line-height:1.75">O Tarot Ori está aberto, e a sua carta de hoje já está te esperando.</p><p style="font-size:16px;line-height:1.75">Todo dia, você tira sua carta, registra no diário o que está vivendo e guarda tudo num histórico só seu. Depois das primeiras tiragens, o Ori reúne suas cartas e registros e mostra o que eles dizem sobre o seu fim de ano.</p><p style="font-size:16px;line-height:1.75;margin-bottom:8px">E tem mais pela frente:</p><ul style="font-size:16px;line-height:1.8;padding-left:24px"><li>Depois de três Cartas do Dia, sua primeira leitura da Jornada fica disponível.</li><li>Nos dias 30 e 31/12, você pode fazer uma tiragem especial de encerramento do ano.</li></ul><p style="font-size:16px;line-height:1.75">Quanto antes você começar, mais o Ori tem para te mostrar.</p><p style="margin:30px 0;text-align:center"><a href="${url}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none">Tirar minha primeira carta</a></p><p style="font-size:16px;line-height:1.75">A gente se vê lá dentro.<br><br>Equipe Tarot Ori</p><p style="font-family:Georgia,serif;font-style:italic;color:#a96843">A sabedoria que te habita.</p></div></div></body></html>`;
  return {subject, text, html};
}

async function sendCampaignFollowupBatch(limit = 10) {
  if (!resendApiKey || !resendFromEmail) throw Error('resend_not_configured');
  const claimed = await supabaseAdmin('rpc/claim_campaign_followup_batch', {
    method: 'POST', body: JSON.stringify({p_campaign_slug: launchCampaignSlug, p_limit: limit})
  });
  const outcomes = [];
  for (const lead of claimed || []) {
    let status = 'unknown', providerId = null, errorCode = null;
    try {
      const email = campaignFollowupEmail(lead);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({from: resendFromEmail, to: [lead.email], subject: email.subject, html: email.html, text: email.text})
      });
      const responseBody = await response.json().catch(() => ({}));
      if (response.ok) { status = 'sent'; providerId = responseBody.id || null; }
      else if (response.status >= 500) { status = 'unknown'; errorCode = `resend_http_${response.status}_unknown`; }
      else { status = 'failed'; errorCode = `resend_http_${response.status}`; }
    } catch (error) {
      status = 'unknown';
      errorCode = error?.name === 'AbortError' ? 'resend_timeout_unknown' : 'resend_network_unknown';
    }
    try {
      await supabaseAdmin('rpc/finish_campaign_followup', {
        method: 'POST', body: JSON.stringify({p_delivery_id: lead.delivery_id, p_status: status, p_provider_id: providerId, p_error_code: errorCode})
      });
    } catch (error) {
      console.error('[campaign-followup] Delivery state update failed:', error?.message || 'database_error');
      status = 'unknown';
    }
    outcomes.push(status);
  }
  return {processed: outcomes.length, sentNow: outcomes.filter(status => status === 'sent').length, failedNow: outcomes.filter(status => status === 'failed').length, uncertainNow: outcomes.filter(status => status === 'unknown').length};
}

function sameOriginRequest(req) {
  try { return Boolean(req.headers.origin && new URL(req.headers.origin).host === req.headers.host); }
  catch { return false; }
}

http
  .createServer(async (req, res) => {
    try {
      const requestHost = String(req.headers.host || '').toLowerCase().split(':')[0];
      const incomingUrl = new URL(req.url || '/', 'https://tarotori.com.br');
      if (requestHost === 'tarotori.trincastudio.com' && incomingUrl.pathname !== '/health') {
        const destination = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, publicAppUrl);
        return send(res, 302, '', {
          Location: destination.toString(),
          'Cache-Control': 'no-store'
        });
      }
      const pathname = decodeURIComponent(incomingUrl.pathname);
      if (pathname === '/capture-launch.html' && !['campaign', 'app'].includes(publicSiteMode)) {
        return send(res, 404, 'Not found', {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (pathname === '/api/catalog' && req.method === 'GET') {
        try {
          const catalog=await publicCatalogCache.get();
          const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=60, s-maxage=60','ETag':catalog.etag};
          return send(res,req.headers['if-none-match']===catalog.etag?304:200,req.headers['if-none-match']===catalog.etag?'':catalog.body,headers);
        } catch {
          return sendJson(res,503,{ok:false,code:'catalog_unavailable'});
        }
      }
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
      if (pathname === '/internal/campaign-invite' && req.method === 'GET') {
        if (!hasInternalAccess(req)) return renderInternalAccess(res);
        const body = await readFile(path.resolve(root, 'campaign-invite.html'));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (pathname === '/internal/campaign-followup' && req.method === 'GET') {
        if (!hasInternalAccess(req)) return renderInternalAccess(res);
        const body = await readFile(path.resolve(root, 'campaign-followup.html'));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (pathname === '/internal/campaign-intentions-2027' && req.method === 'GET') {
        if (!hasInternalAccess(req)) return renderInternalAccess(res);
        const body = await readFile(path.resolve(root, 'campaign-intentions-2027.html'));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (pathname === '/internal/confirmation-reminder' && req.method === 'GET') {
        if (!hasInternalAccess(req)) return renderInternalAccess(res);
        const body = await readFile(path.resolve(root, 'confirmation-reminder.html'));
        return send(res, 200, body, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      }
      if(pathname==='/internal/launch-announcement'&&req.method==='GET'){
        if(!hasInternalAccess(req))return renderInternalAccess(res);
        const email=launchAnnouncementEmail({name:'[nome]'},publicAppUrl);
        return send(res,200,email.html,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      }
      if(pathname==='/api/internal/launch-announcement'&&req.method==='POST'){
        if(!hasInternalAccess(req)||!sameOriginRequest(req))return sendJson(res,403,{ok:false,code:'internal_access_required'});
        try{return sendJson(res,200,{ok:true,stats:await supabaseAdmin('rpc/launch_announcement_status',{method:'POST',body:'{}'})});}
        catch{return sendJson(res,503,{ok:false,code:'launch_announcement_status_unavailable'});}
      }
      if(pathname==='/internal/unconfirmed-closing-reminder'&&req.method==='GET'){
        if(!hasInternalAccess(req))return renderInternalAccess(res);
        const body=await readFile(path.resolve(root,'unconfirmed-closing-reminder.html'));
        return send(res,200,body,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      }
      if(pathname==='/api/internal/unconfirmed-closing-reminder'&&req.method==='POST'){
        if(!hasInternalAccess(req)||!sameOriginRequest(req))return sendJson(res,403,{ok:false,code:'internal_access_required'});
        const body=JSON.parse(await readBody(req)||'{}');
        try{
          if(body.action==='preview')return sendJson(res,200,{ok:true,stats:await unconfirmedClosingReminders.stats(),email:unconfirmedClosingReminderEmail({name:'[nome]'},publicAppUrl)});
          if(body.action==='test')return sendJson(res,200,{ok:true,...await unconfirmedClosingReminders.test(body.email)});
          if(body.action==='send'){
            const before=await unconfirmedClosingReminders.stats();
            if(!before?.send_open||!(await publicCampaignIsLive()))return sendJson(res,409,{ok:false,code:'unconfirmed_closing_reminder_outside_window',stats:before});
            if(Number(before.uncertain||0)>0)return sendJson(res,409,{ok:false,code:'unconfirmed_closing_delivery_requires_review',stats:before});
            const batch=await unconfirmedClosingReminders.batch(10);
            return sendJson(res,200,{ok:true,batch,stats:await unconfirmedClosingReminders.stats()});
          }
          return sendJson(res,400,{ok:false,code:'invalid_action'});
        }catch(error){
          console.error('[unconfirmed-closing-reminder]',error?.code||'request_failed');
          return sendJson(res,503,{ok:false,code:'unconfirmed_closing_reminder_unavailable'});
        }
      }
      if(pathname==='/internal/campaign-closing-reminder'&&req.method==='GET'){
        if(!hasInternalAccess(req))return renderInternalAccess(res);
        const body=await readFile(path.resolve(root,'campaign-closing-reminder.html'));
        return send(res,200,body,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      }
      if(pathname==='/api/internal/campaign-closing-reminder'&&req.method==='POST'){
        if(!hasInternalAccess(req)||!sameOriginRequest(req))return sendJson(res,403,{ok:false,code:'internal_access_required'});
        const body=JSON.parse(await readBody(req)||'{}');
        try{
          if(body.action==='preview')return sendJson(res,200,{ok:true,stats:await closingReminders.stats(),email:campaignClosingReminderEmail({name:'[nome]'},publicAppUrl)});
          if(body.action==='test')return sendJson(res,200,{ok:true,...await closingReminders.test(body.email)});
          if(body.action==='send'){
            const before=await closingReminders.stats();
            if(!before?.send_open||!(await publicCampaignIsLive()))return sendJson(res,409,{ok:false,code:'closing_reminder_outside_window',stats:before});
            if(Number(before.uncertain||0)>0)return sendJson(res,409,{ok:false,code:'closing_delivery_requires_review',stats:before});
            const batch=await closingReminders.batch(10);
            return sendJson(res,200,{ok:true,batch,stats:await closingReminders.stats()});
          }
          return sendJson(res,400,{ok:false,code:'invalid_action'});
        }catch(error){
          console.error('[campaign-closing-reminder]',error?.code||'request_failed');
          return sendJson(res,503,{ok:false,code:'closing_reminder_unavailable'});
        }
      }
      if (pathname === '/api/internal/confirmation-reminder' && req.method === 'POST') {
        if (!hasInternalAccess(req) || !sameOriginRequest(req)) return sendJson(res,403,{ok:false,code:'internal_access_required'});
        const body = JSON.parse(await readBody(req)||'{}');
        try {
          if(body.action==='preview')return sendJson(res,200,{ok:true,stats:await confirmationReminders.stats(),email:confirmationReminderEmail({name:'[nome]'},publicAppUrl)});
          if(body.action==='test')return sendJson(res,200,{ok:true,...await confirmationReminders.test(body.email)});
          if(body.action==='send') {
            const before=await confirmationReminders.stats();
            if(Number(before?.uncertain||0)>0)return sendJson(res,409,{ok:false,code:'confirmation_delivery_requires_review',stats:before});
            const batch=await confirmationReminders.batch(10);
            return sendJson(res,200,{ok:true,batch,stats:await confirmationReminders.stats()});
          }
          return sendJson(res,400,{ok:false,code:'invalid_action'});
        } catch(error) {
          console.error('[confirmation-reminder] Request failed:',error?.message||'request_failed');
          return sendJson(res,503,{ok:false,code:error?.message||'confirmation_reminder_unavailable'});
        }
      }
      if (pathname === '/api/internal/campaign-invite' && req.method === 'POST') {
        if (!hasInternalAccess(req) || !sameOriginRequest(req)) return sendJson(res, 403, {ok: false, code: 'internal_access_required'});
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        try {
          if (body.action === 'preview') {
            const stats = await campaignInviteStats();
            return sendJson(res, 200, {ok: true, campaignLive: await publicCampaignIsLive(), stats});
          }
          if (body.action === 'send') {
            if (!(await publicCampaignIsLive())) return sendJson(res, 409, {ok: false, code: 'campaign_not_public_and_active'});
            const before = await campaignInviteStats();
            if (Number(before?.uncertain || 0) > 0) return sendJson(res, 409, {ok: false, code: 'campaign_invite_delivery_requires_review', stats: before});
            const batch = await sendCampaignInviteBatch(10);
            const stats = await campaignInviteStats();
            return sendJson(res, 200, {ok: true, campaignLive: true, batch, stats});
          }
          return sendJson(res, 400, {ok: false, code: 'invalid_action'});
        } catch (error) {
          console.error('[campaign-invite] Request failed:', error?.message || 'request_failed');
          return sendJson(res, 503, {ok: false, code: error?.message || 'campaign_invite_unavailable'});
        }
      }
      if (pathname === '/api/internal/campaign-followup' && req.method === 'POST') {
        if (!hasInternalAccess(req) || !sameOriginRequest(req)) return sendJson(res, 403, {ok: false, code: 'internal_access_required'});
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        try {
          if (body.action === 'preview') {
            const stats = await campaignFollowupStats();
            return sendJson(res, 200, {ok: true, campaignLive: await publicCampaignIsLive(), stats});
          }
          if (body.action === 'send') {
            if (!(await publicCampaignIsLive())) return sendJson(res, 409, {ok: false, code: 'campaign_not_public_and_active'});
            const before = await campaignFollowupStats();
            if (Number(before?.uncertain || 0) > 0) return sendJson(res, 409, {ok: false, code: 'campaign_followup_delivery_requires_review', stats: before});
            const batch = await sendCampaignFollowupBatch(10);
            const stats = await campaignFollowupStats();
            return sendJson(res, 200, {ok: true, campaignLive: true, batch, stats});
          }
          return sendJson(res, 400, {ok: false, code: 'invalid_action'});
        } catch (error) {
          console.error('[campaign-followup] Request failed:', error?.message || 'request_failed');
          return sendJson(res, 503, {ok: false, code: error?.message || 'campaign_followup_unavailable'});
        }
      }
      if (pathname === '/api/internal/campaign-intentions-2027' && req.method === 'POST') {
        if (!hasInternalAccess(req) || !sameOriginRequest(req)) return sendJson(res, 403, {ok: false, code: 'internal_access_required'});
        const body = JSON.parse(await readBody(req) || '{}');
        try {
          if (body.action === 'preview') {
            return sendJson(res, 200, {ok: true, stats: await campaignIntentionsStats()});
          }
          if (body.action === 'test') {
            const result = await sendCampaignIntentionsTest(body.email);
            return sendJson(res, 200, {ok: true, providerId: result.providerId});
          }
          if (body.action === 'send') {
            const before = await campaignIntentionsStats();
            if (Number(before?.uncertain || 0) > 0) return sendJson(res, 409, {ok: false, code: 'campaign_intentions_delivery_requires_review', stats: before});
            const batch = await sendCampaignIntentionsBatch(10);
            const stats = await campaignIntentionsStats();
            return sendJson(res, 200, {ok: true, batch, stats});
          }
          return sendJson(res, 400, {ok: false, code: 'invalid_action'});
        } catch (error) {
          console.error('[campaign-intentions-2027] Request failed:', error?.message || 'request_failed');
          return sendJson(res, 503, {ok: false, code: error?.message || 'campaign_intentions_unavailable'});
        }
      }
      if (pathname === '/api/waitlist' && req.method === 'POST') {
        if (!withinRateLimit(req)) return sendJson(res, 429, {ok: false, code: 'rate_limited'});
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        const lead = normalizeLead(body);
        if (body.website || !lead.name || lead.name.length > 120 || !lead.emailOk || lead.email.length > 254 || !/^\d{10,13}$/.test(lead.phone)) {
          return sendJson(res, 400, {ok: false, code: 'invalid_input'});
        }
        const saved = await saveWaitlistLead(lead);
        return sendJson(res, saved ? 200 : 503, saved ? {ok: true, created: saved.created} : {ok: false, code: 'waitlist_unavailable'});
      }
      if (pathname === '/api/auth/flow' && req.method === 'POST') {
        if (!sameOriginRequest(req)) {
          console.warn('[auth-flow] rejected: same_origin_required');
          return sendJson(res, 403, {ok: false, code: 'same_origin_required'});
        }
        if (!withinRateLimit(req)) {
          console.warn('[auth-flow] rejected: rate_limited');
          return sendJson(res, 429, {ok: false, code: 'rate_limited'});
        }
        const body = JSON.parse(await readBody(req) || '{}');
        const email = String(body.email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
          console.warn('[auth-flow] rejected: invalid_email');
          return sendJson(res, 400, {ok: false, code: 'invalid_email'});
        }
        if (!withinEmailRateLimit(email)) {
          console.warn('[auth-flow] rejected: email_rate_limited');
          return sendJson(res, 429, {ok: false, code: 'email_rate_limited'});
        }
        try {
          const result = await supabaseAdmin('rpc/lookup_email_auth_flow', {method: 'POST', body: JSON.stringify({p_email: email})});
          const flow = Array.isArray(result) ? result[0] : result;
          return sendJson(res, 200, {ok: true, flow: ['code', 'confirmation', 'signup'].includes(flow) ? flow : 'confirmation'});
        } catch (error) {
          console.error('[auth-flow] Lookup failed:', error?.message || 'lookup_failed');
          return sendJson(res, 503, {ok: false, code: 'auth_flow_unavailable'});
        }
      }
      if (pathname === '/lista/sucesso' || pathname === '/lista/sucesso/') {
        if (['campaign', 'app'].includes(publicSiteMode)) return send(res, 302, '', {Location: '/login', 'Cache-Control': 'no-store'});
        const body = await readFile(path.resolve(root, 'capture-success.html'));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (pathname === '/trinca' || pathname === '/trinca/' || pathname.startsWith('/trinca/') || (pathname === '/index.html' && publicSiteMode === 'capture')) {
        if (!hasInternalAccess(req)) return renderInternalAccess(res, new URL(req.url, 'http://localhost').searchParams.get('error') || '');
        const body = (await readFile(path.resolve(root, 'index.html'), 'utf8')).replace('<head>', '<head>'+siteModeScript(publicSiteMode));
        return send(res, 200, body, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      }
      if (isPublicAppRoute(pathname)) {
        const body = (await readFile(path.resolve(root, 'index.html'), 'utf8')).replace('<head>', '<head>'+siteModeScript(publicSiteMode));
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
