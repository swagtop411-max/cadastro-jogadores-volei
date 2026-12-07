const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const cloudinary = require("cloudinary").v2;

initializeApp();
setGlobalOptions({
  region: "southamerica-east1",
  memory: "512MiB",
  timeoutSeconds: 180,
  maxInstances: 10,
});

const db = getFirestore();
const auth = getAuth();
const storage = getStorage();
const CLOUDINARY_CLOUD_NAME = "hmputmfr";
const CLOUDINARY_API_KEY = defineSecret("CLOUDINARY_API_KEY");
const CLOUDINARY_API_SECRET = defineSecret("CLOUDINARY_API_SECRET");
const OWNER_EMAIL = "swagtop411@gmail.com";
const LEGAL_VERSION = "2026-09-09";
const UPLOAD_WINDOW_MS = 60 * 1000;
const UPLOAD_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
const UPLOADS_PER_MINUTE = 15;
const UPLOADS_PER_DAY = 300;

function requireUser(request) {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Entre na sua conta para continuar.");
  }
  return request.auth.uid;
}

function cleanTag(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function chunks(items, size) {
  const out = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

function cloudinaryConfig() {
  const apiKey = CLOUDINARY_API_KEY.value();
  const apiSecret = CLOUDINARY_API_SECRET.value();
  if (!apiKey || !apiSecret) {
    throw new HttpsError("failed-precondition", "As credenciais seguras de mídia ainda não foram configuradas.");
  }
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  return { apiKey, apiSecret };
}

async function consumeUploadQuota(uid) {
  const ref = db.collection("upload_rate_limits").doc(uid);
  const now = Date.now();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() || {} : {};

    let minuteStartedAt = Number(data.minuteStartedAt || 0);
    let minuteCount = Number(data.minuteCount || 0);
    let dayStartedAt = Number(data.dayStartedAt || 0);
    let dayCount = Number(data.dayCount || 0);

    if (!minuteStartedAt || now - minuteStartedAt >= UPLOAD_WINDOW_MS) {
      minuteStartedAt = now;
      minuteCount = 0;
    }
    if (!dayStartedAt || now - dayStartedAt >= UPLOAD_DAILY_WINDOW_MS) {
      dayStartedAt = now;
      dayCount = 0;
    }

    if (minuteCount >= UPLOADS_PER_MINUTE || dayCount >= UPLOADS_PER_DAY) {
      throw new HttpsError("resource-exhausted", "Limite temporário de envios atingido. Aguarde e tente novamente.");
    }

    tx.set(ref, {
      uid,
      minuteStartedAt,
      minuteCount: minuteCount + 1,
      dayStartedAt,
      dayCount: dayCount + 1,
      updatedAt: now,
    }, { merge: true });
  });
}

exports.signCloudinaryUpload = onCall(
  {
    enforceAppCheck: true,
    consumeAppCheckToken: true,
    secrets: [CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET],
    timeoutSeconds: 30,
  },
  async (request) => {
    const uid = requireUser(request);
    await consumeUploadQuota(uid);
    const { apiKey, apiSecret } = cloudinaryConfig();
    const kind = cleanTag(request.data?.kind || "social");
    const allowedKinds = new Set(["photo", "video", "story", "carousel", "avatar", "cover", "direct", "social"]);
    if (!allowedKinds.has(kind)) throw new HttpsError("invalid-argument", "Tipo de envio inválido.");

    const resourceType = request.data?.resourceType === "video" ? "video" : "image";
    if (kind === "video" && resourceType !== "video") throw new HttpsError("invalid-argument", "Este envio precisa ser um vídeo.");
    if (["photo", "avatar", "cover", "carousel"].includes(kind) && resourceType !== "image") {
      throw new HttpsError("invalid-argument", "Este envio precisa ser uma imagem.");
    }

    const clientTags = Array.isArray(request.data?.tags) ? request.data.tags.map(cleanTag).filter(Boolean).slice(0, 8) : [];
    const tags = [...new Set(["cadastro-de-atletas", "signed", kind, ...clientTags])].join(",");
    const folder = `cadastro-de-atletas/${uid}/${kind}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = {
      folder,
      overwrite: false,
      tags,
      timestamp,
      unique_filename: true,
      use_filename: false,
    };
    const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);

    return {
      cloudName: CLOUDINARY_CLOUD_NAME,
      apiKey,
      signature,
      timestamp,
      folder,
      tags,
      resourceType,
      maxBytes: resourceType === "video" ? 45 * 1024 * 1024 : kind === "avatar" ? 5 * 1024 * 1024 : kind === "cover" ? 8 * 1024 * 1024 : 25 * 1024 * 1024,
      expiresAt: timestamp + 5 * 60,
    };
  }
);

function parseBirthDate(value) {
  const raw = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [year, month, day] = raw.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

function isAdult18(value, reference = new Date()) {
  const birth = parseBirthDate(value);
  if (!birth) return null;
  const cutoff = new Date(Date.UTC(reference.getUTCFullYear() - 18, reference.getUTCMonth(), reference.getUTCDate(), 23, 59, 59, 999));
  return birth.getTime() <= cutoff.getTime();
}

exports.acceptLegalTerms = onCall(
  {
    enforceAppCheck: true,
    consumeAppCheckToken: true,
    timeoutSeconds: 30,
  },
  async (request) => {
    const uid = requireUser(request);
    const version = String(request.data?.version || "").trim();
    const adultConfirmed = request.data?.adultConfirmed === true;
    if (version !== LEGAL_VERSION) {
      throw new HttpsError("failed-precondition", "A versão dos Termos mudou. Atualize a página e tente novamente.");
    }
    if (!adultConfirmed) {
      throw new HttpsError("invalid-argument", "Confirme que você tem 18 anos ou mais.");
    }

    const userRef = db.collection("usuarios").doc(uid);
    const userSnap = await userRef.get();
    const birthCheck = isAdult18(userSnap.exists ? userSnap.data()?.nascimento : "");
    if (birthCheck === false) {
      logger.warn("Tentativa de aceite legal por conta menor de idade", { uid });
      throw new HttpsError("permission-denied", "Esta plataforma é exclusiva para maiores de 18 anos.");
    }

    await userRef.set({
      termosAceitosVersao: LEGAL_VERSION,
      termosAceitosEm: FieldValue.serverTimestamp(),
      politicaPrivacidadeAceitaVersao: LEGAL_VERSION,
      politicaPrivacidadeAceitaEm: FieldValue.serverTimestamp(),
      maioridadeDeclarada: true,
      maioridadeDeclaradaEm: FieldValue.serverTimestamp(),
      aceiteLegalOrigem: "app",
      atualizadoEmLegal: FieldValue.serverTimestamp(),
    }, { merge: true });

    logger.info("Aceite legal registrado", { uid, version: LEGAL_VERSION });
    return { ok: true, version: LEGAL_VERSION };
  }
);

function isCloudinaryUrl(value) {
  return /^https:\/\/res\.cloudinary\.com\//i.test(String(value || ""));
}

function addCloudinaryAsset(assets, publicId, resourceType, url) {
  const id = String(publicId || "").trim();
  if (!id || /^https?:\/\//i.test(id)) return;
  if (url && !isCloudinaryUrl(url)) return;
  const type = resourceType === "video" ? "video" : "image";
  assets[type].add(id);
}

function collectMedia(data, assets) {
  if (!data || typeof data !== "object") return;
  addCloudinaryAsset(assets, data.imagemPath, "image", data.imagemUrl || data.imagem);
  addCloudinaryAsset(assets, data.videoPath, "video", data.videoUrl);
  addCloudinaryAsset(assets, data.mediaPath, String(data.mediaType || data.tipo).startsWith("video") ? "video" : "image", data.mediaUrl);
  addCloudinaryAsset(assets, data.fotoPath, "image", data.fotoUrl || data.foto);
  addCloudinaryAsset(assets, data.capaPath, "image", data.capaUrl);
  if (Array.isArray(data.midias)) {
    for (const item of data.midias) {
      if (!item || typeof item !== "object") continue;
      const url = item.url || item.secure_url || item.mediaUrl || "";
      const mime = String(item.mime || item.type || item.mediaType || "");
      addCloudinaryAsset(assets, item.publicId || item.path || item.public_id, mime.startsWith("video") ? "video" : "image", url);
    }
  }
}

async function deleteCloudinaryAssets(assets) {
  cloudinaryConfig();
  for (const resourceType of ["image", "video"]) {
    for (const group of chunks([...assets[resourceType]], 100)) {
      if (!group.length) continue;
      await cloudinary.api.delete_resources(group, {
        resource_type: resourceType,
        type: "upload",
        invalidate: true,
      });
    }
  }
}

async function safeRecursiveDelete(ref) {
  try {
    if (typeof db.recursiveDelete === "function") {
      await db.recursiveDelete(ref);
    } else {
      await ref.delete();
    }
  } catch (error) {
    if (error?.code === 5 || String(error?.message || "").includes("NOT_FOUND")) return;
    throw error;
  }
}

async function queryDocs(collectionName, field, operator, value) {
  return db.collection(collectionName).where(field, operator, value).get();
}

async function queryGroupDocs(groupName, field, operator, value) {
  return db.collectionGroup(groupName).where(field, operator, value).get();
}

async function purgeAccount(uid, actor = "self") {
  const assets = { image: new Set(), video: new Set() };
  const refs = new Map();
  const addRef = (ref) => ref && refs.set(ref.path, ref);
  const postIds = [];
  const storyIds = [];
  const athleteIds = [];

  const exactPaths = [
    `usuarios/${uid}`,
    `perfis/${uid}`,
    `config_perfis/${uid}`,
    `solicitacoes_planos/${uid}`,
    `solicitacoes_exclusao/${uid}`,
    `solicitacoes_seguir/${uid}`,
    `bloqueios/${uid}`,
    `seguidores/${uid}`,
    `seguindo/${uid}`,
    `notificacoes/${uid}`,
    `salvos/${uid}`,
    `destaques/${uid}`,
    `upload_rate_limits/${uid}`,
  ];

  for (const itemPath of exactPaths) {
    const ref = db.doc(itemPath);
    addRef(ref);
    if (itemPath === `perfis/${uid}` || itemPath === `usuarios/${uid}`) {
      const snap = await ref.get().catch(() => null);
      if (snap?.exists) collectMedia(snap.data(), assets);
    }
  }

  const ownerQueries = [
    ["publicacoes", "ownerUid"],
    ["videos", "ownerUid"],
    ["stories", "ownerUid"],
    ["comentarios_publicacoes", "ownerUid"],
    ["comentarios", "ownerUid"],
    ["atletas", "ownerUid"],
    ["atletas_pendentes", "ownerUid"],
    ["equipes", "ownerUid"],
    ["equipes_pendentes", "ownerUid"],
    ["access_logs", "uid"],
    ["handles", "uid"],
    ["reivindicacoes_perfis", "solicitanteUid"],
    ["denuncias", "reportadoPorUid"],
    // Campeonatos e apoiadores só carregam ownerUid quando foram enviados por
    // uma conta logada (os envios antigos eram anônimos e não têm dono
    // identificável — esses permanecem como resíduo, ver POLITICA_MENORES.md
    // e o relatório do item 5). Os docs com ownerUid são excluídos aqui.
    ["campeonatos", "ownerUid"],
    ["campeonatos_pendentes", "ownerUid"],
    ["apoiadores", "ownerUid"],
    ["apoiadores_pendentes", "ownerUid"],
  ];

  for (const [collectionName, field] of ownerQueries) {
    const snap = await queryDocs(collectionName, field, "==", uid).catch((error) => {
      logger.warn("Falha ao localizar dados para exclusão", { uid, collectionName, error: error?.message });
      return null;
    });
    for (const docSnap of snap?.docs || []) {
      addRef(docSnap.ref);
      collectMedia(docSnap.data(), assets);
      if (collectionName === "publicacoes" || collectionName === "videos") postIds.push(docSnap.id);
      if (collectionName === "stories") storyIds.push(docSnap.id);
      if (collectionName === "atletas" || collectionName === "atletas_pendentes") athleteIds.push(docSnap.id);
    }
  }

  // Decisão consciente: a conversa inteira é excluída, mesmo que o outro
  // participante continue ativo. A exclusão de conta foi pedida como remoção
  // completa dos dados do usuário; anonimizar as mensagens deixaria uma cópia
  // parcial nas mãos do outro participante, o que contraria o pedido.
  const conversations = await queryDocs("conversas", "participants", "array-contains", uid).catch(() => null);
  for (const docSnap of conversations?.docs || []) {
    addRef(docSnap.ref);
    const messages = await docSnap.ref.collection("mensagens").get().catch(() => null);
    for (const message of messages?.docs || []) collectMedia(message.data(), assets);
  }

  // Curtidas DADAS pelo usuário em posts/vídeos de terceiros: ficam em
  // curtidas_publicacoes/{postId}/usuarios/{uid} (doc id = uid de quem
  // curtiu, campo uid = uid de quem curtiu). Não existe coleção
  // curtidas_perfis no app. A consulta de grupo abaixo ("usuarios", campo
  // "uid") já alcança esses docs; este bloco deixa a intenção explícita e
  // garante a remoção mesmo se o laço genérico mudar.
  const likesGiven = await queryGroupDocs("usuarios", "uid", "==", uid).catch(() => null);
  for (const docSnap of likesGiven?.docs || []) addRef(docSnap.ref);

  for (const field of ["uid", "viewerUid", "userUid"]) {
    const userGroup = await queryGroupDocs("usuarios", field, "==", uid).catch(() => null);
    for (const docSnap of userGroup?.docs || []) addRef(docSnap.ref);
  }

  for (const field of ["actorUid", "targetUid", "ownerUid"]) {
    const items = await queryGroupDocs("itens", field, "==", uid).catch(() => null);
    for (const docSnap of items?.docs || []) addRef(docSnap.ref);
  }

  for (const group of chunks([...new Set(postIds)], 30)) {
    if (!group.length) continue;
    const comments = await db.collection("comentarios_publicacoes").where("publicacaoId", "in", group).get().catch(() => null);
    for (const docSnap of comments?.docs || []) addRef(docSnap.ref);
    const saved = await db.collectionGroup("publicacoes").where("postId", "in", group).get().catch(() => null);
    for (const docSnap of saved?.docs || []) addRef(docSnap.ref);
    for (const postId of group) addRef(db.doc(`curtidas_publicacoes/${postId}`));
  }

  for (const storyId of [...new Set(storyIds)]) addRef(db.doc(`story_views/${storyId}`));

  for (const athleteId of [...new Set(athleteIds)]) {
    const comments = await db.collection("comentarios").where("atletaId", "==", athleteId).get().catch(() => null);
    for (const docSnap of comments?.docs || []) addRef(docSnap.ref);
    const reports = await db.collection("denuncias").where("alvoId", "==", athleteId).get().catch(() => null);
    for (const docSnap of reports?.docs || []) addRef(docSnap.ref);
  }

  const profileReports = await db.collection("denuncias").where("alvoId", "==", uid).get().catch(() => null);
  for (const docSnap of profileReports?.docs || []) addRef(docSnap.ref);

  // Limpeza de mídia é best-effort: se o Cloudinary ou o Storage falhar
  // (ex.: secrets do Cloudinary ausentes — cloudinaryConfig() lança
  // failed-precondition), a falha é registrada e a exclusão da conta
  // CONTINUA. Antes, essa falha abortava o purge inteiro e deixava a conta
  // presa com uma solicitação pendente. Mídias órfãs podem ser limpas depois.
  let mediaWarning = null;
  try {
    await deleteCloudinaryAssets(assets);
  } catch (error) {
    mediaWarning = "cloudinary";
    logger.warn("Falha ao excluir mídia do Cloudinary (exclusão da conta continua)", { uid, actor, error: error?.message });
  }

  try {
    for (const ref of refs.values()) await safeRecursiveDelete(ref);
    await storage.bucket().deleteFiles({ prefix: `usuarios/${uid}/` }).catch((error) => {
      if (error?.code === 404) return;
      mediaWarning = mediaWarning ? `${mediaWarning}+storage` : "storage";
      logger.warn("Falha ao excluir arquivos do Storage (exclusão da conta continua)", { uid, actor, error: error?.message });
    });
    await auth.deleteUser(uid);
    logger.info("Conta excluída", {
      uid,
      actor,
      deletedRefs: refs.size,
      images: assets.image.size,
      videos: assets.video.size,
      mediaCleanup: mediaWarning ? "parcial" : "ok",
      mediaWarning,
    });
    return {
      ok: true,
      deleted: true,
      deletedRefs: refs.size,
      deletedImages: assets.image.size,
      deletedVideos: assets.video.size,
      mediaCleanup: mediaWarning ? "parcial" : "ok",
      mediaWarning,
    };
  } catch (error) {
    logger.error("Falha na exclusão da conta", { uid, actor, error: error?.message });
    throw new HttpsError("internal", "A exclusão não foi concluída. A equipe técnica poderá finalizar a remoção com segurança.");
  }
}

exports.deleteMyAccount = onCall(
  {
    enforceAppCheck: true,
    consumeAppCheckToken: true,
    secrets: [CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET],
    timeoutSeconds: 300,
    memory: "1GiB",
  },
  async (request) => {
    const uid = requireUser(request);
    const email = String(request.auth.token?.email || "").trim().toLowerCase();
    if (email === OWNER_EMAIL || request.auth.token?.admin === true) {
      throw new HttpsError("failed-precondition", "A conta administrativa principal não pode ser excluída por este fluxo.");
    }
    if (String(request.data?.confirmation || "").trim().toUpperCase() !== "EXCLUIR") {
      throw new HttpsError("invalid-argument", "Confirme a exclusão digitando EXCLUIR.");
    }
    return purgeAccount(uid, "self");
  }
);

exports.adminDeleteAccount = onCall(
  {
    enforceAppCheck: true,
    consumeAppCheckToken: true,
    secrets: [CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET],
    timeoutSeconds: 300,
    memory: "1GiB",
  },
  async (request) => {
    requireUser(request);
    const requesterEmail = String(request.auth.token?.email || "").trim().toLowerCase();
    const isAdmin = request.auth.token?.admin === true || requesterEmail === OWNER_EMAIL;
    if (!isAdmin) throw new HttpsError("permission-denied", "Apenas a administração pode concluir esta exclusão.");

    const targetUid = String(request.data?.uid || "").trim();
    if (!targetUid) throw new HttpsError("invalid-argument", "UID da conta não informado.");
    if (String(request.data?.confirmation || "").trim().toUpperCase() !== "EXCLUIR") {
      throw new HttpsError("invalid-argument", "Confirmação inválida.");
    }

    const target = await auth.getUser(targetUid).catch((error) => {
      if (error?.code === "auth/user-not-found") return null;
      throw error;
    });
    if (String(target?.email || "").trim().toLowerCase() === OWNER_EMAIL) {
      throw new HttpsError("failed-precondition", "A conta administrativa principal não pode ser excluída.");
    }

    return purgeAccount(targetUid, `admin:${request.auth.uid}`);
  }
);

