# Instalação do Tarot Ori

O Tarot Ori pode ser adicionado à tela inicial do celular ou instalado pelo navegador no computador. A instalação abre a experiência em uma janela própria e inicia em `/login`.

## Como o acesso se comporta

- Sem uma sessão ativa, `/login` mostra a entrada ou o cadastro.
- Com uma sessão reconhecida naquele contexto do navegador, o Tarot Ori direciona a pessoa para a experiência correspondente.
- Android e Windows normalmente compartilham a sessão com o mesmo perfil do Chrome ou Edge.
- No iPhone e iPad, o atalho pode manter armazenamento separado do Safari. A pessoa pode precisar entrar uma vez pelo atalho; depois, a sessão fica naquele atalho.

O service worker não guarda páginas, tiragens, reflexões, respostas de autenticação nem respostas da API para uso offline.

## Instalação

- **Android:** abrir a página no Chrome e escolher `Instalar app` ou `Adicionar à tela inicial` no menu do navegador.
- **iPhone/iPad:** abrir no Safari, tocar em Compartilhar e escolher `Adicionar à Tela de Início`.
- **Windows:** abrir no Chrome ou Edge e usar o ícone de instalação na barra de endereço ou o menu `Instalar Tarot Ori`.
