import { escapeHTML as esc } from '../../shared/html.js';
import {isSubscriptionUpgrade} from '../../shared/subscription-upgrades.js';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const cycles = {
  MONTHLY: { label: 'MENSAL', period: 'por mês', action: 'Assinar mensal' },
  SEMIANNUALLY: { label: 'SEMESTRAL', period: 'a cada 6 meses', action: 'Assinar semestral' },
  YEARLY: { label: 'ANUAL', period: 'por ano', action: 'Assinar anual' }
};

export function renderBillingOffers(catalog, { busy = false, reselect = false, currentPlan = null } = {}) {
  if (!catalog?.salesOpen || !catalog.plans?.length) {
    return '<section class="settings-panel oriplus-panel"><p class="eyebrow">UMA NOVA ETAPA</p><h2>Seu caminho continua com você.</h2><p>Em breve, você poderá conhecer os planos para continuar sua jornada com o Tarot Ori.</p></section>';
  }
  const offered=catalog.plans.filter(plan=>!reselect||isSubscriptionUpgrade(plan.code,currentPlan));
  if(!offered.length)return '';
  const plans = offered.map(plan => {
    const cycle = cycles[plan.cycle];
    const promoted = Boolean(plan.promotionCode) && plan.amountCents < plan.regularAmountCents;
    const renewal = promoted && plan.cycle !== 'MONTHLY' ? `<small>Primeiro período com desconto. Renovação por ${esc(currency.format(plan.regularAmountCents/100))} ${cycle.period}.</small>` : '';
    const current=plan.code===currentPlan;
    const unavailable=plan.availableForPurchase===false||current;
    return `<article class="billing-plan${plan.cycle === 'MONTHLY' ? ' featured' : ''}"><span class="eyebrow">${cycle.label}</span>${promoted ? `<del>${esc(currency.format(plan.regularAmountCents / 100))}</del>` : ''}<strong>${esc(currency.format(plan.amountCents / 100))}</strong><small>${cycle.period} · recorrente</small>${renewal}<button class="btn primary" data-action="billing-checkout" data-plan="${esc(plan.code)}" ${busy||unavailable ? 'disabled' : ''}>${current?'Seu plano atual':unavailable?'Em breve':busy ? 'Aguarde…' : cycle.action}</button></article>`;
  }).join('');
  const protectedMonthly = offered.some(plan => plan.cycle === 'MONTHLY' && plan.promotionCode === 'launch_2027');
  return `<section class="settings-panel oriplus-panel"><p class="eyebrow">ORI+</p><h2>${reselect?'Escolha sua próxima assinatura.':'Continue olhando com mais cuidado.'}</h2><p>${reselect?'A nova assinatura começa imediatamente após a confirmação do pagamento, com cobrança integral e sem abatimento dos dias restantes. A renovação anterior será cancelada após essa confirmação.':'Escolha o período para continuar sua jornada com o Tarot Ori.'}</p><div class="billing-plans">${plans}</div>${protectedMonthly ? '<p class="local-note">Oferta de janeiro: no mensal, o valor promocional permanece nas renovações de 2027 enquanto a assinatura continuar ativa e elegível.</p>' : ''}<p class="local-note">Os valores semestral e anual correspondem ao total de cada período. A liberação acontece após a confirmação do pagamento.</p></section>`;
}
