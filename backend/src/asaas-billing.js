import { randomUUID } from 'node:crypto';
import { getBillingPlan } from './billing-config.js';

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
    asaasApiUrl = process.env.ASAAS_API_URL || 'https://api.asaas.com/v3',
    publicAppUrl = process.env.PUBLIC_APP_URL || 'http://127.0.0.1:4173'
  } = {}) {
    this.fetchImpl = fetchImpl;
    this.supabaseUrl = String(supabaseUrl || '').replace(/\/$/, '');
    this.serviceRoleKey = serviceRoleKey;
    this.asaasApiKey = asaasApiKey;
    this.asaasApiUrl = String(asaasApiUrl).replace(/\/$/, '');
    this.publicAppUrl = String(publicAppUrl).replace(/\/$/, '');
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

  async createCheckout({ accessToken, planCode }) {
    const user = await this.authenticate(accessToken);
    const plan = getBillingPlan(planCode);
    const orderId = randomUUID();
    const externalReference = `order:${orderId}`;

    await this.supabaseRequest('billing_orders', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: orderId,
        user_id: safeId(user.id),
        provider: 'asaas',
        plan_code: plan.code,
        amount_cents: plan.amountCents,
        currency: 'BRL',
        status: 'pending',
        external_reference: externalReference
      })
    });

    const checkoutPayload = {
      billingTypes: ['CREDIT_CARD'],
      chargeTypes: ['RECURRENT'],
      minutesToExpire: 60,
      externalReference,
      callback: {
        successUrl: `${this.publicAppUrl}/#/billing/success`,
        cancelUrl: `${this.publicAppUrl}/#/billing/canceled`,
        expiredUrl: `${this.publicAppUrl}/#/billing/expired`
      },
      items: [{
        name: plan.name,
        description: plan.description,
        quantity: 1,
        value: plan.amountCents / 100
      }],
      subscription: {
        cycle: plan.cycle,
        nextDueDate: new Date().toISOString().slice(0, 10)
      }
    };

    let checkout;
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
    } catch (error) {
      await this.supabaseRequest(`billing_orders?id=eq.${orderId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'failed', updated_at: new Date().toISOString() })
      }).catch(() => {});
      throw error;
    }

    const checkoutHost = this.asaasApiUrl.includes('api-sandbox')
      ? 'https://sandbox.asaas.com'
      : 'https://asaas.com';
    const checkoutUrl = checkout.link || checkoutHost + '/checkoutSession/show?id=' + encodeURIComponent(checkout.id);
    await this.supabaseRequest(`billing_orders?id=eq.${orderId}`, {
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
    const user = await this.authenticate(accessToken);
    const userId = safeId(user.id);
    const subscriptions = await this.supabaseRequest(
      `subscriptions?select=provider_subscription_id,status,current_period_end&user_id=eq.${userId}&provider=eq.asaas&order=updated_at.desc&limit=1`
    );
    const subscription = subscriptions?.[0];
    if (!subscription?.provider_subscription_id?.startsWith('sub_')) {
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
    if (!response.ok) {
      const error = new Error(payload?.errors?.[0]?.description || 'Asaas subscription could not be canceled.');
      error.code = 'asaas_subscription_cancel_failed';
      throw error;
    }

    return {
      status: 'cancel_requested',
      providerSubscriptionId: subscription.provider_subscription_id
    };
  }

  async processWebhook(body) {
    const eventId = String(body?.id || '').trim();
    const eventType = String(body?.event || '').trim();
    if (!eventId || !eventType) {
      const error = new Error('Invalid Asaas webhook payload.');
      error.code = 'invalid_asaas_webhook';
      throw error;
    }
    return this.supabaseRpc('process_asaas_event', {
      p_event_id: eventId,
      p_event_type: eventType,
      p_payload: body
    });
  }
}

export function verifyAsaasWebhookToken(receivedToken, configuredToken = process.env.ASAAS_WEBHOOK_AUTH_TOKEN) {
  const expected = String(configuredToken || '');
  return Boolean(expected && receivedToken && receivedToken === expected);
}
