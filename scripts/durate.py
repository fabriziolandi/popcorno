"""Durate e saghe dei titoli dei cataloghi completi, lette da TMDB una volta sola e tenute in cache.
Cache (nel workflow in actions/cache), un solo file:
  "m123": [durata, id_saga]   film: minuti e saga TMDB (belongs_to_collection, 0 se nessuna)
  "t456": durata               serie: minuti di un episodio
  "c789": {"n": nome, "p": poster, "parti": [[id, titolo, data_uscita], ...], "agg": "AAAA-MM-GG"}   saga
Durata 0 = TMDB non la conosce (l'app non filtra per durata). I film salvati prima delle saghe (solo la
durata, un numero) si rileggono. A ogni esecuzione si leggono al massimo `limite` titoli, i piu' popolari
prima: la prima volta il catalogo (~30.000 titoli) si completa in qualche esecuzione."""
import json, os
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

SAGHE_GIORNI = 30   # dopo quanti giorni si rilegge una saga (per i film nuovi della serie)


def chiave(tipo, i):
    return ("m" if tipo == 0 else "t") + str(i)


def _valida(k, v):
    if k[:1] == "t": return isinstance(v, int)
    if k[:1] == "m": return isinstance(v, int) or (isinstance(v, list) and len(v) == 2)
    return k[:1] == "c" and isinstance(v, dict)


def carica(path):
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return {k: v for k, v in d.items() if _valida(k, v)} if isinstance(d, dict) else {}
    except Exception:
        return {}


def salva(path, cache, tieni):
    """Salva solo i titoli e le saghe ancora in uso: la cache non cresce senza limite."""
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({k: cache[k] for k in dict.fromkeys(tieni) if k in cache}, f, ensure_ascii=False, separators=(",", ":"))


def durata(cache, k):
    v = cache.get(k, 0)
    return v[0] if isinstance(v, list) else v


def saga(cache, k):
    v = cache.get(k)
    return v[1] if isinstance(v, list) else 0


def da_scheda(k, d):
    """Valore di cache dalla scheda TMDB del titolo; None se la lettura e' fallita (si riprova la volta dopo)."""
    if not d or not d.get("id"):
        return None
    if k[0] == "m":
        return [int(d.get("runtime") or 0), int((d.get("belongs_to_collection") or {}).get("id") or 0)]
    ert = [x for x in d.get("episode_run_time") or [] if x]
    return int(ert[0] if ert else (d.get("last_episode_to_air") or {}).get("runtime") or 0)


def completa(chiavi, cache, leggi, limite, thread=8):
    """Aggiunge alla cache i primi `limite` titoli che mancano (o film senza saga), nell'ordine di `chiavi`.
    leggi(chiave) -> scheda TMDB (dict, {} se fallisce). Restituisce quanti titoli ha letto."""
    mancano = [k for k in dict.fromkeys(chiavi) if k not in cache or (k[0] == "m" and not isinstance(cache[k], list))]
    mancano = mancano[:max(limite, 0)]
    with ThreadPoolExecutor(thread) as ex:
        for k, d in zip(mancano, ex.map(leggi, mancano)):
            v = da_scheda(k, d)
            if v is not None:
                cache[k] = v
    return len(mancano)


def completa_saghe(ids, cache, leggi, oggi, limite, thread=8):
    """Legge le saghe `ids` che mancano o sono vecchie di SAGHE_GIORNI. leggi(id) -> /collection/<id>."""
    vecchia = (date.fromisoformat(oggi) - timedelta(days=SAGHE_GIORNI)).isoformat()
    da_leggere = [i for i in dict.fromkeys(ids) if (cache.get(f"c{i}") or {}).get("agg", "") < vecchia][:max(limite, 0)]
    with ThreadPoolExecutor(thread) as ex:
        for i, d in zip(da_leggere, ex.map(leggi, da_leggere)):
            if d and d.get("id"):
                parti = [[p["id"], p.get("title") or "", p.get("release_date") or ""] for p in d.get("parts") or [] if p.get("id")]
                cache[f"c{i}"] = {"n": d.get("name") or "", "p": d.get("poster_path") or "", "parti": parti, "agg": oggi}
    return len(da_leggere)


def saghe(cataloghi, cache, oggi):
    """Saghe da proporre per una maratona: almeno 2 film usciti, e i primi 2 su almeno una piattaforma.
    cataloghi: {chiave_piattaforma: [righe del catalogo]}. Per ogni film: id, titolo, anno, durata, voto,
    numero di voti, generi, popolarita' e piattaforme (vuoto se non e' in nessun catalogo)."""
    film = {}
    for key, rows in cataloghi.items():
        for r in rows:
            if r[1] != 0: continue
            f = film.setdefault(r[0], {"r": r, "k": []})
            if key not in f["k"]: f["k"].append(key)
    out = []
    for cid in sorted({saga(cache, chiave(0, i)) for i in film} - {0}):
        c = cache.get(f"c{cid}")
        if not c: continue
        parti = sorted((p for p in c["parti"] if p[2] and p[2] <= oggi), key=lambda p: p[2])
        if len(parti) < 2 or not all(p[0] in film for p in parti[:2]): continue
        f = []
        for i, t, uscita in parti:
            x = film.get(i)
            r = x["r"] if x else None
            f.append([i, r[2] if r else t, uscita[:4], durata(cache, chiave(0, i)), r[4] if r else 0, r[8] if r else 0,
                      r[5] if r else [], r[6] if r else 0, x["k"] if x else []])
        out.append({"id": cid, "n": c["n"], "p": c["p"], "f": f})
    out.sort(key=lambda s: -max(x[7] for x in s["f"]))
    return out
