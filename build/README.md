# Icone da Aplicacao

`icon.png` (512x512) e o icone Cemavi usado no instalador, no .exe e nos atalhos.
O electron-builder gera o .ico do Windows a partir dele (configurado em
`package.json` > `build.win.icon`).

Os arquivos de origem (logo branco, monograma e todos os tamanhos) ficam em
`design/identidade-cemavi/`. Para trocar o icone, substitua `icon.png` por outro
PNG quadrado de pelo menos 256x256 e rode `npm run electron:build:win`.
