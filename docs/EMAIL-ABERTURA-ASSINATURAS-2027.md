# E-mail automático de abertura das assinaturas

Definido pela responsável: **01/01/2027, 12h30, America/Sao_Paulo** (15h30 UTC).
Remarcado em 01/01 após a virada do app mudar para 12h. A migration
`202701010001_reschedule_launch_announcement.sql` atualiza o bloqueio no banco
sem apagar a fila ou recriar destinatários. Antes da alteração, a conferência
mostrou zero envios e nenhuma fila preparada.
Destinatários: lista de espera com consentimento registrado + contas cadastradas,
inclusive não confirmadas. Um único endereço normalizado recebe um único envio.
Contas excluídas/inativas ou bloqueadas são excluídas da seleção quando identificáveis.

## Funcionamento

O serviço billing verifica uma vez por minuto, e também após iniciar:

1. `LAUNCH_ANNOUNCEMENT_ENABLED=true`.
2. Ambiente Asaas `production`, `PUBLIC_SITE_MODE=app` e vendas abertas.
3. Site publicado em `/login` com modo `app` (não apenas variável do billing).
4. Horário entre 01/01 às 12h30 e 02/01 às 00h, em Brasília.

Somente depois dessas verificações, o banco congela a base e cria a fila. Se a
virada for mais tarde que 12h30, aguarda até a abertura, dentro do dia 01/01.
Se o app já estiver aberto antes de 12h30, aguarda o horário. Não há disparo à meia-noite.

Os envios são graduais, em lotes de até dez por minuto, com intervalo entre
mensagens. 12h30 é o início, não a promessa de entrega simultânea a todos.
Reiniciar o billing não recria a base nem reenvia mensagens aceitas pelo Resend.
O status `sent` significa aceitação pelo provedor; entrega na caixa depende do provedor.

Erro, timeout ou queda durante um envio interrompem a fila para revisão. Não
há repetição automática de resultado incerto; a chave de idempotência é estável.
As filas financeiras e o worker de leituras são independentes desse disparo.

## Ativação

1. Revisar a prévia e aplicar `202612310007_launch_announcement.sql`.
2. Publicar web e billing com este código. A flag é desativada por padrão.
3. Conferir remetente e chave Resend no **billing**, além de disponibilidade de envio
   no provedor para o tamanho da base.
4. No billing, definir `LAUNCH_ANNOUNCEMENT_ENABLED=true` e aplicar o deploy.
5. Manter a campanha até o momento da virada. A flag pode ficar preparada antes:
   modo campanha ou vendas fechadas impedem criar a fila e enviar.
6. Quando a responsável alterar `PUBLIC_SITE_MODE=app` e aplicar os deploys, o
   disparo aguardará 12h30. Não é necessário manter um computador ou painel aberto.

Prévia protegida, após publicação: `https://tarotori.com.br/internal/launch-announcement`.
O botão aponta para `/login?next=%2Fprofile`. O destino permitido é somente Perfil;
quem não estiver logado autentica antes; contas novas passam pela Primeira Escuta.

## Conferência no Supabase

```sql
select status, count(*) as total
from public.launch_announcement_deliveries
group by status
order by status;

select recipient_email, status, error_code, updated_at
from public.launch_announcement_deliveries
where status in ('sending', 'failed', 'unknown')
order by updated_at;
```

Para pausar novos envios, usar `LAUNCH_ANNOUNCEMENT_ENABLED=false` no billing e
aplicar o deploy. Isso não desfaz mensagens que o provedor já aceitou.

Implementação validada por 117 testes backend, 66 testes da interface, teste SQL
isolado com rollback e build. Migration `202612310007` aplicada em produção em
31/12, conforme autorização. Conferência posterior: 577 endereços elegíveis,
fila ainda não preparada e zero envios. A responsável configurou a flag no
billing e autorizou commit e push para publicar o agendamento. O modo app, as
vendas abertas e o horário continuam sendo requisitos para iniciar o disparo.
