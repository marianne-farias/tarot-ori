# Página pública e lista de espera

## Rotas

- `/` é a página pública de captura.
- `/trinca` abre o web app completo depois da senha interna.
- `/internal-logout` encerra a sessão interna.
- `/api/waitlist` recebe o formulário da landing page.

## Alternância no dia do lançamento

O serviço usa a variável `PUBLIC_SITE_MODE` para alternar o endereço público sem alterar o código:

```text
PUBLIC_SITE_MODE=capture
```

Mantém a captura em `/` e o app protegido em `/trinca`.

No dia do lançamento, altere no serviço principal do Railway para:

```text
PUBLIC_SITE_MODE=app
```

Depois do redeploy, `https://tarotori.trincastudio.com/` mostrará o web app publicamente. A rota `/trinca` continuará existindo como acesso interno protegido. Para reativar a captura, basta voltar para `PUBLIC_SITE_MODE=capture` e redeployar.

A senha protege o carregamento do app, mas não substitui o login do Supabase. O app continua exigindo a autenticação normal para os dados de cada usuário.

## Variáveis no serviço principal do Railway

Configure estas variáveis somente no serviço `tarot-ori` (web principal):

```text
TRINCA_PREVIEW_PASSWORD=uma-senha-forte-para-a-equipe
TRINCA_PREVIEW_SECRET=um-segredo-aleatorio-diferente-da-senha
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SECRET_KEY=sb_secret_chave-secreta-do-Supabase
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxx
RESEND_FROM_EMAIL=Tarot Ori <oi@seu-dominio-verificado.com>
```

`SUPABASE_SECRET_KEY` é usada apenas pelo servidor para gravar leads. Nunca deve ser colocada em `public/config.js`, no navegador, no GitHub ou no serviço público de assets. O código ainda aceita `SUPABASE_SERVICE_ROLE_KEY` por compatibilidade com a nomenclatura antiga.

Depois de configurar as variáveis, a rota interna será:

```text
https://tarotori.trincastudio.com/trinca
```

## Supabase

A migration `202612130001_waitlist_leads.sql` cria a tabela `public.waitlist_leads` com e-mail único, telefone normalizado, origem, consentimento e timestamps. A tabela fica com RLS ativado e sem leitura pública; a gravação é feita pelo servidor com a service role.

Consulta interna para acompanhar as inscrições:

```sql
select id, name, email, phone, source, consent_at, created_at
from public.waitlist_leads
order by created_at desc;
```

## E-mail de confirmaÃ§Ã£o

Depois de salvar o lead, o serviÃ§o envia pelo Resend o e-mail `Seu cadastro no Tarot Ori estÃ¡ confirmado`, personalizado com o nome informado. O envio usa `RESEND_API_KEY` e `RESEND_FROM_EMAIL` somente no servidor. O domÃ­nio usado em `RESEND_FROM_EMAIL` precisa estar verificado no Resend.

Se o Resend estiver indisponÃ­vel, o cadastro continua salvo no Supabase e o erro fica apenas nos logs internos do serviÃ§o principal.

## Convite da Jornada 2027

O convite de lançamento é um disparo separado da confirmação automática. Depois de aplicar a migration `202612170002_campaign_invite_delivery.sql` e publicar o serviço web atualizado, a Trinca acessa `/internal/campaign-invite` após entrar em `/trinca`.

O painel começa em modo de prévia, não envia ao abrir ou atualizar e libera o envio somente quando `PUBLIC_SITE_MODE=campaign` e a campanha `jornada-2027` está ativa no Supabase e dentro da janela de datas. No dia 20, primeiro confirme o acesso público a `/campaign` e o login; depois clique para enviar os lotes de 10. O banco registra cada entrega para impedir o envio duplicado. Resultados incertos não são reenviados automaticamente e precisam ser verificados antes de prosseguir.

O e-mail leva ao endereço público `/campaign`. A pessoa entra ou cria uma conta no Tarot Ori; o cadastro da lista de espera não cria conta e não libera tiragens passadas.

## Google Sheets opcional

A aplicação aceita uma URL de webhook em `WAITLIST_GOOGLE_SHEETS_WEBHOOK_URL`. Depois que o lead é salvo no Supabase, o servidor envia uma cópia para esse webhook. Se o Sheets estiver indisponível, o cadastro continua válido no Supabase e o erro aparece apenas nos logs internos.

O caminho mais simples é criar um Google Apps Script ligado à planilha, publicar como Web App e usar a URL gerada nessa variável. A planilha deve ser uma cópia operacional, não a fonte oficial dos dados.
