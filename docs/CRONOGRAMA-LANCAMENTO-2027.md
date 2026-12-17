# Tarot Ori — Cronograma operacional de lançamento 2027

## Objetivo

Lançar a campanha Jornada 2027 em etapas, mantendo a página de captura pública antes do lançamento e retornando ao Tarot Ori original depois do encerramento. A campanha é uma camada temporária: nenhum registro criado pelo usuário deve ser apagado quando ela terminar.

## Modos públicos do domínio

O serviço web usa a variável `PUBLIC_SITE_MODE`:

| Modo | Comportamento público | Uso |
| --- | --- | --- |
| `capture` | Abre somente a página de captura em `/` | Antes de 20/12 |
| `campaign` | Redireciona `/` para `/campaign` e abre a entrada da Jornada | Lançamento em 20/12 |
| `app` | Abre o Tarot Ori original em `/` | Depois de 07/01 |

O acesso interno continua em `/trinca` com senha da Trinca em todos os modos.

## Cronograma

### Até 19/12 — preparação, captação e beta interno

- Manter `PUBLIC_SITE_MODE=capture` no Railway.
- Usar `/trinca` para revisar o fluxo.
- Testar as fases internas com:
  - `/trinca?campaign-preview=prelaunch`
  - `/trinca?campaign-preview=activation`
  - `/trinca?campaign-preview=analysis`
  - `/trinca?campaign-preview=closing`
  - `/trinca?campaign-preview=retention`
- Validar login, Carta do Dia, Diário, tiragem de encerramento e persistência.
- Preparar e revisar o e-mail único de convite da lista de espera, com link para `https://tarotori.trincastudio.com/campaign`.
- O convite será enviado em 20/12 aos leads que aceitaram receber comunicações. O cadastro na campanha continua exigindo entrar ou criar uma conta; o lead da lista não vira conta automaticamente.
- Fazer o disparo manual somente depois de confirmar no domínio público que a entrada da campanha abriu e o login está funcionando. A tela interna de envio é `/internal/campaign-invite`, acessível após o login interno da Trinca em `/trinca`.
- Aplicar a migration `202612170002_campaign_invite_delivery.sql` antes de usar a tela de envio. O painel permite prévia sem disparo e envia lotes de 10; cada lead tem registro único de entrega.
- A prévia usa a campanha técnica `jornada-2027-preview`, separada da campanha pública. Ela usa Supabase, salva a participação, as cartas e as reflexões de verdade e pode gerar a análise pelo mesmo worker/OpenAI. Os dados de teste ficam vinculados à conta e continuam acessíveis no Tarot Ori; o relatório da prévia não contamina a campanha pública `jornada-2027`.
- Para analisar a Jornada com IA, a pessoa precisa autorizar o uso das cartas e registros. A análise inicial abre após três cartas; quem entra entre 29 e 31/12 precisa tirar a Carta do Dia atual. Depois de uma análise, a próxima pode ser solicitada após 72 horas e exige ao menos uma nova carta ou reflexão. A migration `202612130003_campaign_preview.sql` deixa a prévia ativa e gratuita para a Trinca.

### 20 a 25/12 — ativação

No Railway:

```text
PUBLIC_SITE_MODE=campaign
```

No Supabase:

```sql
update public.campaigns
set status = 'active'
where slug = 'jornada-2027';
```

Entregas públicas:

- entrada da Jornada em `/campaign`;
- Carta do Momento;
- Carta do Dia;
- Diário;
- acesso individual à análise após três cartas; para entradas a partir de 29/12, após tirar a Carta do Dia atual;
- após cada análise, intervalo de 72 horas e ao menos uma nova carta ou reflexão para gerar outra.

Quem entrar depois do dia 20 começa no dia em que chegou. As cartas dos dias anteriores não são sorteadas depois, e a etapa de ativação termina para todas as pessoas em 25/12.

Durante esta etapa, a navegação pública fica limitada à Jornada e ao Diário (além do Perfil da conta). As tiragens gerais, a Biblioteca e a Jornada com IA permanecem indisponíveis até serem liberadas nas fases correspondentes. Links diretos para essas áreas retornam à entrada da campanha. A Carta do Dia e os registros continuam salvos no histórico permanente da pessoa.

### 26 a 29/12 — análise da Jornada no ritmo de cada pessoa

- Manter a análise disponível conforme a elegibilidade individual; não há uma data única de liberação.
- Permitir novas análises com intervalo de 72 horas e material novo desde a análise anterior.
- Manter a tiragem de encerramento bloqueada.
- Permitir o registro da intenção para 2027.
- A primeira análise exige três cartas; pessoas que entram de 29 a 31/12 podem gerar a primeira análise depois de tirar a Carta do Dia atual.
- Se não houver dados elegíveis, mostrar o que falta sem inventar análise.

### 30 e 31/12 — encerramento e pré-venda

- Liberar a tiragem de encerramento.
- Permitir revisitar a análise.
- Apresentar a pré-venda e os planos do Ori+.
- Registrar conversões e falhas de pagamento.
- Encerrar novas inscrições na campanha ao final de 31/12.

### 01 a 07/01 — retenção

- Remover a tiragem de encerramento da ação principal.
- Manter análise, Diário e histórico acessíveis.
- Apresentar a oferta oficial.
- A partir de 01/01, novas análises seguem a oferta oficial do Ori+; relatórios anteriores continuam disponíveis.
- Incentivar o retorno e a continuidade no Tarot Ori.

### A partir de 08/01 — Tarot Ori original

No Railway:

```text
PUBLIC_SITE_MODE=app
```

Opcionalmente, no Supabase:

```sql
update public.campaigns
set status = 'ended'
where slug = 'jornada-2027';
```

O domínio `/` volta a abrir o Tarot Ori original. A análise, as intenções, as cartas e os registros continuam disponíveis no histórico e no Diário.

## Regra de teste interno

Os links `campaign-preview` funcionam somente dentro de `/trinca`. Eles simulam a fase visual e o fluxo de navegação sem alterar as datas reais da campanha pública.

No modo de prévia:

- a entrada da campanha é simulada localmente;
- a intenção é guardada apenas para o teste;
- as cartas podem ser testadas sem marcar a sessão como campanha oficial;
- a análise real da IA não é solicitada;
- os testes não devem ser usados como dados oficiais de lançamento.

O teste de produção da IA, do worker e dos pagamentos deve ser feito separadamente, com as variáveis e credenciais de produção, somente depois que a campanha estiver ativa.

## Convite da lista de espera

O serviço principal já envia um e-mail automático de confirmação quando alguém se cadastra. Ainda falta implementar o envio único do convite de lançamento. Esse disparo deve usar os leads consentidos de `public.waitlist_leads`, apontar para `/campaign` e registrar o resultado por lead para evitar envios duplicados. O convite não deve criar contas: cada pessoa entra ou cria sua conta no Tarot Ori ao abrir o link.

> **Atualização de 17/12:** a tela interna e o envio em lotes foram preparados no código. Ainda é necessário aplicar a migration `202612170002_campaign_invite_delivery.sql` e publicar o serviço antes de usar o painel. O disparo continua manual e condicionado à confirmação do site público.

## Checklist de troca

### Antes de publicar em 20/12

- [ ] Página de captura funcionando.
- [ ] Lista de espera recebendo leads.
- [ ] E-mail de confirmação funcionando.
- [ ] Testes internos concluídos em `/trinca`.
- [ ] Worker publicado e saudável.
- [ ] Webhook do Asaas funcionando.
- [ ] `PUBLIC_SITE_MODE` ainda em `capture`.

### No lançamento

- [ ] Alterar `PUBLIC_SITE_MODE` para `campaign`.
- [ ] Confirmar deploy do serviço principal.
- [ ] Alterar `campaigns.status` para `active`.
- [ ] Abrir `/` e confirmar redirecionamento para `/campaign`.
- [ ] Fazer um cadastro real de teste.

### No encerramento

- [ ] Alterar `PUBLIC_SITE_MODE` para `app`.
- [ ] Confirmar deploy do serviço principal.
- [ ] Alterar a campanha para `ended`.
- [ ] Confirmar acesso aos registros antigos.
- [ ] Confirmar que a navegação principal voltou ao Tarot Ori original.
