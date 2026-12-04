#!/usr/bin/env python3
"""Biais « modèle -> ton journal » pour le Val-d'Oise (Domont).

Compare la température notée le matin (journal, ~5h40) à ERA5 (Open-Meteo archive) à l'heure la plus proche,
et estime l'écart habituel, surtout les nuits froides (modèle ≤ 5 °C), utile pour le gel.
Sortie : docs/data/bias.json. Mode hors-ligne : CALIB_ERA=<fichier json ERA5>.
Limites : relevés d'ambiance (pas une station), ERA5 = maille 25 km, écart appliqué aux prévisions IFS/GFS par approximation.
"""
import json, os, statistics as st, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAT, LON = 49.0344, 2.3416

def era():
    p = os.environ.get("CALIB_ERA")
    if p: return json.load(open(p))
    end = (datetime.now(timezone.utc) - timedelta(days=6)).date().isoformat()
    url = f"https://archive-api.open-meteo.com/v1/archive?latitude={LAT}&longitude={LON}&start_date=2025-01-01&end_date={end}&hourly=temperature_2m&timezone=Europe/Paris&models=era5"
    req = urllib.request.Request(url, headers={"User-Agent": "meteo-veille-calibration"})
    with urllib.request.urlopen(req, timeout=90) as r: return json.load(r)

def main():
    j = era(); T = j["hourly"]["time"]; V = j["hourly"]["temperature_2m"]
    mod = {t: v for t, v in zip(T, V) if v is not None}
    pairs = []
    for r in json.loads((ROOT / "docs/data/journal.json").read_text()):
        a = r["am"]
        if r.get("away") or r.get("approx") or a.get("u") or a.get("t") is None: continue
        h = a.get("h"); hour = round(int(h.split(":")[0]) + int(h.split(":")[1]) / 60) if h else 6
        m = mod.get(f"{r['d']}T{hour:02d}:00")
        if m is not None and 3 <= hour <= 9: pairs.append((r["d"], a["t"], m))
    if len(pairs) < 30: raise SystemExit(f"échantillon trop petit ({len(pairs)})")
    d = [o - m for _, o, m in pairs]; cold = [o - m for _, o, m in pairs if m <= 5]
    mon = {}
    for day, o, m in pairs: mon.setdefault(day[5:7], []).append(o - m)
    r2 = lambda x: round(x, 2)
    out = {"generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M+00:00"), "site": "vo", "ref": "ERA5 (Open-Meteo archive) · heure ≈ celle de la note",
           "period": [pairs[0][0], pairs[-1][0]], "n": len(d), "bias_all": r2(st.mean(d)), "sd_all": r2(st.pstdev(d)),
           "n_cold": len(cold), "bias_cold": r2(st.mean(cold)) if cold else None, "sd_cold": r2(st.pstdev(cold)) if len(cold) > 1 else None,
           "by_month": {m: {"n": len(x), "bias": r2(st.mean(x))} for m, x in sorted(mon.items())}}
    (ROOT / "docs/data/bias.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"calibration : {out['n']} paires, biais {out['bias_all']:+} °C (froid : {out['bias_cold']} sur {out['n_cold']})")

if __name__ == "__main__": main()
