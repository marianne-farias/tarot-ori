import {escapeHTML as esc} from '../../shared/html.js';

export const journeyBenefitOptions = Object.freeze([
  ['three_days','journey:three-days','Jornada de 3 dias'],['weekly','journey:weekly','Jornada semanal'],
  ['monthly','journey:monthly','Jornada mensal'],['quarterly','journey:quarterly','Jornada trimestral'],
  ['semiannual','journey:semiannual','Jornada semestral'],['annual','journey:annual','Jornada anual']
].map(([type,code,name])=>Object.freeze({type,code,name})));
const sourceLabels={free:'Incluído gratuitamente',subscription:'Incluído no seu plano',promotion:'Acesso concedido',one_time_purchase:'Compra avulsa disponível',existing_content:'Leitura já guardada'};
const date=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(value));

export function benefitStatus(access,{loading=false,error=false}={}) {
  if(loading)return '<p class="benefit-status" role="status">Consultando seus usos disponíveis…</p>';
  if(error||!access)return '<p class="benefit-status" role="alert">Não foi possível consultar seus benefícios. Tente novamente.</p>';
  if(access.reason==='commercial_not_started')return '<p class="benefit-status">Disponível a partir de 1º de janeiro.</p>';
  const renewal=access.nextAvailableAt||access.windowEnd;
  const renewalText=renewal&&Number.isFinite(Date.parse(renewal))?` Novo período em ${date(renewal)}.`:'';
  const remaining=Number.isInteger(access.remaining)?` · ${access.remaining} ${access.remaining===1?'uso disponível':'usos disponíveis'}`:'';
  return `<p class="benefit-status">${esc(access.allowed?(sourceLabels[access.source]||'Disponível')+remaining:'Nenhum uso incluído disponível para este período.')}${esc(renewalText)}</p>`;
}

export function benefitActions(access,{salesOpen=false,product=null}={}) {
  if(!access||access.allowed||!access.requiresPayment)return '';
  const price=Number.isInteger(product?.amountCents)&&product.amountCents>0?new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(product.amountCents/100):null;
  const enabled=salesOpen&&product?.availableForPurchase===true;
  return `<div class="benefit-actions">${price?`<button class="btn outline benefit-price" type="button" ${enabled?`data-action="unit-checkout" data-product="${esc(product.code)}"`:'disabled title="Compra avulsa em breve"'}>Avulsa · ${esc(price)}</button>`:''}${salesOpen?'<a class="text-link" href="#profile">Conhecer os planos</a>':'<p>As contratações ainda não estão disponíveis.</p>'}<p class="field-help">Suas leituras guardadas continuam acessíveis.</p></div>`;
}

export function renderJourneyBenefits(items,{loading=false,error=false,salesOpen=false,products=[]}={}) {
  if(loading||error)return `<section class="journey-empty">${benefitStatus(null,{loading,error})}${error?'<button class="btn outline" data-action="refresh-benefits">Tentar novamente</button>':''}</section>`;
  return `<div class="commercial-journey-grid">${journeyBenefitOptions.map(option=>{
    const item=items?.find(i=>i.productCode===option.code),report=item?.subject,access=item?.access;
    const label=report?.status==='completed'?'Reler minha leitura':report?.status==='failed'?'Retomar minha leitura':report?'Acompanhar minha leitura':'Preparar minha leitura';
    return `<section class="settings-panel benefit-card"><h2>${option.name}</h2>${option.type==='monthly'?'<p>Uma leitura gratuita por mês, com os registros disponíveis neste mês. Não é preciso registrar todos os dias.</p>':''}${benefitStatus(access)}${report||access?.allowed?`<a class="btn outline" href="#journey-report?period=${option.type}">${label}</a>`:benefitActions(access,{salesOpen,product:products.find(p=>p.code===option.code)})}</section>`;
  }).join('')}</div><p class="quiet-note">Os períodos seguem o calendário de São Paulo. A leitura exige sua autorização e pelo menos três registros em dois dias diferentes. Reler não consome outro uso.</p>`;
}
