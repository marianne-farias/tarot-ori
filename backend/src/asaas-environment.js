const apiUrls = Object.freeze({
  sandbox: 'https://api-sandbox.asaas.com/v3',
  production: 'https://api.asaas.com/v3'
});

export function resolveAsaasEnvironment({ environment, apiUrl } = {}) {
  if (!Object.hasOwn(apiUrls, environment)) {
    throw Object.assign(new Error('Asaas environment must be explicitly configured.'), { code: 'billing_environment_not_configured' });
  }
  if (String(apiUrl || '').replace(/\/+$/, '') !== apiUrls[environment]) {
    throw Object.assign(new Error('Asaas API URL does not match the configured environment.'), { code: 'billing_environment_mismatch' });
  }
  return environment;
}

export function validateAsaasCheckoutUrl(value, environment) {
  let url;
  try { url = new URL(value); } catch { /* Invalid provider response. */ }
  const hosts = environment === 'sandbox' ? ['sandbox.asaas.com'] : environment === 'production' ? ['asaas.com', 'www.asaas.com'] : [];
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.includes(url.hostname)) {
    throw Object.assign(new Error('Checkout URL does not match the payment environment.'), { code: 'invalid_checkout_environment' });
  }
  return url.href;
}
