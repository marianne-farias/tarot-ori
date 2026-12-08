# Shared

Esta pasta é para tudo que deve ser reaproveitado entre `ori-app` e `mobile-app`.

## Bons candidatos

- Catálogo das cartas.
- Textos editoriais das cartas e tiragens.
- Perguntas da Primeira Escuta.
- Regras puras de sorteio.
- Nomes e metadados de assets.
- Decisões de produto que valem para web e mobile.

## Evitar aqui

- Componentes de tela.
- CSS/StyleSheet.
- Navegação.
- Código preso a navegador, como `localStorage`.
- Código preso a React Native, como APIs nativas.

## Conteúdo atual

- `catalog.js`: cartas, naipes, perguntas da Primeira Escuta e formatos de tiragem.
- `core.js`: estado inicial, data local, sorteio, escape de HTML e validação/persistência de backup.
- `contracts.js`: rotas, enums e constantes que web, mobile e backend precisam interpretar da mesma forma.
- `index.js`: reexporta o núcleo compartilhado.

O `ori-app` já consome `catalog.js` e `core.js` daqui. O `mobile-app` deve fazer o mesmo conforme as telas forem portadas.
