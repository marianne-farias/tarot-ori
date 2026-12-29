# Encerramento de 2026 — revisão local

Preparado em 28/12 e aprovado na revisão local da equipe em 29/12.

- Tiragem existente: Jornada do Ori, com sete cartas do Oráculo Ori.
- Posições: Onde estou; O que preciso deixar; O que preciso aprender; O que precisa nascer; O que me fortalece; Próximo passo; O propósito dessa travessia.
- A intenção registrada aparece antes da tiragem, com opção de autorizar seu uso.
- A leitura considera a intenção como desejo, sem prever sua realização.
- Sessão, cartas, interpretação e reflexão usam os fluxos existentes de persistência e histórico.
- A nova RPC de produção reutiliza o encerramento existente e impede duplicação simultânea.
- O banco libera a criação somente em 30 e 31/12/2026, no fuso America/Sao_Paulo, com a campanha ativa.
- O histórico continua acessível após o prazo de criação.

## Revisão local

Servidor existente: http://127.0.0.1:4173

- Dia 30: http://127.0.0.1:4173/trinca/campaign/closing?campaign-preview=closing&campaign-preview-day=2026-12-30
- Dia 31: http://127.0.0.1:4173/trinca/campaign/closing?campaign-preview=closing&campaign-preview-day=2026-12-31

A prévia exige autenticação e usa a campanha interna `jornada-2027-preview` no Supabase configurado. As tiragens de teste são reais e ficam nessa campanha interna. A intenção considerada é a dessa mesma campanha interna; pode ser registrada em `/trinca/campaign/intention?campaign-preview=closing`.

A prévia usa a RPC de tiragem já existente e a campanha interna, permitindo simular as datas sem liberar o encerramento público antes do prazo. A participação interna é registrada antes da criação, e tentativas após falha reutilizam a sessão já criada.

## Liberação aprovada em 29/12

A migration `202612290001_campaign_closing.sql` foi aplicada em produção e registrada no histórico em 29/12. A campanha está ativa e `closing_at` está em `2026-12-30T03:00:00Z` (0h de Brasília). A execução é concedida a `authenticated` e bloqueada para `anon`.

O frontend e o worker são publicados antecipadamente, após autorização da equipe. O calendário libera a entrada às 0h de 30/12 e bloqueia novas sessões a partir de 0h de 01/01. Não é necessário trocar `PUBLIC_SITE_MODE`.

Verificações: nove testes passaram (inscrição antes do sorteio, retomada sem novo sorteio após P0005, fluxo comum preservado, contexto de encerramento, ausência de contexto de campanha em leitura comum e limites das datas). A aplicação em produção também verificou o bloqueio P0004 em 29/12 sem criar uma tiragem. O prompt de leitura é versionado como `reading-interpretation-v11`.
