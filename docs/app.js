// Météo Veille — application statique (aucune dépendance). Données : data/journal.json, data/veille/latest.json
import { tempColor, tempInk, COND, dominant, VIGILANCE } from "./design-system/tokens.js";

/* ------------------------------------------------------------------ utilitaires */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const num = (t, d = 0) => (t == null || Number.isNaN(t) ? "–" : (Math.round(t * 10 ** d) / 10 ** d).toFixed(d).replace(".", ",").replace("-", "−"));
const deg = (t, d = 0) => (t == null ? "–" : num(t, d) + "°");
const pct = (p) => (p == null ? "–" : Math.round(p * 100) + " %");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const dt = (d) => new Date(d + "T12:00:00");
const mean = (a) => { a = a.filter((x) => x != null); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 2 ? "à l'instant" : m < 90 ? `il y a ${m} min` : m < 2880 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
const SITES = { vo: { label: "Val-d'Oise", sub: "Domont", lat: 49.0344, lon: 2.3416, dept: "95" }, paris: { label: "Paris", sub: "", lat: 48.8566, lon: 2.3522, dept: "75" } };
const I = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>',
  veille: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.5 5l2.5 2.5L14.5 5M9.5 19l2.5-2.5 2.5 2.5"/></svg>',
  journal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  bilan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4M4 20h16"/><path d="M8 15l3-4 3 2 4-6"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2l5 5-5 5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 21s7-6.2 7-11.2A7 7 0 0 0 5 9.8C5 14.800 12 21 12 21z"/><circle cx="12" cy="10" r="2.5"/></svg>',
};
const cond = (k) => COND[k] || ["", "", ""];
const tmp = (t, d = 0) => (t == null ? '<span class="tmp">–</span>' : `<span class="tmp" style="--c:${tempColor(t)};--ink-c:${tempInk(t)}">${num(t, d)}°</span>`);

/* ------------------------------------------------------------------ état & données */
const S = { analyse: null, tab: store.get("tab", "today"), site: store.get("site", "vo"), journal: [], veille: null, live: {}, month: null, by: "2026", sheet: null };
const extra = () => store.get("mj-extra", {});
const allDays = () => { const m = new Map(S.journal.map((r) => [r.d, r])); for (const [d, r] of Object.entries(extra())) m.set(d, r); return [...m.values()].sort((a, b) => (a.d < b.d ? -1 : 1)); };
async function load() {
  const [j, v, a] = await Promise.all([fetch("data/journal.json").then((r) => r.json()).catch(() => []), fetch("data/veille/latest.json").then((r) => (r.ok ? r.json() : null)).catch(() => null), fetch("data/analyse.json").then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
  S.journal = j; S.veille = v; S.analyse = a;
  const last = allDays().at(-1); S.month = (last?.d || new Date().toISOString().slice(0, 10)).slice(0, 7);
}
const WMO = (c) => (c === 0 ? "soleil" : c <= 2 ? "voile" : c === 3 ? "nuageux" : c <= 48 ? "brouillard" : c <= 67 || (c >= 80 && c <= 82) ? "pluie" : c <= 77 || c === 85 || c === 86 ? "neige" : "orage");
async function live(site) {
  const key = "live-" + site, c = store.get(key, null);
  if (c && Date.now() - c.ts < 10 * 60e3) return c.data;
  const s = SITES[site];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code,snowfall_sum,precipitation_sum&timezone=Europe/Paris&forecast_days=8`;
  try { const data = await (await fetch(url)).json(); if (!data.current) throw 0; store.set(key, { ts: Date.now(), data }); return data; } catch { return c?.data || null; }
}
const vig = () => S.veille?.sections?.vig;
const sigs = () => S.veille?.signals || [];
const sig = (id) => sigs().find((x) => x.id === id);

/* ------------------------------------------------------------------ graphiques SVG */
function chart({ w = 340, h = 180, n, series = [], bands = [], hlines = [], xlab = () => "", xticks = [], yPad = 1, yFix, id = "c" }) {
  const L = 30, R = 8, T = 8, B = 20, W = w - L - R, H = h - T - B;
  let vals = []; series.forEach((s) => s.v.forEach((x) => x != null && vals.push(x))); bands.forEach((b) => b.v.forEach((x) => x && x.forEach((y) => y != null && vals.push(y)))); hlines.forEach((l) => vals.push(l.y));
  if (!vals.length) return '<div class="empty">Pas de données</div>';
  let lo = yFix ? yFix[0] : Math.floor(Math.min(...vals) - yPad), hi = yFix ? yFix[1] : Math.ceil(Math.max(...vals) + yPad);
  const step = [1, 2, 5, 10, 20].find((s) => (hi - lo) / s <= 6) || 20; lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (i) => L + (n <= 1 ? W / 2 : (i / (n - 1)) * W), Y = (v) => T + H - ((v - lo) / (hi - lo)) * H;
  let g = "";
  for (let y = lo; y <= hi; y += step) g += `<line class="grid" x1="${L}" x2="${w - R}" y1="${Y(y)}" y2="${Y(y)}"/><text x="${L - 4}" y="${Y(y) + 3}" text-anchor="end">${y}</text>`;
  xticks.forEach((i) => (g += `<text x="${X(i)}" y="${h - 5}" text-anchor="middle">${xlab(i)}</text>`));
  hlines.forEach((l) => (g += `<line x1="${L}" x2="${w - R}" y1="${Y(l.y)}" y2="${Y(l.y)}" stroke="${l.color || "var(--cold)"}" stroke-width="1" stroke-dasharray="${l.dash || "4 3"}"/>`));
  bands.forEach((b) => { const up = [], dn = []; b.v.forEach((x, i) => { if (x && x[0] != null && x[1] != null) { up.push(`${X(i)},${Y(x[1])}`); dn.unshift(`${X(i)},${Y(x[0])}`); } }); if (up.length) g += `<polygon points="${up.concat(dn).join(" ")}" fill="${b.color}" opacity="${b.opacity ?? 0.22}"/>`; });
  series.forEach((s) => {
    if (s.dots) s.v.forEach((v, i) => { if (v != null) g += `<circle cx="${X(i)}" cy="${Y(v)}" r="${s.r || 1.8}" fill="${s.color === "temp" ? tempColor(v) : s.color}" opacity="${s.opacity ?? 0.9}"/>`; });
    else { let d = "", pen = false; s.v.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; }); g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-linecap="round" stroke-linejoin="round" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""}/>`; }
  });
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Graphique">${g}</svg>`;
}
const movavg = (a, k = 7) => a.map((_, i) => { const w = a.slice(Math.max(0, i - k + 1), i + 1).filter((x) => x != null); return w.length >= Math.ceil(k / 2) ? mean(w) : null; });

/* ------------------------------------------------------------------ statistiques du journal */
function stats(recs, local = true) {
  const R = local ? recs.filter((r) => !r.away) : recs;
  const am = R.filter((r) => r.am.t != null && !r.am.u && !r.approx).map((r) => r.am.t), pm = R.filter((r) => r.pm.t != null && !r.approx).map((r) => r.pm.t);
  const has = (r, ks) => ks.some((k) => r.am.c?.includes(k) || r.pm.c?.includes(k));
  const minr = R.filter((r) => r.am.t != null && !r.am.u).sort((a, b) => a.am.t - b.am.t)[0], maxr = R.filter((r) => r.pm.t != null).sort((a, b) => b.pm.t - a.pm.t)[0];
  return { n: R.length, am: mean(am), pm: mean(pm), gel: R.filter((r) => r.am.t != null && !r.am.u && r.am.t <= 0).length, h30: R.filter((r) => r.pm.t >= 30).length, h35: R.filter((r) => r.pm.t >= 35).length,
    pluie: R.filter((r) => has(r, ["pluie", "orage"])).length, neige: R.filter((r) => has(r, ["neige"])).length, minr, maxr };
}

/* ------------------------------------------------------------------ onglet « Aujourd'hui » */
const todayLong = () => { const d = new Date(); return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`; };
function alertsHTML(max = 2) {
  const a = (S.veille?.alerts || []).slice(0, max);
  return a.map((x) => `<div class="card alert ${/froid|neige|vortex|NAO|saison/i.test(x.title) ? "cold" : ""}" style="margin-bottom:12px"><div><b>${esc(x.title)}</b><span>${esc(x.body)}</span></div></div>`).join("");
}
function vigHTML() {
  const v = vig(), dept = SITES[S.site].dept, d = v?.depts?.[dept];
  if (!d) return "";
  const order = ["grand froid", "neige / verglas", "vent", "pluie", "orages"];
  const cell = (n) => { const o = d[n]; if (!o) return ""; const b = (c) => `<span class="vig l${c}">${VIGILANCE[c][0]}</span>`; return `<div><small>${esc(n)}</small><div style="display:flex;gap:6px;flex-wrap:wrap"><span class="muted" style="font-size:12px;align-self:center">auj.</span>${b(o.J)}<span class="muted" style="font-size:12px;align-self:center">demain</span>${b(o.J1)}</div></div>`; };
  const cells = order.filter((n) => d[n]).slice(0, 4).map(cell).join("");
  return `<div class="sec">Vigilance Météo-France<span class="muted" style="font-size:13px;font-weight:400">${SITES[S.site].dept === "95" ? "Val-d'Oise (95)" : "Paris (75)"}</span></div><div class="card"><div class="vig-grid">${cells}</div><div class="status-line">Bulletin du ${esc((v.product || "").replace("T", " ").slice(0, 16))} UTC · source officielle (données ouvertes)</div></div>`;
}
function riskHTML() {
  const ei = S.veille?.ens_info, ens = S.veille?.sections?.ens?.sites;
  if (!ei || !ens) return "";
  const row = (lab, f) => `<tr><td>${lab}</td><td>${f("paris")}</td><td>${f("vo")}</td></tr>`;
  const pool = (s) => ens[s].pool;
  const nxt = (s, k, a, b) => Math.max(0, ...pool(s).slice(a, b).map((x) => x[k] || 0));
  return `<div class="sec">Gel et neige · 10 jours</div><div class="card"><table class="cmp risk"><thead><tr><th></th><th>Paris</th><th>Val-d'Oise</th></tr></thead><tbody>
    ${row("Tmin médiane la plus basse", (s) => tmp(ei[s].tmin_med_min, 1))}
    ${row("Nuits à gel médian", (s) => `<b>${ei[s].n_gel_med}</b> / 10`)}
    ${row("Prob. de gel max", (s) => pct(ei[s].p_gel_max))}
    ${row("Gel fort (≤ −3 °C) max", (s) => pct(ei[s].p_gel3_max))}
    ${row("Neige ≥ 1 cm, max J+1→7", (s) => pct(ei[s].p_snow_max))}</tbody></table></div>
    <p class="foot">${ens.vo.members ? Object.values(ens.vo.members).reduce((a, b) => a + b, 0) : "82"} membres (ECMWF + GEFS). Les modèles à 25 km ne résolvent pas l'îlot de chaleur urbain : l'écart Paris / Val-d'Oise affiché vient surtout de l'altitude. La nuit, Paris est en moyenne ≈ 2,5 °C plus doux que la campagne voisine (Météo-France / APC) — lire Paris comme un cas plus doux que le calcul.</p>`;
}
async function viewToday() {
  const s = SITES[S.site], d = S.live[S.site] || (S.live[S.site] = await live(S.site));
  const seg = `<div class="seg">${Object.entries(SITES).map(([k, v]) => `<button class="${k === S.site ? "on" : ""}" data-a="site" data-v="${k}">${v.label}</button>`).join("")}</div>`;
  let hero;
  if (d) {
    const c = d.current, cd = WMO(c.weather_code), hrs = d.hourly.time.map((t, i) => ({ t, v: d.hourly.temperature_2m[i], c: d.hourly.weather_code[i] })).filter((x) => new Date(x.t) >= new Date(Date.now() - 3600e3)).slice(0, 9);
    const mins = d.daily.temperature_2m_min, tm = d.daily.time;
    const fr = tm.map((x, i) => ({ d: x, lo: mins[i], sn: d.daily.snowfall_sum[i] })).slice(0, 4).find((x) => x.lo <= 0);
    const snow = d.daily.snowfall_sum.slice(0, 4).some((x) => x > 0);
    const tip = fr ? `<b>Gelée prévue ${fr.d === tm[0] ? "aujourd'hui" : fr.d === tm[1] ? "demain" : JOURS[dt(fr.d).getDay()]}</b> : minimale ${num(fr.lo, 1)} °C${snow ? " · neige possible" : ""}.` : snow ? "<b>Neige possible</b> dans les 4 prochains jours." : "Pas de gel annoncé dans les 4 prochains jours.";
    hero = `<div class="hero"><div class="placeline"><div class="place">${I.pin}${esc(s.label)}${s.sub ? " · " + s.sub : ""}</div><span class="live">en direct · Open-Meteo</span></div>
      <div class="now"><div><div class="temp">${num(c.temperature_2m)}°</div><div class="cond">${cond(cd)[1]}</div></div><div class="emo">${cond(cd)[0]}</div></div>
      <div class="metrics"><div><small>Ressenti</small><b>${num(c.apparent_temperature)}°</b></div><div><small>Vent</small><b>${num(c.wind_speed_10m)} km/h</b></div><div><small>Humidité</small><b>${num(c.relative_humidity_2m)} %</b></div></div>
      <div class="tip"><span>${tip}</span></div>
      <div class="hours">${hrs.map((x) => `<div><i>${new Date(x.t).getHours()} h</i><span>${cond(WMO(x.c))[0]}</span><b>${num(x.v)}°</b></div>`).join("")}</div>${seg}</div>`;
  } else {
    const l = allDays().at(-1);
    hero = `<div class="hero"><div class="place">${I.pin}${esc(s.label)}</div><div class="now"><div><div class="temp">${num(l?.pm.t ?? l?.am.t)}°</div><div class="cond">Dernière note du journal · ${l ? l.d : ""}</div></div></div><div class="tip">${window.canGrant?.() ? `<span>Météo en direct : <button class="lnk" data-a="remote">autoriser l'accès réseau de l'app</button></span>` : "Hors ligne : prévisions en direct indisponibles."}</div>${seg}</div>`;
  }
  let days = "";
  if (d) {
    const lo = Math.min(...d.daily.temperature_2m_min), hi = Math.max(...d.daily.temperature_2m_max), sc = (t) => ((t - lo) / (hi - lo || 1)) * 100;
    days = `<div class="sec">Prévisions · 7 jours</div><div class="group plain">${d.daily.time.slice(1, 8).map((x, i) => { const a = d.daily.temperature_2m_min[i + 1], b = d.daily.temperature_2m_max[i + 1], c = WMO(d.daily.weather_code[i + 1]); return `<div class="dayrow"><b>${JOURS[dt(x).getDay()]} ${dt(x).getDate()}</b><span class="em">${cond(c)[0]}</span><span class="lo">${num(a)}°</span><div class="range"><i style="left:${sc(a)}%;right:${100 - sc(b)}%;--a:${tempColor(a)};--b:${tempColor(b)}"></i></div><span class="hi">${num(b)}°</span></div>`; }).join("")}</div><p class="foot">Modèle Open-Meteo « best match », maille ≈ 10 km.</p>`;
  }
  const hl = S.veille?.headline;
  const veilleCard = hl ? `<div class="sec">Veille froid</div><div class="group"><button class="row" data-a="tab" data-v="veille"><div class="ic" style="background:var(--cold)">${I.veille}</div><div class="main"><div class="t">${esc(hl.label)}</div><div class="s">Score ${hl.score}/100 · mis à jour ${ago(S.veille.generated)}</div></div>${I.chev}</button></div>` : "";
  return `<div class="lt"><div><div class="eyebrow">${todayLong()}</div><h1>Aujourd'hui</h1></div><button class="icon-btn" data-a="settings" aria-label="Réglages">${I.gear}</button></div>${alertsHTML()}${hero}${veilleCard}${vigHTML()}${riskHTML()}${days}`;
}

/* ------------------------------------------------------------------ onglet « Veille » */
const EXPLAIN = {
  ens: ["Ensembles ECMWF (51) + GEFS (31)", "Chaque modèle est lancé de nombreuses fois avec de petites différences initiales. La part des membres qui prévoit un gel ou de la neige est une probabilité, pas une certitude. « Gelées probables » = au moins 2 nuits où la Tmin médiane est ≤ 0 °C ; « vague de froid probable » = ≥ 3 jours de suite avec Tmin médiane ≤ −2 °C et Tmax ≤ 4 °C. Ces seuils sont des repères maison, pas ceux de Météo-France. Limites : maille ≈ 25 km (pas d'îlot de chaleur urbain), dispersion forte au-delà de J+7."],
  nao_ao: ["NAO · AO", "L'Oscillation nord-atlantique (NAO) et l'Oscillation arctique (AO) décrivent la force du flux d'ouest. En phase négative, les vents d'ouest faiblissent et les vents d'est/nord-est sont plus fréquents : de l'air froid peut atteindre l'Europe (Met Office). Indices journaliers NOAA/CPC ; on lit la moyenne sur 5 jours et la prévision GEFS. Alerte : moyenne ≤ −1,5. Relation statistique, jamais automatique."],
  strat: ["Vortex polaire · réchauffement stratosphérique", "Un réchauffement stratosphérique soudain « majeur » est défini par l'inversion du vent zonal moyen à 60 °N et 10 hPa (Charlton & Polvani 2007 ; Butler et al. 2015 ; Baldwin et al. 2021). Le 10 hPa n'étant pas disponible gratuitement en prévision, cette appli suit un proxy à 30 hPa (GFS) : vent zonal sur 8 points à 60 °N et température sur 4 points à 85 °N. À confirmer sur 10 hPa avant toute conclusion. Un vortex perturbé augmente la probabilité de froid en Europe dans les semaines suivantes, sans garantie."],
  seas5: ["ECMWF SEAS5 · saisonnier", "51 membres, maille ≈ 36 km, nouvelle prévision chaque mois. Les anomalies sont calculées par rapport à la climatologie du modèle lui-même. À lire comme une tendance de fond (hiver plutôt doux ou froid), jamais comme une prévision d'épisodes : la dispersion entre membres est grande. Alerte : changement de ≥ 0,8 K d'un mois à l'autre ou passage sous −0,3 K."],
  enso: ["ENSO · El Niño", "Indice Niño 3.4 (NOAA/CPC, mensuel). Le lien avec l'hiver européen existe via la stratosphère (tendance vers une NAO négative en fin d'hiver : Ineson & Scaife 2009 ; Brönnimann 2007) mais il est faible, variable, et récemment remis en question. Indicateur de contexte : pas de seuil d'alerte."],
  sst: ["Atlantique Nord · SST", "Température de surface de l'océan (NOAA OISST v2.1, zone 45–60 °N / 50–15 °O), comparée à la moyenne 1991–2020 du même jour. Indicateur de contexte à l'échelle saisonnière : pas de seuil d'alerte. Si la série n'est pas à jour, l'appli affiche « indisponible » plutôt qu'une valeur périmée."],
  jet: ["Jet-stream (250 hPa)", "Un jet rapide et zonal apporte l'air océanique doux. Un jet affaibli, dévié vers le sud ou très ondulé favorise blocages et descentes d'air froid. Lecture indicative : maximum de vent sur une grille de 5° (40–60 °N, 50–5 °O) à partir de GFS."],
  vigilance: ["Bulletins Météo-France", "Vigilance officielle par département (données ouvertes, mises à jour deux fois par jour) : grand froid, neige/verglas, etc. Alerte à partir d'orange. Les bulletins Copernicus (C3S) mensuels sont à consulter sur leur site."],
};
const SRC = {
  ens: [["Open-Meteo · API ensembles", "https://open-meteo.com/en/docs/ensemble-api"]], nao_ao: [["NOAA CPC · fichiers NAO/AO", "https://ftp.cpc.ncep.noaa.gov/cwlinks/"], ["Met Office · NAO", "https://www.metoffice.gov.uk/services/government/contingency-planners/seasonal-forecasts-and-climate-drivers-resources"]],
  strat: [["Baldwin et al. 2021, Rev. Geophys.", "https://edwinpgerber.github.io/files/baldwin_etal-RG-2021.pdf"], ["Butler et al. 2017, compendium SSW", "https://essd.copernicus.org/articles/9/63/2017/"]],
  seas5: [["ECMWF · prévisions saisonnières", "https://www.ecmwf.int/en/forecasts/documentation-and-support/seasonal"], ["Open-Meteo · API saisonnière", "https://open-meteo.com/en/docs/seasonal-forecast-api"]],
  enso: [["NOAA CPC · indices Niño", "https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices"]], sst: [["NOAA OISST v2.1 (ERDDAP)", "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg_LonPM180.html"]],
  jet: [["Open-Meteo · GFS", "https://open-meteo.com/en/docs/gfs-api"]], vigilance: [["Opendatasoft · vigilance", "https://public.opendatasoft.com/explore/dataset/weatherref-france-vigilance-meteo-departement/"], ["Météo-France", "https://meteofrance.com/"], ["Copernicus Climate Change Service", "https://climate.copernicus.eu/"]],
};
const SIGICON = { ens: "#0b64c8", nao_ao: "#5b6bd6", strat: "#6b4fbf", seas5: "#2a86d8", enso: "#e4552b", sst: "#1fa3b8", jet: "#4fb3bf", vigilance: "#31aa35" };
const SIGEMO = { ens: "🌡️", nao_ao: "🧭", strat: "🌀", seas5: "📅", enso: "🌊", sst: "🌡", jet: "💨", vigilance: "🛡️" };
function ensChart() {
  const e = S.veille?.sections?.ens?.sites; if (!e) return "";
  const vo = e.vo.pool, pa = e.paris.pool, n = vo.length;
  return `<div class="card pad">${chart({ n, bands: [{ v: vo.map((x) => [x.tmin[0], x.tmin[2]]), color: "#0b64c8" }, { v: pa.map((x) => [x.tmin[0], x.tmin[2]]), color: "#e4552b", opacity: 0.14 }],
    series: [{ v: vo.map((x) => x.tmin[1]), color: "#0b64c8" }, { v: pa.map((x) => x.tmin[1]), color: "#e4552b" }, { v: e.vo.ecmwf.map((x) => x.tmin[1]), color: "#0b64c8", dash: "2 3", width: 1.3 }, { v: e.vo.gefs.map((x) => x.tmin[1]), color: "#6b4fbf", dash: "2 3", width: 1.3 }],
    hlines: [{ y: 0 }], xticks: [0, 4, 8, 12].filter((i) => i < n), xlab: (i) => { const d = dt(vo[i].d); return `${JOURS[d.getDay()]} ${d.getDate()}`; } })}
    <div class="legendrow"><span><i style="background:#0b64c8"></i>Val-d'Oise (médiane, 10–90 %)</span><span><i style="background:#e4552b"></i>Paris</span><span><i style="background:#0b64c8;opacity:.6"></i>ECMWF</span><span><i style="background:#6b4fbf"></i>GEFS</span></div></div>`;
}
function analyseHTML() {
  const A = S.analyse; if (!A) return "";
  const col = { "confirmé": "ok", "non vérifié": "mid" }, cls = (st) => (st.startsWith("confirmé") ? "ok" : st.startsWith("non") ? "mid" : "info");
  return `<div class="sec">Analyse du jour<span class="muted" style="font-size:13px;font-weight:400">${esc(ago(A.generated))}</span></div><div class="card pad"><p style="margin:0 0 8px">${esc(A.summary)}</p>
  ${A.alert?.level ? `<p><b>Alerte niveau ${A.alert.level} :</b> ${esc(A.alert.reason)}</p>` : `<p class="small" style="margin:0 0 8px">${esc(A.alert?.reason || "")}</p>`}
  <button class="row" data-a="analyse" style="padding:8px 0"><div class="main"><div class="t">Vérifications et sources (${(A.checks || []).length})</div></div>${I.chev}</button></div>`;
}
function openAnalyse() {
  const A = S.analyse; if (!A) return;
  openSheet(`<div class="sheet-head"><span></span><h2>Analyse du jour</h2><button class="r" data-a="close">OK</button></div>
  <div class="card pad"><p style="margin:0">${esc(A.summary)}</p></div>
  <h3>Vérifications</h3><div class="group plain">${(A.checks || []).map((c) => `<a class="row srcrow" style="align-items:flex-start" href="${esc(c.url)}" target="_blank" rel="noopener"><div class="main"><div class="t" style="white-space:normal">${esc(c.claim)}</div><div class="s">${esc(c.source)}<br>${esc(c.note || "")}</div></div><span class="chk ${c.status.startsWith("confirmé") ? "ok" : c.status.startsWith("non") ? "mid" : "info"}">${esc(c.status.split(" (")[0])}</span></a>`).join("")}</div>
  <h3>Implications</h3><div class="card pad"><div class="kv"><span>Paris</span><span style="text-align:right">${esc(A.implications?.paris || "–")}</span><span>Val-d'Oise</span><span style="text-align:right">${esc(A.implications?.val_d_oise || "–")}</span></div></div>
  ${(A.watch || []).length ? `<h3>À surveiller</h3><div class="group plain">${A.watch.map((w) => `<div class="row"><div class="main"><div class="t" style="white-space:normal">${esc(w)}</div></div></div>`).join("")}</div>` : ""}
  <p class="foot">Rédigé par Claude à partir de sources publiques. Les affirmations marquées « non vérifié » ne sont pas confirmées par une source officielle.</p>`);
}
function viewVeille() {
  const V = S.veille;
  if (!V) return `<div class="lt"><h1>Veille</h1></div><div class="card empty">La veille n'a pas encore tourné.<br>Active le workflow « Veille froid » dans GitHub Actions (voir README).</div>`;
  const hl = V.headline, lvl = Math.min(4, Math.round(hl.score / 25));
  const stale = Object.entries(V.status).filter(([, v]) => !v.ok);
  const al = V.alerts.length ? V.alerts.map((x) => `<div class="card alert ${x.sev >= 3 ? "" : "cold"}" style="margin-bottom:10px"><div><b>${esc(x.title)}</b><span>${esc(x.body)}<br>Depuis le ${esc(x.since.slice(0, 10))}${x.new ? " · nouveau" : ""}</span></div></div>`).join("") : `<div class="card"><div class="row"><div class="ic" style="background:var(--vig-1)">✓</div><div class="main"><div class="t">Aucune alerte significative</div><div class="s">Rien n'est envoyé tant qu'aucun seuil n'est franchi.</div></div></div></div>`;
  const list = V.signals.map((x) => `<button class="row" data-a="sig" data-v="${x.id}"><div class="ic" style="background:${SIGICON[x.id]}">${SIGEMO[x.id]}</div><div class="main"><div class="t">${esc(x.label)}</div><div class="s">${x.ok ? esc(x.state) + (x.detail ? " · " + esc(x.detail) : "") : '<span class="stale">Source indisponible</span>'}</div></div>${x.info ? "" : `<span class="meter" data-l="${x.level}"><i></i><i></i><i></i><i></i></span>`}${I.chev}</button>`).join("");
  const diff = (V.diff || []).map((x) => `<tr><td>${esc(x.label)}</td><td>${x.prev == null ? "–" : num(x.prev, x.unit === "" && Math.abs(x.cur) <= 1 && x.k.startsWith("p_") ? 2 : 1)}</td><td><b>${num(x.cur, x.k.startsWith("p_") ? 2 : 1)}</b></td><td>${x.delta == null ? "–" : `<span class="delta ${x.delta < 0 ? "dn" : x.delta > 0 ? "up" : ""}">${x.delta > 0 ? "+" : ""}${num(x.delta, x.k.startsWith("p_") ? 2 : 1)}</span>`}</td></tr>`).join("");
  const runs = (V.runs || []).filter((r) => r.series.startsWith("vo")).map((r) => `<tr><td>${r.series.includes("ecmw") ? "ECMWF" : "GFS"} · ${dt(r.d).getDate()}/${dt(r.d).getMonth() + 1}</td><td>${num(r.prev, 1)}</td><td><b>${num(r.cur, 1)}</b></td><td><span class="delta ${r.delta < 0 ? "dn" : r.delta > 0 ? "up" : ""}">${r.delta > 0 ? "+" : ""}${num(r.delta, 1)}</span></td></tr>`).join("");
  return `<div class="lt"><div><div class="eyebrow">Île-de-France · Paris / Val-d'Oise</div><h1>Veille</h1></div><button class="icon-btn" data-a="settings" aria-label="Réglages">${I.gear}</button></div>
  <div class="card pad"><div class="eyebrow">Signal froid</div><div class="big">${esc(hl.label)}</div><span class="meter" data-l="${lvl}"><i></i><i></i><i></i><i></i></span>
  <p class="foot" style="margin:10px 0 0">Score ${hl.score}/100 · mise à jour ${ago(V.generated)}${stale.length ? ` · <span class="stale">${stale.length} source(s) indisponible(s)</span>` : ""}</p></div>
  ${analyseHTML()}<div class="sec">Alertes</div>${al}
  <div class="sec">Indicateurs</div><div class="group">${list}</div>
  <p class="foot">Le score pondère ensembles 40 %, NAO/AO 15 %, vortex 15 %, jet 10 %, SEAS5 10 %, vigilance 10 %. ENSO et SST sont affichés pour contexte, sans poids.</p>
  <div class="sec">Minimales · 15 jours</div>${ensChart()}
  ${(() => { const c = V.sections?.ens?.calib; if (!c) return ""; const sg = (x) => (x > 0 ? "+" : "") + num(x, 1); return `<div class="sec">Calibration sur ton journal</div><div class="card pad"><div class="kv"><span>Matin, toutes saisons (${c.n} jours)</span><span>${sg(c.bias_all)} °C</span><span>Nuits froides (${c.n_cold} jours)</span><span>${sg(c.bias_cold)} °C</span><span>Dispersion typique, nuits froides</span><span>± ${num(c.sd_cold, 1)} °C</span><span>Correction appliquée</span><span>${c.shift ? sg(c.shift) + " °C" : "aucune"}</span></div><p class="small" style="margin:10px 0 0">Écart moyen entre tes notes de ~5 h 40 (Domont) et le modèle ERA5 à la même heure : ${c.shift ? "assez net pour corriger les prévisions du Val-d'Oise." : "faible, donc les prévisions ne sont pas corrigées. Le modèle colle bien à tes relevés ; l'incertitude à retenir est la dispersion ci-dessus, surtout autour de 0 °C."} Tes notes ne sont pas des mesures de station : estimation approximative, et pas de calibration pour Paris (pas de relevés).</p></div>`; })()}
  <div class="sec">Depuis la dernière mise à jour</div><div class="card"><table class="cmp"><thead><tr><th></th><th>Avant</th><th>Maint.</th><th>Δ</th></tr></thead><tbody>${diff || '<tr><td colspan=4 class="muted">Première exécution : pas de comparaison.</td></tr>'}</tbody></table></div>
  ${runs ? `<div class="sec">Prévision vs prévision précédente</div><div class="card"><table class="cmp"><thead><tr><th>Tmin Val-d'Oise</th><th>Avant</th><th>Maint.</th><th>Δ</th></tr></thead><tbody>${runs}</tbody></table></div>` : ""}
  <div class="sec">À propos</div><div class="group"><button class="row" data-a="sources"><div class="ic" style="background:var(--vig-1)">✓</div><div class="main"><div class="t">Sources et vérification</div><div class="s">Ce qui est confirmé, ce qui reste incertain</div></div>${I.chev}</button><button class="row" data-a="alerts-info"><div class="ic" style="background:var(--vig-3)">🔔</div><div class="main"><div class="t">Alertes et seuils</div><div class="s">Quand et comment tu es prévenu</div></div>${I.chev}</button></div>`;
}
function sparkSet(id) {
  const V = S.veille?.sections || {};
  if (id === "nao_ao" && V.idx) { const f = (k) => V.idx[k].series; const n = f("nao").length; return chart({ n, series: [{ v: f("nao"), color: "#5b6bd6", width: 1.8 }, { v: f("ao"), color: "#e4552b", width: 1.8 }], hlines: [{ y: 0, color: "var(--text3)" }, { y: -1.5 }], xticks: [0, n - 1], xlab: (i) => (i ? "auj." : "−90 j"), yPad: 0.5 }) + `<div class="legendrow"><span><i style="background:#5b6bd6"></i>NAO</span><span><i style="background:#e4552b"></i>AO</span><span>pointillé bleu : seuil −1,5</span></div>`; }
  if (id === "strat" && V.strat) { const s = V.strat.series; return chart({ n: s.length, series: [{ v: s.map((x) => x.u), color: "#6b4fbf" }], hlines: [{ y: 0, color: "var(--cold)" }, { y: 10, color: "var(--text3)", dash: "2 3" }], xticks: [0, V.strat.i0, s.length - 1], xlab: (i) => dt(s[i].d).getDate() + "/" + (dt(s[i].d).getMonth() + 1), yFix: [-10, 40] }) + `<div class="legendrow"><span><i style="background:#6b4fbf"></i>Vent zonal 60 °N, 30 hPa (m/s) · passé et prévision GFS</span></div>`; }
  if (id === "seas5" && V.seas) { const m = V.seas.months.filter((x) => x.t != null); return chart({ n: m.length, series: [{ v: m.map((x) => x.t), color: "#2a86d8", dots: true, r: 4 }, { v: m.map((x) => x.t), color: "#2a86d8", width: 1.5 }], hlines: [{ y: 0, color: "var(--text3)" }], xticks: m.map((_, i) => i), xlab: (i) => MOIS[+m[i].m.slice(5) - 1].slice(0, 3), yFix: [-2, 3] }) + `<div class="legendrow"><span>Anomalie de température mensuelle (K) · ${esc(V.seas.model)}</span></div>`; }
  if (id === "jet" && V.jet) { const d = V.jet.days; return chart({ n: d.length, series: [{ v: d.map((x) => x.lat), color: "#4fb3bf" }], xticks: [0, d.length - 1], xlab: (i) => dt(d[i].d).getDate() + "/" + (dt(d[i].d).getMonth() + 1), yFix: [40, 60] }) + `<div class="legendrow"><span>Latitude du maximum de vent à 250 hPa (°N)</span></div>`; }
  if (id === "enso" && V.enso) { const m = V.enso.yr || V.enso.nino34, pv = V.enso.yr_prev; return chart({ n: m.length, series: [...(pv ? [{ v: pv.map((x) => x.a), color: "#8e9bb0", dash: "4 3", width: 2 }] : []), { v: m.map((x) => x.a), color: "#e4552b", width: 2 }], hlines: [{ y: 0.5, color: "var(--text3)" }, { y: -0.5, color: "var(--text3)" }], xticks: m.map((_, i) => i).filter((i) => i % 2 === 0), xlab: (i) => MOIS[+m[i].m.slice(5) - 1].slice(0, 3), yPad: 0.5 }) + `<div class="legendrow"><span><i style="background:#e4552b"></i>12 derniers mois (${esc(m[0].m)} → ${esc(m.at(-1).m)})</span>${pv ? `<span><i style="background:#8e9bb0"></i>mêmes mois un an plus tôt</span>` : ""}<span>Anomalie Niño 3.4 (°C), seuils ±0,5</span></div>`; }
  if (id === "sst" && V.sst) { const s = V.sst.series; return chart({ n: s.length, series: [{ v: s, color: "#1fa3b8" }], hlines: [{ y: 0, color: "var(--text3)" }], yPad: 0.3 }) + `<div class="legendrow"><span>Anomalie de SST (°C), un point par semaine sur 90 jours · base ${esc(V.sst.base)}</span></div>`; }
  if (id === "ens") return ensChart();
  return "";
}
function openSignal(id) {
  const x = sig(id), ex = EXPLAIN[id], V = S.veille?.sections || {};
  let extra = "";
  if (id === "vigilance" && V.vig) extra = Object.entries(V.vig.depts).map(([d, ph]) => `<h3>${d === "95" ? "Val-d'Oise (95)" : "Paris (75)"}</h3><div class="group plain">${Object.entries(ph).map(([n, o]) => `<div class="row"><div class="main"><div class="t">${esc(n)}</div></div><span class="vig l${o.J}">auj. ${VIGILANCE[o.J][0]}</span><span class="vig l${o.J1}">demain ${VIGILANCE[o.J1][0]}</span></div>`).join("")}</div>`).join("");
  if (id === "ens" && V.ens) { const p = V.ens.sites.vo.pool.slice(0, 11); extra = `<h3>Val-d'Oise · jour par jour</h3><div class="card"><table class="cmp"><thead><tr><th>Jour</th><th>Tmin 10/50/90</th><th>Gel</th><th>Neige</th></tr></thead><tbody>${p.map((r) => `<tr><td>${JOURS[dt(r.d).getDay()]} ${dt(r.d).getDate()}</td><td>${r.tmin.map((v) => num(v)).join(" / ")}</td><td>${pct(r.p_gel)}</td><td>${pct(r.p_snow)}</td></tr>`).join("")}</tbody></table></div>`; }
  if (id === "nao_ao" && V.idx) extra = `<div class="card mt"><div class="kv"><span>NAO · dernier jour (${esc(V.idx.nao.last.d)})</span><span>${num(V.idx.nao.last.v, 2)}</span><span>NAO · moyenne 5 / 30 j</span><span>${num(V.idx.nao.m5, 1)} / ${num(V.idx.nao.m30, 1)}</span><span>AO · dernier jour</span><span>${num(V.idx.ao.last.v, 2)}</span><span>AO · moyenne 5 / 30 j</span><span>${num(V.idx.ao.m5, 1)} / ${num(V.idx.ao.m30, 1)}</span><span>Prévision GEFS</span><span>${V.idx.nao.fc ? "lue" : "non lue (format non confirmé)"}</span></div></div>`;
  if (id === "strat" && V.strat) extra = `<div class="card mt"><div class="kv"><span>Vent zonal 60 °N · aujourd'hui</span><span>${num(V.strat.u_now, 1)} m/s</span><span>Minimum prévu (16 j)</span><span>${num(V.strat.u_min_fc, 1)} m/s</span><span>Inversion prévue</span><span>${V.strat.reversal || "non"}</span><span>T 85 °N : hausse max. prévue</span><span>${num(V.strat.dT_max_fc, 1)} K</span></div></div><p class="small">${esc(V.strat.note)}</p>`;
  if (id === "seas5" && V.seas) extra = `<div class="card mt"><div class="kv">${V.seas.months.filter((m) => m.t != null).map((m) => `<span>${MOIS[+m.m.slice(5) - 1]} ${m.m.slice(0, 4)}</span><span>${m.t > 0 ? "+" : ""}${num(m.t, 1)} K · neige ${m.sn > 0 ? "+" : ""}${num(m.sn, 1)} cm</span>`).join("")}</div></div>`;
  const st = S.veille.status;
  const keyOf = { ens: "ens", nao_ao: "idx", strat: "strat", seas5: "seas", enso: "enso", sst: "sst", jet: "jet", vigilance: "vig" }[id];
  const bad = st[keyOf] && !st[keyOf].ok ? `<p class="stale" style="margin:10px 4px">Source indisponible à la dernière exécution : ${esc(st[keyOf].error || "")}${st[keyOf].stale ? " (dernière valeur conservée)" : ""}</p>` : "";
  openSheet(`<div class="sheet-head"><span></span><h2>${esc(ex[0])}</h2><button class="r" data-a="close">OK</button></div>
    <div class="card pad"><div class="eyebrow">${esc(x.label)}</div><div class="big" style="font-size:26px">${esc(x.state)}</div><p style="margin:6px 0 0;color:var(--text2)">${esc(x.detail)}</p></div>${bad}
    <div class="card pad mt">${sparkSet(id) || '<span class="muted">Pas de graphique pour cet indicateur.</span>'}</div>${extra}
    <h3>Comment le lire</h3><p>${esc(ex[1])}</p><h3>Sources</h3><div class="group plain">${(SRC[id] || []).map(([t, u]) => `<a class="row srcrow" href="${u}" target="_blank" rel="noopener"><div class="main"><div class="t">${esc(t)}</div></div>${I.chev}</a>`).join("")}</div>`);
}
const CHECKS = [
  ["ok", "Définition d'un SSW majeur", "Inversion du vent zonal moyen à 60 °N et 10 hPa (critère de Charlton & Polvani 2007) — confirmé dans Baldwin et al. 2021 et Butler et al. 2017.", "https://essd.copernicus.org/articles/9/63/2017/"],
  ["ok", "NAO négative ↔ air froid en Europe", "Vents d'ouest plus faibles, vents d'est/nord-est plus fréquents et air froid — confirmé par le Met Office.", "https://www.metoffice.gov.uk/services/government/contingency-planners/seasonal-forecasts-and-climate-drivers-resources"],
  ["ok", "SEAS5 : 51 membres, ≈ 36 km, mensuel", "Confirmé par la documentation ECMWF.", "https://www.ecmwf.int/en/forecasts/documentation-and-support/seasonal"],
  ["ok", "Îlot de chaleur urbain de Paris", "≈ 2,5 °C d'écart nocturne en moyenne annuelle avec la campagne voisine (brochure APC / Météo-France) ; bien plus lors de nuits claires et calmes.", "https://www.apc-paris.com/app/uploads/2023/11/icu-brochureapc-mf.pdf"],
  ["mid", "El Niño → hiver européen", "Lien décrit dans la littérature (Brönnimann 2007 ; Ineson & Scaife 2009) mais faible et variable ; des blogs récents (Kolstad, 2026 ; non revus par les pairs) estiment que la corrélation récente ne tient plus. À traiter comme incertain.", "https://erikwkolstad.com/2026/10/02/the-changing-face-of-el-nino-impacts-on-european-winters/"],
  ["mid", "Proxy du vortex à 30 hPa", "Le critère officiel est à 10 hPa. Le proxy GFS à 30 hPa signale une tendance mais ne remplace pas la vérification à 10 hPa.", ""],
  ["info", "Seuils d'alerte de cette appli", "Repères maison (gel ≤ 0 °C, vague de froid = 3 jours Tmin médiane ≤ −2 °C et Tmax ≤ 4 °C, NAO/AO ≤ −1,5…). Ce ne sont pas des seuils officiels Météo-France.", ""],
  ["info", "Formats non vérifiés", "Prévision GEFS de NAO/AO (CSV NOAA) lue de façon tolérante, sans format confirmé ; variables saisonnières de pression (NAO proxy SEAS5) facultatives.", ""],
];
function openSources() {
  openSheet(`<div class="sheet-head"><span></span><h2>Sources et vérification</h2><button class="r" data-a="close">OK</button></div>
  <div class="gh">Affirmations vérifiées</div><div class="group plain">${CHECKS.map(([k, t, b, u]) => `<${u ? `a href="${u}" target="_blank" rel="noopener"` : "div"} class="row srcrow" style="align-items:flex-start"><div class="main"><div class="t" style="white-space:normal">${esc(t)}</div><div class="s">${esc(b)}</div></div><span class="chk ${k}">${k === "ok" ? "confirmé" : k === "mid" ? "incertain" : "note"}</span></${u ? "a" : "div"}>`).join("")}</div>
  <div class="gh">Données utilisées</div><div class="group plain">${[["Open-Meteo (ECMWF IFS, GFS, ensembles, SEAS5)", "https://open-meteo.com/"], ["NOAA CPC (NAO, AO, Niño 3.4)", "https://ftp.cpc.ncep.noaa.gov/cwlinks/"], ["NOAA OISST (ERDDAP) (SST OISST v2.1)", "https://climatereanalyzer.org/clim/sst_daily/"], ["Météo-France · vigilance (Opendatasoft)", "https://public.opendatasoft.com/explore/dataset/weatherref-france-vigilance-meteo-departement/"], ["Copernicus C3S · bulletins climatiques", "https://climate.copernicus.eu/"], ["Météo-France · bulletins", "https://meteofrance.com/"]].map(([t, u]) => `<a class="row srcrow" href="${u}" target="_blank" rel="noopener"><div class="main"><div class="t">${t}</div></div>${I.chev}</a>`).join("")}</div>
  <p class="foot">Les bulletins Copernicus et Météo-France complets (texte) ne sont pas lus automatiquement : seule la vigilance l'est. Données Open-Meteo : usage non commercial.</p>`);
}
function openAlertsInfo() {
  const t = S.veille?.thresholds || {};
  openSheet(`<div class="sheet-head"><span></span><h2>Alertes et seuils</h2><button class="r" data-a="close">OK</button></div>
  <p>Rien n'est envoyé pour une simple mise à jour. Une alerte part <b>une seule fois</b>, quand elle apparaît ou quand sa gravité augmente :</p>
  <div class="group plain">${["Signal de froid continental (flux d'est/nord-est à 850 hPa + air froid)", "Configuration favorable à la neige (≥ " + Math.round((t.snow_prob_alert || 0.4) * 100) + " % des membres ≥ " + (t.snow_cm_day || 1) + " cm/j)", "NAO/AO fortement négatives (≤ " + (t.nao_ao_strong_negative ?? -1.5) + ")", "Perturbation importante du vortex polaire (proxy 30 hPa)", "Changement majeur des prévisions saisonnières (SEAS5)", "Vigilance Météo-France orange ou rouge (grand froid, neige/verglas)", "Possibilité de vague de froid (ensembles)"].map((x) => `<div class="row"><div class="ic" style="background:var(--cold)">❄️</div><div class="main"><div class="t" style="white-space:normal">${x}</div></div></div>`).join("")}</div>
  <h3>Où arrive l'alerte</h3><p>Le workflow GitHub « Veille froid » tourne gratuitement 3 fois par jour. Une alerte ouvre une <b>issue</b> dans le dépôt (tu reçois l'e-mail / la notification GitHub). Option : ajouter un secret <code>NTFY_TOPIC</code> pour recevoir aussi une notification push via ntfy.sh.</p>
  <p class="small">Seuils modifiables dans <code>tools/veille_config.json</code>.</p>`);
}

/* ------------------------------------------------------------------ feuilles, toast */
function openSheet(html) { $("#sheet").innerHTML = `<div class="grab"></div>${html}`; $("#sheet").classList.add("on"); $("#backdrop").classList.add("on"); $("#sheet").scrollTop = 0; S.sheet = true; }
function closeSheet() { $("#sheet").classList.remove("on"); $("#backdrop").classList.remove("on"); S.sheet = null; }
let tt; function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2200); }

/* ------------------------------------------------------------------ onglet « Journal » */
const monthsList = () => { const o = []; for (const y of [2025, 2026]) for (let m = 1; m <= 12; m++) o.push(`${y}-${String(m).padStart(2, "0")}`); return o; };
const dayTemp = (r) => (r.pm.t != null && !r.approx ? r.pm.t : r.am.t);
function jrow(r) {
  const c = dominant([...(r.am.c || []), ...(r.pm.c || [])]);
  const lab = r.am.t != null && r.pm.t != null ? `${tmp(r.am.t)} <span class="muted">→</span> ${tmp(r.pm.t)}` : tmp(r.am.t ?? r.pm.t);
  return `<button class="row jrow" data-a="day" data-v="${r.d}"><div class="dnum"><b>${dt(r.d).getDate()}</b><small>${JOURS[dt(r.d).getDay()]}</small></div><div class="main"><div class="t">${c ? cond(c)[0] + " " : ""}${lab}${r.away ? ' <span class="pill">ailleurs</span>' : ""}${r.approx ? ' <span class="pill">approx.</span>' : ""}</div><div class="s">${esc(r.raw || "")}</div></div>${I.chev}</button>`;
}
function viewJournal() {
  const all = allDays(), ms = monthsList();
  if (!S.month) S.month = all.length ? all.at(-1).d.slice(0, 7) : ms[0];
  const recs = all.filter((r) => r.d.startsWith(S.month)), by = new Map(recs.map((r) => [r.d, r]));
  const [y, m] = S.month.split("-").map(Number), first = (new Date(y, m - 1, 1).getDay() + 6) % 7, nd = new Date(y, m, 0).getDate();
  let cells = ["L", "M", "M", "J", "V", "S", "D"].map((x) => `<div class="w">${x}</div>`).join("") + '<div></div>'.repeat(first);
  for (let d = 1; d <= nd; d++) { const k = `${S.month}-${String(d).padStart(2, "0")}`, r = by.get(k), t = r && dayTemp(r); cells += r && t != null ? `<button class="h has ${r.away ? "away" : ""}" style="--c:${tempColor(t)};--ink-c:${tempInk(t)}" data-a="day" data-v="${k}">${d}</button>` : `<div class="h">${d}</div>`; }
  const st = stats(recs);
  const tiles = `<div class="tiles"><div class="tile"><small>Matin moy.</small><b>${deg(st.am, 1)}</b></div><div class="tile"><small>Après-midi moy.</small><b>${deg(st.pm, 1)}</b></div><div class="tile"><small>Jours de gel</small><b>${st.gel}</b></div><div class="tile"><small>Jours de pluie</small><b>${st.pluie}</b></div></div>`;
  return `<div class="lt"><div><div class="eyebrow">${all.length} jours notés</div><h1>Journal</h1></div><button class="icon-btn" data-a="add" aria-label="Ajouter">${I.plus}</button></div>
  <div class="chips" id="chips">${ms.map((k) => `<button class="${k === S.month ? "on" : ""}" data-a="month" data-v="${k}">${MOIS[+k.slice(5) - 1].slice(0, 4)}${k.slice(5) === "01" || k === ms[0] ? " " + k.slice(0, 4) : ""}</button>`).join("")}</div>
  <div class="sec">${MOIS[m - 1]} ${y}</div>${tiles}<div class="card" style="margin-top:12px"><div class="heat">${cells}</div></div>
  <div class="sec">Jour par jour</div>${recs.length ? `<div class="group">${recs.map(jrow).join("")}</div>` : '<div class="card empty">Aucune note ce mois-ci.</div>'}
  <p class="foot">« ailleurs » = journée passée hors de la région : exclue des moyennes. Température du matin = minimale ressentie au réveil ; l'après-midi = maximale notée.</p>`;
}
function openDay(d) {
  const r = allDays().find((x) => x.d === d); if (!r) return;
  const slot = (n, s) => `<div class="tile"><small>${n}</small><b>${deg(s.t)}</b>${s.f != null ? `<small>ressenti ${deg(s.f)}</small>` : ""}${s.h ? `<small>${esc(s.h)}</small>` : ""}<small>${(s.c || []).map((k) => cond(k)[0]).join(" ")}</small></div>`;
  const isExtra = !!extra()[d];
  openSheet(`<div class="sheet-head"><span></span><h2>${JOURS[dt(d).getDay()]} ${dt(d).getDate()} ${MOIS[dt(d).getMonth()]} ${d.slice(0, 4)}</h2><button class="r" data-a="close">OK</button></div>
  <div class="tiles">${slot("Matin", r.am)}${slot("Après-midi", r.pm)}</div><div class="card pad mt"><div class="eyebrow">Note d'origine</div><p style="margin:4px 0 0">${esc(r.raw || "–")}</p>${r.lieu ? `<p class="small">Lieu : ${esc(r.lieu)}</p>` : ""}</div>
  ${isExtra ? `<div class="group mt"><button class="row" data-a="del" data-v="${d}" style="color:var(--vig-4)"><div class="main"><div class="t">Supprimer cette note</div></div></button></div>` : ""}`);
}
function openAdd() {
  const today = new Date().toISOString().slice(0, 10), ex = extra();
  const exp = Object.keys(ex).length;
  openSheet(`<div class="sheet-head"><button data-a="close">Annuler</button><h2>Nouvelle note</h2><button class="r" data-a="save">Ajouter</button></div>
  <form class="form" id="f" onsubmit="return false"><div class="group plain">
  <label class="row"><span class="t">Date</span><input type="date" name="d" value="${today}"></label>
  <label class="row"><span class="t">Matin (°C)</span><input type="number" step="0.5" name="am" inputmode="decimal"></label>
  <label class="row"><span class="t">Après-midi (°C)</span><input type="number" step="0.5" name="pm" inputmode="decimal"></label>
  <label class="row"><span class="t">Ressenti matin</span><input type="number" step="0.5" name="f" inputmode="decimal"></label></div>
  <div class="chips" style="padding-top:12px">${Object.entries(COND).map(([k, v]) => `<button type="button" data-a="ctag" data-v="${k}">${v[0]} ${v[1]}</button>`).join("")}</div>
  <div class="group plain"><label class="row"><span class="t">Note</span><input type="text" name="raw" placeholder="ex. gelée blanche, soleil"></label></div></form>
  <p class="foot">Les notes ajoutées restent sur cet appareil (stockage local). ${exp ? `${exp} note(s) locale(s) · ` : ""}<button class="lnk" data-a="export">Exporter au format du journal</button></p>`);
}
function saveAdd() {
  const f = $("#f"), v = (n) => { const x = f[n].value; return x === "" ? null : +x; };
  const d = f.d.value; if (!d) return toast("Date manquante");
  const c = [...document.querySelectorAll('#sheet [data-a="ctag"].on')].map((b) => b.dataset.v);
  const rec = { d, am: { t: v("am"), h: null, f: v("f"), c }, pm: { t: v("pm"), h: null, f: null, c }, raw: f.raw.value || "", away: false };
  if (rec.am.t == null && rec.pm.t == null) return toast("Saisis au moins une température");
  const ex = extra(); ex[d] = rec; store.set("mj-extra", ex); closeSheet(); S.month = d.slice(0, 7); render(); toast("Note ajoutée"); window.onNoteSaved?.(rec);
}
function exportExtra() {
  const ex = Object.values(extra()).sort((a, b) => (a.d < b.d ? -1 : 1)); if (!ex.length) return toast("Rien à exporter");
  const txt = ex.map((r) => `${dt(r.d).getDate()} ${MOIS[dt(r.d).getMonth()]} ${r.am.t ?? ""}${r.pm.t != null ? "/" + r.pm.t : ""} ${r.raw}`.trim()).join("\n");
  navigator.clipboard?.writeText(txt).then(() => toast("Copié dans le presse-papiers"), () => toast("Copie impossible"));
}

/* ------------------------------------------------------------------ onglet « Bilan » */
function viewBilan() {
  const all = allDays().filter((r) => !r.away), y25 = all.filter((r) => r.d < "2026"), y26 = all.filter((r) => r.d >= "2026");
  const cmp = S.by === "cmp", recs = cmp ? all : S.by === "2025" ? y25 : y26, st = stats(recs, false);
  const seg = `<div class="seg">${[["2025", "2025"], ["2026", "2026"], ["cmp", "Comparer"]].map(([k, l]) => `<button class="${k === S.by ? "on" : ""}" data-a="by" data-v="${k}">${l}</button>`).join("")}</div>`;
  const cnt = (s) => `<div class="tiles"><div class="tile"><small>Matin moy.</small><b>${deg(s.am, 1)}</b></div><div class="tile"><small>Après-midi moy.</small><b>${deg(s.pm, 1)}</b></div><div class="tile"><small>Jours de gel</small><b>${s.gel}</b></div><div class="tile"><small>≥ 30 °C</small><b>${s.h30}</b></div><div class="tile"><small>≥ 35 °C</small><b>${s.h35}</b></div><div class="tile"><small>Jours de pluie</small><b>${s.pluie}</b></div><div class="tile"><small>Jours de neige</small><b>${s.neige}</b></div><div class="tile"><small>Jours notés</small><b>${s.n}</b></div></div>`;
  let body;
  const mk = (rs) => { const am = rs.map((r) => (r.am.u || r.approx ? null : r.am.t)), pm = rs.map((r) => (r.approx ? null : r.pm.t)), n = rs.length;
    const ticks = []; rs.forEach((r, i) => { if (r.d.endsWith("-01") && ticks.length < 12) ticks.push(i); });
    return chart({ n, series: [{ v: pm, color: "temp", dots: true, r: 1.6, opacity: 0.55 }, { v: am, color: "#5b6bd6", dots: true, r: 1.6, opacity: 0.55 }, { v: movavg(pm), color: "#e4552b", width: 2 }, { v: movavg(am), color: "#0b64c8", width: 2 }], hlines: [{ y: 0 }], xticks: ticks, xlab: (i) => MOIS[dt(rs[i].d).getMonth()].slice(0, 3) }); };
  if (!cmp) {
    const mo = [...new Set(recs.map((r) => r.d.slice(0, 7)))].map((k) => { const s = stats(recs.filter((r) => r.d.startsWith(k)), false); return { k, ...s }; });
    body = `${cnt(st)}<div class="sec">Évolution quotidienne</div><div class="card pad">${mk(recs)}<div class="legendrow"><span><i style="background:#e4552b"></i>Après-midi (moy. 7 j)</span><span><i style="background:#0b64c8"></i>Matin (moy. 7 j)</span></div></div>
    <div class="sec">Mois par mois</div><div class="card"><table class="cmp"><thead><tr><th></th><th>Matin</th><th>Ap.-midi</th><th>Gel</th></tr></thead><tbody>${mo.map((x) => `<tr><td>${MOIS[+x.k.slice(5) - 1]}</td><td>${tmp(x.am, 1)}</td><td>${tmp(x.pm, 1)}</td><td>${x.gel}</td></tr>`).join("")}</tbody></table></div>
    ${st.minr ? `<div class="sec">Records notés</div><div class="group"><div class="row"><div class="main"><div class="t">Matin le plus froid</div><div class="s">${dt(st.minr.d).getDate()} ${MOIS[dt(st.minr.d).getMonth()]} ${st.minr.d.slice(0, 4)}</div></div>${tmp(st.minr.am.t)}</div><div class="row"><div class="main"><div class="t">Après-midi le plus chaud</div><div class="s">${dt(st.maxr.d).getDate()} ${MOIS[dt(st.maxr.d).getMonth()]} ${st.maxr.d.slice(0, 4)}</div></div>${tmp(st.maxr.pm.t)}</div></div>` : ""}`;
  } else {
    const y25c = y25.filter((r) => r.d <= "2025-12-04"), A = stats(y25c, false), B = stats(y26, false), rows = [["Matin moy.", A.am, B.am, 1], ["Après-midi moy.", A.pm, B.pm, 1], ["Jours de gel", A.gel, B.gel, 0], ["≥ 30 °C", A.h30, B.h30, 0], ["≥ 35 °C", A.h35, B.h35, 0], ["Pluie", A.pluie, B.pluie, 0], ["Neige", A.neige, B.neige, 0]];
    const mo = (rs, m) => stats(rs.filter((r) => r.d.slice(5, 7) === m), false);
    const ms = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
    const a = ms.map((m) => mo(y25c, m).pm), b = ms.map((m) => mo(y26, m).pm), a2 = ms.map((m) => mo(y25c, m).am), b2 = ms.map((m) => mo(y26, m).am);
    body = `<div class="sec">2025 vs 2026</div><div class="card"><table class="cmp"><thead><tr><th></th><th>2025</th><th>2026</th><th>Δ</th></tr></thead><tbody>${rows.map(([l, x, y, d]) => `<tr><td>${l}</td><td>${num(x, d)}</td><td><b>${num(y, d)}</b></td><td>${x == null || y == null ? "–" : `<span class="delta ${y < x ? "dn" : y > x ? "up" : ""}">${y > x ? "+" : ""}${num(y - x, d)}</span>`}</td></tr>`).join("")}</tbody></table></div>
    <p class="foot">Comparaison à période égale : du 1er janvier au 4 décembre pour les deux années.</p>
    <div class="sec">Moyenne de l'après-midi par mois</div><div class="card pad">${chart({ n: 12, series: [{ v: a, color: "#8e9bb0", width: 2, dash: "4 3" }, { v: b, color: "#e4552b", width: 2 }], xticks: [0, 2, 4, 6, 8, 10], xlab: (i) => MOIS[i].slice(0, 3), hlines: [] })}<div class="legendrow"><span><i style="background:#8e9bb0"></i>2025</span><span><i style="background:#e4552b"></i>2026</span></div></div>
    <div class="sec">Moyenne du matin par mois</div><div class="card pad">${chart({ n: 12, series: [{ v: a2, color: "#8e9bb0", width: 2, dash: "4 3" }, { v: b2, color: "#0b64c8", width: 2 }], xticks: [0, 2, 4, 6, 8, 10], xlab: (i) => MOIS[i].slice(0, 3), hlines: [{ y: 0 }] })}</div>
    <div class="sec">Écart mensuel 2026 − 2025</div><div class="card"><table class="cmp"><thead><tr><th></th><th>Matin</th><th>Ap.-midi</th><th>Gel 25 / 26</th></tr></thead><tbody>${ms.map((m, i) => { const p = mo(y25c, m), q = mo(y26, m); if (!q.n) return ""; const d = (x, y) => (x == null || y == null ? "–" : `<span class="delta ${y < x ? "dn" : y > x ? "up" : ""}">${y > x ? "+" : ""}${num(y - x, 1)}°</span>`); return `<tr><td>${MOIS[i]}</td><td>${d(p.am, q.am)}</td><td>${d(p.pm, q.pm)}</td><td>${p.gel} / ${q.gel}</td></tr>`; }).join("")}</tbody></table></div>
    <div class="sec">Début d'hiver · 1 oct.–4 déc.</div>${(() => { const w = (rs, y) => stats(rs.filter((r) => r.d >= `${y}-10-01` && r.d <= `${y}-12-04`), false); const p = w(y25, 2025), q = w(y26, 2026); return `<div class="card"><table class="cmp"><thead><tr><th></th><th>2025</th><th>2026</th></tr></thead><tbody><tr><td>Matin moy.</td><td>${deg(p.am, 1)}</td><td><b>${deg(q.am, 1)}</b></td></tr><tr><td>Jours de gel</td><td>${p.gel}</td><td><b>${q.gel}</b></td></tr><tr><td>Jours notés</td><td>${p.n}</td><td>${q.n}</td></tr></tbody></table></div>`; })()}`;
  }
  return `<div class="lt"><div><div class="eyebrow">Journal 2025–2026</div><h1>Bilan</h1></div><button class="icon-btn" data-a="settings" aria-label="Réglages">${I.gear}</button></div>${seg}${body}`;
}

/* ------------------------------------------------------------------ réglages */
function openSettings() {
  openSheet(`<div class="sheet-head"><span></span><h2>Réglages</h2><button class="r" data-a="close">OK</button></div>
  <div class="group"><button class="row" data-a="sources"><div class="main"><div class="t">Sources et vérification</div></div>${I.chev}</button><button class="row" data-a="alerts-info"><div class="main"><div class="t">Alertes et seuils</div></div>${I.chev}</button><button class="row" data-a="refresh"><div class="main"><div class="t">Actualiser les données</div><div class="s">Vide le cache des prévisions</div></div></button></div>
  <p class="foot">Météo Veille · journal personnel et veille froid pour l'Île-de-France. Design « Azur » (voir design-system/).<br>Prévisions : Open-Meteo (usage non commercial). Ceci n'est pas une source officielle : en cas de vigilance, se référer à Météo-France.</p>`);
}

/* ------------------------------------------------------------------ routeur */
const TABS = [["today", "Aujourd'hui"], ["veille", "Veille"], ["journal", "Journal"], ["bilan", "Bilan"]];
function tabbar() {
  const n = (S.veille?.alerts || []).length;
  $("#tabbar").innerHTML = TABS.map(([k, l]) => `<button class="${k === S.tab ? "on" : ""}" data-a="tab" data-v="${k}" ${k === S.tab ? 'aria-current="page"' : ""}>${I[k]}<span>${l}</span>${k === "veille" && n ? `<i class="badge">${n}</i>` : ""}</button>`).join("");
}
async function render() {
  tabbar();
  const v = $("#view"), tab = S.tab;
  let h;
  try { h = tab === "today" ? await viewToday() : tab === "veille" ? viewVeille() : tab === "journal" ? viewJournal() : viewBilan(); }
  catch (e) { console.error(e); h = `<div class="card empty">Erreur d'affichage : ${esc(e.message)}</div>`; }
  if (S.tab !== tab) return;
  v.innerHTML = h;
  if (tab === "journal") $("#chips .on")?.scrollIntoView({ inline: "center", block: "nearest" });
}
function go(tab) { S.tab = tab; store.set("tab", tab); window.scrollTo(0, 0); render(); }
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]"); if (!b) { if (e.target.id === "backdrop") closeSheet(); return; }
  const a = b.dataset.a, v = b.dataset.v;
  if (a === "tab") { closeSheet(); go(v); }
  else if (a === "site") { S.site = v; store.set("site", v); render(); }
  else if (a === "sig") openSignal(v);
  else if (a === "sources") openSources();
  else if (a === "analyse") openAnalyse();
  else if (a === "alerts-info") openAlertsInfo();
  else if (a === "settings") openSettings();
  else if (a === "close") closeSheet();
  else if (a === "month") { S.month = v; render(); }
  else if (a === "day") openDay(v);
  else if (a === "add") openAdd();
  else if (a === "save") saveAdd();
  else if (a === "ctag") b.classList.toggle("on");
  else if (a === "export") exportExtra();
  else if (a === "del") { const ex = extra(); delete ex[v]; store.set("mj-extra", ex); closeSheet(); render(); toast("Note supprimée"); }
  else if (a === "by") { S.by = v; render(); }
  else if (a === "refresh") { Object.keys(localStorage).filter((k) => k.startsWith("live-")).forEach((k) => localStorage.removeItem(k)); S.live = {}; closeSheet(); render(); toast("Actualisé"); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

(async function init() {
  await load(); render();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  setInterval(async () => { if (document.visibilityState === "visible") { const old = S.veille?.generated; await load(); if (S.veille?.generated !== old && !S.sheet) render(); } }, 15 * 60 * 1000);
})();
