// Only known, customer-facing messages. Never display provider error text.
export function paymentErrorMessage(code){
  if(code==='subscription_upgrade_required')return 'Escolha um plano superior ao seu plano atual. Atualize o Perfil para consultar sua assinatura.';
  if(code==='subscription_already_active')return 'Você já está com este plano ativo. Escolha outro plano para trocar.';
  if(code==='PAYMENT_AMOUNT_BELOW_MINIMUM')return 'O valor mínimo para pagamentos com cartão de crédito é de R$ 5,00.';
  if(code==='PRICE_APPROVAL_REQUIRED')return 'Esta opção ainda não está disponível para compra.';
  if(code==='PAYMENT_METHOD_UNAVAILABLE')return 'Esta forma de pagamento não está disponível.';
  return null;
}
