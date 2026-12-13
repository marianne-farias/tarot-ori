# Tarot Ori

Aplicação web responsiva criada do zero. O código do ZIP anterior não foi reaproveitado. Apenas as imagens fornecidas, os textos das perguntas e as referências de fluxo foram usados.

## Abrir

Com Node.js 20 ou superior, na pasta do projeto:

```sh
node server.mjs
```

Abra `http://127.0.0.1:4173`. Não é necessário instalar dependências. A prévia entregue nesta sessão usa `http://127.0.0.1:4174` para manter os dados de teste separados.

Para iniciar uma prévia persistente em segundo plano:

```sh
node scripts/start-preview.mjs
```

A porta fica limitada a este computador. O endereço não é um link público e não funciona no telefone como se fosse um site hospedado.

## Funciona nesta versão

- Splash com a marca fornecida e onboarding em três etapas.
- Primeira Escuta: seis perguntas, escolha de até três palavras, intenção opcional, voltar, pular e revisitar respostas.
- Nome de exibição opcional e página inicial.
- Carta do dia, estável por data local, e registro de como a pessoa chega ao dia.
- Oito tiragens oficiais do MVP; deck de 22 Arcanos Maiores; sorteio sem repetição no servidor para contas autenticadas e revelação individual ou conjunta no modo local.
- Leituras em andamento são retomadas pelo Supabase; o salvamento escolhido pela pessoa ainda está em migração para persistência remota.
- Pergunta de conexão com as palavras escolhidas na Primeira Escuta.
- Biblioteca com 78 imagens extraídas do PDF, filtros por naipe, busca por nome/palavra-chave e favoritas.
- Diário de reflexões, sonhos e intuições, com criação, edição, exclusão, busca, filtros e vínculo com leituras ou cartas.
- Dados da conta mantidos no serviço, backup operacional interno e exclusão imediata da conta com confirmação.
- Rascunho de diário e tiragem em andamento preservados durante a sessão da aba.
- Entrada por e-mail com código de acesso de uso único via Supabase Auth e Resend.
- Perfil, Primeira Escuta e registros do Diário sincronizados com Supabase para a conta autenticada, com cache local de contingência.

## Limites reais

Esta é uma versão funcional web em integração inicial, ainda não um serviço de produção completo. O login por código, o Perfil, a Primeira Escuta, as sessões de tiragem e os registros do Diário já usam Supabase para a conta autenticada; um cache local continua disponível durante a transição. Favoritos, preferências, o feed remoto de leituras salvas, pagamento, notificações e publicação em lojas ainda não foram implementados. Não há um serviço de IA conectado: as reflexões são editoriais e estão no catálogo. Nenhuma destas integrações é simulada.

Os dados são guardados no navegador (`localStorage`), por origem e porta. Não são criptografados nem enviados a um servidor. Limpar os dados do navegador remove os registros. Use a exportação para manter uma cópia. Rascunhos de sessão não integram o backup: salve o registro primeiro.

Os textos das cartas são uma primeira redação para o app, sujeita à revisão da criadora. Nos Arcanos Menores, a estrutura editorial combina número/figura e naipe; não representa um significado definitivo aprovado. Os títulos e as imagens seguem o PDF enviado. As regras oficiais, as referências históricas e as decisões novas estão distinguidas em `docs/DECISOES.md`.

## Refinar o layout

Antes de testar o acesso, preencha `public/config.js` com a Project URL e a Publishable key do Supabase. Depois abra a tela inicial, escolha “Já tenho uma conta · Entrar”, informe o e-mail e confirme o código recebido.
Esse arquivo é ignorado pelo Git. Nunca coloque a Secret key ou credenciais SMTP no navegador.

- `src/styles.css`: cores, fontes, medidas, componentes e adaptações para celular. Variáveis de tema no início.
- `src/app.js`: composição das telas, rotas e ações.
- `../shared/catalog.js`: cartas, perguntas e formatos de tiragem.
- `../shared/core.js`: persistência, validação de backup, sorteio e utilitários.
- `src/icons.js`: ícones de interface.
- `public/assets/`: imagens do projeto, fontes locais e licenças.

A tipografia usa Cormorant Garamond e Manrope, com licenças incluídas. A fonte exata das referências (Selvia Genatu) não veio nos arquivos; pode ser substituída depois sem alterar os fluxos.

## Validar e gerar arquivos para hospedagem

```sh
node --test tests/*.test.mjs
node build.mjs
```

O diretório `dist/` contém a aplicação estática completa para hospedagem. As rotas usam caminhos reais, como `/home`, `/read` e `/profile`; o servidor entrega o shell da aplicação para essas rotas. O servidor incluído também é usado em produção no serviço web do Railway.
