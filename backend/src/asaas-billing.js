import { randomUUID } from 'node:crypto';
import { getBillingPlan } from './billing-config.js';
import { resolveAsaasEnvironment, validateAsaasCheckoutUrl } from './asaas-environment.js';
import {contractSnapshot,paymentEvents,subscriptionEvents,providerId,paymentFact} from './subscription-lifecycle.js';
import {reconcileSubscriptionPrices} from './subscription-repricing.js';
import {reconcileSubscriptionReplacements} from './subscription-replacements.js';
import {highestSubscriptionPlan,isSubscriptionUpgrade} from '../../shared/subscription-upgrades.js';
import {listRefunds,requestRefund,processRefundQueue} from './refunds.js';
import {notifyRefundSupport} from './refund-notifications.js';
import {sendCustomerBillingEmails} from './customer-billing-emails.js';
import {createUnitCheckout,getUnitOrder,unitPaymentFact} from './unit-purchases.js';
import {assertPriceApproval,finalPaymentAmount,validatePaymentAmount,providerValueToCents} from './payment-constraints.js';

function required(value, name) {
  const result = String(value || '').trim();
  if (!result) {
    const error = new Error(`${name} is not configured.`);
    error.code = 'billing_not_configured';
    throw error;
  }
  return result;
}

function safeId(value) {
  const result = String(value || '');
  if (!/^[0-9a-f-]{36}$/i.test(result)) {
    const error = new Error('Invalid identifier.');
    error.code = 'invalid_identifier';
    throw error;
  }
  return result;
}

export class AsaasBillingService {
  constructor({
    fetchImpl = globalThis.fetch,
    supabaseUrl = process.env.SUPABASE_URL,
    serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
    asaasApiKey = process.env.ASAAS_API_KEY,
    asaasApiUrl = process.env.ASAAS_API_URL,
    asaasEnvironment = process.env.ASAAS_ENVIRONMENT,
    publicAppUrl = process.env.PUBLIC_APP_URL || 'http://127.0.0.1:4173',
    now = () => new Date()
  } = {}) {
    this.fetchImpl = fetchImpl;
    this.supabaseUrl = String(supabaseUrl || '').replace(/\/$/, '');
    this.serviceRoleKey = serviceRoleKey;
    this.asaasApiKey = asaasApiKey;
    this.asaasApiUrl = String(asaasApiUrl || '').replace(/\/+$/, '');
    this.asaasEnvironment = asaasEnvironment;
    this.publicAppUrl = String(publicAppUrl).replace(/\/$/, '');
    this.now = now;
  }

  supabaseHeaders(extra = {}) {
    required(this.supabaseUrl, 'SUPABASE_URL');
    required(this.serviceRoleKey, 'SUPABASE_SERVICE_ROLE_KEY');
    return {
      apikey: this.serviceRoleKey,
      authorization: `Bearer ${this.serviceRoleKey}`,
      'content-type': 'application/json',
      ...extra
    };
  }

  environment() {
    return resolveAsaasEnvironment({ environment: this.asaasEnvironment, apiUrl: this.asaasApiUrl });
  }

  async supabaseRequest(path, options = {}) {
    const response = await this.fetchImpl(`${this.supabaseUrl}/rest/v1/${path}`, {
      ...options,
      headers: this.supabaseHeaders(options.headers)
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(payload?.message || payload?.hint || `Supabase request failed: ${response.status}`);
      error.code = payload?.code || 'supabase_request_failed';
      throw error;
    }
    return payload;
  }

  async supabaseRpc(name, body) {
    return this.supabaseRequest(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) });
  }

  async authenticate(accessToken) {
    required(this.supabaseUrl, 'SUPABASE_URL');
    const response = await this.fetchImpl(`${this.supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: required(process.env.SUPABASE_PUBLISHABLE_KEY || this.serviceRoleKey, 'SUPABASE_PUBLISHABLE_KEY'),
        authorization: `Bearer ${required(accessToken, 'access token')}`
      }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.id) {
      const error = new Error('Authenticated session not found.');
      error.code = 'unauthenticated';
      throw error;
    }
    return payload;
  }

  async createCheckout({ accessToken, planCode, priceId }) {
    const instant = this.now();
    const plan = getBillingPlan(planCode, { now: instant });
    if (priceId !== plan.priceId) {
      const error = new Error('Os valores foram atualizados. Confira o plano antes de continuar.');
      error.code = 'price_changed';
      throw error;
    }
    const environment = this.environment();
    assertPriceApproval(plan,environment);
    validatePaymentAmount(finalPaymentAmount(plan.amountCents));
    required(this.asaasApiKey, 'ASAAS_API_KEY');
    const user = await this.authenticate(accessToken);
    const owner=safeId(user.id),at=encodeURIComponent(instant.toISOString());
    const [prior,coverage]=await Promise.all([
      this.supabaseRequest(`subscriptions?select=provider_subscription_id,plan_code,status,cancel_at_period_end&user_id=eq.${owner}&provider=eq.asaas&billing_environment=eq.${environment}`),
      this.supabaseRequest(`commercial_benefit_grants?select=plan_code&user_id=eq.${owner}&provider=eq.asaas&source=eq.subscription&billing_environment=eq.${environment}&revoked_at=is.null&starts_at=lte.${at}&ends_at=gt.${at}`)
    ]);
    if(!Array.isArray(prior)||!Array.isArray(coverage))throw Object.assign(Error('Subscription lookup failed'),{code:'invalid_provider_billing_data'});
    const currentPlan=highestSubscriptionPlan(coverage);
    if(currentPlan&&!isSubscriptionUpgrade(plan.code,currentPlan))throw Object.assign(Error('Escolha um plano superior ao seu plano atual.'),{code:'subscription_upgrade_required'});
    const renewing=prior.filter(item=>!item.cancel_at_period_end&&['ACTIVE','CONFIRMED','PAID'].includes(item.status));
    if(renewing.some(item=>item.plan_code===plan.code))throw Object.assign(Error('Este plano já está ativo.'),{code:'subscription_already_active'});
    const orderId = randomUUID();
    const externalReference = `order:${environment}:${orderId}`;
    const contract = contractSnapshot(plan, instant);
    contract.replacesSubscriptions=renewing.map(item=>providerId(item.provider_subscription_id,'sub'));
    contract.replacementPolicy='immediate_full_price_no_proration';
    const minutesToExpire = Math.floor((Date.parse(contract.checkoutExpiresAt)-instant.getTime())/60000);
    if(minutesToExpire<1)throw Object.assign(Error('A oferta está sendo atualizada. Confira os valores novamente.'),{code:'price_changed'});

    await this.supabaseRequest('billing_orders', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: orderId,
        user_id: safeId(user.id),
        provider: 'asaas',
        billing_environment: environment,
        plan_code: plan.code,
        price_id: plan.priceId,
        catalog_version: plan.catalogVersion,
        contract_snapshot: contract,
        amount_cents: plan.amountCents,
        currency: 'BRL',
        status: 'pending',
        external_reference: externalReference
      })
    });

    const checkoutPayload = {
      billingTypes: ['CREDIT_CARD'],
      chargeTypes: ['RECURRENT'],
      minutesToExpire,
      externalReference,
      callback: {
        successUrl: `${this.publicAppUrl}/billing/success?subscription=${orderId}`,
        cancelUrl: `${this.publicAppUrl}/billing/canceled`,
        expiredUrl: `${this.publicAppUrl}/billing/expired`
      },
      items: [{
        name: plan.name,
        description: plan.promotionCode&&plan.cycle!=='MONTHLY'
          ? `${plan.description}. Desconto no primeiro período; renovações por R$ ${(plan.regularAmountCents/100).toFixed(2)}.`
          : plan.description,
        quantity: 1,
        value: plan.amountCents / 100
      }],
      subscription: {
        cycle: plan.cycle,
        nextDueDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(instant)
      }
    };

    let checkout, checkoutUrl;
    try {
      const response = await this.fetchImpl(`${this.asaasApiUrl}/checkouts`, {
        method: 'POST',
        headers: {
          access_token: required(this.asaasApiKey, 'ASAAS_API_KEY'),
          accept: 'application/json',
          'content-type': 'application/json',
          'user-agent': 'Tarot-Ori/1.0'
        },
        body: JSON.stringify(checkoutPayload)
      });
      checkout = await response.json().catch(() => null);
      if (!response.ok || !checkout?.id) {
        const error = new Error(checkout?.errors?.[0]?.description || 'Asaas checkout could not be created.');
        error.code = 'asaas_checkout_failed';
        throw error;
      }
      checkoutUrl = validateAsaasCheckoutUrl(checkout.link, environment);
    } catch (error) {
      await this.supabaseRequest(`billing_orders?id=eq.${orderId}&billing_environment=eq.${environment}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'failed', updated_at: new Date().toISOString() })
      }).catch(() => {});
      throw error;
    }

    await this.supabaseRequest(`billing_orders?id=eq.${orderId}&billing_environment=eq.${environment}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        provider_checkout_id: checkout.id,
        checkout_url: checkoutUrl,
        updated_at: new Date().toISOString()
      })
    });

    return { orderId, planCode: plan.code, checkoutUrl };
  }

  async cancelSubscription({ accessToken }) {
    const environment = this.environment();
    required(this.asaasApiKey, 'ASAAS_API_KEY');
    const user = await this.authenticate(accessToken);
    const userId = safeId(user.id);
    const subscriptions = await this.supabaseRequest(
      `subscriptions?select=provider_subscription_id,status,current_period_end,billing_environment&user_id=eq.${userId}&provider=eq.asaas&billing_environment=eq.${environment}&order=updated_at.desc&limit=1`
    );
    const subscription = subscriptions?.[0];
    if (subscription?.billing_environment !== environment || !subscription?.provider_subscription_id?.startsWith('sub_')) {
      const error = new Error('No active Asaas subscription found.');
      error.code = 'billing_subscription_not_found';
      throw error;
    }

    const response = await this.fetchImpl(
      `${this.asaasApiUrl}/subscriptions/${encodeURIComponent(subscription.provider_subscription_id)}`,
      {
        method: 'DELETE',
        headers: {
          access_token: required(this.asaasApiKey, 'ASAAS_API_KEY'),
          accept: 'application/json',
          'user-agent': 'Tarot-Ori/1.0'
        }
      }
    );
    const payload = await response.json().catch(() => null);
    if (!response.ok && response.status !== 404) {
      const error = new Error(payload?.errors?.[0]?.description || 'Asaas subscription could not be canceled.');
      error.code = 'asaas_subscription_cancel_failed';
      throw error;
    }

    await this.supabaseRpc('mark_verified_subscription_canceled',{
      p_environment:environment,p_user_id:userId,p_subscription_id:subscription.provider_subscription_id
    });

    return {
      status: 'cancel_requested',
      providerSubscriptionId: subscription.provider_subscription_id
    };
  }

  async processWebhook(body) {
    const environment = this.environment();
    const eventId = String(body?.id || '').trim();
    const eventType = String(body?.event || '').trim();
    if (!eventId || !eventType) {
      const error = new Error('Invalid Asaas webhook payload.');
      error.code = 'invalid_asaas_webhook';
      throw error;
    }
    const recorded = await this.supabaseRpc('record_asaas_event', {
      p_environment: environment,
      p_event_id: eventId,
      p_event_type: eventType,
      p_payload: body
    });
    if(recorded?.processing_status==='quarantined')return recorded;
    let fact;
    if(paymentEvents.has(eventType)){
      const id=providerId(body?.payment?.id,'pay');
      const payment=await this.providerGet(`payments/${encodeURIComponent(id)}`);
      if(payment?.id!==id)throw Object.assign(Error('Provider payment mismatch'),{code:'invalid_provider_billing_data'});
      if(!payment.subscription)return this.supabaseRpc('apply_verified_unit_event',{
        p_environment:environment,p_event_id:eventId,p_fact:unitPaymentFact(payment)
      });
      const subscriptionId=providerId(payment.subscription,'sub');
      const subscription=await this.providerGet(`subscriptions/${encodeURIComponent(subscriptionId)}`);
      fact=paymentFact(payment,subscription);
    }else if(subscriptionEvents.has(eventType)){
      const id=providerId(body?.subscription?.id,'sub');
      const subscription=await this.providerGet(`subscriptions/${encodeURIComponent(id)}`,eventType==='SUBSCRIPTION_DELETED');
      if(subscription&&subscription.id!==id)throw Object.assign(Error('Provider subscription mismatch'),{code:'invalid_provider_billing_data'});
      fact={subscriptionId:id,reference:subscription?.externalReference||body.subscription.externalReference||null,
        cycle:subscription?.cycle||body.subscription.cycle,subscriptionStatus:subscription?.status||'DELETED'};
    }else return recorded; // CHECKOUT_PAID is not proof of a paid recurring invoice.
    const result=await this.supabaseRpc('apply_verified_subscription_event',{p_environment:environment,p_event_id:eventId,p_fact:fact});
    if(result?.granted||result?.duplicate)await reconcileSubscriptionReplacements(this);
    return result;
  }

  async providerGet(path,allowMissing=false){
    this.environment();
    const response=await this.fetchImpl(`${this.asaasApiUrl}/${path}`,{
      headers:{access_token:required(this.asaasApiKey,'ASAAS_API_KEY'),accept:'application/json','user-agent':'Tarot-Ori/1.0'},
      signal:AbortSignal.timeout(15000)
    });
    if(allowMissing&&response.status===404)return null;
    if(!response.ok)throw Object.assign(Error('Asaas verification unavailable'),{code:'asaas_verification_failed'});
    return response.json();
  }

  async createUnitCheckout(input){return createUnitCheckout(this,input);}
  async getUnitOrder(input){return getUnitOrder(this,input);}
  async listRefunds(input){return listRefunds(this,input);}
  async requestRefund(input){return requestRefund(this,input);}
  async processCommercialEmails(){await notifyRefundSupport(this);await sendCustomerBillingEmails(this);}
  async processRefundQueue(){try{return await processRefundQueue(this);}finally{await this.processCommercialEmails();}}

  async providerPut(path,body){
    this.environment();
    if(Object.hasOwn(body,'value'))validatePaymentAmount(providerValueToCents(body.value));
    const response=await this.fetchImpl(`${this.asaasApiUrl}/${path}`,{method:'PUT',headers:{
      access_token:required(this.asaasApiKey,'ASAAS_API_KEY'),'content-type':'application/json',accept:'application/json','user-agent':'Tarot-Ori/1.0'
    },body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Object.assign(Error('Asaas update unavailable'),{code:'asaas_price_update_failed'});
    return response.json();
  }

  async reconcileSubscriptionPrices(){
    if(this.repricingBusy)return;
    this.repricingBusy=true;
    try{await reconcileSubscriptionReplacements(this);await reconcileSubscriptionPrices(this);}finally{this.repricingBusy=false;}
  }
}

export function verifyAsaasWebhookToken(receivedToken, configuredToken = process.env.ASAAS_WEBHOOK_AUTH_TOKEN) {
  const expected = String(configuredToken || '');
  return Boolean(expected && receivedToken && receivedToken === expected);
}
