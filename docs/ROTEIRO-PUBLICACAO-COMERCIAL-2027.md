# Publicação comercial preparada — 31/12/2026

Atualização: seguir [Virada para app](VIRADA-APP-2027.md) para a preparação atual.
Os preços do catálogo foram aprovados e a chave final passou a ser
`PUBLIC_SITE_MODE=app`, referenciada também pelo billing. As etapas abaixo
registram o roteiro anterior; a abertura deve seguir o documento atualizado.

Estado: branch `feat/comercial-asaas-2027`; sem commit, push, deploy ou migrations
comerciais em produção. Sandbox e produção permanecem separados.

## Conferido

- Mensal, semestral, anual, upgrade, cancelamento e reembolso no Sandbox.
- Atendimento de avulsa consumida confirmado pela responsável.
- Cinco modelos de e-mail enviados em teste e recebimento confirmado.
- 107 testes backend, 61 testes interface e build aprovados.
- Webhook oficial cadastrado, desativado, URL correta, v3, sequencial e os 16 eventos.
- A listagem oficial não retorna o token: validação final depende do endpoint
  publicado com o mesmo segredo. Não interpretar campo ausente como token diferente.
- `backend/.env.production.local` ignorado pelo Git, chave oficial e token presentes;
  vendas e envio automático desativados. Não copiar para frontend ou worker de IA.

## Decisões e liberações pendentes

1. Confirmar aprovação comercial final dos preços que o catálogo ainda marca como
   `proposed`: semestral, anual e avulsas. Não basta ligar as flags: o backend
   bloqueia explicitamente produtos propostos em produção.
2. Autorizar integração/publicação e aplicação das migrations após revisão.
3. Autorizar separadamente a compra real controlada (produto, valor e responsável).

## Ordem da publicação

1. Registrar backup atual e conferir histórico remoto de migrations. Dry-run deve
   listar apenas o conjunto comercial revisado abaixo; se aparecer migration antiga
   já executada ou outro arquivo, corrigir o histórico antes de aplicar.
2. Manter no serviço billing `BILLING_SALES_ENABLED=false`,
   `BILLING_UNIT_SALES_ENABLED=false`, `BILLING_REFUND_ALERTS_ENABLED=false` e
   `BILLING_CUSTOMER_EMAILS_ENABLED=false`. Não ativar webhook antecipadamente.
3. Após autorização, aplicar nesta ordem:

```text
202612300002_billing_environment_isolation.sql
202612300003_commercial_benefit_usage.sql
202612300004_commercial_admission.sql
202612300005_commercial_benefit_snapshot.sql
202612300006_subscription_lifecycle.sql
202612300007_unit_purchases.sql
202612310003_subscription_replacements.sql
202612310004_refund_requests.sql
202612310005_customer_billing_emails.sql
202612310006_current_subscription_priority.sql
```

4. Integrar a branch e publicar o código revisado. Não incluir `.env`, arquivos de
   `.tmp-doc-review`, banco Docker, chaves nem os adaptadores de teste no comando
   de inicialização do Railway. Os scripts de desenvolvimento não são serviços.
5. No serviço billing, configurar a chave oficial, `ASAAS_ENVIRONMENT=production`,
   `ASAAS_API_URL=https://api.asaas.com/v3`, token exclusivo, URL pública
   `https://tarotori.com.br`, Resend e remetente verificado. Manter vendas fechadas.
6. Conferir `/health`, catálogo com vendas fechadas, URLs de checkout, isolamento
   financeiro, preservação dos registros da campanha e proteção das concessões
   manuais. Testar autenticação do webhook sem criar pagamento fictício em produção.
7. Ativar webhook depois da validação e confirmar seu token. Configurar os e-mails
   automáticos após conferir filas/ambiente: ativação não deve enviar testes locais.
8. Somente após autorização para uma compra real: abrir a modalidade controlada,
   realizar a cobrança autorizada e validar pagamento, acesso e e-mails.
9. Após aceite, abrir assinaturas e avulsas explicitamente. Calendário não abre
   vendas sozinho. Preservar a LP em `/`, login fixo em `/login` e registros de campanha.

## Em caso de falha

Fechar novas vendas pelas flags. Manter processamento dos pagamentos oficiais e
webhook habilitado após haver contratos reais; nunca trocar de volta para Sandbox.
Pedidos de atendimento ficam no banco e são notificados à Trinca. Não apagar dados
pessoais, períodos pagos válidos ou conteúdo salvo para resolver problemas financeiros.
