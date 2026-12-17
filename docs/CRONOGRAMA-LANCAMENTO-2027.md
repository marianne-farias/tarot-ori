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
- A prévia usa a campanha técnica `jornada-2027-preview`, separada da campanha pública. Ela usa Supabase, salva a participação, as cartas e as reflexões de verdade e pode gerar a análise pelo mesmo worker/OpenAI. Os dados de teste ficam vinculados à conta e continuam acessíveis no Tarot Ori; o relatório da prévia não contamina a campanha pública `jornada-2027`.
- Para testar a análise com IA, é preciso ter o consentimento da Jornada e pelo menos três fontes salvas em dois dias diferentes. A migration `202612130003_campaign_preview.sql` deixa a prévia ativa e gratuita para a Trinca.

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
- aviso de que a análise será liberada em 26/12.

Durante esta etapa, a navegação pública fica limitada à Jornada e ao Diário (além do Perfil da conta). As tiragens gerais, a Biblioteca e a Jornada com IA permanecem indisponíveis até serem liberadas nas fases correspondentes. Links diretos para essas áreas retornam à entrada da campanha. A Carta do Dia e os registros continuam salvos no histórico permanente da pessoa.

### 26 a 29/12 — análise da Jornada

- Liberar a análise com base nos registros elegíveis.
- Manter a tiragem de encerramento bloqueada.
- Permitir o registro da intenção para 2027.
- Se não houver dados suficientes, mostrar uma mensagem clara sem inventar análise.

### 30 e 31/12 — encerramento e pré-venda

- Liberar a tiragem de encerramento.
- Permitir revisitar a análise.
- Apresentar a pré-venda e os planos do Ori+.
- Registrar conversões e falhas de pagamento.

### 01 a 07/01 — retenção

- Remover a tiragem de encerramento da ação principal.
- Manter análise, Diário e histórico acessíveis.
- Apresentar a oferta oficial.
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
