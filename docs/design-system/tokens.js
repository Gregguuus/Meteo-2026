// AZUR — tokens utilisables en JS (miroir de tokens.css : garder synchronisés)
export const TEMP_STOPS = [
  [-10, "#5b2a86"], [-5, "#3a4fb5"], [0, "#3b88e0"], [3, "#5bb6f0"], [6, "#8fd5f0"], [9, "#bfe8d8"],
  [12, "#dfeea0"], [15, "#f4e26a"], [20, "#f7b84a"], [25, "#f2872f"], [30, "#e4552b"], [35, "#c4242b"], [40, "#8a1030"],
];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Couleur de l'échelle de températures, interpolée linéairement. */
export function tempColor(t) {
  if (t == null || Number.isNaN(t)) return "transparent";
  const S = TEMP_STOPS;
  if (t <= S[0][0]) return S[0][1];
  if (t >= S[S.length - 1][0]) return S[S.length - 1][1];
  let i = 1; while (t > S[i][0]) i++;
  const [t0, c0] = S[i - 1], [t1, c1] = S[i], k = (t - t0) / (t1 - t0), a = hex(c0), b = hex(c1);
  return "rgb(" + a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(",") + ")";
}
/** Texte lisible (noir/blanc) sur une couleur de l'échelle. */
export function tempInk(t) { return t != null && t > 8 && t < 27 ? "#1a2230" : "#fff"; }
export const VIGILANCE = { 1: ["vert", "Pas de vigilance particulière"], 2: ["jaune", "Soyez attentif"], 3: ["orange", "Soyez très vigilant"], 4: ["rouge", "Vigilance absolue"] };
export const COND = {
  soleil: ["☀️", "Soleil", "--c-soleil"], voile: ["⛅️", "Voilé", "--c-voile"], nuageux: ["☁️", "Nuageux", "--c-nuageux"],
  pluie: ["🌧️", "Pluie", "--c-pluie"], orage: ["⛈️", "Orage", "--c-orage"], neige: ["❄️", "Neige", "--c-neige"],
  brouillard: ["🌫️", "Brouillard", "--c-brouillard"], vent: ["💨", "Vent", "--c-vent"], humide: ["💧", "Humide", "--c-pluie"],
};
/** Condition dominante d'une liste de tags (priorité météo). */
export function dominant(tags = []) {
  for (const k of ["neige", "orage", "pluie", "brouillard", "nuageux", "voile", "soleil", "humide", "vent"]) if (tags.includes(k)) return k;
  return null;
}
