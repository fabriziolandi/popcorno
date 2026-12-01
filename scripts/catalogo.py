#!/usr/bin/env python3
"""Catalogo COMPLETO per l'Italia di ogni piattaforma streaming, da TMDB.
Scrive public/data/catalogo/<chiave>.json in formato compatto:
{"k":"netflix","agg":"AAAA-MM-GG","t":[[id,tipo,titolo,anno,voto,generi,popolarita,poster,numero_voti,lingua_originale,durata], ...]; trame in public/data/trame/<id%100>.json}
tipo: 0 film, 1 serie. durata: minuti (per le serie un episodio), 0 se non ancora letta o sconosciuta;
le durate (e le saghe) stanno in cache in DURATE (default data/durate.json), al massimo DURATE_MAX titoli e SAGHE_MAX saghe
nuovi per esecuzione (scripts/durate.py). Scrive anche public/data/saghe.json, le saghe per le maratone.
Uso: TMDB_KEY=... python3 scripts/catalogo.py [cartella_uscita]"""
import re, os, sys, json, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import date
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import durate

K = os.environ["TMDB_KEY"]
OUT = sys.argv[1] if len(sys.argv) > 1 else "public/data/catalogo"
os.makedirs(OUT, exist_ok=True)

PROV = {"netflix": (8, "flatrate"), "prime": (119, "flatrate"), "disney": (337, "flatrate"), "hbo": (1899, "flatrate"),
        "apple": (350, "flatrate"), "paramount": (531, "flatrate"), "now": (39, "flatrate"),
        "raiplay": (222, "free|ads|flatrate"), "infinity": (359, "free|ads|flatrate"),
        "pluto": (300, "free|ads"), "rakuten": (35, "free|ads"), "mubi": (11, "flatrate")}
# Servizi cercati per nome tra le piattaforme TMDB in Italia (codice non fisso): se TMDB non ne
# ha uno, quel catalogo si salta e l'app va avanti senza.
# (Infinity+ no: su TMDB ha pochi titoli, il suo catalogo e' sotto Mediaset Infinity.)
PROV_NOME = {"timvision": (r"^timvision$", "flatrate"), "crunchyroll": (r"^crunchyroll$", "flatrate"),
             "discovery": (r"^discovery\+$", "flatrate")}

def get(path, **q):
    q.update(api_key=K, language="it-IT")
    url = "https://api.themoviedb.org/3" + path + "?" + urllib.parse.urlencode(q)
    for i in range(4):
        try:
            with urllib.request.urlopen(url, timeout=25) as r: return json.load(r)
        except Exception:
            time.sleep(1 + i)
    return {}

def short(t, n=160):
    t = (t or "").strip().replace("\n", " ")
    return t if len(t) <= n else t[:n].rsplit(" ", 1)[0] + "…"

def row(kind, r):
    return [r["id"], 0 if kind == "movie" else 1, r.get("title") or r.get("name") or "",
            (r.get("release_date") or r.get("first_air_date") or "")[:4], round(r.get("vote_average", 0), 1),
            r.get("genre_ids", [])[:3], round(r.get("popularity", 0)), r.get("poster_path") or "", short(r.get("overview")), r.get("vote_count", 0), r.get("original_language") or ""]

def fetch(key, kind):
    pid, mon = PROV[key]
    base = dict(watch_region="IT", with_watch_providers=pid, with_watch_monetization_types=mon,
                sort_by="popularity.desc", include_adult="false")
    first = get(f"/discover/{kind}", page=1, **base)
    pages = min(first.get("total_pages", 0), 500)
    res = list(first.get("results", []))
    with ThreadPoolExecutor(8) as ex:
        for d in ex.map(lambda p: get(f"/discover/{kind}", page=p, **base), range(2, pages + 1)):
            res += d.get("results", [])
    return [row(kind, r) for r in res if (r.get("title") or r.get("name"))]

def providers():
    nomi = {}
    for kind in ("movie", "tv"):
        for r in get(f"/watch/providers/{kind}", watch_region="IT").get("results", []):
            nomi[r["provider_name"]] = r["provider_id"]
    return nomi

nomi = providers()
for n, i in sorted(nomi.items()):
    if re.search(r"tim|crunchy|infinity|mediaset|discovery", n, re.I): print("TMDB IT:", i, n, file=sys.stderr)
for key, (rx, mon) in PROV_NOME.items():
    trovati = [i for n, i in nomi.items() if re.search(rx, n.strip(), re.I)]
    if len(trovati) == 1 and trovati[0] not in {v[0] for v in PROV.values()}: PROV[key] = (trovati[0], mon)
    else: print("catalogo", key, "saltato: piattaforme TMDB trovate", trovati, file=sys.stderr)

tot, trame, cataloghi = 0, {}, {}
for key in PROV:
    rows, seen = [], set()
    for kind in ("movie", "tv"):
        for r in fetch(key, kind):
            if (r[0], r[1]) in seen: continue
            seen.add((r[0], r[1])); rows.append(r)
    rows.sort(key=lambda r: -r[6])
    for r in rows:
        if r[8]: trame[("m" if r[1] == 0 else "t") + str(r[0])] = r[8]
    cataloghi[key] = [r[:8] + [r[9], r[10]] for r in rows]

# Durate e saghe: i titoli piu' popolari prima, gli altri nelle esecuzioni dopo (scripts/durate.py)
DUR = os.environ.get("DURATE", "data/durate.json")
oggi = date.today().isoformat()
cache = durate.carica(DUR)
tutte = [durate.chiave(r[1], r[0]) for r in sorted((r for rs in cataloghi.values() for r in rs), key=lambda r: -r[6])]
letti = durate.completa(tutte, cache, lambda k: get(f"/{'movie' if k[0] == 'm' else 'tv'}/{k[1:]}"), int(os.environ.get("DURATE_MAX", "8000")))
ids_saghe = [durate.saga(cache, k) for k in tutte if durate.saga(cache, k)]
letti_s = durate.completa_saghe(ids_saghe, cache, lambda i: get(f"/collection/{i}"), oggi, int(os.environ.get("SAGHE_MAX", "1500")))
durate.salva(DUR, cache, tutte + [f"c{i}" for i in ids_saghe])
print("durate: lette", letti, "saghe lette", letti_s, "in cache", len(cache), "titoli", len(set(tutte)), file=sys.stderr)

for key, rows in cataloghi.items():
    rows = [r + [durate.durata(cache, durate.chiave(r[1], r[0]))] for r in rows]
    with open(os.path.join(OUT, key + ".json"), "w") as f:
        json.dump({"k": key, "agg": oggi, "t": rows}, f, ensure_ascii=False, separators=(",", ":"))
    tot += len(rows)
    print(key, len(rows), file=sys.stderr)
# Saghe per "Quanto tempo hai? Maratona": public/data/saghe.json (accanto alla cartella dei cataloghi)
sg = durate.saghe(cataloghi, cache, oggi)
with open(os.path.join(os.path.dirname(OUT.rstrip("/")) or ".", "saghe.json"), "w") as f:
    json.dump({"agg": oggi, "s": sg}, f, ensure_ascii=False, separators=(",", ":"))
print("saghe", len(sg), file=sys.stderr)
# trame divise in 100 file piccoli: public/data/trame/<id % 100>.json
TD = os.path.join(os.path.dirname(OUT.rstrip("/")) or ".", "trame")
os.makedirs(TD, exist_ok=True)
buckets = {}
for k, v in trame.items(): buckets.setdefault(int(k[1:]) % 100, {})[k] = v
for b in range(100):
    with open(os.path.join(TD, f"{b}.json"), "w") as f: json.dump(buckets.get(b, {}), f, ensure_ascii=False, separators=(",", ":"))
print("totale", tot, "trame", len(trame), file=sys.stderr)
