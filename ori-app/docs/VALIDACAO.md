# Validação da primeira versão

## Testes automatizados

Sete testes aprovados com o executor nativo do Node:

1. 78 cartas únicas, títulos simbólicos e arquivos de imagem presentes.
2. Sorteio de até 78 cartas sem repetição, sem mutar o catálogo, e rejeição de quantidades inválidas.
3. Persistência e restauração do estado, com chave diária baseada na data local.
4. Rejeição de backups incompatíveis, cartas desconhecidas e cartas repetidas em uma tiragem.
5. Texto de usuário escapado para não se tornar HTML executável.
6. Erros de armazenamento expostos sem apagar o conteúdo anterior.
7. Identificadores inseguros e mapas de dados inválidos rejeitados.

## Verificação em navegador

- Onboarding: três etapas e entrada na Primeira Escuta.
- Resposta da Primeira Escuta preservada depois de recarregar.
- Perguntas opcionais e limite de três palavras, incluindo tentativa de selecionar uma quarta.
- Intenção salva, entrada na home e convite para revisitar.
- Carta do dia mantida na segunda abertura.
- Reflexão e favorita mantidas depois de recarregar.
- Tiragem de três Arcanos Maiores, revelação individual e conjunta, leitura e vínculo com o diário.
- Criação e edição de registro persistentes. Texto semelhante a HTML exibido como texto.
- Busca por O Mensageiro retorna a carta correta.
- Arquivo JSON incompatível recusado pela interface sem substituir o estado.
- Páginas principais verificadas em larguras de 320, 375, 768 e 1280 pixels, sem overflow horizontal detectado.
- Nenhum erro de JavaScript observado na jornada testada.

A exportação usa o download nativo do navegador. O evento de download não foi confirmado pela automação do navegador embutido; o fluxo precisa de uma conferência manual de download nesse navegador. A serialização e a validação do backup foram testadas. A restauração de dados válidos é validada pela camada de dados, mas não houve teste completo de confirmação de restauração pela interface nesta sessão.

A prévia entregue usa a porta 4174; os dados fictícios da validação ficaram na origem separada da porta 4173.
