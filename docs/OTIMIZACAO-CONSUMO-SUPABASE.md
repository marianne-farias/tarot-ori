# Redução de consultas e tráfego do Supabase

Implementação em 30/12/2026. Sem alteração do armazenamento permanente das contas.

## Workers

- Um coordenador por processo pede um lote com as vagas livres. A concorrência existente (`WORKER_CONCURRENCY`) continua configurável; com cinco vagas, quatro atendem leituras/perguntas e uma atende relatórios/exclusões, como antes.
- A nova RPC `claim_worker_jobs` chama as funções de reivindicação existentes dentro do banco, mantendo seus bloqueios, leases e tokens de execução. Não antecipa a reivindicação de trabalhos além da capacidade disponível.
- A resposta não transporta snapshots: o processamento já carrega seu contexto por ID.
- Com todas as vagas ocupadas, espera uma conclusão em vez de consultar a fila. Com vagas disponíveis e trabalhos ativos, o intervalo máximo normal é de dois segundos; sem trabalhos, o intervalo parte de cinco segundos e cresce até dez, conforme configuração.
- Falhas de consulta usam espera progressiva, limitada a um minuto. Mensagens repetidas com o mesmo código são limitadas a uma por minuto nos logs do worker.
- `worker:once` mantém seu fluxo anterior.

Exemplo de comparação para um processo com cinco vagas e fila sempre vazia: antes, até dez RPCs a cada cinco segundos (~172.800 chamadas/dia). Depois, uma RPC por consulta do coordenador, com intervalo ocioso limitado a dez segundos (~8.640 chamadas/dia após o primeiro ciclo). Isso não estima a economia total de egress ou logs; o uso real depende de tráfego, erros e quantidade de processos.

## Leituras

- A espera consulta apenas `id` e `interpretation_status`, com as políticas de leitura por proprietário já existentes em `reading_sessions`.
- O conteúdo completo é baixado quando o status chega a `completed`.
- Consultas param ao sair da leitura ou trocar de conta e aguardam a aba voltar a ficar visível.
- Relatórios da campanha também consultam apenas `id,status` enquanto pendentes, buscando o histórico completo quando algum deles termina. A espera pausa enquanto a aba está escondida.

## Catálogo público

- `/api/catalog` entrega somente os campos editoriais públicos usados pela interface. Não inclui conta, diário, intenções nem referências internas extras.
- O serviço web compartilha o carregamento entre requisições simultâneas, verifica a versão em intervalos de um minuto e atualiza o conteúdo ao mudar a versão. Também recarrega o conteúdo a cada cinco minutos para refletir ajustes na mesma versão.
- ETag e cache HTTP de um minuto permitem reutilizar a resposta pública. Nenhum dado pessoal foi colocado em cache compartilhado ou em armazenamento local.
- A interface continua com o catálogo embarcado como fallback, como já fazia quando o catálogo remoto não podia ser carregado.

## Publicação

1. Aplicar somente `202612300001_worker_batch_claims.sql`.
2. Publicar o frontend, o serviço web e todos os workers juntos. O worker novo depende da RPC; a migration é compatível com os workers antigos durante a troca.
3. Manter `WORKER_CONCURRENCY=5` onde esse já é o valor escolhido. Não é necessário aumentar a quantidade de workers.
4. Conferir leituras comuns, encerramento, relatório, Diário e a evolução diária do consumo. Os totais já acumulados no ciclo não são apagados pela otimização.

## Verificação

Migration aplicada em produção em 30/12 e registrada como `202612300001`. Confirmada a permissão exclusiva de execução do lote pela `service_role`. A chamada de verificação dos dois tipos de vaga foi executada em savepoint e revertida, sem processar trabalhos reais.

Os 25 testes direcionados de worker, cache, espera, encerramento e retomada passaram antes da publicação.

Os 12 testes novos cobrem capacidade e concorrência, ausência de consultas extras ao processar trabalho reivindicado, espera ociosa, falhas, cache compartilhado, mudança de versão, exclusão de campos privados e polling leve/visibilidade/conta.

A execução ampliada encontrou duas falhas anteriores a esta mudança: `domain.test.mjs` ainda espera 78 cartas (o catálogo aprovado tem 60), e `journey-prompt.test.mjs` ainda espera `journey-daily-v2` (a versão já publicada é v3). Esses contratos antigos não foram alterados nesta otimização.
