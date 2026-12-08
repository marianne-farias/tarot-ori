# Fila de atividades para o lançamento web

> **Atualização importante:** este backlog contém decisões e tarefas anteriores à campanha Jornada 2027. O plano vigente, incluindo campanha reversível e persistência dos dados no Tarot Ori original, está em [PLANO-LANCAMENTO-CAMPANHA-2027.md](./PLANO-LANCAMENTO-CAMPANHA-2027.md).

## Objetivo

Lançar o Tarot Ori como uma aplicação web comercial, autenticada, segura e coerente com o visual e o catálogo oficiais. O web app será a fonte de verdade para validar o produto antes da etapa mobile.

## Estado atual

- Concluído: base visual do web app, splash, onboarding, Primeira Escuta, home, Biblioteca, Diário e telas de leitura.
- Concluído: catálogo visual com nomenclatura simbólica oficial e 22 Arcanos Maiores editoriais iniciais.
- Concluído: projeto Supabase, migração inicial, RLS e vínculo inicial com `auth.users`.
- Concluído: domínio de envio, Resend e template de código de acesso.
- Concluído nesta etapa: login por código conectado ao Supabase Auth no frontend; falta apenas o aceite manual no navegador.
- Concluído nesta etapa: interface de Tiragens migrada para as oito tiragens do MVP, com briefings específicos e deck de 22 Arcanos Maiores.
- Concluído nesta etapa: sessão Supabase persistente, proteção das rotas internas, recuperação ao recarregar e saída da conta.
- Concluído nesta etapa: leitura e gravação remota de Perfil e Primeira Escuta, com fila de sincronização e fallback local durante falhas.
- Concluído nesta etapa: migration idempotente para publicar o catálogo simbólico de 22 cartas e as oito tiragens no Supabase.
- Concluído nesta etapa: RPCs protegidas para criar sessões de leitura, recuperar apenas cartas reveladas e revelar uma posição por vez; o fluxo visual já está ligado a elas.
- Concluído nesta etapa: RPC protegida para guardar uma sessão concluída no Diário remoto; falta apenas o aceite manual da gravação.
- Concluído nesta etapa: criação, edição, exclusão e recuperação de registros autorais do Diário para a conta autenticada, com fallback local durante falhas.
- Ainda local: favoritos, preferências e o feed remoto de leituras salvas usam `localStorage` como fonte principal.
- Ainda não implementado: API comercial, Diário remoto completo, Ori+, pagamentos e IA da Jornada.

## Fila principal

### 0. Fechar decisões de produto e conteúdo — P0

1. Confirmar os oito nomes oficiais das tiragens e seus briefings.
2. Migrar a interface das duas tiragens antigas para as oito tiragens do MVP.
3. Confirmar o conteúdo editorial final das 22 cartas, incluindo O Axé.
4. Confirmar se o login será obrigatório antes da Primeira Escuta ou apenas antes de salvar a jornada.
5. Decidir se o primeiro lançamento terá somente plano gratuito ou já terá Ori+ pago.

Critério de saída: não existir decisão editorial ou comercial crítica escondida no código.

### 1. Identidade e conta — P0

1. Finalizar o login por código e os estados de erro, expiração e reenvio.
2. Criar sessão persistente e proteção de rotas no web app.
3. Implementar Perfil sincronizado: nome, e-mail verificado e preferências.
4. Sincronizar a Primeira Escuta com status `not_started`, `skipped` ou `completed`.
5. Implementar sair, exportar dados e solicitar exclusão da conta.
6. Remover credenciais de desenvolvimento e configurar URLs de produção.

Critério de saída: uma pessoa consegue criar conta, voltar em outro dispositivo, sair e recuperar seu estado sem depender do navegador original.

### 2. Catálogo e motor de leituras — P0

1. Publicar no Supabase o catálogo aprovado usando a nomenclatura simbólica oficial.
2. Criar as oito tiragens com briefing, propósito, ocasião, posições e prática específica.
3. Implementar endpoints autenticados para catálogo, sessão de leitura e revelação.
4. Mover o sorteio para o servidor, sem reposição e sem aceitar `card_id` escolhido pelo navegador.
5. Implementar retomada, idempotência, concorrência e estados `created`, `in_progress`, `completed` e `abandoned`.
6. Implementar Conversa com o Ori com nove etapas individuais, sem entregar a sequência inteira.
7. Implementar Carta do Dia por usuário e data civil em `America/Sao_Paulo`.
8. Ligar o frontend aos endpoints e remover o sorteio local da versão comercial.

Critério de saída: atualizar a página ou abrir outro dispositivo não muda a carta nem cria uma segunda sessão indevida.

### 3. Diário persistente — P0

1. Criar CRUD autenticado para Reflexão, Sonho, Intuição, anotação de leitura e tiragem salva.
2. Salvar somente leituras que a pessoa escolher guardar.
3. Manter tiragem e anotação vinculadas sem duplicar itens no feed.
4. Implementar filtros, ordenação cronológica, edição com controle de versão e exclusão.
5. Implementar exportação autenticada e validação de propriedade dos registros.
6. Fazer o frontend abandonar o `localStorage` como fonte principal.

Critério de saída: Diário e leituras aparecem corretamente em outro dispositivo e nunca cruzam dados entre usuários.

### 4. Plano comercial e Ori+ — P1

1. Definir preço, periodicidade, teste, carência e política após cancelamento.
2. Criar entitlements no backend e consultar o plano pela sessão autenticada.
3. Implementar limites de uso sem confiar em flags do frontend.
4. Integrar checkout e webhooks com eventos idempotentes.
5. Liberar a Jornada somente quando o entitlement estiver válido.

Critério de saída: mudar HTML ou estado local não libera recursos pagos.

### 5. Jornada e IA — P1

1. Definir consentimento específico para processamento por IA.
2. Criar snapshots versionados das fontes autorizadas.
3. Implementar contagens determinísticas antes de chamar o modelo.
4. Criar prompt versionado usando somente o catálogo Tarot Ori e as fontes da pessoa.
5. Validar evidências, IDs, limitações e formato estruturado da resposta no servidor.
6. Implementar fila, retentativas, quota diária e estados de processamento.
7. Implementar feedback, invalidação e remoção de fontes.

Critério de saída: nenhuma análise é publicada sem evidência válida, consentimento e autorização do plano.

### 6. Segurança, qualidade e lançamento — P0/P1

1. Auditar RLS e autorização por usuário em todas as tabelas.
2. Adicionar rate limit, logs operacionais sem conteúdo íntimo e rastreio por `request_id`.
3. Configurar privacidade, termos, exportação e exclusão de conta.
4. Testar acessibilidade, teclado, leitores de tela e movimento reduzido.
5. Testar telas em celular, tablet e desktop, incluindo estados de erro e conexão lenta.
6. Configurar hospedagem, domínio web, HTTPS, redirects do Supabase e variáveis de produção.
7. Configurar monitoramento, backup, recuperação e checklist de publicação.
8. Fazer piloto fechado antes da abertura pública.

Critério de saída: checklist de aceite aprovado e nenhuma falha P0 aberta.

## Próxima sequência imediata

1. Fazer o aceite manual do login e da primeira leitura no navegador.
2. Validar uma tiragem guardada e um registro do Diário no Supabase.
3. Migrar favoritos, preferências e Carta do Dia para o Supabase.
4. Executar o checklist de segurança, acessibilidade e estados de erro.
5. Publicar o web app em hospedagem com domínio e variáveis de produção.

## Fora da fila do primeiro lançamento

- App nativo Android/iOS.
- IA generativa sem consentimento e validação.
- Catálogo de Arcanos Menores sem aprovação editorial.
- Notificações e funcionalidades sociais não especificadas.
