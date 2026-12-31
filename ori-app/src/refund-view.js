import {escapeHTML as esc} from '../../shared/html.js';
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const date=value=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value));
const names={ori_plus_monthly:'Ori+ mensal',ori_plus_semiannual:'Ori+ semestral',ori_plus_annual:'Ori+ anual',
 'spread:quick-listening':'Escuta Rápida','spread:past-present-path':'Passado, Presente e Caminho','spread:ori-mirror':'Espelho do Ori',
 'spread:ori-journey':'Jornada do Ori','spread:conversation-with-ori':'Conversa com o Ori','spread:four-elements':'Quatro Elementos'};
const labels={requested:'Solicitação recebida. Estamos encaminhando ao pagamento.',submitted:'Estorno em processamento. A confirmação aparecerá aqui.',
 completed:'Reembolso confirmado pelo provedor.',review:'Solicitação recebida e encaminhada para atendimento. Seus demais direitos permanecem preservados.'};
export function renderRefundPanel({payments,loading=false,error=false,busy=false,receipt=null}={}){
 const intro='<section class="settings-panel refund-panel"><p class="eyebrow">SUAS COMPRAS</p><h2>Pagamentos e reembolsos.</h2><p>Você pode exercer o direito de arrependimento em até sete dias, conforme o CDC, com devolução integral e sem multa. Usar uma leitura não impede a solicitação.</p><p class="local-note">Cancelar a renovação interrompe futuras cobranças. Pedir reembolso solicita a devolução do pagamento escolhido e, em assinaturas, encerra também sua renovação. Seu Diário, intenções e leituras guardadas permanecem acessíveis.</p>';
 const acknowledgement=receipt?`<div class="refund-receipt" role="status"><strong>Solicitação recebida.</strong><p>Protocolo: ${esc(receipt.id)}</p><p>${esc(labels[receipt.status]||labels.requested)}</p></div>`:'';
 if(error)return intro+acknowledgement+'<p role="alert">Não foi possível consultar seus pagamentos agora.</p><button class="btn outline" data-action="refresh-refunds">Tentar novamente</button></section>';
 if(loading||!payments)return intro+acknowledgement+'<p role="status">Consultando seus pagamentos…</p></section>';
 return intro+acknowledgement+(payments.length?'<ul class="refund-payments">'+payments.map(p=>{
  const request=p.request;
  return `<li><h3>${esc(names[p.productCode]||'Leitura do Ori')}</h3><p>${esc(money.format(p.amountCents/100))} · acesso registrado em ${esc(date(p.availableAt))}</p>`+
   (request?`<p role="status">${esc(labels[request.status]||labels.review)}</p><p class="local-note">Protocolo: ${esc(request.id)} · recebido em ${esc(date(request.requestedAt))}</p>`:
    `<p class="local-note">${p.used?'Esta leitura avulsa já foi realizada. Para tratar de reembolso, fale com a equipe por aqui. Seu pedido será registrado com protocolo e seus direitos permanecem preservados.':p.automatic?'Prazo de arrependimento disponível.':'Fora da janela automática de sete dias. Você ainda pode solicitar atendimento sobre este pagamento.'}</p><label for="refund-reason-${esc(p.paymentId)}">Se quiser, conte o que aconteceu (opcional)</label><textarea id="refund-reason-${esc(p.paymentId)}" maxlength="2000" rows="2" placeholder="Sua solicitação não depende de uma justificativa."></textarea><button class="btn outline" data-action="request-refund" data-payment="${esc(p.paymentId)}" data-automatic="${p.automatic?'true':'false'}" data-used="${p.used?'true':'false'}" ${busy?'disabled':''}>${p.used?'Solicitar atendimento':p.automatic?'Solicitar reembolso integral':'Solicitar atendimento sobre reembolso'}</button>`)+ '</li>';
 }).join('')+'</ul>':'<p>Você ainda não tem pagamentos confirmados para consultar.</p>')+
 '<p class="local-note">Após o estorno confirmado, o lançamento na fatura depende da administradora do cartão.</p><button class="text-link" data-action="refresh-refunds">Atualizar pagamentos e solicitações</button></section>';
}
