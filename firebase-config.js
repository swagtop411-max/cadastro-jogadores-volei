// Centralizacao da config (item 4 — estabilizar o frontend).
// UNICA fonte da configuracao do Firebase Web do projeto. Todos os demais
// arquivos importam `firebaseConfig` daqui em vez de repetir o objeto inline.
// A apiKey do Firebase Web e publica por desenho (identifica o projeto; o
// acesso e controlado pelas regras do Firestore/Storage). Ela ja estava no
// repositorio e nenhum valor foi alterado aqui — so onde a config vive.
// ATENCAO: migrar-imagens.js tinha uma apiKey divergente das demais 68 copias;
// ao centralizar, ele passa a usar a chave canonica (a mesma das outras 68).
import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";

export const firebaseConfig = {
  apiKey: "AIzaSyBMsuR0320Nz3asVRj5axXFvKJ5Ftz9COQ",
  authDomain: "jogadores-de-volei.firebaseapp.com",
  projectId: "jogadores-de-volei",
  storageBucket: "jogadores-de-volei.firebasestorage.app",
  messagingSenderId: "48728914064",
  appId: "1:48728914064:web:1dd7aeb705319886f74015",
  measurementId: "G-K033D1K41Y",
};

// Devolve o app ja inicializado (ou inicializa na primeira chamada).
export function firebaseApp() {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

// Compatibilidade com scripts classicos (nao-module): expoe a config como global.
// Hoje nenhum script classico do projeto usa a config; e so uma rede de seguranca.
window.BD_ATLETAS_FIREBASE_CONFIG = firebaseConfig;
