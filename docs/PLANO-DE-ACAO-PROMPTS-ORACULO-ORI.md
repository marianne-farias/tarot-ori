# Plano de ação: prompts do Oráculo Ori

## Objetivo

Alinhar as interpretações das tiragens e da Jornada com a especificação editorial do Oráculo Ori. O Oráculo fornece os significados autorais das cartas; o Tarot Ori organiza a experiência, as tiragens e o histórico. A IA relaciona esses significados às posições e aos dados que a pessoa autorizou, sem substituir o catálogo, escolher cartas ou prever acontecimentos.

## Princípios que valem em todas as fases

- A pergunta ou intenção da pessoa é opcional. Sem pergunta e sem autorização para usar registros anteriores, a leitura ainda pode relacionar as cartas entre si e às posições da tiragem.
- A IA recebe as cartas sorteadas e suas orientações já definidas pelo sistema. Ela não sorteia nem altera cartas.
- O significado editorial publicado para cada carta e orientação é a fonte de verdade. Não misturar com nomes ou sentidos de outros baralhos.
- “Quando há desequilíbrio” é uma possibilidade contextual da orientação invertida, não previsão, diagnóstico ou julgamento.
- Registros pessoais só entram no contexto de IA quando a pessoa autorizou isso. Não inferir consentimento a partir da existência de registros.
- O formato de resposta consumido pela interface precisa continuar compatível até uma migração coordenada de API e apresentação.
- A Jornada, a experiência de campanha e as tiragens individuais têm propósitos próprios; seus prompts e critérios de acesso não devem ser misturados.

## Fase 0 — Leitura e comparação dos documentos (concluída)

- Ler a especificação de prompts e o pacote técnico.
- Comparar schemas, exemplos, critérios editoriais e versões propostas com o código atual.
- Identificar incompatibilidades antes de substituir qualquer contrato.

**Resultado:** o pacote propõe schemas diferentes dos usados pela interface atual. Seus exemplos são referências, não conteúdo pronto para substituir respostas em produção. A implementação será incremental.

## Fase 1 — Contrato e fundação dos prompts (implementada localmente)

- Aceitar leituras salvas sem pergunta, ainda que o acesso aos registros anteriores não tenha sido autorizado.
- Enfileirar toda leitura salva concluída para interpretação; manter os registros anteriores fora do contexto sem consentimento.
- Passar `position_key` junto do número e do rótulo editorial de cada posição.
- Não tratar orientação ausente como carta em posição direita, nem nos dados resumidos da Jornada.
- Versionar os prompts e persistir a versão usada na sessão.
- Preservar o schema de resposta que o front-end atual apresenta.

**Aceite:** leitura sem pergunta funciona usando somente cartas/posições; leitura com pergunta a usa como foco; registros pessoais só aparecem com autorização; posição e orientação não são inventadas; versão fica registrada.

**Implementado localmente:** prompts de leitura v4, enfileiramento ao salvar qualquer leitura concluída, posição editorial (`position_key`) no contexto, ausência de orientação preservada como desconhecida, versão persistida na sessão e tela aguardando interpretação sem depender de pergunta ou consentimento de diário. A migration correspondente ainda precisa ser aplicada antes de publicar esta etapa.

## Fase 2 — Prompts próprios por tiragem (implementada localmente)

- Criar instruções específicas para Carta do Dia, carta única/escuta, Passado–Presente–Caminho, tiragens temáticas, Cruz/posição customizada e demais tiragens publicadas.
- Usar as funções e a ordem exatas das posições no catálogo da versão daquela leitura.
- Definir comprimento, síntese e pergunta de reflexão por tipo de tiragem conforme a especificação, sem forçar todos os modelos para o mesmo formato editorial.
- Manter o schema de transporte estável nesta fase; adaptar cada prompt ao schema existente sem perder as regras editoriais.
- Confirmar que leituras manuais usam exatamente as cartas e orientações fornecidas.

**Aceite:** cada `spread_id` publicado recebe prompt específico e contexto de posição completo; leituras com muitas cartas não repetem o mesmo texto para cada posição; nenhum prompt pede previsão.

**Implementado localmente:** perfis específicos para `daily`, `quick-listening`, `past-present-path`, `ori-mirror`, `ori-cross`, `ori-journey`, `four-elements` e `conversation-with-ori`, incluindo ordem/IDs de posição, extensão adequada por posição e síntese e linguagem própria para cada formato. O contexto agora inclui o `spread_id` que seleciona o perfil correto.

## Fase 3 — Jornada e campanha (implementada localmente)

- Separar interpretação de uma tiragem da análise da Jornada e do relatório da campanha.
- Aplicar evidência rastreável por fonte, datas, versões de catálogo e consentimentos.
- Limitar observações a padrões sustentados pelos registros disponíveis; com pouco histórico, declarar limites em vez de preencher lacunas.
- Evitar contar respostas anteriores da IA como se fossem registros autorais da pessoa.
- Usar a intenção de 2027 na tiragem de encerramento somente conforme a pessoa autorizar e a regra de produto definida para essa tiragem.

**Implementado localmente:** o relatório falha fechado sem consentimento explícito; as consultas de registros e tiragens são limitadas à conta do relatório; as cartas carregam chave e rótulo editorial de posição, orientação, significado e versão do catálogo; o prompt da campanha exige uma narrativa cronológica contínua, sem leituras isoladas por carta; os temas precisam citar fontes reais e as versões devolvidas são limitadas às versões presentes no contexto. A versão do prompt de relatório foi atualizada.

**Aceite:** cada observação pode ser vinculada aos IDs autorizados; não há conteúdo de outra conta ou material fora do escopo; poucos dados não geram padrões fabricados.

## Fase 4 — Validação editorial e rollout (próxima)

- Revisar exemplos representativos de todas as tiragens com a equipe editorial.
- Verificar nomes das cartas contra o catálogo publicado, inclusive cartas substituídas recentemente.
- Conferir textos em posição direita e “Quando há desequilíbrio”, pergunta opcional, ausência de contexto e consentimentos distintos.
- Fazer revisão local e preparar migrations; só aplicar em produção e publicar após instrução explícita da equipe.

**Aceite:** prompts, exemplos e comportamento da interface correspondem à especificação; nenhuma migration de produção ou publicação acontece implicitamente. Esta fase ainda precisa de revisão editorial e validação funcional local; não foi publicada.

## Fora do escopo desta mudança

- Alterar os significados autorais das cartas ou os mecanismos de sorteio.
- Trocar de imediato o schema da resposta para os schemas novos do pacote.
- Alterar preço, acesso, consentimentos ou regras de produto sem decisão própria.
- Publicar ou aplicar migrations em produção sem solicitação explícita.
