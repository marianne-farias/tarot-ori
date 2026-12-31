import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsaasBillingService, verifyAsaasWebhookToken } from './asaas-billing.js';
import { getPublicBillingCatalog } from './billing-config.js';
import { assertBillingSalesOpen } from './billing-sales.js';
import {createLaunchAnnouncementRunner} from './launch-announcement.js';

function writeJson(res, status, payload, origin = '*') {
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

function internalError(error) {
  console.error('[billing]', error.code || 'internal_error');
  return { error: 'Não foi possível concluir o pagamento agora. Tente novamente em instantes.' };
}

export function createBillingServer({ billing = new AsaasBillingService(), env = process.env, now = () => new Date() } = {}) {
  const allowedOrigin = env.PUBLIC_APP_URL || '*';
  return http.createServer(async (req, res) => {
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

    if (req.method === 'GET' && ['/v1/billing/plans', '/v1/billing/catalog'].includes(url.pathname)) {
      writeJson(res, 200, getPublicBillingCatalog({ env, now: now() }), origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/billing/checkout') {
      assertBillingSalesOpen({ env, now: now() });
      const body = await readJson(req);
      const result = await billing.createCheckout({ accessToken: bearer(req), planCode: body.planCode, priceId: body.priceId });
      writeJson(res, 201, result, origin);
      return;
    }

    if(req.method==='POST'&&url.pathname==='/v1/billing/unit-checkout'){
      assertBillingSalesOpen({env,now:now()});
      if(env.BILLING_UNIT_SALES_ENABLED!=='true')throw Object.assign(Error('As compras avulsas ainda não estão disponíveis.'),{code:'sales_not_open'});
      const body=await readJson(req);
      const result=await billing.createUnitCheckout({accessToken:bearer(req),productCode:body.productCode,priceId:body.priceId,requestKey:body.requestKey});
      writeJson(res,201,result,origin);return;
    }
    if(req.method==='GET'&&url.pathname.startsWith('/v1/billing/unit-orders/')){
      const result=await billing.getUnitOrder({accessToken:bearer(req),orderId:url.pathname.split('/').pop()});
      writeJson(res,200,result,origin);return;
    }
    if(req.method==='GET'&&url.pathname.startsWith('/v1/billing/orders/')){
      const id=url.pathname.split('/').pop();
      if(!/^[0-9a-f-]{36}$/i.test(id))throw Object.assign(Error('Invalid order'),{code:'invalid_purchase_request'});
      const environment=billing.environment(),user=await billing.authenticate(bearer(req));
      const rows=await billing.supabaseRequest(`billing_orders?select=id,status,plan_code&user_id=eq.${encodeURIComponent(user.id)}&billing_environment=eq.${environment}&id=eq.${id}&limit=1`);
      if(!rows?.[0])throw Object.assign(Error('Order not found'),{code:'purchase_not_found'});
      writeJson(res,200,{orderId:rows[0].id,status:rows[0].status,planCode:rows[0].plan_code},origin);return;
    }

    if(req.method==='GET'&&url.pathname==='/v1/billing/refunds'){
      writeJson(res,200,{payments:await billing.listRefunds({accessToken:bearer(req)})},origin);return;
    }
    if(req.method==='POST'&&url.pathname==='/v1/billing/refunds'){
      const body=await readJson(req);
      const receipt=await billing.requestRefund({accessToken:bearer(req),paymentId:body.paymentId,reason:body.reason});
      if(receipt.status==='review')console.warn('[billing-refund-review]',receipt.id,'customer_request');
      writeJson(res,202,{request:receipt},origin);
      if(billing.processRefundQueue)void billing.processRefundQueue().catch(error=>console.error('[billing-refund]',error.code||'retry_pending'));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/v1/billing/cancel') {
      const result = await billing.cancelSubscription({ accessToken: bearer(req) });
      writeJson(res, 202, result, origin);
      if(billing.processCommercialEmails)void billing.processCommercialEmails().catch(error=>console.error('[billing-email]',error.code||'retry_pending'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/webhooks/asaas') {
      if (!verifyAsaasWebhookToken(req.headers['asaas-access-token'], env.ASAAS_WEBHOOK_AUTH_TOKEN)) {
        writeJson(res, 401, { error: 'unauthorized' }, origin);
        return;
      }
      const body = await readJson(req);
      const result = await billing.processWebhook(body);
      if(billing.processCommercialEmails)void billing.processCommercialEmails().catch(error=>console.error('[billing-email]',error.code||'retry_pending'));
      if(billing.reconcileSubscriptionPrices)void billing.reconcileSubscriptionPrices().catch(error=>console.error('[billing-repricing]',error.code||'retry_pending'));
      writeJson(res, 200, { received: true, result }, origin);
      return;
    }

    writeJson(res, 404, { error: 'not_found' }, origin);
  } catch (error) {
    if(['invalid_refund_request','refund_payment_not_found'].includes(error.code)){
      writeJson(res,error.code==='refund_payment_not_found'?404:400,{code:error.code,error:'Não encontramos um pagamento válido para essa solicitação.'},origin);return;
    }
    if(error.code==='subscription_upgrade_required'){writeJson(res,409,{code:error.code,error:'Escolha um plano superior ao seu plano atual.'},origin);return;}
    if(error.code==='subscription_already_active'){writeJson(res,409,{code:error.code,error:'Você já está com este plano ativo. Escolha outro plano para trocar.'},origin);return;}
    if(['PAYMENT_AMOUNT_BELOW_MINIMUM','PAYMENT_METHOD_UNAVAILABLE','INVALID_PAYMENT_AMOUNT','PRICE_APPROVAL_REQUIRED'].includes(error.code)){
      writeJson(res,error.code==='PRICE_APPROVAL_REQUIRED'?403:422,{code:error.code,error:error.message,compatibleMethods:error.compatibleMethods||[]},origin);
      return;
    }
    const status = error.code === 'unauthenticated' ? 401 : ['invalid_billing_plan', 'invalid_asaas_webhook','invalid_unit_product','invalid_purchase_request'].includes(error.code) ? 400 : error.code==='purchase_not_found'?404 : error.code === 'sales_not_open' ? 403 : ['price_changed','benefit_already_available','checkout_in_progress','purchase_already_paid','purchase_retry_required'].includes(error.code) ? 409 : ['billing_environment_not_configured', 'billing_environment_mismatch'].includes(error.code) ? 503 : 500;
    writeJson(res, status, status >= 500 ? internalError(error) : { code: error.code, error: error.message });
  }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '0.0.0.0';
  const billing = new AsaasBillingService();
  const server = createBillingServer({billing});
  const announce=createLaunchAnnouncementRunner({service:billing});
  const announcement=()=>announce().catch(error=>console.error('[launch-announcement]',error.code||error.message||'run_failed'));
  const announcementTimer=setInterval(announcement,60000);announcementTimer.unref();
  const reconcile=()=>billing.reconcileSubscriptionPrices().catch(error=>console.error('[billing-repricing]',error.code||'retry_pending'));
  const priceTimer=setInterval(reconcile,30*60*1000);priceTimer.unref();
  const refunds=()=>billing.processRefundQueue().catch(error=>console.error('[billing-refund]',error.code||'retry_pending'));
  const refundTimer=setInterval(refunds,60000);refundTimer.unref();
  server.on('close',()=>{clearInterval(priceTimer);clearInterval(refundTimer);clearInterval(announcementTimer);});
  server.listen(port, host, () => {
    console.log(`Tarot Ori billing: http://${host}:${server.address().port}`);
    void reconcile();
    void refunds();
    void announcement();
  });
}
