# Lembrete de confirmação de cadastro

Painel interno: `https://tarotori.com.br/internal/confirmation-reminder`

Usa a senha da área interna da Trinca e as credenciais de Supabase e Resend já configuradas no serviço web do Railway.

## Destinatários

Contas existentes em `auth.users`, criadas até 29/12/2026 no fuso de São Paulo, com e-mail e sem confirmação. Contas excluídas ou banidas ficam de fora. Não exige registro em `app_users`, porque uma conta ainda não confirmada pode não ter esse registro. Contatos que apenas se inscreveram na lista de espera não entram.

Consulta de referência em 29/12: 419 contas, das quais 138 ainda sem confirmação. O painel atualiza os números a cada consulta e revalida cada conta antes do envio.

## Conteúdo

Assunto: **Falta só um passo para entrar no Tarot Ori**

Pré-cabeçalho: **Confirme seu e-mail e comece sua jornada.**

O corpo segue o texto fornecido pela equipe, incluindo o P.S. sobre 01/01. A saudação usa o nome do perfil ou dos metadados quando disponível, ou “Oi,” quando não há nome.

O botão **Confirmar meu e-mail** leva a `/login` no domínio configurado em `PUBLIC_APP_URL`. O e-mail explica que a pessoa deve informar o mesmo endereço para receber uma confirmação nova. Não usa um token antigo e não autentica automaticamente pelo lembrete.

## Preparação e operação

1. Aplicar somente `supabase/migrations/202612290002_confirmation_reminder.sql` no Supabase.
2. Publicar o commit específico do lembrete no serviço web.
3. Abrir o painel interno e conferir a prévia e os destinatários elegíveis.
4. Enviar um teste para a equipe e conferir o botão.
5. Enviar os lotes de até 10 até esgotar os pendentes.

A migration cria uma tabela com RLS e funções restritas à `service_role`. Há chave única por campanha/conta, reivindicação transacional, idempotência no Resend e registro do resultado. Contas confirmadas durante a operação são ignoradas. Falhas e resultados incertos interrompem o lote; envios incertos exigem revisão antes de continuar. Nenhum envio ocorre apenas ao abrir o painel.

As alterações locais de encerramento de 30 e 31/12 não fazem parte deste commit. A migration do lembrete não aplica nem depende da migration de encerramento.
