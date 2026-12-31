# Plano comercial e passagem do Asaas para produção

Atualizado em 31/12/2026. Execução por fases, com validação local antes de publicação.

## Revisão vigente — restrições Asaas e preços propostos (31/12)

### Reembolso — diretriz confirmada: CDC e comércio eletrônico

- Adotar o direito de arrependimento do art. 49 do CDC: sete dias contados da
  assinatura do contrato ou do recebimento do serviço, conforme aplicável, com
  devolução integral dos valores pagos, sem multa. Não reduzir a janela à data de
  criação do checkout; registrar contratação e disponibilização do acesso.
- Aplicar a política às assinaturas e compras avulsas. Avulsa concluída: substituir
  estorno automático por Solicitar atendimento, com protocolo e justificativa
  opcional. A conclusão é apurada no uso consumido do benefício daquele pagamento,
  não pelo histórico geral de cartas. Não negar automaticamente o arrependimento
  pelo uso; preservar prazo e demais direitos para avaliação da equipe.
- Disponibilizar solicitação pelo próprio produto, confirmação imediata do pedido
  e comunicação imediata ao provedor de pagamento, conforme art. 5 do Decreto
  7.962/2013. Distinguir solicitação recebida de estorno efetivamente confirmado;
  não prometer prazo de lançamento na fatura que dependa da administradora.
- Cancelamento de renovação permanece uma ação distinta de pedir reembolso.
  No arrependimento de assinatura, encerrar também futuras cobranças vinculadas.
- Depois de sete dias, não anunciar perda de todos os direitos: falha no serviço,
  cobrança indevida e demais hipóteses legais continuam sujeitas a atendimento.
- Preservar diário, intenções e leituras guardadas; remover apenas benefícios do
  pagamento estornado. Não reativar automaticamente assinatura anterior substituída.
- Implementado localmente: seção Pagamentos e reembolsos no Perfil, para assinatura
  e avulsa, justificativa opcional, confirmação e protocolo durável, acompanhamento
  e atualização limitada após o pedido. Fora da janela automática, recebe para
  atendimento sem prometer devolução aprovada. Conteúdo guardado preservado.
- Migration `202612310004_refund_requests.sql` aplicada somente no Docker isolado.
  A data posterior entre contratação, confirmação e registro da disponibilização
  define a janela; o sétimo dia civil completo é preservado em São Paulo.
- A fila usa reserva exclusiva de dois minutos e retomada a cada minuto, inclusive
  após reinício. Encerra renovação vinculada, registra envio antes do POST de estorno
  integral e consulta o pagamento no Asaas antes de confirmar conclusão e revogar
  benefícios. Timeout ambíguo não dispara outro POST: verifica e encaminha revisão.
- Atendimento manual: `supabase/diagnostics/refund-requests.sql`. Logs internos
  `billing-refund-review` contêm apenas protocolo/código; não são enviados ao usuário.
  Casos em revisão ainda não possuem painel administrativo de resolução; a Trinca
  deve acompanhá-los no banco e no Asaas.
- Alertas de atendimento preparados para contato@trincastudio.com.br: protocolo,
  e-mail do cliente como conteúdo e Reply-To, pagamento, valor, motivo e mensagem.
  Notificação persistida com reserva exclusiva, identificador de envio e tentativas.
- Migration `202612310005_customer_billing_emails.sql`: fila transacional ao cliente
  para pagamento confirmado, renovação cancelada, pedido de reembolso recebido e
  estorno confirmado. Gatilhos somente em transições financeiras verificadas; sem
  disparo retroativo. Reply-To contato@trincastudio.com.br. Falha no e-mail não
  reverte pagamento, cancelamento ou pedido. Flags e Resend no serviço billing
  precisam ser configurados antes da homologação real de entrega/publicação.
- Prévia local dos quatro e-mails e do aviso interno em
  `/__local/billing-email?type=payment_confirmed` (ou renewal_canceled,
  refund_received, refund_confirmed, support). Nenhum e-mail real enviado na prévia.
- Validação: 29 testes JavaScript direcionados aprovados e suíte SQL com rollback
  (conta, ambiente, protocolo único, exclusividade, prazo, entrega tardia e revisão).
  Pagamentos Sandbox consultados por HTTP no Perfil. Reembolso do semestral pedido
  pela responsável: confirmado no ledger Sandbox, renovação encerrada. Novos avisos
  e avulsa consumida: mais 22 testes direcionados e SQL com rollback aprovados.
  A entrega real dos novos e-mails ainda não foi homologada; flags locais desativadas.
  Sem commit, push, deploy ou migration comercial em produção.
- Fontes: https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm (art. 49)
  e https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm (art. 5).

### Nova contratação e troca de plano — decisão confirmada

- Enquanto houver cobertura paga, o Perfil oferece somente upgrades: mensal para
  semestral ou anual; semestral para anual; anual sem novas ofertas. A regra vale
  também quando a renovação foi cancelada. Depois de terminar a cobertura, todos
  os planos ficam disponíveis novamente. Esta decisão substitui a possibilidade
  anterior de recontratar o mesmo plano ainda durante o período pago.
- Nova contratação: início após confirmação do pagamento, valor integral do plano,
  sem desconto proporcional nem soma dos dias restantes à duração do novo plano.
- Na troca, a renovação anterior só é cancelada depois do novo pagamento verificado.
  Falha ou pendência do checkout mantém o plano anterior intacto. O backend também
  recusa plano igual ou inferior com cobertura paga, antes de criar uma cobrança.
- O contrato registra no servidor os IDs anteriores da própria conta/ambiente.
  `pending_subscription_replacements` retorna trabalho apenas para pedidos pagos
  com fatura verificada. Falhas no cancelamento são retomadas pelo webhook e pelo
  ciclo periódico do billing. Operação DELETE/404 e marcação local são idempotentes.
- Os períodos já pagos, concessões e conteúdo guardado são preservados. Não se
  transfere cobertura de outra pessoa nem de outro ambiente financeiro.
- Retorno do checkout identifica o novo pedido: acesso de uma assinatura anterior
  não pode ser confundido com confirmação do pagamento da nova contratação.
- Migration comercial pendente: `202612310003_subscription_replacements.sql`,
  aplicada apenas no Docker isolado para teste, nunca no Supabase de produção.
- Prévia mantém identidades separadas para mensal, semestral e anual. Somente Sandbox.
- Semestral confirmado na conta fictícia do teste mensal: pedido
  `1c1e73b9-ef93-4a93-b7ad-fd7a41dfe13c`, cobertura até 30/06/2027.
  Na última conferência, sua renovação consta cancelada, com cobertura preservada.
  O Perfil consulta novamente o estado ao abrir ou recuperar o foco, sem apagar o
  último estado válido em falhas de rede. A sinalização de cancelamento acompanha
  a assinatura atual, em vez de manter o cancelamento do mensal anterior.
- Trinta e dois testes direcionados passaram: matriz de upgrades, checkout,
  restrições de pagamento, substituição de assinatura, ofertas e confirmação.

Esta revisão substitui as aprovações de preços avulsos, semestral e anual registradas
abaixo: o documento mais recente os mantém **pendentes de aprovação para produção**.
Somente os valores mensal promocional (2027 centavos) e regular (2790) permanecem aprovados.
O catálogo `commercial-2026-12-31-proposal-v2` prepara os valores para Sandbox.
O serviço recusa propostas em produção mesmo com as flags de vendas ligadas.

| Produto | Proposta em centavos |
|---|---:|
| Carta do Dia | 0 |
| Escuta Rápida | 590 |
| Passado, Presente e Caminho | 690 |
| Espelho, Cruz e Quatro Elementos | 790 cada |
| Jornada do Ori | 990 |
| Conversa com o Ori | 1290 |
| Jornada: 3 dias / semanal / mensal | 590 / 790 / 990 |
| Jornada: trimestral / semestral / anual | 1490 / 1990 / 2990 |

- Mínimo técnico: cartão, BRL, **500 centavos**; confirmado pela recusa real do
  Sandbox ao checkout de 290 centavos. Não implica aprovação do pagamento.
- Piso comercial de 590 centavos permanece proposta, separado do mínimo técnico.
- Pix/boleto não estão habilitados. A documentação consultada diferencia parcelas
  por modalidade; isso não confirma mínimo de cobrança avulsa. Seus mínimos ficam
  indefinidos, sem herdar os 500 centavos do cartão e sem sugeri-los como alternativa.
- Avulsa: catálogo do servidor → `begin_unit_purchase` verifica benefícios e
  idempotência → cálculo final em centavos → validação → checkout. Hoje não há
  cupons ativos nem parâmetros HTTP para descontos. A função central permite testar
  descontos futuros resolvidos pelo servidor; 590−100=490 bloqueia o cartão.
- Gratuidade integral aprovada segue permissões com origem promocional, sem cobrança
  zero. O dispatcher central exige concessão explícita; não ativa campanha ou cupom
  novo. A operação de permissões fornecida deve preservar sua idempotência e ambiente.
- Erros financeiros conhecidos são exibidos com texto próprio, sem mensagem bruta
  do provedor. Nenhum aumento automático, carteira ou compra complementar.
- Assinaturas existentes, preços persistidos, benefícios e datas permanecem conforme
  o contrato. Reajustes futuros já previstos validam o mínimo antes de escrever no Asaas.
- Jornada mensal gratuita continua incluída; comprar não substitui o uso gratuito disponível.
- Nenhuma migration comercial nova necessária nesta revisão; nenhum deploy, commit,
  push ou alteração comercial no Supabase de produção.

Validação: 70 testes JavaScript; suíte SQL avulsa com rollback, cobrindo valor
contratado, duplicidade, retomada, releitura, estorno, contestação e isolamento Sandbox.
O mínimo do cartão foi verificado anteriormente no Sandbox; esta revisão de preços
não criou novas cobranças externas. Revalidar os checkouts propostos antes de produção.

Arquivos desta revisão:

- Regras e catálogo: `backend/src/payment-constraints.js`, `billing-catalog.js`, `billing-config.js`.
- Cobranças: `backend/src/unit-purchases.js`, `asaas-billing.js`, `subscription-repricing.js`, `server.mjs`.
- Interface: `ori-app/src/payment-errors.js`, `app.js`, `billing-view.js`.
- Prévia isolada: `backend/dev/local-app.mjs`, `ori-app/lib/benefits-preview.html`.
- Testes: `backend/tests/payment-constraints.test.mjs`, `billing-catalog.test.mjs`,
  `unit-purchases.test.mjs`, `billing-server.test.mjs`, `subscription-repricing.test.mjs`,
  `ori-app/tests/billing.test.mjs`.
- Este plano registra também a conclusão da homologação anterior do webhook.

Branch de trabalho: `feat/comercial-asaas-2027`, criada a partir da `main` e mantendo
os ajustes locais anteriores. A integração na `main` e a publicação ficam para depois
dos testes e da autorização da responsável. Não houve commit nem push nesta etapa.

## Objetivo e sequência

Implementar a estrutura comercial aprovada sem interromper a campanha de dezembro,
preservando os registros e conteúdos já adquiridos. O Asaas utilizado atualmente é
Sandbox, conforme informação da responsável pelo projeto. A configuração efetiva do
Railway ainda precisa ser conferida; esta auditoria não acessou suas credenciais.

A troca para produção acontece depois dos testes da integração comercial, com vendas
explicitamente bloqueadas. A abertura comercial é uma etapa posterior à troca de chave.
Não criar cobranças reais nem migrar assinaturas de teste para contratos oficiais.

## Fase 0 — Auditoria e decisões

Situação: auditoria inicial concluída; preços e matriz de benefícios aprovados em
30/12/2026 durante a execução deste plano. Regras operacionais pendentes abaixo.

Base identificada:

- `backend/src/billing-config.js`: mensal padrão de 2490 centavos, anual de 19990;
  oferta de lançamento desativada e sem catálogo versionado de benefícios.
- `backend/src/asaas-billing.js`: checkout recorrente por cartão, validação de sessão,
  pedido persistido, cancelamento no provedor e recebimento de eventos.
- `backend/src/server.mjs`: vendas liberadas apenas pela comparação da data com
  01/01/2027; falta bloqueio explícito independente do calendário.
- `ori-app/src/app.js`: preços antigos escritos na interface, acesso geral Ori+ e
  controles de vendas baseados em data. Não há ainda a matriz comercial proposta.
- `supabase/migrations/202612110002_asaas_subscription_link.sql`: processamento de
  eventos e vinculação entre pagamentos, pedidos e assinaturas. Requer revisão de
  renovação, cancelamento, reembolso e identificação do contrato correto.
- Há pipeline de geração, histórico, consentimentos e reservas de utilização que devem
  ser reutilizados. As seis modalidades comerciais de leitura por período precisam
  de regras próprias; não basta renomear a leitura existente da campanha.

Riscos a resolver antes de cobrar:

1. A simples chegada de 01/01 pode disponibilizar preços antigos e checkout Sandbox.
2. Pedidos, eventos, assinaturas e liberações de teste não distinguem integralmente o
   ambiente financeiro; evitar que um evento Sandbox conceda acesso oficial.
3. O cancelamento altera o entitlement para `unpaid`, enquanto a interface exige
   `active` ou `trialing`; preservar explicitamente o período já pago.
4. Um mesmo pagamento pode aparecer em eventos diferentes. Idempotência deve proteger
   tanto o evento recebido quanto a concessão/renovação daquele pagamento.
5. Vinculação financeira não deve depender apenas do último pedido do mesmo cliente.
6. Callbacks ainda usam o formato legado `/#/billing/...`; alinhar às rotas públicas
   atuais e validar retorno autenticado sem conceder acesso pelo redirecionamento.

Decisões aprovadas:

- Sem pré-venda. Lançamento comercial previsto para 01/01/2027.
- Mensal regular: 2790 centavos; promoção de janeiro: 2027 centavos.
- Proteção promocional nas renovações de 2027 enquanto elegível e ativo.
- Nova contratação após janeiro, depois de cancelamento, usa preço regular.
- Carta do Dia gratuita, uma por usuário/dia em America/Sao_Paulo.
- Uma leitura mensal da Jornada gratuita; dados insuficientes não consomem o benefício.
- Conteúdo salvo permanece acessível depois do cancelamento; consulta não é nova geração.
- Encerramento de sete cartas em 30 e 31/12 permanece separado das ofertas comerciais.

Aprovações adicionais recebidas durante a execução:

| Plano | Janeiro | Regular | Situação |
|---|---:|---:|---|
| Mensal | R$ 20,27 | R$ 27,90 | Aprovado para lançamento |
| Semestral | R$ 109,90 | R$ 149,90 | Proposta pendente, revisão de 31/12 |
| Anual | R$ 202,70 | R$ 279,00 | Proposta pendente, revisão de 31/12 |

Histórico de preços anteriores, substituído pela revisão acima: Escuta Rápida R$ 2,90; Passado, Presente e Caminho
R$ 4,90; Espelho do Ori, Cruz do Ori e Ciclo dos Quatro Elementos R$ 7,90 cada;
Jornada do Ori R$ 9,90; Conversa com o Ori R$ 12,90. Carta do Dia gratuita.

Histórico de propostas de Jornada, substituído pela revisão acima: 3 dias R$ 3,90; semanal R$ 5,90;
mensal R$ 9,90; trimestral R$ 14,90; semestral R$ 19,90; anual R$ 29,90.
O mensal gratuito disponível tem prioridade sobre a compra avulsa.

Matriz aprovada pela imagem fornecida pela responsável:

| Recurso | Free | Mensal | Semestral | Anual |
|---|---|---|---|---|
| Carta do Dia, Diário, histórico, intenções e reflexões | Incluído | Incluído | Incluído | Incluído |
| Tiragens especiais | Avulso | Incluído | Incluído | Incluído |
| Jornada de 3 dias e semanal | Avulso | Incluído | Incluído | Incluído |
| Jornada mensal | Incluído | Incluído | Incluído | Incluído |
| Jornada trimestral e semestral | Avulso | Avulso | Incluído | Incluído |
| Jornada anual | Avulso | Avulso | Avulso | Incluído |

Orientação de recorrência recebida: seguir a recorrência dentro do mês ou do período
de assinatura. Separar validade contratada de frequência de cada benefício. Uma
assinatura anual não limita a pessoa a uma única leitura mensal durante todo o ano;
benefícios mensais se renovam mensalmente enquanto houver cobertura contratada.
Consultar conteúdo existente não consome utilização. Essa orientação não estabelece,
por si, um número de tiragens especiais por tipo; detalhar esse ponto na fase 2.

Decisões a fechar por fase:

- Quantidade incluída de tiragens especiais por tipo e período de recorrência.
- Frequência e limites das leituras incluídas por período; calendário ou janela móvel.
- Regeneração, novos dados mínimos e tratamento de meses incompletos.
- Promoção: contratação em janeiro com confirmação posterior, reativação antes do fim
  do período pago, recuperação de pagamento e mudança de plano.
- Reembolso e contestação: efeitos no acesso, respeitando o tratamento comercial aprovado.
- Cobrança real controlada final: responsável, plano e autorização específica para pagar.

## Fase 1 — Controle de vendas, ambientes e catálogo

Situação: blocos de controle de vendas, catálogo e interface implementados localmente,
sem publicação. O servidor agora
exige `BILLING_SALES_ENABLED=true` além da data mínima de lançamento. Ausência da
variável mantém o checkout fechado, inclusive depois de 01/01. O endpoint de planos
informa `salesOpen=false` e não oferece planos enquanto as vendas estiverem fechadas.
Cancelamento e webhook não dependem desse bloqueio.

Catálogo único em `backend/src/billing-catalog.js`: três planos, oito tiragens,
seis janelas da Jornada, matriz de inclusão, preços em centavos e versão de oferta.
A interface consulta o estado comercial e o catálogo; não contém preços fixos nem
abre a contratação apenas pelo relógio do navegador. Uma oferta que mudou de preço
precisa ser conferida novamente; o backend rejeita a versão antiga antes de autenticar,
gravar pedido ou chamar o provedor. As compras avulsas continuam desativadas.

Isolamento e inventário preparados em `202612300002_billing_environment_isolation.sql`,
testada somente num PostgreSQL local descartável, sem rede. A migration não foi
aplicada no Supabase. Novos pedidos, contratos e eventos têm ambiente explícito e
identificadores únicos por ambiente. Registros antigos comprovadamente Sandbox são
classificados; registros incertos permanecem `legacy`. Nenhum histórico é apagado e
acessos manuais/permanentes são preservados.

O backend exige `ASAAS_ENVIRONMENT` coerente com a URL exata da API. Cancelamento e
redirecionamento também validam o ambiente. A ingestão de webhook usa uma RPC restrita
ao serviço: persiste eventos, deduplica por ambiente e separa referências conflitantes.
Não usa o último pedido do cliente como fallback. A RPC antiga, sem ambiente, fica
bloqueada pela migration. RLS e as admissões da Jornada rejeitam liberações financeiras
de teste/indeterminadas; a interface usa a mesma condição.

Importante: esta etapa apenas recebe e identifica os eventos. A aplicação dos efeitos
comerciais (pagamento, renovação, cancelamento e benefícios) será implementada na fase 3.
Os eventos ficam pendentes para esse processamento. Não habilitar vendas nem publicar
esta versão intermediária como integração comercial pronta.

Conferência futura de dados reais: usar o inventário restrito ao serviço e
`supabase/diagnostics/billing_environment_inventory.sql` depois da aplicação autorizada.
Não foram consultados nem alterados dados financeiros no Supabase de produção.

Validação atual: 31 testes comerciais passaram. Os testes SQL locais validaram
classificação histórica, preservação dos registros e preços, manutenção do acesso
manual, RLS entre usuários/ambientes, desativação da RPC antiga, referências conflitantes,
duplicidade por ambiente e reaplicação da migration sem perder dados. A execução
ampliada anterior teve 50 de 53 testes
aprovados; três falhas do teste antigo `ori-app/tests/core.test.mjs` foram reproduzidas
também com a versão da `main`, numa cópia isolada. Referem-se ao catálogo antigo de
78 cartas e fixtures antigas de backup, não às mudanças comerciais. Não foram alterados
os testes nem o conteúdo editorial para mascarar essas falhas.

Prévia local: `http://127.0.0.1:4180/`, sem senha, somente leitura. Usa o mesmo catálogo
e componente visual das ofertas; permite alternar janeiro, preços regulares, vendas
fechadas e falha na consulta. Os botões apenas simulam seleção, sem banco, e-mail ou
cobranças. Para reiniciar: `cd ori-app` e `npm.cmd run preview:commercial`.

Implementar localmente:

- Bloqueio explícito de vendas no servidor; data sozinha não abre checkout.
- Estado comercial público coerente na interface, sem exibir ofertas indisponíveis.
- Identificação e validação de Sandbox/produção, combinando chave, URL e webhook.
- Catálogo único de produtos, preços versionados, planos e benefícios, em centavos.
- Mensal com preços aprovados; ofertas não aprovadas ficam desativadas.
- Isolamento dos registros financeiros por ambiente e referências externas estáveis.
- Inventário de liberações de teste. Preservar acessos permanentes concedidos manualmente
  e não apagar histórico nem cancelar contratos automaticamente.

Aceite: nenhum checkout quando bloqueado, nenhum preço antigo na oferta nova, nenhum
acesso oficial concedido por evento de teste, nenhuma chave exposta ao navegador.

## Fase 2 — Permissões, gratuito e utilização

Decisões confirmadas: duas utilizações de **cada** tiragem especial por mês nos três
planos. Carta do Dia continua diária. Jornada renova pelo calendário: semana começa
na segunda-feira, mensal no dia 1, trimestre em janeiro/abril/julho/outubro, semestre
em janeiro/julho e anual em janeiro, sempre America/Sao_Paulo. Blocos de três dias
têm referência em 01/01/2027 (01–03, 04–06 etc.), sem reiniciar ao trocar de mês.

Base implementada localmente em `202612300003_commercial_benefit_usage.sql` e
`202612300004_commercial_admission.sql`. As admissões existentes da campanha foram
preservadas. Após janeiro, a admissão de tiragem especial reserva uso e retoma uma
sessão pendente existente; Jornada admite por produto/janela, exige consentimento
e evidência mínima, e a mensal aceita o benefício Free. Resultados anteriores são
consultáveis sem plano ativo. Créditos avulsos só são considerados depois do gratuito
e dos incluídos. As compras e concessões financeiras continuam pendentes da fase 3/4.

Reserva e conclusão usam o mesmo banco: sucesso consome, falha técnica mantém um
direito de retomar **a mesma sessão**, insuficiência/invalidação antes do sucesso
libera a reserva. Trocar de plano ou renovar não refaz a cota mensal. O cliente não
pode gravar concessões nem reservar benefícios diretamente. Liberações permanentes
manuais existentes são preservadas; eventos financeiros Sandbox não autorizam.

Testes locais: mensal gratuita, repetição, falha/retomada, leitura existente, virada
de mês/fuso, fevereiro curto, falta de dados, prioridade sobre crédito comprado e
bloqueio Sandbox passaram no PostgreSQL descartável sem rede. Três conexões reais
disputaram o último uso de uma tiragem: exatamente uma obteve a reserva. Os 31 testes
comerciais anteriores também passaram. Nenhuma migration aplicada em produção.

Interface conectada ao snapshot autenticado `get_account_commercial_benefits`, numa
única chamada para os 14 produtos. A landing da Jornada oferece os seis períodos,
incluindo mensal Free, saldo, próxima renovação, preparo, retomada de falha e releitura.
O formulário da tiragem consulta o benefício; a admissão transacional no servidor
continua sendo a autoridade. A campanha mantém seu fluxo próprio. O cliente utiliza
cache curto em memória por conta, sem persistir dados pessoais localmente, e ignora
respostas atrasadas de outra conta. Falha na consulta oferece nova tentativa, não cobrança.

Orientação adicional: preço/compra avulsa dentro do card da tiragem para Free e para
assinante que esgotou o incluído. Benefício incluído tem prioridade, crédito já
comprado permite usar sem nova cobrança, e sessão em preparo/falha pode ser retomada.
Até a fase 4 o preço aparece com compra desabilitada, sem abrir checkout de assinatura
como se fosse pagamento avulso. O checkout avulso deverá mostrar um resumo antes do
pagamento e não alterar a assinatura existente.

Prévia visual: `http://127.0.0.1:4180/benefits`, com cenários Free, incluído,
esgotado, comprado, em preparo, falha e concluído. Usa o mesmo renderer da interface;
dados simulados, nenhuma conta, geração ou cobrança. Os 38 testes JS comerciais e
os testes SQL/concorrentes passaram. Endpoints locais da prévia responderam HTTP 200.
Ainda é necessária a validação visual da responsável e a homologação integrada com
as concessões/checkout das fases 3/4; não considerar a monetização pronta para publicar.

- Resolver permissões no servidor, nesta ordem: conteúdo existente, gratuito, promoção,
  assinatura, saldo incluído, compra avulsa disponível e oferta de pagamento.
- Reutilizar o controle da Carta do Dia e implementar o benefício mensal gratuito.
- Consentimentos continuam obrigatórios para os conteúdos pessoais utilizados.
- Reservar utilização de forma transacional ao iniciar; consumir somente no sucesso.
- Falha técnica permite nova tentativa sem nova cobrança ou sorteio indevido.
- Integrar as regras nos pontos de admissão de tiragens e leituras, não apenas nas telas.
- Nunca cobrar para reler resultados ou incluir uma tiragem já salva na Jornada.

Aceite: testes concorrentes de quota, falha e repetição sem consumo duplicado; dados
insuficientes preservam o benefício; isolamento entre usuários.

## Fase 3 — Assinatura mensal e promoção de janeiro

Implementação local em `202612300006_subscription_lifecycle.sql`, sem aplicação no
Supabase: contrato congelado por pedido, fatura única por ambiente/ID, conferência
do pagamento e da assinatura pela API, concessões por período, deduplicação,
cancelamento separado da validade paga e consulta autenticada para o Perfil.
CHECKOUT_PAID e SUBSCRIPTION_CREATED não concedem acesso sozinhos. Eventos sem
referência exata permanecem pendentes; valores/ciclos conflitantes ficam em revisão.
Nenhum vínculo é inferido só pelo cliente, nome, valor ou proximidade de horário.

Decisões confirmadas nesta fase: semestral/anual têm desconto só no primeiro período;
o mensal mantém o preço protegido durante 2027. A confirmação do pagamento define
o preço aplicável: checkout promocional tem prazo reduzido até o fim da oferta.
Se ainda houver confirmação tardia com valor antigo, não cobrar diferença nem
conceder a oferta vencida: separar para resolução/devolução e uma nova autorização.

Estorno integral encerra concessões do pagamento envolvido; contestação suspende
essas concessões até o estado atual consultado no provedor confirmar a resolução.
Estorno definitivo não é desfeito por notificação antiga. Outro período pago e
liberações manuais continuam intactos. Estornos parciais/em processamento ficam
em revisão; o processamento posterior do estorno integral continua permitido.
Nenhum desses fluxos apaga diário, intenção ou resultado salvo.

Reajustes de renovação ficam numa fila persistida. Só ficam prontos quando um período
quitado alcança a data de mudança. Antes de alterar o valor no Asaas, consultar a
próxima data de vencimento; nunca antecipar o reajuste. Atualizar a assinatura sem
alterar todas as pendências indiscriminadamente e conferir individualmente as
faturas futuras pendentes elegíveis. Não alterar faturas confirmadas nem anteriores
à data combinada. Falha conserva a tarefa para nova tentativa. O billing verifica
a fila ao iniciar, após webhook e a cada 30 minutos. Homologar no Sandbox antes de
habilitar vendas; testes atuais usaram respostas controladas e PostgreSQL sem rede.

A aplicação real pode ser conferida em
`http://127.0.0.1:4185/trinca/profile?ori-mode=original`, com conta fictícia
`subscriber@example.test`, sem senha, no banco Docker `ori-subscription-test`.
Esse ambiente usa os arquivos reais de `ori-app/src`, sem reproduzir as telas numa
página demonstrativa. O adaptador em `backend/dev` é servido somente nesse processo
local, vinculado a 127.0.0.1, não lê .env nem acessa Supabase/Asaas/e-mail externos.
O banco contém apenas fixtures financeiras dos testes; o cancelamento local não
chama o Asaas. Não usar e-mails reais aqui. A validação visual ainda cabe à responsável.

Validação desta etapa: 46 testes JavaScript aprovados; SQL de primeiro pagamento,
renovação, cancelamento, pagamento repetido, Sandbox e confirmação tardia aprovado;
SQL de contestação, restauração, estorno definitivo após revisão e notificação
antiga aprovado. A ação de cancelamento foi exercitada por HTTP na aplicação local:
marcou o cancelamento e conservou a data paga. Não houve homologação online com uma
conta Asaas Sandbox nesta etapa. Ela continua obrigatória antes de publicação.

Para repetir com Docker ativo (apenas se o container descartável ainda não existir):
`docker run --detach --rm --name ori-subscription-test --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine`,
`node backend/tests/run-subscription-lifecycle.mjs` e `node backend/dev/local-app.mjs`.
O servidor local já ficou em execução para a responsável testar. A geração de novas
leituras e o checkout não estão habilitados nesse adaptador financeiro local.

Operação futura no Asaas: usar eventos PAYMENT_CONFIRMED, PAYMENT_RECEIVED,
PAYMENT_OVERDUE, PAYMENT_CREDIT_CARD_CAPTURE_REFUSED, PAYMENT_DELETED,
PAYMENT_REFUNDED, PAYMENT_PARTIALLY_REFUNDED, PAYMENT_REFUND_IN_PROGRESS,
PAYMENT_CHARGEBACK_REQUESTED, PAYMENT_CHARGEBACK_DISPUTE,
PAYMENT_AWAITING_CHARGEBACK_REVERSAL e SUBSCRIPTION_CREATED/UPDATED/INACTIVATED/DELETED.
Os CHECKOUT_* podem continuar para rastrear o checkout, sem comprovar pagamento.
Conferir permissões da chave para ler pagamentos/assinaturas e atualizar futuras
cobranças/assinaturas. Nenhuma configuração externa foi modificada nesta etapa.

Referências verificadas: [eventos de cobranças](https://docs.asaas.com/docs/webhook-para-cobrancas),
[eventos de assinaturas](https://docs.asaas.com/docs/eventos-para-assinaturas) e
[atualização de assinatura e pendências](https://docs.asaas.com/reference/atualizar-assinatura-existente).

- Contrato guarda plano, ciclo, preço contratado, ambiente, período pago e identificador
  Asaas. Preço pago não identifica um plano nem concede permissões sozinho.
- Oferta janeiro: [01/01/2027 00:00, 01/02/2027 00:00), America/Sao_Paulo.
- Registrar elegibilidade e proteção até 01/01/2028, separadas da data do cadastro.
- As novas contratações de fevereiro usam o preço regular; contratos elegíveis mantêm
  o preço promocional nas renovações de 2027.
- Preparar atualização de cobranças futuras para 2028, considerando cobranças já geradas
  pelo Asaas. Não cobrar diferença sobre período quitado.
- Separar situação financeira e direito de acesso. Cancelamento da renovação mantém
  acesso até o fim do período pago; depois volta ao Free e mantém o histórico.
- Revisar eventos fora de ordem, repetidos, renovação, recusa, estorno e contestação.
- Atualizar telas de oferta, retorno do pagamento, contrato e cancelamento.

Aceite: ciclo mensal completo no Sandbox, incluindo cancelamento, preservação de acesso,
fim do período, repetição de eventos e fronteiras da promoção com relógio controlado.

## Fase 4 — Avulsos e demais modalidades aprovadas

- Checkout avulso separado de recorrência, com produto e utilização vinculados à conta.
- Confirmar valor, moeda, ambiente, produto e pagamento antes de conceder utilização.
- Implementar catálogo de tiragens e leituras por período conforme preços aprovados.
- Dar prioridade ao benefício gratuito/incluído antes de gastar uma compra avulsa.
- Semestral e anual somente se aprovados; definir o total do ciclo e suas renovações.
- Histórico guarda resultado, fontes autorizadas, versão editorial e origem do acesso.
- Sem rateio automático em mudanças de plano até definição específica.

Aceite: compra, geração, falha, nova tentativa e consulta, sem cobrança duplicada;
mensal gratuito nunca vendido enquanto houver benefício válido.

## Fase 5 — Homologação local e Sandbox

### Compra avulsa: bloco local implementado

- Checkout `DETACHED` de cartão, separado das assinaturas, com preço e produto validados no servidor.
- Pedidos privados em `unit_purchase_orders`; liberação só após consultar o pagamento no Asaas.
- Um uso por pagamento, prioridade ao benefício já incluído e reutilização do checkout pendente.
- Falha de geração mantém a reserva para retomar a mesma leitura; reler não consome uso.
- Estorno integral revoga o benefício daquele pagamento; contestação suspende até resolver.
- Retorno do checkout consulta o pedido da própria conta, sem tratar o redirecionamento como confirmação.
- Não foi adicionada expiração artificial ao saldo avulso não utilizado.
- `BILLING_UNIT_SALES_ENABLED=false` é o padrão; depende também de `BILLING_SALES_ENABLED` e da data de abertura.
- Migration pendente: `202612300007_unit_purchases.sql`, validada somente no Docker isolado.
- A prévia na porta 4185 possui uma tela explícita de **simulação local**, sem cartões, envio de e-mails ou chamadas ao Asaas.
- Testes automatizados cobrem preço adulterado, duplicidade, uso, falha/repetição, estorno, contestação e isolamento entre contas/ambientes.

Ainda falta homologar uma compra avulsa hospedada no Asaas Sandbox real, incluindo retorno no celular e webhook.
Nenhuma chave ou configuração externa foi alterada. Antes dessa homologação, conferir na chave Sandbox
as permissões `CHECKOUT:WRITE` e `PAYMENT:READ`; os eventos `PAYMENT_*` já descritos neste plano
continuam necessários. `CHECKOUT_PAID` sozinho não concede o uso.

Referências: https://docs.asaas.com/reference/criar-novo-checkout,
https://docs.asaas.com/reference/recuperar-uma-unica-cobranca,
https://docs.asaas.com/docs/contestando-um-chargeback.

- Testar com contas fictícias e estado financeiro separado dos participantes reais.
- Validar preços por data, proteção promocional, quotas, acesso pago e gratuito.
- Validar checkout, assinatura, renovação, cancelamento, falha e reembolso no Sandbox.
- Validar webhook autenticado, duplicado, fora de ordem e com valor incorreto.
- Validar no celular: oferta, checkout hospedado, retorno, consulta e cancelamento.
- Confirmar preservação da campanha, encerramento, diário, intenções e acessos manuais.
- Registrar resultados e disponibilizar URLs locais para a responsável testar.

Aceite: fluxos aprovados localmente antes da publicação; pendências comerciais permanecem
desativadas. Cobranças reais continuam bloqueadas.

## Fase 6 — Preparação e troca para Asaas oficial

Revisão final: conta oficial acessível por chave configurada em arquivo protegido.
Webhook oficial `ae368a8b-0c70-468c-be3d-9af6c3f049c4` consultado apenas por GET:
desativado, URL correta, sequencial, v3 e 16 eventos presentes. API não retorna
authToken; sua correspondência fica pendente para validação do endpoint publicado.
107 testes backend, 61 testes interface e build aprovados. Roteiro concreto em
`docs/ROTEIRO-PUBLICACAO-COMERCIAL-2027.md`. Preços propostos continuam bloqueados
em produção; integração/main/migrations aguardam autorização. Nenhuma cobrança real.

Início autorizado após a responsável confirmar o teste de atendimento de avulsa
utilizada. Criado `backend/.env.production.local`, ignorado pelo Git, para guardar
a configuração oficial ainda sem chaves. Não é carregado pelo servidor Sandbox.
Vendas e envios automáticos desativados. Próximo passo da responsável: obter a
chave da conta oficial e preenchê-la nesse arquivo, sem substituir a chave Sandbox.
Não alterar o ambiente do serviço publicado antes de integrar o código comercial
revisado e aplicar suas migrations. Sem cobrança real ou publicação nesta preparação.

O que a responsável faz no painel:

1. Entrar na conta oficial Asaas, não no Sandbox, e verificar se a conta está liberada
   para operar os pagamentos pretendidos.
2. Em Integrações > Chaves de API, criar/selecionar uma chave oficial da integração.
   Guardá-la diretamente nas variáveis protegidas do billing, nunca em mensagens.
3. Na conta oficial, configurar o webhook de produção, versão v3, ativo, envio sequencial,
   e-mail interno da Trinca e token exclusivo do ambiente.
4. URL do webhook atual a manter, se o serviço continuar o mesmo:
   `https://tarot-ori-billing-production.up.railway.app/webhooks/asaas`.
5. Selecionar os eventos definidos pelos handlers implementados nas fases anteriores.
   Entregar a lista exata à responsável antes desta configuração.
6. No serviço billing do Railway, configurar:
   - `ASAAS_API_KEY`: chave oficial, sem copiá-la para frontend/worker de leituras.
   - `ASAAS_ENVIRONMENT`: `production`.
   - `ASAAS_API_URL`: `https://api.asaas.com/v3`.
   - `ASAAS_WEBHOOK_AUTH_TOKEN`: igual ao token do webhook oficial.
   - `PUBLIC_APP_URL`: `https://tarotori.com.br`.
   - `BILLING_SALES_ENABLED=false`: manter vendas desativadas durante a configuração.
7. Manter a integração Sandbox separada para desenvolvimento e novos testes.

Não é necessário criar cada assinatura ou produto manualmente no Asaas: o backend
gera o checkout e a recorrência usando o catálogo comercial aprovado.

As assinaturas, clientes e pagamentos Sandbox não se tornam oficiais pela troca de chave.
Revisar registros antigos e impedir concessões cruzadas sem remover dados pessoais.

Aceite: serviço saudável, ambiente oficial identificado, segredo do webhook conferido,
URLs oficiais e vendas ainda bloqueadas. Uma cobrança real só será criada/paga depois
de autorização específica para a validação controlada.

## Fase 7 — Publicação e abertura comercial

- Depois da aprovação local, publicar código e migrations revisadas, preservando dados.
- Conferir catálogo publicado, ambiente, preços e ofertas habilitadas.
- Validar webhook e, se autorizada, compra real controlada com responsável e valor definidos.
- Abrir vendas explicitamente na data aprovada; conferir gratuito e checkout em produção.
- Monitorar pagamentos, falhas, concessões, latência e custos, sem textos privados nos logs.
- Se houver falha, fechar novas vendas; manter webhook e processamento dos contratos
  oficiais existentes. Nunca voltar o serviço oficial para Sandbox depois de receber
  contratos reais como forma de reversão.

## Andamento

- [x] Ler a especificação e identificar regras aprovadas e pendentes.
- [x] Auditar a base comercial e registrar riscos da passagem para produção.
- [x] Registrar o plano de execução e o roteiro operacional Asaas/Railway.
- [ ] Aprovar propostas vigentes de avulsos, semestral e anual para produção. Matriz de benefícios preservada.
- [ ] Fechar regras operacionais necessárias a cada fase.
- [x] Fase 1, primeiro bloco: bloqueio explícito de vendas no backend e testes locais.
- [x] Fase 1: catálogo comercial versionado e interface consultando preços no servidor.
- [x] Prévia comercial local, isolada e sem cobranças, para teste da responsável.
- [x] Fase 1: separar e inventariar registros financeiros de Sandbox/produção, localmente.
- [ ] Fases 1 a 5: implementar e homologar em partes.
- [ ] Fase 6: configurar conta/chave/webhook oficiais e conferir ambiente.
- [ ] Fase 7: publicar e abrir vendas após validação.

Nenhuma alteração financeira, migration, commit, deploy ou cobrança foi realizada na fase 0.

## Referências

### Teste mensal Sandbox preparado — aguardando pagamento da responsável

Atualização: teste confirmado pelo simulador oficial após identificar que o relógio
de janeiro da prévia havia agendado a primeira cobrança para 01/01. A API retornava
`PENDING`, não pagamento aprovado. O evento real `PAYMENT_CONFIRMED` foi recebido
e processado como `verified_paid_period`; Ori+ mensal ativo até 01/02/2027.
O adaptador local agora mantém a simulação dos preços de janeiro, mas usa a data
real de São Paulo no primeiro vencimento enviado ao Sandbox. Não altera o fluxo oficial.
O retorno do checkout acompanha confirmação por consultas limitadas e mostra espera
no Perfil, sem oferecer nova assinatura enquanto aguarda. Erros de rede não liberam
acesso e respostas de outra conta são descartadas.

Cancelamento mensal homologado: Asaas retornou assinatura `INACTIVE`, excluída
para futuras cobranças; o pagamento de 2027 centavos continua `CONFIRMED`.
No ledger local, `cancel_at_period_end=true`, cobertura ativa até 01/02/2027 e
benefício de tiragem especial ainda permitido, com dois usos disponíveis do tipo
consultado. Reajuste futuro de 2790 centavos consta cancelado. Nenhum acesso
foi removido antes do fim do período pago. Sem produção, commit ou publicação.

- Conta fictícia `free@example.test`, banco Docker isolado já usado na compra avulsa.
- Checkout recorrente mensal: 2027 centavos, ciclo `MONTHLY`, preço regular contratual
  de 2790 centavos e proteção promocional preservada. Relógio de janeiro simulado
  exclusivamente no adaptador local; configurações oficiais inalteradas.
- Pedido local `d607ef3d-94c5-422b-aec0-24dddf5f673d`; repetição do botão local
  reutiliza o checkout pendente. Verificado HTTP 201 para o mesmo pedido.
- Antes do pagamento: nenhuma assinatura nem entitlement concedido à conta fictícia.
- Webhook Sandbox temporário acompanha apenas este pedido e a assinatura vinculada.
  Arquivo ignorado: `.tmp-doc-review/asaas-webhook/subscription-registration.json`.
  Após concluir o teste, remover o webhook e encerrar o túnel/receptor temporários.
- Perfil local consulta o ledger Sandbox sem reconciliação disfarçada de webhook;
  cancelamento local da conta fictícia chama o Asaas Sandbox. A adaptação de exibição
  de acesso Sandbox é servida apenas pelo servidor de desenvolvimento; o arquivo
  compartilhado de produção continua rejeitando concessões Sandbox.
- Adaptador: `backend/dev/sandbox-subscriptions.mjs`. Aguardando pagar, conferir
  benefícios e cancelar pelo Perfil. Dezoito testes de checkout, ambiente, ciclo e
  reajuste passaram. Nenhuma publicação ou migration em produção nesta etapa.

### Homologação do anual Sandbox — 31/12/2026

- Compra anual concluída pela responsável na conta fictícia terminada em 0099
  (a mesma usada no mensal/semestral), 20270 centavos, pagamento verificado e
  concessão por webhook real `PAYMENT_CONFIRMED` às 20:28:57 UTC.
- Ori+ anual ativo, renovação habilitada, cobertura até 31/12/2027. Regra de
  interface anual sem upgrades confirmada pelos testes de ofertas.
- Este cenário não homologa cancelamento automático de renovação anterior ativa:
  mensal/semestral da conta já estavam cancelados. Próximo teste deve usar conta
  separada com assinatura efetivamente renovando antes da compra do upgrade.
- Nenhum commit, push, deploy ou alteração financeira em produção.

### Upgrade mensal para semestral homologado no Sandbox

- Conta fictícia 0100: mensal `637ee300-4c80-460e-a637-f1bc1b2758e7`,
  2027 centavos; semestral `abce3f61-4b68-412b-a54c-c021c3bee44b`, 10990
  centavos. Ambos pagos pela responsável e confirmados por webhook real.
- Novo contrato registra `sub_xculr2rzmn1o4iqq` como renovação a substituir.
  Após o pagamento do semestral, o mensal consta INACTIVE/cancel_at_period_end;
  semestral ACTIVE, renovação ativa, cobertura até 30/06/2027, sem tarefa pendente.
- Corrigida a seleção do plano no Perfil: prioriza cobertura vigente verificada
  e plano de maior nível, em vez da última atualização (cancelamento do anterior).
  Migration `202612310006_current_subscription_priority.sql` somente local.
  Regressões SQL aprovadas: cancelamento antigo mais recente e estorno de plano
  superior preservando identificação da cobertura restante. Nenhuma publicação.

### Homologação de compra avulsa — 31/12/2026

- Checkout hospedado real no Asaas **Sandbox**, Espelho do Ori, R$ 7,90: pago pela responsável e confirmado pela consulta ao provedor.
- Pedido local `fefe76f2-5afe-49df-935b-dc20e1a77271`: `paid`, exatamente um benefício Sandbox, sem acesso oficial.
- Leitura real de cinco cartas gerada em 17 segundos com dados fictícios e catálogo editorial atual. Teste em cópia separada do PostgreSQL local, sem Supabase de produção.
- Na cópia de teste, o resolvedor aceita exclusivamente benefícios Sandbox; o resolvedor original e as migrations mantêm a restrição a pagamentos oficiais.
- Reserva, falha técnica, retomada da mesma sessão, consumo único na conclusão e releitura sem nova cobrança verificados. Saldo final na cópia: zero.
- Treze testes JavaScript de compra/ciclo financeiro e a suíte SQL de compras avulsas passaram.
- **Entrega automática do webhook homologada em teste posterior:** cobrança fictícia
  Sandbox de Jornada do Ori (990 centavos), confirmada pelo simulador oficial do Asaas.
  `PAYMENT_CONFIRMED` chegou pelo túnel e liberou exatamente um uso, sem reconciliação.
  Reprocessar o mesmo evento retornou duplicidade e manteve uma única concessão.
- IDs reais de evento contêm `&`; receptor local passou a tratar o ID como opaco
  e usar SHA-256 no nome do arquivo, sem interpolar o identificador como caminho.
- Evidência ignorada pelo Git: `.tmp-doc-review/asaas-webhook/automatic-validation-result.json`.
  Webhook temporário removido e túnel encerrado depois da validação.
- Artefato local do teste: `.tmp-doc-review/asaas-webhook/reading-result.json` (ignorado pelo Git). Script explícito: `backend/dev/sandbox-reading.mjs`.
- Nenhuma migration comercial aplicada em produção; sem commit, push ou deploy comercial nesta validação.

- Especificação enviada em 30/12/2026: Implementação da estrutura comercial,
  assinaturas e monetização (decisões da reunião de 28/12).
- https://docs.asaas.com/docs/chaves-de-api
- https://docs.asaas.com/docs/criar-novo-webhook-pela-api
- https://docs.asaas.com/docs/faq-do-asaas-checkout
- https://docs.asaas.com/reference/atualizar-assinatura-existente
- https://docs.asaas.com/docs/eventos-para-checkout
- https://docs.asaas.com/docs/eventos-para-assinaturas
- https://docs.asaas.com/docs/webhook-para-cobrancas
