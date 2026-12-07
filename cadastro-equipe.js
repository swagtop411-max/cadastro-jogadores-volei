await import("./firebase-app-check-v11.js?v=20260909-46");
import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";
import { getFirestore, collection, addDoc } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { uploadCloudinary } from "./cloudinary-upload.js?v=20260909-46";
import { getPixChave } from "./pagamento-config.js";

import { firebaseConfig } from "./firebase-config.js";
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const TIMEOUT = 20000;
const withTimeout = (p, ms = TIMEOUT) => Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("O banco demorou para responder. Tente novamente em alguns segundos."), { code: "deadline-exceeded" })), ms))]);
const f = document.getElementById("equipeForm");
const st = document.getElementById("eqStatus");
const logoInput = document.getElementById("eqLogo");
const logoPreview = document.getElementById("eqLogoPreview");

let authReady = false;
onAuthStateChanged(auth, () => { authReady = true; });
const waitAuth = () => authReady ? Promise.resolve() : new Promise(resolve => { const stop = onAuthStateChanged(auth, () => { stop(); authReady = true; resolve(); }); });

function validateLogo(file) {
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Use uma logo JPG, PNG ou WEBP.");
  if (file.size > 10 * 1024 * 1024) throw new Error("A logo deve ter no máximo 10 MB.");
}

// Mesma regra de 18+ de conta.js (isAdult18): quem completa 18 anos hoje já é maior de idade.
// A data é só validada aqui — não é enviada nem salva (as regras de equipes_pendentes
// não aceitam esse campo e não há motivo para guardar a data de um terceiro).
function isAdult18(value, reference = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const [year, month, day] = value.split("-").map(Number);
  const birth = new Date(year, month - 1, day);
  if (Number.isNaN(birth.getTime()) || birth.getFullYear() !== year || birth.getMonth() !== month - 1 || birth.getDate() !== day) return false;
  const cutoff = new Date(reference.getFullYear() - 18, reference.getMonth(), reference.getDate(), 23, 59, 59, 999);
  return birth <= cutoff;
}

logoInput?.addEventListener("change", () => {
  try {
    const file = logoInput.files?.[0];
    logoPreview.removeAttribute("src");
    logoPreview.style.display = "none";
    if (!file) return;
    validateLogo(file);
    const url = URL.createObjectURL(file);
    logoPreview.src = url;
    logoPreview.style.display = "block";
    logoPreview.onload = () => URL.revokeObjectURL(url);
    st.textContent = "Logo pronta para envio em alta qualidade.";
    st.style.color = "";
  } catch (e) {
    logoInput.value = "";
    logoPreview.style.display = "none";
    st.textContent = e.message || "Não foi possível usar a logo.";
    st.style.color = "#b42318";
  }
});

document.querySelectorAll(".eq-plan").forEach(card => {
  const input = card.querySelector("input");
  card.addEventListener("click", () => {
    document.querySelectorAll(".eq-plan input").forEach(i => i.checked = false);
    if (input) { input.checked = true; input.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  input?.addEventListener("change", () => document.querySelectorAll(".eq-plan").forEach(x => x.classList.toggle("selected", x.querySelector("input")?.checked)));
});

f?.addEventListener("submit", async e => {
  e.preventDefault();
  await waitAuth();
  // waitAuth() só aguarda o estado da autenticação; login continua obrigatório.
  if (!auth.currentUser) {
    st.textContent = "Faça login para enviar o cadastro da equipe.";
    st.style.color = "#b42318";
    return;
  }
  const btn = f.querySelector('button[type="submit"]');
  if (btn) { btn.disabled = true; btn.textContent = "ENVIANDO..."; }
  st.textContent = "Preparando equipe...";
  st.style.color = "";
  try {
    const nascimentoResponsavel = String(document.getElementById("eqNascimentoResponsavel")?.value || "");
    if (!nascimentoResponsavel) throw new Error("Informe a data de nascimento do responsável.");
    if (!isAdult18(nascimentoResponsavel)) throw new Error("O responsável pela equipe precisa ter 18 anos ou mais. O Cadastro de Atletas é exclusivo para maiores de 18 anos.");
    const p = document.querySelector('input[name="eqPlano"]:checked');
    if (!p) throw new Error("Selecione um plano de visibilidade.");
    const planoId = p.value;
    const plano = ({ gratuito: "Gratuito", bronze: "Bronze", prata: "Prata", ouro: "Ouro", premium: "Premium" })[planoId] || String(p.dataset.nome || "").trim();
    const valor = Number(p.dataset.valor);
    const file = logoInput?.files?.[0] || null;
    validateLogo(file);
    let logo = "";
    if (file) {
      st.textContent = "Enviando logo original...";
      const up = await uploadCloudinary(file, { maxBytes: 10 * 1024 * 1024, allowImage: true, allowVideo: false, tags: ["cadastro-de-atletas", "equipes"] });
      logo = up.url;
    }
    const atletas = String(document.getElementById("eqAtletas")?.value || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 30);
    const nome = document.getElementById("eqNome").value.trim();
    const responsavel = document.getElementById("eqResponsavel").value.trim();
    const uf = document.getElementById("eqUF").value;
    const cidade = String(document.getElementById("eqCidade").value || "").trim().replace(/\s+/g, " ");
    const modalidade = document.getElementById("eqModalidade").value;
    const categoria = document.getElementById("eqCategoria").value;
    const contato = document.getElementById("eqContato").value.trim();
    if (!nome || !responsavel || !uf || !cidade || !modalidade || !categoria || !contato) throw new Error("Preencha todos os campos obrigatórios.");
    if (!["Iniciante", "Intermediário", "Avançado"].includes(categoria)) throw new Error("Categoria inválida.");
    const user = auth.currentUser;
    const payload = {
      ownerUid: user.uid,
      ownerEmail: user.email || "",
      nome, responsavel, uf,
      cidade: uf + " - " + cidade.replace(/^([A-Z]{2})\s*[-,]\s*/i, "").replace(/\s*[-,]\s*[A-Z]{2}$/i, ""),
      modalidade, categoria, contato, logo, atletas, plano, planoId,
      valorPlano: valor,
      planoStatus: planoId === "gratuito" ? "ativo" : "aguardando_pagamento",
      status: "ativo",
      aprovacao: "pendente",
      pagamentoConfirmado: false,
      criadoEm: new Date().toISOString()
    };
    st.textContent = "Salvando equipe para análise...";
    const ref = await withTimeout(addDoc(collection(db, "equipes_pendentes"), payload));
    const whatsapp = "https://wa.me/5516988586327?text=" + encodeURIComponent("Olá! Enviei o cadastro da equipe " + nome + " e gostaria de confirmar o pagamento do plano " + plano + ". Pedido: " + ref.id.slice(0, 8).toUpperCase());
    const pago = planoId !== "gratuito";
    let pixChave = null;
    if (pago) {
      try { pixChave = await getPixChave(); } catch { pixChave = null; }
    }
    f.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px"><div style="font-size:50px">👥</div><h2>EQUIPE ENVIADA!</h2><p>O cadastro foi recebido e ficará aguardando análise.</p>' + (pago
      ? '<div style="margin:22px auto;max-width:600px;padding:20px;border:1px solid #d5e1e9;border-radius:16px;background:#f4f8fa;text-align:left"><strong style="color:#087fa7;font-size:16px">💳 PAGAMENTO DO PLANO ' + plano.toUpperCase() + '</strong><p>Valor mensal: <b>R$ ' + valor.toFixed(2).replace(".", ",") + '</b></p>' + (pixChave
        ? '<button id="copiarPixEquipe" type="button" style="width:100%;padding:13px;border:1px solid #cbd9e3;border-radius:10px;background:#fff;color:#087fa7;font-weight:900;cursor:pointer"></button>'
        : '<p style="color:#b42318;font-weight:700">Chave Pix não configurada — fale com a organização pelo WhatsApp</p>') + '<p style="color:#617788;font-size:13px">Após pagar, envie o comprovante. O plano só será ativado depois da confirmação.</p><a href="' + whatsapp + '" target="_blank" rel="noopener noreferrer" style="display:block;padding:13px;border-radius:10px;background:#008fbe;color:#fff;text-decoration:none;font-weight:900;text-align:center">💬 ENVIAR COMPROVANTE</a></div>'
      : '<p>Você escolheu o plano gratuito. Não há pagamento a fazer.</p>') + '<a href="index.html" style="color:#087fa7;text-decoration:none;font-weight:900">← VOLTAR AO SITE</a></div>';
    const copiarBtn = document.getElementById("copiarPixEquipe");
    if (copiarBtn && pixChave) {
      copiarBtn.textContent = "📋 " + pixChave;
      copiarBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(pixChave);
          copiarBtn.textContent = "✓ CHAVE PIX COPIADA";
          setTimeout(() => copiarBtn.textContent = "📋 " + pixChave, 1800);
        } catch {}
      });
    }
  } catch (e) {
    console.error("Equipe:", e);
    let msg = e?.message || "Não foi possível enviar. Tente novamente.";
    if (e?.code === "deadline-exceeded") msg = "O banco demorou para responder. Nenhum cadastro foi confirmado. Tente novamente.";
    if (String(msg).toLowerCase().includes("permission-denied")) msg = "O Firestore recusou o cadastro. Verifique se as regras publicadas estão atualizadas.";
    st.textContent = msg;
    st.style.color = "#b42318";
    if (btn) { btn.disabled = false; btn.textContent = "ENVIAR EQUIPE PARA ANÁLISE →"; }
  }
});
