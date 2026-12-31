# Virada para o Tarot Ori completo

Preparação local na branch `feat/comercial-asaas-2027`. Este documento substitui
a etapa de abertura por flags independentes do roteiro anterior. Nada nesta
preparação aplica migrations, publica código ou altera o Railway automaticamente.

## Execução acompanhada em 31/12/2026

- Projeto conferido: `ivxegmitcgankvinpmnq` (Tarot Ori, produção).
- Backups concluídos em `C:\Users\faria\Documents\Tarot-Ori-Backups`:
  `tarot-ori-schema-pre-app-20261231.sql` (193.837 bytes) e
  `tarot-ori-data-pre-app-20261231.sql` (2.924.877 bytes).
- Simulação conferiu exatamente as dez migrations comerciais. Aplicação com
  `db push --remote --include-all --yes` concluída com sucesso para os dez arquivos.
- Código comercial enviado à `main` no commit `2cf701e`; site atualizado em modo
  campanha. O primeiro deploy do billing falhou porque o contexto `/backend`
  excluiu `shared/subscription-upgrades.js`. Nenhuma mudança para modo app realizada.
- Correção preparada: serviço billing usa a raiz `/`, com configuração exclusiva
  `/backend/railway-billing.toml` e comando `npm run billing`.
- Manter as flags de vendas em `false` até conferir o novo deploy do billing.

## Comportamento da chave final

- `PUBLIC_SITE_MODE=campaign`: login segue para a campanha, com Jornada 2027,
  Tiragens e Diário. Mesmo depois da meia-noite, o modo campanha não abre vendas.
- `PUBLIC_SITE_MODE=app`: login de uma conta que já passou pela apresentação segue
  para `/home`; contas novas passam pela Primeira Escuta. Os menus do produto
  completo ficam disponíveis sem depender de encerrar a campanha no banco.
- `/` continua sendo a LP e `/login` continua sendo a entrada. `/trinca/home`
  permite testar o produto completo; a prévia explícita da campanha permanece interna.
- Cartas, reflexões, intenções e leituras existentes permanecem vinculadas à conta.
  Não excluir participantes, campanhas ou históricos para efetuar a virada.
- Vendas oficiais também exigem a data de lançamento: 01/01/2027, 00h em São Paulo.
  `BILLING_SALES_ENABLED=false` continua sendo a chave de emergência para fechar
  apenas novas compras, preservando acesso pago, cancelamentos e reembolsos.

## 1. Preparar o Supabase antes da virada

Fazer backup atualizado e conferir o histórico remoto antes de aplicar. As dez
migrations comerciais abaixo compõem a preparação (aplicadas em 31/12, conforme o registro acima):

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

Na raiz do repositório, conferir o projeto vinculado e executar:

```powershell
npx.cmd supabase migration list --remote
npx.cmd supabase db push --remote --dry-run --include-all
```

O dry-run deve listar somente o conjunto revisado acima. Se aparecerem arquivos
antigos já executados, resolver o histórico antes; não recriar tabelas ou marcar
migrations indiscriminadamente. Após a autorização para aplicação:

Conferência remota anterior à aplicação em 31/12: as dez migrations acima estavam pendentes, e as dos
e-mails `202612310001` e `202612310002` já estão aplicadas. Por isso `--include-all`
é necessário para incluir as seis comerciais de 30/12; não são tabelas antigas
a recriar. A simulação com esse parâmetro confirmou exatamente os dez arquivos.

```powershell
npx.cmd supabase db push --remote --include-all
```

Não há variável do Supabase para mudar no minuto da virada. Conferir também que
os workers publicados apontam para o mesmo projeto e executam a versão revisada.

## 2. Publicar a versão revisada mantendo a campanha

Depois do aceite local, integrar a branch, publicar web, billing e workers e
manter `PUBLIC_SITE_MODE=campaign`. As migrations e essa versão do código são
pré-requisitos; apenas mudar a variável no código antigo não publica estas funções.

## 3. Configurar o serviço billing no Railway

Em **Settings**, configurar somente o serviço billing:

| Campo | Valor |
| --- | --- |
| Root Directory (Source) | `/` |
| Config File Path | `/backend/railway-billing.toml` |
| Start Command | `npm run billing` (definido no arquivo acima) |
| Healthcheck Path | `/health` |

O contexto deve conter `backend/` e `shared/`. Não usar `/backend` como raiz do
billing: isso remove os módulos compartilhados e impede o servidor de iniciar.
O arquivo `backend/railway.toml` continua destinado ao worker; não selecioná-lo
para billing. A configuração do site e dos workers não muda nesta correção.

As credenciais oficiais estão no arquivo local ignorado `backend/.env.production.local`.
Copiar os valores diretamente para **Variables do serviço billing**. Não colocar
chaves privadas no frontend nem em arquivos versionados.

```dotenv
ASAAS_ENVIRONMENT=production
ASAAS_API_URL=https://api.asaas.com/v3
ASAAS_API_KEY=<chave oficial do Asaas>
ASAAS_WEBHOOK_AUTH_TOKEN=<mesmo token do webhook oficial>
PUBLIC_APP_URL=https://tarotori.com.br
RESEND_API_KEY=<chave com acesso ao domínio verificado>
RESEND_FROM_EMAIL=Tarot Ori <noreply@email.tarotori.com.br>
```

Preservar `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` corretas do projeto.
Não confundir o token do webhook com a chave de API. Não levar credenciais de
Sandbox para produção. O worker de leituras não precisa da chave do Asaas.

Na variável `PUBLIC_SITE_MODE` do **billing**, usar uma referência à variável do
serviço principal. Se ele se chama `tarot-ori`, o valor é:

```text
${{tarot-ori.PUBLIC_SITE_MODE}}
```

Usar o seletor de referências do Railway para confirmar o nome exato do serviço.
Não copiar literalmente `campaign` para o billing: isso exigiria uma segunda
mudança manual. Referência: https://docs.railway.com/variables

Após conferir banco, versão publicada, remetente, filas e webhook, deixar:

```dotenv
BILLING_SALES_ENABLED=true
BILLING_UNIT_SALES_ENABLED=true
BILLING_REFUND_ALERTS_ENABLED=true
BILLING_CUSTOMER_EMAILS_ENABLED=true
```

As duas flags de vendas podem ficar preparadas em `true` enquanto a referência
resolve para `campaign`: o servidor bloqueia assinaturas e avulsas nesse modo.
Ativar os envios somente após revisar as filas de produção; não importar filas
de teste. O webhook oficial deve estar ativo com o mesmo token antes da abertura.
Cancelamentos, reembolsos e recebimento de eventos não dependem de vendas abertas.

No serviço principal, conferir `BILLING_API_URL` apontando para o billing oficial.
Os preços aprovados estão no catálogo `commercial-2027-launch-v1`, incluindo
mensal, semestral, anual e avulsas; não existe mais bloqueio de proposta pendente
nesses produtos. Novos produtos sem aprovação continuam protegidos.

## 4. Conferir antes de abrir

- Web e billing saudáveis e com o código revisado publicado.
- `/login` e campanha atuais funcionando; menus completos somente na área interna.
- Catálogo do billing informa `salesOpen=false`, e ambos os checkouts recusam novas
  compras no modo campanha, mesmo com flags preparadas.
- Webhook oficial e token conferidos, e-mails configurados, isolamento de Sandbox
  e concessões manuais preservados.
- Backup e histórico de migrations conferidos; registros da campanha acessíveis.

Compra real controlada exige autorização própria: os testes locais não cobram
dinheiro e não comprovam sozinhos o processamento de um cartão em produção.

## 5. No momento da virada

1. No serviço principal, alterar **somente** `PUBLIC_SITE_MODE` para `app`.
2. Revisar e aplicar as mudanças pendentes do Railway, incluindo o serviço billing
   afetado pela referência. A variável entra em vigor no novo deployment; não basta
   editar sem implantar. Os serviços podem terminar os deployments em momentos distintos.
3. Quando ambos estiverem saudáveis, conferir login → `/home`, menus completos,
   planos, avulsas e permanência dos registros existentes.

Não desativar o webhook nem voltar credenciais para Sandbox após haver cobranças
oficiais. Para pausar novas vendas, usar a flag de emergência no billing.
