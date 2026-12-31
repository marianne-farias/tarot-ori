import test from 'node:test';import assert from 'node:assert/strict';
import {renderRefundPanel} from '../src/refund-view.js';
const payment={paymentId:'pay_test',productCode:'ori_plus_semiannual',amountCents:10990,availableAt:'2026-12-31T12:00Z',automatic:true};
test('refund action is distinct from cancellation and does not demand unused readings',()=>{
 const html=renderRefundPanel({payments:[payment]});assert.match(html,/Solicitar reembolso integral/);
 assert.match(html,/Usar uma leitura não impede/);assert.match(html,/Cancelar a renovação interrompe/);
 assert.match(html,/109,90/);assert.match(html,/Ori\+ semestral/);
});
test('older payments keep a support route; existing requests show protocol instead of duplicate action',()=>{
 assert.match(renderRefundPanel({payments:[{...payment,automatic:false}]}),/Solicitar atendimento sobre reembolso/);
 const html=renderRefundPanel({payments:[{...payment,request:{id:'protocol',status:'submitted',requestedAt:'2026-12-31T12:00Z'}}]});
 assert.match(html,/Protocolo: protocol/);assert.match(html,/em processamento/);assert.doesNotMatch(html,/data-action="request-refund"/);
});
test('receipt remains visible on a list outage and untrusted labels are escaped',()=>{
 const html=renderRefundPanel({error:true,receipt:{id:'<script>',status:'requested'}});
 assert.match(html,/Solicitação recebida/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
});
test('used one-off purchase offers contact without incorrectly claiming the legal window expired',()=>{
 const html=renderRefundPanel({payments:[{...payment,productCode:'spread:ori-mirror',automatic:false,used:true}]});
 assert.match(html,/>Solicitar atendimento</);assert.match(html,/já foi realizada/);
 assert.doesNotMatch(html,/Solicitar reembolso integral|Fora da janela/);
 assert.match(html,/direitos permanecem preservados/);
});
