# Lembrete de encerramento — 31/12/2026

Painel protegido pela senha da Trinca: `/internal/campaign-closing-reminder`.
Não há agendamento ou envio automático. O botão envia o próximo lote de até dez.

## Público

- Conta em `auth.users` com e-mail confirmado e `last_sign_in_at` preenchido.
- Conta ativa, não excluída ou banida, com registro em `app_users`.
- Sem sessão concluída (`reading_sessions.status = 'completed'`) da tiragem
  `ori-journey` com `campaign_slug = 'jornada-2027'`.
- Quem começou e não terminou entra. Quem fez essa tiragem no Ori normal ou em
  uma prévia interna não é excluído por isso. A lista de espera não é consultada.

O filtro é conferido na preparação, na reserva e imediatamente antes do envio.
A conclusão da tiragem usa o estado da sessão; não depende de a pessoa ter salvo
uma reflexão ou aguardado uma etapa adicional de interpretação.

## Arquivos e publicação

- Migration independente: `supabase/migrations/202612310001_campaign_closing_reminder.sql`.
- Mensagem e remetente: `ori-app/lib/campaign-closing-reminder.mjs`, usando as
  variáveis existentes `RESEND_API_KEY`, `RESEND_FROM_EMAIL` e `PUBLIC_APP_URL`.
- Painel: `ori-app/campaign-closing-reminder.html`; rotas em `ori-app/server.mjs`.
- Prévia local sem envio: `http://127.0.0.1:4185/__local/closing-email`.
- CTA: `https://tarotori.com.br/campaign/closing`.

Ainda é necessário aplicar apenas esta migration e publicar os arquivos deste
e-mail antes de usar o painel em produção. As mudanças comerciais em andamento
não são uma dependência e não devem ser incluídas por acidente.

## Operação

1. Abrir o painel interno e atualizar a prévia/contagem.
2. Enviar um teste para um endereço interno e conferir texto e destino do botão.
3. Em 31/12, com a campanha pública e ativa, clicar em enviar o próximo lote.
4. Atualizar/repetir até zerar os pendentes elegíveis.
5. Se houver resultado incerto, conferir o envio no Resend antes de continuar.
   Resultados incertos não são repetidos automaticamente.

Cada conta só recebe uma entrega deste lembrete, com chave de idempotência
própria no Resend. A prévia não envia e-mails. O teste não altera a fila do disparo.
Contas que não confirmaram o e-mail precisam de outra mensagem.

## Validação local

`node --test ori-app/tests/campaign-closing-reminder.test.mjs`

`node backend/tests/run-closing-reminder.mjs`

O segundo comando usa exclusivamente o Docker isolado `ori-subscription-test`
e desfaz a transação ao final. Não acessa o Supabase nem envia e-mails.
