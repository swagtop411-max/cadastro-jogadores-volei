// Tabela única de pontos por colocação em campeonatos.
// Fonte única usada por ranking.js, perfil.js e meu-perfil.js
// (antes cada um tinha a sua cópia, com divergências).
//
// Regras (confirmadas no código anterior):
//   1º lugar = 100 · 2º = 80 · 3º = 65 · 4º = 55
//   5º ao 8º = 40 · 9º ao 20º = 25
//   outras participações registradas = 10 · sem colocação = 0
export const PONTOS_POR_COLOCACAO = Object.freeze([
  { de: 1, ate: 1, pontos: 100 },
  { de: 2, ate: 2, pontos: 80 },
  { de: 3, ate: 3, pontos: 65 },
  { de: 4, ate: 4, pontos: 55 },
  { de: 5, ate: 8, pontos: 40 },
  { de: 9, ate: 20, pontos: 25 }
]);

const norm = value =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");

// Pontos de uma colocação ("1º lugar", "2º", "campeão", ...).
// A colocação é lida no início do texto: "vice-campeão" não vale 100.
export function pontosColocacao(value) {
  const s = norm(value);
  if (/^(1|1º|1o|1°|primeiro|campeao|campeão)(\s|$)/.test(s)) return 100;
  if (/^(2|2º|2o|2°|segundo)(\s|$)/.test(s)) return 80;
  if (/^(3|3º|3o|3°|terceiro)(\s|$)/.test(s)) return 65;
  if (/^(4|4º|4o|4°|quarto)(\s|$)/.test(s)) return 55;
  if (/^(5|6|7|8)(º|o|°)?(\s|$)/.test(s)) return 40;
  if (/^(9|10|11|12|13|14|15|16|17|18|19|20)(º|o|°)?(\s|$)/.test(s)) return 25;
  return s ? 10 : 0;
}
