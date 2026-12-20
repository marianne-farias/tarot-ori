import http from 'node:http';
import { AsaasBillingService, verifyAsaasWebhookToken } from './asaas-billing.js';
import { planSummary } from './billing-config.js';

const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const billing = new AsaasBillingService();
const allowedOrigin = process.env.PUBLIC_APP_URL || '*';

function writeJson(res, status, payload, origin = allowedOrigin) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'authorization, content-type, asaas-access-token',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'x-content-type-options': 'nosniff'
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 100_000) {
      const error = new Error('Request too large.');
      error.code = 'request_too_large';
      throw error;
    }
  }
  if (!body) return {};
  return JSON.parse(body);
}

function bearer(req) {
  const value = String(req.headers.authorization || '');
  return value.toLowerCase().startsWith('bearer ') ? value.slice(7).trim() : '';
}

function oriPlusSalesOpen() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date()) >= '2027-01-01';
}

function internalError(error) {
  console.error('[billing]', error.code || 'internal_error');
  return { error: 'Não foi possível concluir o pagamento agora. Tente novamente em instantes.' };
}

http.createServer(async (req, res) => {
  const origin = req.headers.origin && req.headers.origin === allowedOrigin ? req.headers.origin : allowedOrigin;
  if (req.method === 'OPTIONS') {
    writeJson(res, 204, {}, origin);
    return;
  }

  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      writeJson(res, 200, { status: 'ok', service: 'tarot-ori-billing' }, origin);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/billing/plans') {
      writeJson(res, 200, { plans: planSummary() }, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/billing/checkout') {
      if (!oriPlusSalesOpen()) {
        const error = new Error('As assinaturas do Ori+ estarão disponíveis a partir de 1º de janeiro.');
        error.code = 'sales_not_open';
        throw error;
      }
      const body = await readJson(req);
      const result = await billing.createCheckout({ accessToken: bearer(req), planCode: body.planCode });
      writeJson(res, 201, result, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/billing/cancel') {
      const result = await billing.cancelSubscription({ accessToken: bearer(req) });
      writeJson(res, 202, result, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/webhooks/asaas') {
      if (!verifyAsaasWebhookToken(req.headers['asaas-access-token'])) {
        writeJson(res, 401, { error: 'unauthorized' }, origin);
        return;
      }
      const body = await readJson(req);
      const result = await billing.processWebhook(body);
      writeJson(res, 200, { received: true, result }, origin);
      return;
    }

    writeJson(res, 404, { error: 'not_found' }, origin);
  } catch (error) {
    const status = error.code === 'unauthenticated' ? 401 : error.code === 'invalid_billing_plan' ? 400 : error.code === 'sales_not_open' ? 403 : 500;
    writeJson(res, status, status === 500 ? internalError(error) : { error: error.message });
  }
}).listen(port, host, () => {
  console.log(`Tarot Ori billing: http://${host}:${port}`);
});
