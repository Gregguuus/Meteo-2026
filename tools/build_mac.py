#!/usr/bin/env python3
"""Assemble docs/ en UN fichier HTML autonome (artifact Claude -> « Install as app » sur Mac).
Sortie : dist/meteo-veille-mac.html"""
import json, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; D = R / "docs"
rd = lambda p: (D / p).read_text(encoding="utf-8")
def must(s, old, new):
    if old not in s: sys.exit(f"patch introuvable : {old[:60]}")
    return s.replace(old, new, 1)

css = "\n".join(rd(p) for p in ("design-system/tokens.css", "design-system/components.css", "app.css"))
tokens = re.sub(r"^export ", "", rd("design-system/tokens.js"), flags=re.M)
js = rd("app.js")
js = must(js, 'import { tempColor, tempInk, COND, dominant, VIGILANCE } from "./design-system/tokens.js";', tokens + """
const EMBED = JSON.parse(document.getElementById("embed").textContent);
const BASE = "https://gregguuus.github.io/Meteo-2026/data/";
let DESK = null, INSTALL = "unavailable";
async function net(url) {
  if (DESK?.childProcess) { const r = await DESK.childProcess.exec(`curl -sSL --max-time 25 '${url}'`, { timeout: 30000 }); if (r.code !== 0) throw new Error(r.stderr || "curl"); return r.stdout; }
  const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.text();
}""")
js = must(js, "localStorage.setItem(k, JSON.stringify(v))", "{ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }")
js = must(js, "const [j, v, a] = await Promise.all([fetch(\"data/journal.json\").then((r) => r.json()).catch(() => []), fetch(\"data/veille/latest.json\").then((r) => (r.ok ? r.json() : null)).catch(() => null), fetch(\"data/analyse.json\").then((r) => (r.ok ? r.json() : null)).catch(() => null)]);\n  S.journal = j; S.veille = v; S.analyse = a;",
 "const c = store.get(\"mac-cache\", null), fresh = c && c.veille && c.veille.generated > (EMBED.veille?.generated || \"\");\n  S.journal = fresh ? c.journal : EMBED.journal; S.veille = fresh ? c.veille : EMBED.veille; S.analyse = c?.analyse && (!EMBED.analyse || c.analyse.generated > EMBED.analyse.generated) ? c.analyse : EMBED.analyse;")
js = must(js, "const data = await (await fetch(url)).json();", "const data = JSON.parse(await net(url));")
js = must(js, '  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});\n', "  desktopInit();\n")
# installer + actualiser dans les réglages
js = must(js, '<button class="row" data-a="refresh">', '${INSTALL === "available" || INSTALL === "installed" ? `<button class="row" data-a="install"><div class="main"><div class="t">${INSTALL === "installed" ? "Ouvrir l\'app Mac" : "Installer comme app Mac"}</div></div></button>` : ""}<button class="row" data-a="remote"><div class="main"><div class="t">Actualiser depuis GitHub</div><div class="s">Dernières données de la veille et du journal${store.get("mac-cache", null) ? " · récupérées " + ago(store.get("mac-cache").at) : ""}</div></div></button><button class="row" data-a="refresh">')
js = must(js, '  else if (a === "refresh")', '  else if (a === "install") DESK.install[INSTALL === "installed" ? "open" : "request"]().then((s) => { if (s === "installed" || s === "opened") closeSheet(); }, () => toast("Installation impossible"));\n  else if (a === "remote") refreshRemote(true);\n  else if (a === "refresh")')
js = must(js, "function alertsHTML(max = 2) {\n", "function alertsHTML(max = 2) {\n  const inst = INSTALL === \"available\" ? `<div class=\"card\" style=\"margin-bottom:12px\"><button class=\"row\" data-a=\"install\"><div class=\"ic\" style=\"background:var(--accent)\">⬇︎</div><div class=\"main\"><div class=\"t\">Installer comme app Mac</div><div class=\"s\">Fenêtre dédiée, icône dans le Dock</div></div></button></div>` : \"\";\n")
js = must(js, "return a.map((x) => `<div class=\"card alert", "return inst + a.map((x) => `<div class=\"card alert")
js += r'''
/* ------------------------------------------------------------------ app Mac (artifact + capability desktop) */
function drawIcon() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, "#1f7fe0"); gr.addColorStop(1, "#06316b");
  g.fillStyle = gr; g.beginPath(); g.roundRect(8, 8, 240, 240, 54); g.fill();
  g.strokeStyle = "#fff"; g.lineWidth = 12; g.lineCap = "round"; g.translate(128, 128);
  for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, -82); g.lineTo(0, 82); g.stroke(); g.beginPath(); g.moveTo(-22, -62); g.lineTo(0, -44); g.lineTo(22, -62); g.stroke(); g.beginPath(); g.moveTo(-22, 62); g.lineTo(0, 44); g.lineTo(22, 62); g.stroke(); }
  return c.toDataURL("image/png");
}
async function refreshRemote(fromClick) {
  try {
    if (DESK?.permissions && (await DESK.permissions.state("full-access")) !== "granted") {
      if (!fromClick) return;
      await DESK.permissions.request(["full-access"]);
      if ((await DESK.permissions.state("full-access")) !== "granted") return toast("Autorisation refusée");
    }
    if (!DESK?.childProcess) { if (fromClick) toast("Disponible dans l'app Mac installée"); return; }
    if (fromClick) toast("Actualisation…");
    const [j, v, an] = await Promise.all([net(BASE + "journal.json"), net(BASE + "veille/latest.json"), net(BASE + "analyse.json").catch(() => "null")]);
    const journal = JSON.parse(j), veille = JSON.parse(v), analyse = JSON.parse(an);
    if (!Array.isArray(journal) || !veille.signals) throw new Error("format inattendu");
    store.set("mac-cache", { at: new Date().toISOString(), journal, veille, analyse });
    const seen = new Set(store.get("mac-seen", [])), news = (veille.alerts || []).filter((a) => !seen.has(a.id + ":" + a.sev));
    { const ex = extra(), have = new Set(journal.map((r) => r.d)); let ch = false; for (const k of Object.keys(ex)) if (ex[k].synced && have.has(k)) { delete ex[k]; ch = true; } if (ch) store.set("mj-extra", ex); }
    S.journal = journal; S.veille = veille; if (analyse) S.analyse = analyse; store.set("mac-seen", (veille.alerts || []).map((a) => a.id + ":" + a.sev));
    if (news.length && (await DESK.permissions.state("notifications").catch(() => "")) === "granted") DESK.notification.show({ body: news.map((a) => a.title).join(" · ").slice(0, 280) }).catch(() => {});
    if (DESK.app?.dock) DESK.app.dock.setBadge((veille.alerts || []).length ? String(veille.alerts.length) : "").catch(() => {});
    if (fromClick) { closeSheet(); toast("Données à jour"); }
    render();
  } catch (e) { console.error(e); if (fromClick) toast("Échec : " + String(e.message || e).slice(0, 60)); }
}
async function desktopInit() {
  try { DESK = await claude.use("desktop"); } catch { DESK = null; }
  if (!DESK) return;
  try { INSTALL = DESK.fs ? "app" : await DESK.install.state(); } catch {}
  if (DESK.fs) {
    DESK.app.dock.setIcon(drawIcon()).catch(() => {});
    DESK.window.setOptions({ width: 480, height: 860, minWidth: 380 }).catch(() => {});
    if ((await DESK.permissions.state("notifications").catch(() => "")) === "prompt") DESK.permissions.request(["notifications"]).catch(() => {});
    refreshRemote(false);
    setInterval(() => refreshRemote(false), 3 * 3600e3);
  }
  render();
}
'''
# remplace le setInterval de rechargement distant (load() local) pour ne pas écraser le cache
js = must(js, "setInterval(async () => { if (document.visibilityState === \"visible\") { const old = S.veille?.generated; await load(); if (S.veille?.generated !== old && !S.sheet) render(); } }, 15 * 60 * 1000);", "")

js += r'''
/* ---- notes -> GitHub (journal_raw.txt) via la CLI gh de ton Mac, sinon sauvegarde locale */
const WORD = { voile: "mitigé", nuageux: "nuageux", soleil: "soleil", pluie: "pluie", orage: "orage", neige: "neige", brouillard: "brouillard", vent: "vent", humide: "humide" };
const noteLine = (r) => { const d = dt(r.d), n = (x) => (x == null ? "" : String(x).replace(".", ".")), tags = [...new Set([...(r.am.c || []), ...(r.pm.c || [])])].map((k) => WORD[k] || k).join(" ");
  const t = r.am.t != null && r.pm.t != null ? `${n(r.am.t)} / ${n(r.pm.t)}` : n(r.am.t ?? r.pm.t); return `${d.getDate()} ${MOIS[d.getMonth()]} : ${t} ${[tags, r.raw].filter(Boolean).join(" ")}`.trim(); };
const b64enc = (txt) => { const u = new TextEncoder().encode(txt); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const b64dec = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
window.canGrant = () => !!DESK?.fs && !DESK?.childProcess;
async function pushNote(rec) {
  const line = noteLine(rec), home = "~/Documents/meteo-veille-notes.txt";
  try { if (DESK?.fs) await DESK.fs.appendFile(home, line + "\n", "utf8"); } catch {}
  try {
    if (!DESK?.fs) return toast("Note gardée dans cet écran seulement");
    if (rec.d.slice(0, 4) !== "2026") return toast("Note locale (seule 2026 est synchronisée)");
    if ((await DESK.permissions.state("full-access")) !== "granted") { await DESK.permissions.request(["full-access"]); if ((await DESK.permissions.state("full-access")) !== "granted") return toast("Note locale (accès refusé)"); }
    const F = "repos/Gregguuus/Meteo-2026/contents/docs/data/journal_raw.txt", sh = (c) => DESK.childProcess.exec(c, { timeout: 40000, env: { PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" } });
    const g = await sh(`gh api ${F}`); if (g.code !== 0) throw new Error((g.stderr || "gh").trim());
    const f = JSON.parse(g.stdout); let txt = b64dec(f.content); if (!txt.endsWith("\n")) txt += "\n";
    const head = line.split(" : ")[0] + " :", lines = txt.split("\n"), i2026 = lines.findIndex((l) => /^#\s*2026/.test(l));
    const at = lines.findLastIndex((l, k) => k > i2026 && l.startsWith(head));
    if (at >= 0) lines[at] = line; else { if (lines.at(-1) === "") lines.pop(); lines.push(line, ""); }
    const p = await sh(`gh api -X PUT ${F} -f message='journal: ${rec.d}' -f sha='${f.sha}' -f content='${b64enc(lines.join("\n"))}'`);
    if (p.code !== 0) throw new Error((p.stderr || "gh").trim());
    const ex = extra(); if (ex[rec.d]) { ex[rec.d].synced = true; store.set("mj-extra", ex); }
    toast("Note envoyée sur GitHub · l'app se mettra à jour dans ~1 min"); setTimeout(() => refreshRemote(false), 90000);
  } catch (e) { console.error(e); toast("Note gardée sur ce Mac (GitHub : " + String(e.message).slice(0, 50) + ")"); }
}
window.onNoteSaved = pushNote;
'''
def jsonsafe(o): return json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
embed = {"journal": json.loads(rd("data/journal.json")), "veille": json.loads(rd("data/veille/latest.json")), "analyse": json.loads(rd("data/analyse.json"))}
html = f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Météo Veille</title>
<style>{css}
body {{ padding-bottom: 90px; }}</style>
</head><body>
<main id="view"><div class="empty"><span class="spin"></span></div></main>
<nav class="tabbar" id="tabbar" aria-label="Navigation"></nav>
<div class="sheet-backdrop" id="backdrop"></div>
<section class="sheet" id="sheet" role="dialog" aria-modal="true"></section>
<div class="toast" id="toast" role="status"></div>
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access", "notifications"]}}</script>
<script type="application/json" id="embed">{jsonsafe(embed)}</script>
<script type="module">
{js}
</script></body></html>"""
out = R / "dist" / "meteo-veille-mac.html"; out.parent.mkdir(exist_ok=True); out.write_text(html, encoding="utf-8")
print(out, len(html) // 1024, "Ko")
