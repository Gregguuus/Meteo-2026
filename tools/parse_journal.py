#!/usr/bin/env python3
"""Journal météo texte libre -> docs/data/journal.json

Entrée : docs/data/journal_raw.txt  (lignes « 12 mars : 3°c à 5h40 humide / 8°c soleil »)
Sortie : docs/data/journal.json     (un objet par jour : matin `am`, après-midi `pm`)

Règles (voir DESIGN/README) :
  - « # 2025 » change l'année ; une ligne « 2  : idem » reprend le mois précédent.
  - matin / après-midi séparés par « / » ou « - » (si la 2e partie contient un chiffre).
  - sans « / » mais avec 2 températures : la 2e est l'après-midi.
  - « idem » recopie la même tranche du jour précédent (température et/ou temps).
  - heures (5h40, 10h) jamais prises pour des températures.
  - « ressenti » : valeur après le mot, sinon valeur avant.
"""
import json, re, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "docs/data/journal_raw.txt"
OUT = ROOT / "docs/data/journal.json"

FIXES = {  # coquilles du texte source
    "16 octobre : 15 h à 10h": "16 octobre : 15° à 10h",
    "19 janvier : deux °à 6h40": "19 janvier : 2°à 6h40",
}
# Week-ends notés sans jour par jour : on les injecte, marqués « approx »
EXTRA = [
    ("2025-10-11", None, 18, ["soleil"]), ("2025-10-12", None, 18, ["soleil"]),
    ("2026-03-21", None, 16, ["soleil"]), ("2026-03-22", None, 16, ["soleil"]),
]
# Jours passés hors du Val-d'Oise (exclus des stats « locales »)
AWAY = [("2025-01-01", "2025-01-01"), ("2025-02-17", "2025-02-20"), ("2025-04-13", "2025-04-21"),
        ("2025-07-20", "2025-08-03"), ("2025-10-11", "2025-10-12"),
        ("2026-04-21", "2026-04-29"), ("2026-07-18", "2026-08-02")]

def norm(s): return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")

def month_of(w):
    w = norm(w)[:4]
    t = w[:3]
    if t == "jui": return 6 if w[3:4] == "n" else 7
    if t == "jul": return 7
    table = {"jan": 1, "fev": 2, "mar": 3, "avr": 4, "mai": 5, "aou": 8, "sep": 9, "oct": 10, "ocr": 10, "nov": 11, "dec": 12}
    return table.get(t)

EMO = [("🌫", "brouillard"), ("⛈", "orage"), ("🌩", "orage"), ("❄", "neige"), ("🌧", "pluie"), ("☁", "nuageux"),
       ("⛅", "voile"), ("🌥", "voile"), ("🌞", "soleil"), ("☀", "soleil"), ("💨", "vent")]
KW = [(r"neige", "neige"), (r"gr[eê]le", "neige"), (r"orage|orageux|tornade", "orage"),
      (r"pluie|pluvieux|averses?|bruine|pleut|temp[eê]te", "pluie"), (r"brouillard", "brouillard"),
      (r"nuageux|nuages?|couvert|gris|couver\b", "nuageux"), (r"mitig[eé]|mi figue|bof|entre les deux", "voile"),
      (r"soleil|beau\b|beaux|parfaite|ensoleill", "soleil"), (r"\bvent\b|💨", "vent")]
NUM = re.compile(r"(?<![\w.,])(-?\d+(?:[.,]\d+)?)(?!\s*h)(?!\d)")
HOUR = re.compile(r"(?<![\w])(\d{1,2})\s*h\s*(\d{2})?(?!\w)")

def tags(seg):
    s = seg.lower()
    s = re.sub(r"sans pluie|no wind|sans vent", " ", s)
    out = []
    for ch, t in EMO:
        if ch in seg and t not in out: out.append(t)
    for rx, t in KW:
        if re.search(rx, s) and t not in out: out.append(t)
    if "humide" in s and "pluie" not in out and "brouillard" not in out: out.append("humide")
    return out

def temps(seg):
    s = seg.replace("º", "°")
    s = re.sub(r"(\d)°,(\d)", r"\1.\2", s)
    s = re.sub(r"(\d)°(\d)(?!\d*\s*h)", r"\1.\2", s)
    return [float(x.replace(",", ".")) for x in NUM.findall(s)], s

def hour(seg):
    m = HOUR.search(seg)
    return f"{int(m.group(1))}:{m.group(2) or '00'}" if m else None

def slot(seg, prev):
    seg = seg.strip()
    out = {"t": None, "h": None, "f": None, "c": []}
    if not seg: return out
    vals, s = temps(seg)
    low = seg.lower()
    if "ressenti" in low:
        after = temps(low.split("ressenti", 1)[1])[0]
        if after:
            out["f"] = after[0]; before = temps(low.split("ressenti", 1)[0])[0]
            out["t"] = before[-1] if before else None
        else:
            out["f"] = vals[0] if vals else None
    elif vals: out["t"] = vals[0]
    out["h"] = hour(seg)
    out["c"] = tags(seg)
    if re.search(r"\bidem\b", low) and prev:
        if out["t"] is None: out["t"] = prev["t"]
        if not out["c"]: out["c"] = list(prev["c"])
    return out

def split_slots(rest):
    segs = [x for x in re.split(r"\s*/(?:\s*/)*\s*|\s+-\s+(?=.*\d)", rest) if x is not None]
    segs = [x for x in segs if x.strip()]
    if not segs: return "", ""
    if len(segs) == 1:
        vals, _ = temps(segs[0])
        if len(vals) >= 2 and "ressenti" not in segs[0].lower():  # « 6,5 à 5h40 18° soleil à 18h » : matin puis après-midi
            nums = list(NUM.finditer(temps(segs[0])[1]))
            cut = nums[1].start()
            s = temps(segs[0])[1]
            return s[:cut], s[cut:]
        return segs[0], ""
    am = segs[0]
    pm = ""
    for x in segs[1:]:
        if temps(x)[0] or re.search(r"\bidem\b|pluie|soleil|☀|☁|🌧|nuage|beau", x.lower()):
            pm = x; break
    return am, pm or segs[1]

def parse():
    recs, year, prev_month = {}, None, None
    prev_am = prev_pm = None
    for raw in RAW.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        for k, v in FIXES.items():
            if line.startswith(k): line = v + line[len(k):]
        if not line: continue
        if line.startswith("#"):
            year = int(re.search(r"\d{4}", line).group()); prev_month = None; continue
        m = re.match(r"^(?:Givrand\s+)?(\d{1,2})(?:er)?\s+([A-Za-zÀ-ÿ]+)\s*(.*)$", line)
        month = None
        if m and month_of(m.group(2)):
            day, month, rest = int(m.group(1)), month_of(m.group(2)), m.group(3)
        else:
            m2 = re.match(r"^(\d{1,2})\s*[:;]\s*(.*)$", line)
            if m2 and prev_month: day, month, rest = int(m2.group(1)), prev_month, m2.group(2)
            else: continue
        prev_month = month
        rest = re.sub(r"^\s*[:;]\s*", "", rest)
        lieu = None
        for k in ("Challans", "Pornic", "Givrand", "Domont", "Bordeaux", "Saumur", "Nantes", "Autoire", "Saint-Père", "Saint père", "sables d’Olonne", "Mont dore", "Compiegne"):
            if re.search(k, line, re.I): lieu = k.replace("saint père", "Saint-Père"); break
        am_s, pm_s = split_slots(rest)
        am, pm = slot(am_s, prev_am), slot(pm_s, prev_pm)
        if not (am_s.strip() or pm_s.strip()): continue
        if pm_s.strip() == "" and not re.search(r"\bidem\b", rest.lower()) and len(temps(rest)[0]) <= 1 and not am["h"]:
            am["u"] = 1  # un seul chiffre sans heure : tranche incertaine (exclu des stats « minimum »)
        if re.fullmatch(r"\s*idem\s*", rest.lower()) and prev_am:  # ligne « idem » seule
            am, pm = dict(prev_am, h=None), dict(prev_pm or slot("", None))
        d = f"{year}-{month:02d}-{day:02d}"
        rec = {"d": d, "am": am, "pm": pm, "raw": rest.strip()}
        if lieu: rec["lieu"] = lieu
        recs[d] = rec
        prev_am, prev_pm = am, pm
    for d, tm, ta, c in EXTRA:
        if d not in recs:
            recs[d] = {"d": d, "am": slot("", None), "pm": {"t": ta, "h": None, "f": None, "c": c}, "raw": "week-end (approx.)", "approx": 1}
    for d, r in recs.items():
        r["away"] = int(any(a <= d <= b for a, b in AWAY))
        if r["am"]["t"] is None and r["pm"]["t"] is None and not r["am"]["c"] and not r["pm"]["c"] and r["am"]["f"] is None:
            r["empty"] = 1
    out = [recs[k] for k in sorted(recs) if not recs[k].get("empty")]
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return out

if __name__ == "__main__":
    out = parse()
    n_t = sum(1 for r in out if r["am"]["t"] is not None)
    print(f"{len(out)} jours -> {OUT.relative_to(ROOT)}  (matin avec température : {n_t})")
    if "-v" in sys.argv:
        for r in out: print(r["d"], r["am"]["t"], r["am"]["h"], r["am"]["c"], "|", r["pm"]["t"], r["pm"]["c"], "|", r["raw"][:50])
