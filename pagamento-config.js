// pagamento-config.js — chave Pix lida do Firestore, fora do código-fonte.
//
// COMO CONFIGURAR (admin, no console do Firebase — Firestore Database):
//   1. Criar o documento "config/pagamento" (coleção "config", documento "pagamento")
//      com o campo "pixChave" (string) contendo a chave Pix que recebe os
//      pagamentos (ex.: e-mail, CPF, CNPJ ou chave aleatória).
//   2. Sem esse documento (ou sem o campo), getPixChave() resolve null e as
//      telas degradam graciosamente, pedindo contato pelo WhatsApp.
//
// REGRAS DO FIRESTORE (firestore.rules) — permissão necessária antes de
// publicar em produção (não editar aqui; aplicar no arquivo de regras):
//   match /config/{docId} {
//     allow read: if signedIn();   // leitura por usuários autenticados
//     allow write: if isAdmin();   // escrita somente pelo admin (custom claim)
//   }
// Sem essa regra a leitura é negada (permission-denied) e getPixChave()
// resolve null — a chave nunca vaza nem quebra a página.
//
// A chave Pix é um dado de recebimento (exibido a quem vai pagar), não um
// segredo de acesso; mesmo assim ela não deve ficar hardcoded no cliente:
// assim ela pode ser trocada sem novo deploy e sem vazar em histórico de git.
import{initializeApp,getApps,getApp}from"https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";
import{getFirestore,doc,getDoc}from"https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
const firebaseConfig={apiKey:"AIzaSyBMsuR0320Nz3asVRj5axXFvKJ5Ftz9COQ",authDomain:"jogadores-de-volei.firebaseapp.com",projectId:"jogadores-de-volei",storageBucket:"jogadores-de-volei.firebasestorage.app",messagingSenderId:"48728914064",appId:"1:48728914064:web:1dd7aeb705319886f74015",measurementId:"G-K033D1K41Y"};
const app=getApps().length?getApp():initializeApp(firebaseConfig),db=getFirestore(app);
let promessaCache=null;
async function lerChave(){try{const snap=await getDoc(doc(db,"config","pagamento"));if(!snap.exists())return null;const v=snap.data()?.pixChave;return typeof v==="string"&&v.trim()?v.trim():null}catch(e){console.warn("getPixChave: não foi possível ler config/pagamento",e);return null}}
export async function getPixChave(){if(!promessaCache)promessaCache=lerChave();return promessaCache}
