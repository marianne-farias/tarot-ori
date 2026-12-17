# Tarot Ori — Plano de desenvolvimento e lançamento da campanha 2027

**Versão:** 1.0  
**Data de referência:** 06/12/2026  
**Produto:** web primeiro; mobile depois

## 1. Princípio central

A campanha **Jornada 2027** é uma experiência temporária sobre o Tarot Ori. Ela não substitui o produto original e não cria um sistema descartável.

O Tarot Ori original permanece como base permanente:

- Carta do dia;
- Tiragens;
- Diário;
- Biblioteca;
- Primeira Escuta;
- Perfil;
- Histórico;
- Jornada do Ori.

A campanha pode ser ativada, encerrada ou alterada sem apagar os dados do usuário.

Tudo que for criado durante a campanha continua acessível depois no produto original:

- cartas e tiragens;
- registros do Diário;
- intenção para 2027;
- respostas da Jornada;
- análise e síntese do ciclo;
- vínculos entre perguntas, fontes e relatórios.

## 2. Estado atual do produto

### Já implementado

- Catálogo editorial com 78 cartas.
- Nomenclatura visual e autoral do Tarot Ori.
- Oito tiragens do MVP.
- Sorteio completo com cartas invertidas em 20% das ocorrências.
- Carta do dia.
- Primeira Escuta.
- Login por código de e-mail via Supabase.
- Perfil e sincronização da Primeira Escuta.
- Diário remoto com criação, edição, exclusão e sincronização.
- Sessões de leitura e revelação protegidas no Supabase.
- Consentimento específico para a Jornada.
- Jornada com OpenAI, prompt versionado e resposta estruturada.
- Worker com fila, quota, idempotência e proteção contra concorrência.
- Resposta da Jornada salva no Diário como `journey_answer`.
- Proteção contra salvar a mesma resposta duas vezes.
- Testes automatizados do frontend e backend.

### Parcial ou ainda local

- Frontend ainda não publicado.
- Worker ainda não publicado no Railway.
- Analytics de produto ainda não implementado.
- Fluxo de campanha ainda não implementado.
- Tiragem específica de encerramento ainda não implementada.
- Intenção para 2027 ainda não implementada como experiência da campanha.
- Relatórios semanal e profundo ainda não implementados na interface e no worker.
- Relatório de 30 dias ainda não implementado; será liberado somente com dados suficientes.
- Pré-venda, checkout e entitlements comerciais ainda não integrados.
- E-mails da campanha ainda não implementados.
- Retenção da primeira semana ainda não implementada.

## 3. Arquitetura reversível da campanha

### 3.1 Modo do produto

O app terá dois modos de experiência:

- `original`: Tarot Ori permanente;
- `jornada-2027`: camada de campanha temporária.

A campanha deve ser controlada por configuração no servidor, e não apenas pelo relógio do navegador.

Configuração prevista:

```text
slug: jornada-2027
status: draft | active | ended
starts_at: 2026-12-20
analysis_at: 2026-12-26 (etapa pública/intenção; não bloqueia a análise individual)
entry_closes_at: 2027-01-01T00:00:00-03:00
ends_at: 2027-01-07
```

### 3.2 Dados permanentes

Os dados da campanha devem usar as tabelas e regras do Tarot Ori, com identificação opcional da campanha:

```text
reading_session.campaign_slug
diary_entry.campaign_slug
journey_question.campaign_slug
journey_report.campaign_slug
```

Não haverá um banco separado para a campanha.

Depois de 07/01:

- o menu especial pode desaparecer;
- os banners da campanha podem ser desligados;
- a página de entrada pode ser arquivada;
- os registros continuam no Diário e no Histórico;
- a análise continua acessível como conteúdo arquivado;
- o app volta à experiência original.

### 3.3 Controle de datas

As regras de liberação devem ser validadas no servidor:

- antes de 20/12: campanha em preparação;
- de 20 a 31/12: entrada na campanha, Carta do Dia e Diário;
- análise individual após três cartas; quem entra de 29 a 31/12 pode começar após tirar a Carta do Dia atual;
- novas análises após 72 horas e somente com ao menos uma nova carta ou reflexão desde a anterior;
- novas inscrições se encerram após 31/12; a partir de 01/01, novas análises seguem a oferta oficial do Ori+;
- de 30 a 31/12: encerramento e pré-venda;
- de 01 a 07/01: retenção;
- depois de 07/01: campanha encerrada e conteúdo arquivado.

### 3.4 Entrada durante a campanha

A pessoa pode entrar em qualquer dia enquanto a campanha estiver ativa e dentro da janela configurada. As datas das etapas continuam sendo as mesmas para todo mundo; a jornada não reinicia nem se estende para cada participante.

- A Carta do Dia só pode ser sorteada para a data atual e uma vez por dia.
- Dias anteriores à entrada não geram tiragens retroativas.
- A análise segue a elegibilidade individual descrita acima, sem criar tiragens retroativas.
- A linha do tempo individual começa com os registros que a pessoa realmente guardou e não cria itens para dias perdidos.
- A campanha encerra para todos na mesma data configurada; os dados salvos continuam no Tarot Ori original.

## 4. Plano por fase

## Fase 1 — Preparação técnica

**Período:** 06 a 10/12  
**Objetivo:** deixar o produto publicável e criar a base reversível da campanha.

### Pode ser feito localmente

1. Criar configuração de campanha e feature flag.
2. Criar modo `original` e modo `jornada-2027`.
3. Criar os campos de identificação da campanha.
4. Criar rota isolada para a campanha.
5. Criar Carta do Momento.
6. Criar elegibilidade individual da análise da Jornada: três cartas; exceção para entradas a partir de 29/12 após a Carta do Dia atual; intervalo de 72 horas e novo registro para análises seguintes.
7. Criar controle de fases e datas simuláveis para testes.
8. Criar eventos de analytics no código.
9. Criar testes de ativação, encerramento e retorno ao modo original.
10. Finalizar ajustes de responsividade, acessibilidade e estados de erro.

### Depende de publicação

1. Criar serviço do worker no Railway.
2. Publicar o frontend.
3. Configurar domínio e HTTPS.
4. Configurar variáveis de produção.
5. Configurar redirects do Supabase.
6. Configurar analytics real.
7. Configurar monitoramento e logs.

### Critério de saída

Uma pessoa consegue criar conta, usar Carta do Dia, criar um registro e acessar o app em produção. A campanha pode ser ativada e desligada sem apagar registros.

## Fase 2 — Apresentação e captação

**Período:** 11 a 14/12  
**Objetivo:** receber pessoas interessadas e medir a origem delas.

### Pode ser feito localmente

1. Criar landing page da campanha.
2. Criar lista de espera.
3. Criar formulário de cadastro.
4. Criar telas de confirmação e boas-vindas.
5. Criar identificação de origem do cadastro.
6. Criar templates de e-mail.

### Depende de publicação

1. Receber cadastros reais.
2. Enviar e-mails pelo Resend.
3. Medir conversão da landing page.
4. Validar uso em celulares e navegadores reais.

### Critério de saída

Landing page, cadastro, confirmação de e-mail e medição de origem funcionando em produção.

## Fase 3 — Beta e validação

**Período:** 15 a 19/12  
**Objetivo:** validar o produto com um grupo pequeno antes da abertura.

### Pode ser feito localmente

1. Criar modo beta.
2. Criar formulário de feedback.
3. Criar checklist de aceite.
4. Criar tratamento para falha de e-mail, OpenAI, Supabase e worker.
5. Testar desktop, tablet e celular.
6. Testar recuperação de sessão e troca de dispositivo.
7. Testar todas as oito tiragens.
8. Testar persistência de dados da campanha.

### Depende de publicação

1. Convidar usuários beta reais.
2. Observar logs e custos reais.
3. Medir o tempo de resposta da Jornada.
4. Corrigir problemas específicos do ambiente publicado.

### Critério de saída

Nenhum erro P0 aberto nos fluxos de cadastro, carta do dia, Diário, tiragem, Jornada e salvamento.

## Fase 4 — Ativação

**Período:** 20 a 25/12  
**Objetivo:** iniciar a coleta de dados da Jornada 2027.

### Pode ser feito localmente

1. Criar entrada oficial da campanha.
2. Liberar Carta do Momento.
3. Liberar Carta do Dia e Diário dentro da campanha.
4. Criar registro de entrada do usuário.
5. Criar contagem de dias.
6. Criar captura de intenção inicial.
7. Criar mensagens internas de retorno diário.
8. Criar estado de progresso da Jornada e da disponibilidade da análise individual.

Nesta fase, a experiência pública deve liberar somente a Jornada, a Carta do Dia e o Diário (com Perfil e acesso à conta). Tiragens gerais, Biblioteca, Histórico geral e Jornada com IA ficam fora da navegação e não podem ser abertas por link direto. A leitura diária vinculada à campanha e seus registros permanecem acessíveis.

### Depende de publicação

1. Receber usuários reais.
2. Enviar lembretes e e-mails.
3. Medir retorno diário.
4. Acompanhar quantidade e qualidade dos registros.
5. Monitorar custo de processamento da OpenAI.

### Critério de saída

Os usuários conseguem entrar, registrar experiências, salvar dados e entender claramente o que falta para liberar ou atualizar sua análise.

## Fase 5 — Sua Jornada 2027

**Período:** 26 a 31/12  
**Objetivo:** entregar a experiência especial de encerramento e intenção.

### Pode ser feito localmente

1. Definir e implementar a tiragem de encerramento.
2. Criar a tela de intenção para 2027.
3. Criar o prompt específico da campanha.
4. Criar a regra de dados mínimos.
5. Criar a análise do ciclo encerrado.
6. Criar síntese com fontes e evidências.
7. Criar relatório de 30 dias condicionado a dados suficientes.
8. Salvar análise, intenção e fontes no histórico permanente.
9. Criar tela de dados insuficientes sem inventar uma análise.
10. Criar opção de revisitar a Jornada depois do fim da campanha.

### Depende de publicação

1. Liberar análise a cada pessoa conforme os critérios de cartas, entrada tardia e cadência.
2. Processar dados reais pelo worker.
3. Monitorar erros e tempo de geração.
4. Ajustar prompts com segurança, sem alterar dados já publicados.

### Critério de saída

O usuário consegue fechar o ciclo, registrar uma intenção, receber uma análise fundamentada e acessar tudo depois no Tarot Ori original.

## Fase 6 — Encerramento e pré-venda

**Período:** 30 e 31/12  
**Objetivo:** converter o interesse criado pela campanha em assinatura.

### Pode ser feito localmente

1. Criar página de pré-venda.
2. Definir planos e preços.
3. Criar telas de checkout.
4. Criar eventos de conversão.
5. Criar mensagens de encerramento.
6. Criar estado de campanha encerrada.
7. Criar acesso ao arquivo da Jornada.

### Depende de publicação

1. Configurar gateway real.
2. Configurar webhooks de pagamento.
3. Configurar chaves reais.
4. Ativar entitlements.
5. Testar uma compra real.
6. Monitorar conversão e falhas de pagamento.

### Critério de saída

Uma compra aprovada libera somente os recursos corretos, sem depender de flags do frontend. O encerramento da campanha não remove nenhum dado salvo.

## Fase 7 — Retenção

**Período:** 01 a 07/01  
**Objetivo:** transformar a experiência pontual em hábito e avaliar a conversão.

### Pode ser feito localmente

1. Criar a primeira semana guiada.
2. Criar mensagens de retorno.
3. Criar oferta oficial.
4. Criar pesquisa para quem não comprou.
5. Criar tela de encerramento.
6. Criar relatório de desempenho da campanha.
7. Criar arquivamento visual da Jornada 2027.

### Depende de publicação

1. Enviar e-mails e lembretes reais.
2. Medir retorno e retenção.
3. Medir conversões e cancelamentos.
4. Aplicar pesquisa aos usuários.
5. Encerrar a campanha em produção.

### Critério de saída

Depois de 07/01, o app volta ao modo Tarot Ori original, enquanto os dados e análises da campanha permanecem acessíveis.

## 5. Eventos de medição

Os eventos mínimos são:

- `campaign_landing_view`;
- `waitlist_signup_completed`;
- `signup_completed`;
- `first_card_revealed`;
- `diary_entry_created`;
- `campaign_journey_started`;
- `intention_saved`;
- `analysis_viewed`;
- `closing_reading_completed`;
- `checkout_started`;
- `purchase_completed`;
- `campaign_archive_viewed`.

Não registrar conteúdo íntimo do Diário nos eventos. As métricas devem usar IDs técnicos, datas, origem e estado do fluxo.

## 6. Decisões de produto pendentes

1. Definir a tiragem exata de encerramento.
2. Definir o formato da intenção para 2027.
3. Definir o que fará parte da pré-venda.
4. Definir gateway e preços.

As regras de análise por IA foram atualizadas no documento [Refatoração da Jornada IA da campanha 2027](./REFATORACAO-JORNADA-IA-CAMPANHA-2027.md).
8. Definir se a análise arquivada poderá ser editada ou apenas revisitada.

Recomendação: a análise arquivada deve ser somente revisitada, enquanto novos registros continuam pertencendo ao Diário normal.

## 7. Próxima fila de desenvolvimento

1. Implementar feature flag e configuração reversível da campanha.
2. Criar modelo de persistência da campanha sem separar os dados do Tarot Ori.
3. Criar rota e tela de entrada da Jornada 2027.
4. Publicar frontend e worker no Railway.
5. Implementar analytics básico.
6. Implementar Carta do Momento e intenção para 2027.
7. Implementar tiragem de encerramento.
8. Implementar análise específica da Jornada 2027.
9. Implementar pré-venda e entitlements.
10. Implementar retenção e arquivamento pós-campanha.

## 8. Fora deste lançamento

- App nativo Android/iOS.
- Campanhas permanentes no produto principal.
- Notificações sociais não especificadas.
- Catálogo editorial não aprovado.
- Análises que inventem conteúdo sem dados suficientes.
