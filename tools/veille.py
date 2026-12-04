#!/usr/bin/env python3
"""Veille météo « froid Île-de-France » — gratuit, sans clé, sans dépendance.

Sources (toutes publiques) :
  Open-Meteo  : prévisions déterministes ECMWF IFS + GFS, ensembles ECMWF (51) + GEFS (31),
                saisonnier ECMWF SEAS5, vent/température à 30 hPa (proxy vortex), vent à 250 hPa (jet)
  NOAA CPC    : indices NAO et AO observés (+ prévision GEFS), Niño 3.4 mensuel
  Climate Reanalyzer (Univ. Maine) : SST journalière Atlantique Nord (OISST v2.1)
  Météo-France via Opendatasoft : vigilance départementale (75, 95)

Chaque section est indépendante : si une source échoue, la dernière valeur connue est conservée (« stale »).
Sorties : docs/data/veille/{latest,history,outbox}.json
Mode test hors-ligne : VEILLE_OFFLINE=<dossier de fichiers nao.txt, ao.txt, sstoi.txt, sst.json, seasonal.json, vigilance.json>
"""
import json, math, os, re, statistics as st, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/data/veille"
CFG = json.loads((ROOT / "tools/veille_config.json").read_text())
TH, SITES = CFG["thresholds"], CFG["sites"]
OFFLINE = os.environ.get("VEILLE_OFFLINE")
UA = "meteo-veille/1.0 (usage personnel, non commercial)"
NOW = datetime.now(timezone.utc)
errors = []

# ------------------------------------------------------------------ réseau
def get(name, url, tries=3):
    if OFFLINE:
        return (Path(OFFLINE) / name).read_text()
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}"
            if e.code in (400, 404): break
        except Exception as e:
            last = str(e)[:80]
        time.sleep(4 * (i + 1) ** 2)
    raise RuntimeError(f"{name}: {last}")

def jget(name, url): return json.loads(get(name, url))
def as_list(x): return x if isinstance(x, list) else [x]
def qs(**kw): return urllib.parse.urlencode(kw, safe=",")

def quantile(v, p):
    v = sorted(x for x in v if x is not None)
    if not v: return None
    k = (len(v) - 1) * p; f = math.floor(k); c = min(f + 1, len(v) - 1)
    return v[f] + (v[c] - v[f]) * (k - f)
def mean(v):
    v = [x for x in v if x is not None]
    return sum(v) / len(v) if v else None
def r1(x): return None if x is None else round(x, 1)
def share(v, pred):
    v = [x for x in v if x is not None]
    return round(sum(1 for x in v if pred(x)) / len(v), 2) if v else None
def by_day(times, vals, agg):
    days = {}
    for t, v in zip(times, vals):
        if v is not None: days.setdefault(t[:10], []).append(v)
    return {d: agg(x) for d, x in days.items()}

# ------------------------------------------------------------------ sections
def deterministic():
    out = {}
    for sid, s in SITES.items():
        url = "https://api.open-meteo.com/v1/forecast?" + qs(latitude=s["lat"], longitude=s["lon"], models="ecmwf_ifs025,gfs_seamless", forecast_days=15, timezone="Europe/Paris",
              hourly="temperature_2m,precipitation,snowfall,temperature_850hPa,wind_speed_850hPa,wind_direction_850hPa")
        j = as_list(jget(f"det_{sid}.json", url))[0]; h = j["hourly"]; T = h["time"]; out[sid] = {}
        for m in ("ecmwf_ifs025", "gfs_seamless"):
            g = lambda v: h.get(f"{v}_{m}") or [None] * len(T)
            tmin = by_day(T, g("temperature_2m"), min); tmax = by_day(T, g("temperature_2m"), max)
            pr = by_day(T, g("precipitation"), sum); sn = by_day(T, g("snowfall"), sum); t8 = by_day(T, g("temperature_850hPa"), mean)
            ws = g("wind_speed_850hPa"); wd = g("wind_direction_850hPa")
            cdir = {}; 
            for t, a, b in zip(T, ws, wd):
                if a is not None and b is not None: cdir.setdefault(t[:10], []).append((a, math.radians(b)))
            def circ(x):
                sx = sum(a * math.sin(b) for a, b in x); sy = sum(a * math.cos(b) for a, b in x)
                return (math.degrees(math.atan2(sx, sy)) % 360, mean([a for a, _ in x]))
            rows = []
            for d in sorted(tmin):
                dr, sp = circ(cdir[d]) if d in cdir else (None, None)
                cont = bool(dr is not None and TH["continental_dir_min"] <= dr <= TH["continental_dir_max"] and sp >= TH["continental_wind_kmh"] and t8.get(d) is not None and t8[d] <= TH["continental_t850"])
                rows.append({"d": d, "tmin": r1(tmin[d]), "tmax": r1(tmax[d]), "pr": r1(pr.get(d)), "sn": r1(sn.get(d)), "t850": r1(t8.get(d)), "w850d": r1(dr), "w850s": r1(sp), "cont": cont})
            out[sid][m] = rows
    return {"sites": out}

ENS_KEY = re.compile(r"^(temperature_2m|snowfall|precipitation|temperature_850hPa)(?:_member(\d+))?_(ecmwf_ifs025_ensemble|ncep_gefs025)$")
def calib():
    """Écart habituel journal - modèle (Val-d'Oise), calculé par calibrate.py. Appliqué seulement s'il est net (|biais| >= 0,5 °C, >= 20 nuits froides)."""
    try: b = json.loads((OUT.parent / "bias.json").read_text())
    except Exception: return None
    nc, bc = b.get("n_cold") or 0, b.get("bias_cold")
    b["shift"] = round(bc * nc / (nc + 10), 2) if bc is not None and nc >= 20 and abs(bc) >= 0.5 else 0.0
    return b

def ensembles():
    out = {}; CAL = calib()
    for sid, s in SITES.items():
        url = "https://ensemble-api.open-meteo.com/v1/ensemble?" + qs(latitude=s["lat"], longitude=s["lon"], models="ecmwf_ifs025,gfs025", forecast_days=15, timezone="Europe/Paris",
              hourly="temperature_2m,snowfall,precipitation,temperature_850hPa")
        j = as_list(jget(f"ens_{sid}.json", url))[0]; h = j["hourly"]; T = h["time"]
        mem = {}  # modèle -> membre -> variable -> valeurs
        for k, v in h.items():
            m = ENS_KEY.match(k)
            if m: mem.setdefault(m.group(3), {}).setdefault(int(m.group(2) or 0), {})[m.group(1)] = v
        perm = {}
        for model, ms in mem.items():
            days = {}
            for mid, vv in ms.items():
                tn = by_day(T, vv.get("temperature_2m", []), min); tx = by_day(T, vv.get("temperature_2m", []), max)
                sn = by_day(T, vv.get("snowfall", []), sum) if "snowfall" in vv else {}
                t8 = by_day(T, vv.get("temperature_850hPa", []), mean) if "temperature_850hPa" in vv else {}
                for d in tn: days.setdefault(d, []).append((tn[d], tx.get(d), sn.get(d), t8.get(d)))
            perm[model] = days
        pooled = {}
        for model, days in perm.items():
            for d, rows in days.items(): pooled.setdefault(d, []).extend(rows)
        shift = CAL["shift"] if (CAL and sid == "vo") else 0.0
        def summarize(days):
            res = []
            for d in sorted(days)[:15]:
                r = days[d]; tn0 = [x[0] for x in r]; tn = [x + shift for x in tn0]; tx = [x[1] for x in r]; sn = [x[2] for x in r]; t8 = [x[3] for x in r]
                res.append({"d": d, "n": len(r), "tmin": [r1(quantile(tn, p)) for p in (.1, .5, .9)], **({"tmin_raw": [r1(quantile(tn0, p)) for p in (.1, .5, .9)], "p_gel_raw": share(tn0, lambda x: x <= TH["frost_tmin"])} if shift else {}), "tmax": [r1(quantile(tx, p)) for p in (.1, .5, .9)],
                            "p_gel": share(tn, lambda x: x <= TH["frost_tmin"]), "p_gel3": share(tn, lambda x: x <= TH["hard_frost_tmin"]),
                            "p_nothaw": share(tx, lambda x: x is not None and x <= 0), "p_snow": share(sn, lambda x: x >= TH["snow_cm_day"]) if any(x is not None for x in sn) else None,
                            "p_t850": share(t8, lambda x: x <= TH["t850_cold"]) if any(x is not None for x in t8) else None})
            return res
        out[sid] = {"pool": summarize(pooled), "ecmwf": summarize(perm.get("ecmwf_ifs025_ensemble", {})), "gefs": summarize(perm.get("ncep_gefs025", {})),
                    "members": {k: len(next(iter(v.values()))) if v else 0 for k, v in perm.items()}}
    return {"sites": out, "calib": CAL}

def seasonal():
    c = SITES["vo"]
    url = "https://seasonal-api.open-meteo.com/v1/seasonal?" + qs(latitude=c["lat"], longitude=c["lon"], monthly="temperature_2m_anomaly,snowfall_anomaly", forecast_days=210, models="ecmwf_seas5_ensemble_mean")
    j = as_list(jget("seasonal.json", url))[0]["monthly"]
    months = [{"m": t[:7], "t": v, "sn": s} for t, v, s in zip(j["time"], j["temperature_2m_anomaly"], j["snowfall_anomaly"])]
    djf = [x["t"] for x in months if x["m"][5:] in ("12", "01", "02") and x["t"] is not None][:3]
    res = {"months": months, "djf": r1(mean(djf)) if djf else None, "model": "ECMWF SEAS5 (moyenne d'ensemble, 51 membres)"}
    try:  # facultatif : NAO saisonnière (proxy = anomalie de pression Açores − Islande) ; noms de variables non vérifiés
        u = "https://seasonal-api.open-meteo.com/v1/seasonal?" + qs(latitude="64.13,38.7", longitude="-21.9,-27.2", monthly="pressure_msl_anomaly", forecast_days=210, models="ecmwf_seas5_ensemble_mean")
        a = as_list(jget("seasonal_nao.json", u)); ice, azo = a[0]["monthly"], a[1]["monthly"]
        res["nao_proxy"] = [{"m": t[:7], "v": r1((b - i) / 100 if max(abs(b), abs(i)) > 50 else (b - i))} for t, i, b in zip(ice["time"], ice["pressure_msl_anomaly"], azo["pressure_msl_anomaly"]) if i is not None and b is not None]
    except Exception as e:
        res["nao_proxy_error"] = str(e)[:60]
    return res

def parse_daily(txt, n=120):
    rows = []
    for line in txt.splitlines():
        p = line.split()
        if len(p) == 4:
            try: rows.append((f"{int(p[0]):04d}-{int(p[1]):02d}-{int(p[2]):02d}", float(p[3])))
            except ValueError: pass
    return rows[-n:]
def parse_fc_csv(txt):
    rows = []
    for line in txt.splitlines():
        line = line.strip()
        if not line or line[0] in "#%": continue
        p = [x for x in re.split(r"[,\s;]+", line) if x]
        m = re.match(r"^(\d{4})[-/]?(\d{2})[-/]?(\d{2})", p[0]); nums = p[1:]
        if not m and len(p) > 3 and re.fullmatch(r"\d{4}", p[0]) and p[1].isdigit() and p[2].isdigit(): m = re.match(r"(\d{4})(\d+)(\d+)", "".join(p[:3])); d = f"{int(p[0]):04d}-{int(p[1]):02d}-{int(p[2]):02d}"; nums = p[3:]
        elif m: d = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
        else: continue
        v = [float(x) for x in nums if re.fullmatch(r"-?\d+(\.\d+)?", x)]
        if v: rows.append({"d": d, "v": r1(mean(v) if len(v) >= 10 else v[0]), "lo": r1(min(v)) if len(v) >= 10 else None, "hi": r1(max(v)) if len(v) >= 10 else None})
    return rows

def indices():
    res = {}
    for k, f in (("nao", "norm.daily.nao.index.b500101.current.ascii"), ("ao", "norm.daily.ao.index.b500101.current.ascii")):
        rows = parse_daily(get(f"{k}.txt", f"https://ftp.cpc.ncep.noaa.gov/cwlinks/{f}"), 120)
        if not rows: raise RuntimeError(f"{k}: fichier vide")
        v = [x[1] for x in rows]
        res[k] = {"last": {"d": rows[-1][0], "v": v[-1]}, "m5": r1(mean(v[-5:])), "m7": r1(mean(v[-7:])), "m30": r1(mean(v[-30:])), "series": [r1(x) for x in v[-90:]], "from": rows[-90][0] if len(rows) >= 90 else rows[0][0]}
        try:
            fc = parse_fc_csv(get(f"{k}_fc.csv", f"https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.{k}.gefs.{'z500' if k == 'nao' else 'z1000'}.120days.csv"))
            if len(fc) >= 5: res[k]["fc"] = fc[:16]; res[k]["fc_m5"] = r1(mean([x["v"] for x in fc[:5] if x["v"] is not None]))
        except Exception as e:
            res[k]["fc_error"] = str(e)[:50]
    return res

def enso():
    rows = []
    for line in get("sstoi.txt", "https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices").splitlines()[1:]:
        p = line.split()
        if len(p) >= 10: rows.append((f"{p[0]}-{int(p[1]):02d}", float(p[9])))
    last = rows[-6:]; a = last[-1][1]
    state = "El Niño très fort" if a >= 2 else "El Niño fort" if a >= 1.5 else "El Niño" if a >= 0.5 else "La Niña forte" if a <= -1.5 else "La Niña" if a <= -0.5 else "neutre"
    prev = rows[-24:-12]
    return {"nino34": [{"m": m, "a": v} for m, v in last], "anom": a, "state": state,
            "yr": [{"m": m, "a": v} for m, v in rows[-12:]], "yr_prev": [{"m": m, "a": v} for m, v in prev]}

ERDDAP = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg_LonPM180.csv?sst"
SST_BOX = "[(0.0)][(45.125):8:(59.125)][(-49.875):8:(-15.875)]"  # Atlantique Nord, grille 2°

def _sst_series(t0, t1):
    """Moyenne pondérée (cos lat) de la SST sur la boîte, tous les 7 jours de t0 à t1 inclus."""
    txt = get("sst_erddap.csv", f"{ERDDAP}[({t0}T12:00:00Z):7:({t1}T12:00:00Z)]{SST_BOX}")
    acc = {}
    for line in txt.splitlines()[2:]:
        c = line.split(",")
        if len(c) < 5 or c[4] in ("", "NaN"): continue
        w = math.cos(math.radians(float(c[2]))); a = acc.setdefault(c[0][:10], [0.0, 0.0]); a[0] += w * float(c[4]); a[1] += w
    return [v[0] / v[1] for _, v in sorted(acc.items())], sorted(acc)

def sst_atl():
    """SST Atlantique Nord : NOAA OISST v2.1 (ERDDAP), anomalie vs 1991-2020 calculée sur le même jour de l'année."""
    from datetime import date, timedelta
    last = get("sst_erddap.csv", f"{ERDDAP}[(last)]{SST_BOX.replace(':8:', ':80:')}").splitlines()[2].split(",")[0][:10]
    d1 = date.fromisoformat(last); d0 = d1 - timedelta(days=91)
    if (NOW.date() - d1).days > 20: raise RuntimeError(f"OISST non à jour (dernière date {last})")
    cur, days = _sst_series(d0.isoformat(), d1.isoformat())
    if len(cur) < 12: raise RuntimeError("OISST : série incomplète")
    refs = []
    for y in range(1991, 2021):
        try:
            dd = d0.replace(year=y)
        except ValueError:
            dd = d0.replace(year=y, day=28)
        try:
            v, _ = _sst_series(dd.isoformat(), (dd + timedelta(days=91)).isoformat())
            if len(v) == len(cur): refs.append(v)
        except Exception: pass
    if len(refs) < 20: raise RuntimeError(f"OISST : climatologie incomplète ({len(refs)}/30 années)")
    clim = [st.mean(r[k] for r in refs) for k in range(len(cur))]
    anom = [c - m for c, m in zip(cur, clim)]
    sd = st.pstdev([r[-1] - clim[-1] for r in refs]) or 0.3
    return {"d_index": len(cur) - 1, "date": days[-1], "year": d1.year, "sst": r1(cur[-1]), "anom": round(anom[-1], 2), "z": round(anom[-1] / sd, 1),
            "anom_30d": round(anom[-5], 2) if len(anom) >= 5 else None, "series": [round(x, 2) for x in anom], "step_days": 7,
            "base": "1991-2020", "zone": "Atlantique Nord 45-60°N, 50-15°O (NOAA OISST v2.1)"}

def strat():
    lats = [60] * 8 + [85] * 4; lons = [0, 45, 90, 135, 180, -135, -90, -45] + [0, 90, 180, -90]
    url = "https://api.open-meteo.com/v1/forecast?" + qs(latitude=",".join(map(str, lats)), longitude=",".join(map(str, lons)), models="gfs_seamless", past_days=14, forecast_days=16, timezone="UTC",
          hourly="wind_speed_30hPa,wind_direction_30hPa,temperature_30hPa")
    js = as_list(jget("strat.json", url)); days = {}
    for k, j in enumerate(js):
        h = j["hourly"]
        for t, ws, wd, tt in zip(h["time"], h["wind_speed_30hPa"], h["wind_direction_30hPa"], h["temperature_30hPa"]):
            if not t.endswith("T12:00"): continue
            d = days.setdefault(t[:10], {"u": [], "t": []})
            if k < 8 and ws is not None and wd is not None: d["u"].append(-ws / 3.6 * math.sin(math.radians(wd)))
            if k >= 8 and tt is not None: d["t"].append(tt)
    ser = [{"d": d, "u": r1(mean(v["u"])), "t": r1(mean(v["t"]))} for d, v in sorted(days.items())]
    today = NOW.strftime("%Y-%m-%d"); i0 = max(i for i, x in enumerate(ser) if x["d"] <= today)
    fc = ser[i0:]; u0 = ser[i0]["u"]; t0 = ser[i0]["t"]
    rev = next((x["d"] for x in fc if x["u"] is not None and x["u"] <= 0), None)
    umin = min((x["u"] for x in fc if x["u"] is not None), default=None)
    drise = max((x["t"] - t0 for x in fc if x["t"] is not None and t0 is not None), default=None)
    return {"series": ser, "i0": i0, "u_now": u0, "u_min_fc": umin, "reversal": rev, "t_now": t0, "dT_max_fc": r1(drise),
            "note": "Proxy à 30 hPa (≈24 km) via GFS : vent zonal moyen sur 8 points à 60°N, T moyenne sur 4 points à 85°N. La définition WMO d'un SSW majeur utilise 10 hPa."}

def jet():
    lats = [40, 45, 50, 55, 60]; lons = [-50, -35, -20, -5]; P = [(a, o) for o in lons for a in lats]
    url = "https://api.open-meteo.com/v1/forecast?" + qs(latitude=",".join(str(a) for a, _ in P), longitude=",".join(str(o) for _, o in P), models="gfs_seamless", forecast_days=10, timezone="UTC", hourly="wind_speed_250hPa")
    js = as_list(jget("jet.json", url)); days = {}
    for (a, o), j in zip(P, js):
        h = j["hourly"]
        for t, v in zip(h["time"], h["wind_speed_250hPa"]):
            if t.endswith("T12:00") and v is not None: days.setdefault(t[:10], {}).setdefault(o, []).append((v / 3.6, a))
    rows = []
    for d, per in sorted(days.items()):
        lat_max = []; sp = []
        for o, v in per.items():
            s, a = max(v); lat_max.append(a); sp.append(s)
        rows.append({"d": d, "lat": r1(mean(lat_max)), "ms": r1(mean(sp)), "wavy": r1(st.pstdev(lat_max)) if len(lat_max) > 1 else 0})
    return {"days": rows, "note": "Maximum de vent à 250 hPa sur une grille 5° (40–60°N, 50°W–5°W) : indicatif, résolution grossière."}

def vigilance():
    url = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/weatherref-france-vigilance-meteo-departement/records?" + urllib.parse.urlencode({"where": 'domain_id="95" OR domain_id="75"', "limit": 100})
    rec = jget("vigilance.json", url)["results"]; out = {}
    for r in rec:
        o = out.setdefault(r["domain_id"], {}).setdefault(r["phenomenon"], {"id": r["phenomenon_id"], "J": 1, "J1": 1})
        o[r["echeance"]] = max(o.get(r["echeance"], 1), r["color_id"])
    return {"depts": out, "product": max((r["product_datetime"] for r in rec), default=None)}

# ------------------------------------------------------------------ analyse
def level_bucket(x, edges):
    return sum(1 for e in edges if x >= e)

def analyze(S, prev):
    sig, alerts = [], []
    ens = S.get("ens", {}).get("sites"); det = S.get("det", {}).get("sites")
    # 1) ensembles & modèles
    lvl_ens, detail = 0, "Données d'ensemble indisponibles."
    ens_info = {}
    if ens:
        for sid in SITES:
            pool = ens[sid]["pool"]; mx = lambda k, a, b: max([x[k] or 0 for x in pool[a:b]] or [0])
            run, best = 0, 0
            n0 = sum(1 for x in pool[1:11] if x["tmin"][1] is not None and x["tmin"][1] <= TH["frost_tmin"])
            for x in pool[1:11]:
                if x["tmin"][1] is not None and x["tmax"][1] is not None and x["tmin"][1] <= TH["wave_tmin_median"] and x["tmax"][1] <= TH["wave_tmax_median"]: run += 1; best = max(best, run)
                else: run = 0
            ens_info[sid] = {"p_gel_max": mx("p_gel", 1, 11), "p_gel3_max": mx("p_gel3", 1, 11), "p_snow_max": mx("p_snow", 1, 8), "wave_run": best,
                             "n_gel_med": n0, "tmin_med_min": min([x["tmin"][1] for x in pool[1:11] if x["tmin"][1] is not None] or [None]), "med_tmin_j5": pool[5]["tmin"][1] if len(pool) > 5 else None}
        e = ens_info["vo"]
        lvl_ens = 4 if e["wave_run"] >= TH["wave_days"] and (e["tmin_med_min"] or 0) <= -5 else 3 if e["wave_run"] >= TH["wave_days"] else 2 if e["n_gel_med"] >= 2 else 1 if (e["n_gel_med"] >= 1 or e["p_gel_max"] >= TH["gel_prob_watch"]) else 0
        detail = f"Val-d'Oise : gel (Tmin ≤ 0 °C) jusqu'à {round(e['p_gel_max']*100)} % des membres, neige ≥ 1 cm jusqu'à {round(e['p_snow_max']*100)} % (J+1→J+7)."
    cont = {}
    if det:
        for sid in SITES:
            for m in ("ecmwf_ifs025", "gfs_seamless"):
                cont[f"{sid}_{m}"] = sum(1 for x in det[sid][m][2:11] if x["cont"])
    cont_flag = any(v >= TH["continental_days"] for k, v in cont.items() if k.startswith("vo"))
    sig.append({"id": "ens", "label": "Prévisions GFS · ECMWF · ensembles", "level": lvl_ens, "state": ["Pas de froid", "Gelée possible", "Gelées probables", "Épisode froid", "Vague de froid probable"][lvl_ens], "detail": detail,
                "continental": cont_flag, "ok": bool(ens)})
    # 2) NAO / AO
    ix = S.get("idx")
    if ix:
        vals = [ix[k]["m5"] for k in ("nao", "ao") if k in ix and ix[k].get("m5") is not None] + [ix[k]["fc_m5"] for k in ("nao", "ao") if k in ix and ix[k].get("fc_m5") is not None]
        low = min(vals) if vals else 0
        lv = level_bucket(-low, [abs(TH["nao_ao_negative"]), 1.0, abs(TH["nao_ao_strong_negative"]), 2.0]) if low < 0 else 0
        sig.append({"id": "nao_ao", "label": "NAO · AO", "level": lv, "state": ["Neutres / positives", "Légèrement négatives", "Négatives", "Fortement négatives", "Très fortement négatives"][lv],
                    "detail": f"NAO {ix['nao']['m5']:+.1f} · AO {ix['ao']['m5']:+.1f} (moy. 5 j obs.)" + (f" · prév. 5 j : NAO {ix['nao'].get('fc_m5','n.d.')} / AO {ix['ao'].get('fc_m5','n.d.')}" if any('fc_m5' in ix[k] for k in ix) else ""), "ok": True, "low": low})
    else: sig.append({"id": "nao_ao", "label": "NAO · AO", "level": 0, "state": "Indisponible", "detail": "", "ok": False})
    # 3) vortex
    s = S.get("strat")
    if s and s.get("u_now") is not None:
        lv = 4 if (s["reversal"] and s["dT_max_fc"] is not None and s["dT_max_fc"] >= TH["strat_dT_rise_K"]) else 3 if s["reversal"] else 2 if (s["u_min_fc"] is not None and s["u_min_fc"] <= TH["strat_u_weak_ms"]) else 1 if (s["u_now"] < TH["strat_u_watch_ms"] or (s["u_min_fc"] or 99) < TH["strat_u_watch_ms"]) else 0
        sig.append({"id": "strat", "label": "Vortex polaire · SSW (proxy 30 hPa)", "level": lv, "state": ["Vortex établi", "Vortex en affaiblissement", "Vortex affaibli", "Inversion du vent prévue", "Réchauffement + inversion"][lv],
                    "detail": f"Vent zonal 60°N ≈ {s['u_now']} m/s (min prévu {s['u_min_fc']} m/s)" + (f" · inversion le {s['reversal']}" if s["reversal"] else ""), "ok": True})
    else: sig.append({"id": "strat", "label": "Vortex polaire · SSW (proxy 30 hPa)", "level": 0, "state": "Indisponible", "detail": "", "ok": False})
    # 4) saisonnier
    sea = S.get("seas")
    if sea and sea.get("djf") is not None:
        d = sea["djf"]; lv = 4 if d <= -1.0 else 3 if d <= -0.7 else 2 if d <= TH["seas5_cold_K"] else 1 if d < 0.5 else 0
        sig.append({"id": "seas5", "label": "ECMWF SEAS5 (saisonnier)", "level": lv, "state": ["Hiver plus doux que la normale", "Hiver proche de la normale", "Hiver plutôt frais", "Hiver froid", "Hiver très froid"][lv],
                    "detail": f"Anomalie déc–fév ≈ {d:+.1f} K (modèle, non corrigé des biais)", "ok": True})
    else: sig.append({"id": "seas5", "label": "ECMWF SEAS5 (saisonnier)", "level": 0, "state": "Indisponible", "detail": "", "ok": False})
    # 5) jet
    jt = S.get("jet")
    if jt and len(jt["days"]) > 3:
        d = jt["days"][3:10]; lat = mean([x["lat"] for x in d]); ms = mean([x["ms"] for x in d]); wavy = mean([x["wavy"] for x in d])
        lv = (2 if lat <= 46 else 1 if lat <= 50 else 0) + (1 if ms < 40 and wavy >= 6 else 0)
        sig.append({"id": "jet", "label": "Jet-stream (250 hPa)", "level": min(lv, 4), "state": ["Zonal, rapide", "Légèrement incurvé", "Dévié vers le sud", "Dévié et ondulé", "Très ondulé / bloqué"][min(lv, 4)],
                    "detail": f"J+3→J+9 : latitude du maximum ≈ {lat:.0f}°N · {ms:.0f} m/s · ondulation {wavy:.1f}°", "ok": True})
    else: sig.append({"id": "jet", "label": "Jet-stream (250 hPa)", "level": 0, "state": "Indisponible", "detail": "", "ok": False})
    # 6) ENSO + SST (info)
    en = S.get("enso")
    sig.append({"id": "enso", "label": "ENSO · El Niño", "level": 0, "state": en["state"] if en else "Indisponible", "detail": f"Niño 3.4 : {en['anom']:+.2f} °C ({en['nino34'][-1]['m']})" if en else "", "ok": bool(en), "info": True})
    sa = S.get("sst")
    sig.append({"id": "sst", "label": "Atlantique Nord · SST", "level": 0, "state": ("Anormalement chaud" if sa["z"] >= 2 else "Plus chaud que la normale" if sa["z"] >= 0.7 else "Plus froid que la normale" if sa["z"] <= -0.7 else "Proche de la normale") if sa else "Indisponible",
                "detail": f"{sa['anom']:+.2f} °C vs {sa['base']} ({sa['z']:+.1f} σ)" if sa else "", "ok": bool(sa), "info": True})
    # 7) vigilance
    vg = S.get("vig"); vmax = 1; vlist = []
    if vg:
        for dept, ph in vg["depts"].items():
            for name, o in ph.items():
                if o["id"] in (5, 7):
                    c = max(o["J"], o["J1"]); vmax = max(vmax, c)
                    if c >= 2: vlist.append((dept, name, c))
    sig.append({"id": "vigilance", "label": "Bulletins Météo-France · vigilance", "level": {1: 0, 2: 2, 3: 3, 4: 4}[vmax], "state": ["Vert", "Jaune", "Orange", "Rouge"][vmax - 1] if vg else "Indisponible",
                "detail": "Grand froid et neige/verglas, Paris (75) et Val-d'Oise (95)" if vg else "", "ok": bool(vg), "vlist": vlist})
    W = CFG["weights"]; lv = {x["id"]: x["level"] for x in sig}
    score = round(sum(W[k] * lv.get(k, 0) / 4 for k in W))
    headline = {"score": score, "label": "Aucun signal froid" if score < 15 else "Signal froid faible" if score < 35 else "Signal froid modéré" if score < 55 else "Signal froid fort"}
    # alertes
    def add(i, sev, title, body): alerts.append({"id": i, "sev": sev, "title": title, "body": body})
    if ens:
        e = ens_info["vo"]
        if cont_flag and e["n_gel_med"] >= 1:
            add("froid_continental", 2, "Signal de froid continental", f"Flux de nord-est/est à 850 hPa avec air froid sur ≥ {TH['continental_days']} jours (J+2→J+10) et gel médian prévu en Val-d'Oise.")
        if lvl_ens >= 3: add("vague_de_froid", 3 if lvl_ens == 4 else 2, "Possibilité de vague de froid", f"≥ {TH['wave_days']} jours consécutifs avec Tmin médiane ≤ {TH['wave_tmin_median']} °C et Tmax ≤ {TH['wave_tmax_median']} °C (ensembles ECMWF+GEFS, Val-d'Oise).")
        for sid in SITES:
            e2 = ens_info[sid]
            pool = ens[sid]["pool"][1:8]
            if any((x["p_snow"] or 0) >= TH["snow_prob_alert"] and x["tmin"][1] is not None and x["tmin"][1] <= TH["snow_tmin_max"] for x in pool):
                add(f"neige_{sid}", 2, f"Configuration favorable à la neige — {SITES[sid]['label']}", f"≥ {round(TH['snow_prob_alert']*100)} % des membres avec ≥ {TH['snow_cm_day']:g} cm de neige/jour sur J+1→J+7.")
    if ix and ix.get("nao") and sig[1]["ok"] and sig[1]["low"] <= TH["nao_ao_strong_negative"]:
        add("nao_ao", 2, "NAO/AO fortement négatives", sig[1]["detail"])
    if s and sig[2]["level"] >= 3: add("vortex", 3 if sig[2]["level"] == 4 else 2, "Perturbation importante du vortex polaire", sig[2]["detail"] + " (proxy 30 hPa à confirmer sur 10 hPa).")
    if sea and prev and prev.get("metrics", {}).get("djf") is not None and sea.get("djf") is not None:
        dj = sea["djf"] - prev["metrics"]["djf"]
        if dj <= TH["seas5_shift_alert_K"] or (prev["metrics"]["djf"] > TH["seas5_cold_K"] >= sea["djf"]):
            add("seas5_shift", 2, "Changement majeur des prévisions saisonnières", f"Anomalie déc–fév SEAS5 : {prev['metrics']['djf']:+.1f} → {sea['djf']:+.1f} K.")
    for dept, name, c in vlist:
        if c >= TH["vigilance_alert_level"]: add(f"vig_{dept}_{re.sub('[^a-z]', '', name)}", c - 1, f"Vigilance Météo-France {['', '', 'jaune', 'orange', 'rouge'][c]} — {name} ({dept})", "Bulletin officiel Météo-France.")
    metrics = {"djf": sea["djf"] if sea else None, "nao_m5": ix["nao"]["m5"] if ix else None, "ao_m5": ix["ao"]["m5"] if ix else None, "u30": s["u_now"] if s else None,
               "p_gel_max_vo": ens_info["vo"]["p_gel_max"] if ens else None, "p_snow_max_vo": ens_info["vo"]["p_snow_max"] if ens else None,
               "p_snow_max_paris": ens_info["paris"]["p_snow_max"] if ens else None, "tmin_j5_vo": ens_info["vo"]["med_tmin_j5"] if ens else None, "score": score}
    return sig, alerts, headline, metrics, ens_info, cont

def run_series(S):
    det = S.get("det", {}).get("sites")
    if not det: return {}
    return {f"{sid}_{m[:4]}": {x["d"]: x["tmin"] for x in det[sid][m]} for sid in SITES for m in ("ecmwf_ifs025", "gfs_seamless")}

# ------------------------------------------------------------------ main
def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rd = lambda p, d: json.loads(p.read_text()) if p.exists() else d
    last = rd(OUT / "latest.json", {}); hist = rd(OUT / "history.json", [])
    prev = hist[-1] if hist else None
    S, status = {}, {}
    for key, fn in (("det", deterministic), ("ens", ensembles), ("seas", seasonal), ("idx", indices), ("enso", enso), ("sst", sst_atl), ("strat", strat), ("jet", jet), ("vig", vigilance)):
        try: S[key] = fn(); status[key] = {"ok": True}
        except Exception as e:
            msg = str(e)[:140]; errors.append(f"{key}: {msg}"); status[key] = {"ok": False, "error": msg}
            old = last.get("sections", {}).get(key)
            if old: S[key] = old; status[key]["stale"] = True
    sig, alerts, headline, metrics, ens_info, cont = analyze(S, prev)
    # comparaison avec l'exécution précédente
    diff = []
    labels = {"score": ("Score froid", "/100"), "tmin_j5_vo": ("Tmin médiane J+5 (Val-d'Oise)", "°C"), "p_gel_max_vo": ("Prob. gel max J+1→J+10 (VO)", ""), "p_snow_max_vo": ("Prob. neige max J+1→J+7 (VO)", ""),
              "p_snow_max_paris": ("Prob. neige max J+1→J+7 (Paris)", ""), "nao_m5": ("NAO (moy. 5 j)", ""), "ao_m5": ("AO (moy. 5 j)", ""), "u30": ("Vent zonal 60°N 30 hPa", "m/s"), "djf": ("SEAS5 anomalie déc–fév", "K")}
    for k, (lab, u) in labels.items():
        cur, old = metrics.get(k), (prev or {}).get("metrics", {}).get(k)
        if cur is not None: diff.append({"k": k, "label": lab, "unit": u, "cur": cur, "prev": old, "delta": None if old is None else round(cur - old, 2)})
    runs = []
    ps = (prev or {}).get("series", {}); cs = run_series(S)
    for key, cur in cs.items():
        for d, v in sorted(cur.items())[3:9:2]:
            o = ps.get(key, {}).get(d)
            if v is not None and o is not None: runs.append({"series": key, "d": d, "cur": v, "prev": o, "delta": round(v - o, 1)})
    # alertes : n'avertir que des nouveautés / hausses de gravité
    st_prev = last.get("alert_state", {}); st_new, outbox = {}, []
    for a in alerts:
        o = st_prev.get(a["id"]); notify = (not o) or a["sev"] > o["sev"]  # une alerte n'est envoyée qu'à son apparition ou si sa gravité augmente
        st_new[a["id"]] = {"sev": a["sev"], "since": (o or {}).get("since", NOW.isoformat(timespec="minutes")), "notified": NOW.isoformat(timespec="minutes") if notify else o["notified"]}
        a["since"] = st_new[a["id"]]["since"]; a["new"] = bool(notify)
        if notify: outbox.append(a)
    latest = {"generated": NOW.isoformat(timespec="minutes"), "sites": {k: v["label"] for k, v in SITES.items()}, "headline": headline, "signals": sig, "alerts": alerts, "diff": diff, "runs": runs,
              "ens_info": ens_info, "continental_days": cont, "status": status, "sections": S, "alert_state": st_new,
              "thresholds": TH}
    (OUT / "latest.json").write_text(json.dumps(latest, ensure_ascii=False, separators=(",", ":")))
    hist.append({"ts": latest["generated"], "metrics": metrics, "levels": {x["id"]: x["level"] for x in sig}, "series": cs, "alerts": [a["id"] for a in alerts]})
    (OUT / "history.json").write_text(json.dumps(hist[-120:], ensure_ascii=False, separators=(",", ":")))
    (OUT / "outbox.json").write_text(json.dumps(outbox, ensure_ascii=False, indent=1))
    print(f"veille: score {headline['score']} ({headline['label']}) · {len(alerts)} alerte(s) active(s) · {len(outbox)} à notifier · sections KO : {[k for k, v in status.items() if not v['ok']]}")
    for e in errors: print("  !", e, file=sys.stderr)

if __name__ == "__main__":
    main()
