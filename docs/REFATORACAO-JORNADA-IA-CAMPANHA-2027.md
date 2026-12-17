# Refatoração da análise da Jornada 2027

## Referência

Nova regra conforme o documento “Tarot Ori — Como funciona a Sua Jornada (análise por IA)”. Ele substitui a liberação única da análise em 26/12.

## Plano de ação

1. **Elegibilidade no Supabase** — criar uma migration para liberar a primeira análise após três cartas da campanha; para quem entrar entre 29 e 31/12, liberar com o percurso disponível após tirar a Carta do Dia atual. Validar participação, campanha ativa, consentimento e acesso gratuito configurado.
2. **Cadência no servidor** — permitir uma nova análise após 72 horas da solicitação anterior, somente se houver ao menos uma nova carta ou registro de Diário criado depois da análise anterior. Retornar o horário da próxima tentativa e impedir chamadas repetidas no servidor.
3. **Escopo e IA** — a análise da campanha lê somente cartas e registros da campanha permitidos pelo consentimento. Não acrescentar a Primeira Escuta nem dados de outras partes do Ori. Manter a síntese padrão semanal/profunda do Ori+ fora dessa regra.
4. **Histórico e interface** — remover o bloqueio de data fixa, mostrar o progresso para a primeira análise, o motivo de espera para a próxima, e manter as análises anteriores selecionáveis.
5. **Comunicação e operação** — atualizar captura, cronograma e orientação interna; publicar frontend e worker; aplicar a migration de produção; depois validar os cenários de entrada antecipada, tardia, cooldown, novo dado, consentimento e histórico.

## Execução nesta entrega

- [x] Migration local para regras de campanha, janela de 72 horas e análise incremental.
- [x] Worker permite síntese de campanha com o mínimo de fontes permitido pela elegibilidade server-side; relatórios normais mantêm o requisito atual.
- [x] Frontend libera a rota durante a ativação, mostra as regras individualizadas e preserva análises anteriores.
- [x] Início da atualização da comunicação pública e do cronograma operacional.
- [x] Fechar inscrições em 31/12 e aplicar a oferta oficial do Ori+ a novas análises a partir de 01/01; relatórios anteriores continuam acessíveis.
- [ ] Aplicar migration no Supabase de produção.
- [ ] Fazer deploy do frontend e worker.
- [ ] Validar fluxos com dados reais ou ambientes internos depois da publicação.

## Regras técnicas adotadas

- “A cada 3 dias” significa 72 horas desde a solicitação aceita pelo servidor.
- A elegibilidade regular conta posições de cartas em leituras concluídas e salvas com o `campaign_slug` correto.
- A exceção de entrada tardia vale quando a data local de entrada em São Paulo é 29, 30 ou 31/12; exige uma Carta do Dia concluída e salva na data local atual.
- Para uma nova análise, basta um novo registro ou uma nova tiragem criada depois da solicitação anterior; editar um registro antigo não conta como novo.
- O servidor é a autoridade final. A interface apresenta o estado, mas a RPC bloqueia chamadas antecipadas ou sem material novo.
- A migration é aditiva e não apaga registros nem relatórios antigos.

## Pendências operacionais

A migration precisa ser aplicada antes do deploy do frontend que chama `request_journey_report` com `p_report_type = 'campaign'`. Publicar o backend/worker junto para que a nova versão de prompt trate relatórios `campaign`. O histórico anterior permanece na tabela, inclusive análises antigas da campanha.
