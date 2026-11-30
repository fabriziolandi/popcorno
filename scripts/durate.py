"""Durate dei titoli dei cataloghi completi (minuti), lette da TMDB una volta sola e tenute in cache.
Film: durata del film. Serie: durata di un episodio. 0 = TMDB non la conosce (l'app non filtra per durata).
Cache: {"m123": 98, "t456": 45} ("m" film, "t" serie, come data/trame); nel workflow sta in actions/cache.
A ogni esecuzione si leggono al massimo `limite` titoli nuovi, i piu' popolari prima: la prima volta
il catalogo (~30.000 titoli) si completa in qualche esecuzione, poi si leggono solo i titoli arrivati."""
import json, os
from concurrent.futures import ThreadPoolExecutor


def chiave(tipo, i):
    return ("m" if tipo == 0 else "t") + str(i)


def carica(path):
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return {k: v for k, v in d.items() if isinstance(v, int)} if isinstance(d, dict) else {}
    except Exception:
        return {}


def salva(path, cache, tieni):
    """Salva solo i titoli ancora nei cataloghi: la cache non cresce senza limite."""
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({k: cache[k] for k in tieni if k in cache}, f, separators=(",", ":"))


def da_scheda(k, d):
    """Durata dalla scheda TMDB del titolo; None se la lettura e' fallita (si riprova la volta dopo)."""
    if not d or not d.get("id"):
        return None
    if k[0] == "m":
        return int(d.get("runtime") or 0)
    ert = [x for x in d.get("episode_run_time") or [] if x]
    return int(ert[0] if ert else (d.get("last_episode_to_air") or {}).get("runtime") or 0)


def completa(chiavi, cache, leggi, limite, thread=8):
    """Aggiunge alla cache le durate dei primi `limite` titoli che mancano, nell'ordine di `chiavi`.
    leggi(chiave) -> scheda TMDB (dict, {} se fallisce). Restituisce quanti titoli ha letto."""
    mancano = [k for k in dict.fromkeys(chiavi) if k not in cache][:max(limite, 0)]
    with ThreadPoolExecutor(thread) as ex:
        for k, d in zip(mancano, ex.map(leggi, mancano)):
            v = da_scheda(k, d)
            if v is not None:
                cache[k] = v
    return len(mancano)
