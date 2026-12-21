#!/usr/bin/env python3
"""Orari dei cinema di oggi nei capoluoghi di provincia, da movieplayer.it e dalle multisala The Space Cinema
(sale unite, senza doppioni). mymovies.it e' pronto ma spento (CINEMA_MYMOVIES=1): ci ha bloccati, serve il permesso.
Scrive public/data/cinema/<provincia>.json = {"citta","agg","sale":[{"n","ind","url","f":[{"t","o":["16:30",...]}]}]}
e public/data/cinema/index.json = {"<provincia>": {"n": "Nome", "sale": N, "film": N}}.
Uso: python3 scripts/cinema.py [cartella_uscita]"""
import os, re, sys, json, time, html, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo

OUT = sys.argv[1] if len(sys.argv) > 1 else "public/data/cinema"
BASE = "https://movieplayer.it"
UA = {"User-Agent": "Mozilla/5.0 (compatible; PopcornoBot/1.0; +https://popcorno.it/)", "Accept-Language": "it-IT,it;q=0.9"}
try:
    OGGI = datetime.now(ZoneInfo("Europe/Rome")).strftime("%Y-%m-%d")
except Exception:  # Windows senza tzdata (solo in locale)
    OGGI = datetime.now().strftime("%Y-%m-%d")


def fetch(path):
    for i in range(3):
        try:
            req = urllib.request.Request(BASE + path, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            if "404" in str(e): return ""
            time.sleep(2 + 3 * i)
    return ""


def tokens(raw):
    raw = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>|<!--[\s\S]*?-->", " ", raw)
    return [re.sub(r"\s+", " ", html.unescape(t)).strip() for t in re.split(r"<[^>]+>", raw) if t.strip()]


def slug(s):
    s = unicodedata.normalize("NFD", s.lower()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


RATING = re.compile(r"^(N/D|/5|\d(\.\d)?)$")
ORA = re.compile(r"^\d\d\.\d\d$")


def parse_cinema(raw):
    t = tokens(raw)
    title = re.search(r"<title>\s*(.*?)\s*-\s*Movieplayer", raw, re.S)
    name = html.unescape(title.group(1)).strip() if title else ""
    ind = next((x for x in t if re.search(r" - [^-]+ \([A-Z]{2}\)$", x) and len(x) < 120), "")
    films, cur = [], None
    for k, x in enumerate(t):
        if x == "VOTA":
            j = k - 1
            while j > 0 and RATING.match(t[j]): j -= 1
            cur = {"t": t[j], "o": []}; films.append(cur)
        elif x == "Boxoffice" and cur is not None:
            break
        elif cur is not None and ORA.match(x):
            o = x.replace(".", ":")
            if o not in cur["o"]: cur["o"].append(o)
    films = [f for f in films if f["o"]]
    return name, ind, films


# Fonte in attesa di permesso (CINEMA_MYMOVIES=1): mymovies.it ha gli orari di molte sale che su movieplayer mancano (es. le multisala di Catania).
# Pagina della citta' -> link alle sale con programmazione -> pagina della sala con un blocco per film.
MM = "https://www.mymovies.it"


def fetch_mm(path):
    for i in range(3):
        try:
            req = urllib.request.Request(MM + path, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            if "404" in str(e): return ""
            time.sleep(2 + 3 * i)
    return ""


def parse_mm_sala(raw):
    """Nome, indirizzo e film con orari di una pagina sala di mymovies."""
    m = re.search(r"<title>\s*(?:Cinema\s+)?(.*?)\s*\|\s*MYmovies", raw, re.S)
    nome = html.unescape(m.group(1)).strip() if m else ""
    ind = re.search(r"((?:Via|Viale|Piazza|Piazzale|Corso|Largo|Vicolo|Contrada|Strada|Lungomare|Galleria|Centro)\b[^<>\n]{2,60}? - [A-Z][^<>.\n]{1,40}?)\.", raw)
    films = []
    for blocco in re.split(r'class="schedine-titolo"', raw)[1:]:
        t = re.search(r'<a[^>]*title="([^"]+)"', blocco[:800])
        orari = []
        for o in re.findall(r'mm-weight-700">\s*(\d\d:\d\d)\s*<', blocco):
            if o not in orari: orari.append(o)
        if t and orari:
            films.append({"t": html.unescape(t.group(1)).strip(), "o": orari})
    return nome, (ind.group(1).strip() if ind else ""), films


def sale_mm(s):
    raw = fetch_mm(f"/cinema/{s}/")
    sale = []
    for id_ in sorted(set(re.findall(rf'mymovies\.it/cinema/{re.escape(s)}/(\d+)/', raw))):
        time.sleep(0.4)
        r = fetch_mm(f"/cinema/{s}/{id_}/")
        if not r: continue
        n, ind, f = parse_mm_sala(r)
        if f: sale.append({"n": n, "ind": ind, "url": f"{MM}/cinema/{s}/{id_}/", "f": f})
    return sale


# Seconda fonte: le multisala The Space Cinema, dal loro sito (stessi dati delle pagine "al cinema").
# Una richiesta per l'elenco e una per sala, una volta al giorno. Molte sono nei centri commerciali fuori citta':
# vanno nella pagina del capoluogo, con il comune nell'indirizzo. Una sala nuova non in elenco si salta.
SPACE = "https://www.thespacecinema.it/api/microservice/showings/cinemas"
SPACE_PROVINCE = {
    "1028": ("torino", "Beinasco"), "1018": ("torino", "Torino"), "1032": ("catania", "Belpasso"),
    "1003": ("bologna", "Bologna"), "1024": ("bari", "Casamassima"), "1036": ("catanzaro", "Catanzaro"),
    "1034": ("catanzaro", "Lamezia Terme"), "1016": ("milano", "Cerro Maggiore"), "1020": ("milano", "Rozzano"),
    "1030": ("monza-e-brianza", "Vimercate"), "1027": ("perugia", "Corciano"), "1035": ("firenze", "Firenze"),
    "1008": ("genova", "Genova"), "1004": ("grosseto", "Grosseto"), "1007": ("roma", "Guidonia Montecelio"),
    "1021": ("roma", "Roma"), "1025": ("roma", "Roma"), "1012": ("padova", "Limena"), "1017": ("livorno", "Livorno"),
    "1002": ("pavia", "Montebello della Battaglia"), "1026": ("pescara", "Montesilvano"), "1019": ("napoli", "Napoli"),
    "1033": ("napoli", "Nola"), "1013": ("parma", "Parma"), "1031": ("parma", "Parma"), "1010": ("udine", "Pradamano"),
    "1029": ("cagliari", "Quartucciu"), "1014": ("cagliari", "Sestu"), "1015": ("salerno", "Salerno"),
    "1009": ("treviso", "Silea"), "1001": ("lecce", "Surbo"), "1006": ("terni", "Terni"), "1011": ("trieste", "Trieste"),
    "1023": ("verona", "Lugagnano"), "1022": ("vicenza", "Torri di Quartesolo"),
}


def fetch_json(url):
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={**UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            time.sleep(2 + 3 * i)
    return None


def maiuscole(t):
    """'SUCCEDERÀ QUESTA NOTTE' -> 'Succederà questa notte' (se l'altra fonte non ha il titolo scritto meglio)."""
    return t[:1] + t[1:].lower() if t.isupper() else t


def parse_space(dati, giorno=None):
    """Film e orari di oggi di una sala The Space, dalla risposta di .../cinemas/<id>/films."""
    giorno = giorno or OGGI
    films = []
    for f in (dati or {}).get("result") or []:
        orari = sorted({s["startTime"][11:16] for g in f.get("showingGroups") or [] if g.get("date", "")[:10] == giorno
                        for s in g.get("sessions") or [] if s.get("startTime", "")[:10] == giorno})
        if f.get("filmTitle") and orari:
            films.append({"t": f["filmTitle"].strip(), "o": orari})
    return films


def sale_space():
    """Provincia -> sale The Space con gli orari di oggi."""
    elenco = fetch_json(SPACE) or {}
    out = {}
    for c in (x for g in elenco.get("result") or [] for x in g.get("cinemas") or []):
        dove = SPACE_PROVINCE.get(str(c.get("cinemaId")))
        if not dove:
            print(f"The Space: sala {c.get('cinemaId')} {c.get('fullName')} non in elenco", file=sys.stderr)
            continue
        time.sleep(0.5)
        f = parse_space(fetch_json(f"{SPACE}/{c['cinemaId']}/films?showingDate={OGGI}T00:00:00&minEmbargoLevel=3&includesSession=true&includeSessionAttributes=true"))
        if f:
            out.setdefault(dove[0], []).append({"n": f"The Space Cinema {c.get('cinemaName', '').strip()}", "ind": dove[1],
                                                "url": c.get("whatsOnUrl") or "https://www.thespacecinema.it/", "f": f})
    return out


def nrm(t):
    t = unicodedata.normalize("NFD", str(t or "").lower())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in t if not unicodedata.combining(c))).strip()


def spettacoli(sala):
    return {(nrm(f["t"]), o) for f in sala["f"] for o in f["o"]}


GENERICHE = set("cinema cinemas cine multisala multiscreen multiplex the space screen uci teatro film center sala "
                "nuovo essai shop arena".split())


def parole(nome, citta=""):
    """Le parole che distinguono una sala: senza quelle generiche ('cinema', 'multisala', le catene) e la citta'."""
    via = set(nrm(citta).split())
    return {p for p in nrm(nome).split() if len(p) >= 3 and p not in GENERICHE and p not in via}


def stessa_catena(a, b):
    return "space" in nrm(a).split() and "space" in nrm(b).split()


def unisci(prima, seconda, citta=""):
    """Sale delle due fonti senza doppioni. Due sale possono essere la stessa se il nome ha una parola in comune
    oltre alla citta' (King, Odeon, Porta...) o sono entrambe The Space, e almeno un terzo degli spettacoli
    (film e ora) coincide: le sale della stessa catena hanno spesso gli stessi orari, quindi gli spettacoli da soli
    non bastano. Le coppie si scelgono dalla piu' simile, e ogni sala si accoppia una volta sola (due The Space
    della stessa provincia restano due). Della coppia resta la copia con piu' spettacoli."""
    coppie = []
    for j, s in enumerate(seconda):
        sp, ps = spettacoli(s), parole(s["n"], citta)
        for i, x in enumerate(prima):
            sx = spettacoli(x)
            c = len(sp & sx)
            if (ps & parole(x["n"], citta) or stessa_catena(s["n"], x["n"])) and sp and sx and c >= min(len(sp), len(sx)) / 3:
                coppie.append((c, i, j))
    out, presi_i, presi_j = list(prima), set(), set()
    for c, i, j in sorted(coppie, reverse=True):
        if i in presi_i or j in presi_j: continue
        presi_i.add(i); presi_j.add(j)
        if len(spettacoli(seconda[j])) > len(spettacoli(prima[i])):
            out[i] = seconda[j]
    return out + [s for j, s in enumerate(seconda) if j not in presi_j]


def titoli_comuni(tutte):
    """Lo stesso film ha un solo titolo in tutte le citta' (es. 'Avengers: Doomsday' e 'Avengers - Doomsday'):
    vince la forma piu' usata, meglio se non tutta maiuscola."""
    conta = {}
    for sale in tutte:
        for x in sale:
            for f in x["f"]:
                c = conta.setdefault(nrm(f["t"]), {})
                c[f["t"]] = c.get(f["t"], 0) + 1
    scelto = {k: maiuscole(max(v.items(), key=lambda kv: (not kv[0].isupper(), kv[1], kv[0]))[0]) for k, v in conta.items()}
    for sale in tutte:
        for x in sale:
            for f in x["f"]:
                f["t"] = scelto[nrm(f["t"])]


def province():
    raw = fetch("/cinema/roma/")
    t = tokens(raw)
    nomi = {}
    if "Prov:" in t:
        for x in t[t.index("Prov:") + 1:]:
            if x.startswith("Città"): break
            if len(x) > 1: nomi[slug(x)] = x
    links = sorted(set(re.findall(r'href="/cinema/([a-z0-9-]+)/"', raw)))
    return [(s, nomi.get(s, s.replace("-", " ").title())) for s in links]


SPACE_OGGI = {}


def city(item):
    s, nome = item
    raw = fetch(f"/cinema/{s}/")
    cl = sorted(set(re.findall(r'href="(/cinema/[a-z0-9-]+_\d+/)"', raw)))
    sale = []
    for c in cl:
        time.sleep(0.4)
        r = fetch(c)
        if not r: continue
        n, ind, f = parse_cinema(r)
        if f: sale.append({"n": n, "ind": ind, "url": BASE + c, "f": f})
    sale = unisci(sale, SPACE_OGGI.get(s, []), nome)
    if os.environ.get("CINEMA_MYMOVIES") == "1":
        try:
            sale = unisci(sale, sale_mm(s), nome)
        except Exception as e:  # la fonte in piu' non deve mai togliere le altre
            print(f"mymovies {s}: {e}", file=sys.stderr)
    return s, nome, sale


def main():
    os.makedirs(OUT, exist_ok=True)
    prov = province()
    print("province:", len(prov), file=sys.stderr)
    try:
        SPACE_OGGI.update(sale_space())
    except Exception as e:  # senza The Space restano gli orari di movieplayer
        print(f"The Space: {e}", file=sys.stderr)
    print("The Space:", sum(len(v) for v in SPACE_OGGI.values()), "sale", file=sys.stderr)
    index = {}
    with ThreadPoolExecutor(6) as ex:
        tutte = [x for x in ex.map(city, prov) if x[2]]
    titoli_comuni([sale for _, _, sale in tutte])
    for s, nome, sale in tutte:
        titoli = {f["t"] for x in sale for f in x["f"]}
        json.dump({"citta": nome, "agg": OGGI, "sale": sale}, open(os.path.join(OUT, s + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
        index[s] = {"n": nome, "sale": len(sale), "film": len(titoli)}
    json.dump({"agg": OGGI, "citta": index}, open(os.path.join(OUT, "index.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("citta con orari:", len(index), "sale:", sum(v["sale"] for v in index.values()), file=sys.stderr)
    if len(index) < 10: sys.exit(1)


if __name__ == "__main__":
    main()
