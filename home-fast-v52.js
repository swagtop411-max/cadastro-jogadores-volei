// DESATIVADO (item 4 — frontend estável, 2026-12-07): este arquivo era o segundo
// renderizador concorrente de #homeFeed/#homeStories e corria com home-social.js
// (só agia se ainda houvesse "Carregando" — corrida por design). O renderizador
// único agora é home-social.js (window.BDHomeFeedV24). Este arquivo fica como stub
// inerte até o coordenador remover o import dinâmico em site-v8.js:14
// (loadHomeRecoveryV52, chamado em boot() na linha 15). Nenhum código aqui
// executa mais nada: sem setTimeout, sem escrita em #homeFeed/#homeStories,
// sem listener de "bd:home-retry" (evento que só este arquivo ouvia).
