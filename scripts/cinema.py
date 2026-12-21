#!/usr/bin/env python3
"""Orari dei cinema di oggi nelle province, da movieplayer.it, dalle multisala The Space Cinema e dalle sale che
vendono i biglietti con Webtic (sale unite, senza doppioni). mymovies.it e' pronto ma spento (CINEMA_MYMOVIES=1): ci ha bloccati, serve il permesso.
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
                "nuovo essai shop arena il lo la le gli di del della dei de da in al alla c o".split())
CATENE = {"space", "uci"}


def parole(nome, citta=""):
    """Le parole che distinguono una sala: senza quelle generiche ('cinema', 'multisala', le catene) e la citta'."""
    via = set(nrm(citta).split())
    return {p for p in nrm(nome).split() if len(p) >= 2 and p not in GENERICHE and p not in via}


def stesso_nome(a, b, citta=""):
    """Due nomi che possono indicare la stessa sala. Se entrambi hanno parole proprie, ne serve una in comune
    ('Roma Est' e 'RomaEst' valgono uguali); se uno ha solo catena e citta' ('UCI Cinemas Palermo'),
    basta la stessa catena. 'UCI Bicocca' e 'UCI Milano Fiori' restano diverse."""
    pa, pb = parole(a, citta), parole(b, citta)
    if pa and pb:
        unite_a, unite_b = "".join(sorted(pa)), "".join(sorted(pb))
        return bool(pa & pb) or any(len(w) >= 3 and w in unite_b for w in pa) or any(len(w) >= 3 and w in unite_a for w in pb)
    return bool(CATENE & set(nrm(a).split()) & set(nrm(b).split()))


def unisci(prima, seconda, citta=""):
    """Sale delle due fonti senza doppioni. Due sale sono la stessa se i nomi si somigliano (stesso_nome) e almeno
    un terzo degli spettacoli (film e ora) coincide, oppure se sono della stessa catena con il 90% degli spettacoli
    uguali (The Space 'Barilla Center' e 'Parma Centro'). Gli spettacoli da soli non bastano: le sale della stessa
    catena hanno spesso gli stessi orari. Le coppie si scelgono dalla piu' simile e ogni sala si accoppia una volta
    sola (due The Space della stessa provincia restano due). Della coppia resta la copia con piu' spettacoli."""
    coppie = []
    for j, s in enumerate(seconda):
        sp = spettacoli(s)
        for i, x in enumerate(prima):
            sx = spettacoli(x)
            c = len(sp & sx)
            catena = CATENE & set(nrm(s["n"]).split()) & set(nrm(x["n"]).split())
            if sp and sx and (stesso_nome(s["n"], x["n"], citta) and c >= min(len(sp), len(sx)) / 3
                              or catena and c >= 0.9 * min(len(sp), len(sx))):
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
    vince la forma piu' usata, meglio se non tutta maiuscola.
    Webtic scrive spesso Ogni Parola Maiuscola e taglia i titoli lunghi: le sue forme valgono meno, e un titolo
    tagliato ('Il Re Dei Re - La Più Grande Storia Mai') diventa quello intero se c'e'."""
    conta, altre = {}, set()
    for sale in tutte:
        for x in sale:
            webtic = "webtic" in x.get("url", "")
            for f in x["f"]:
                c = conta.setdefault(nrm(f["t"]), {})
                c[f["t"]] = c.get(f["t"], 0) + (1 if webtic else 10)
                if not webtic: altre.add(nrm(f["t"]))
    lunghi = sorted(altre, key=len, reverse=True)
    intero = {k: k if k in altre else next((l for l in lunghi if len(k) >= 15 and l.startswith(k)), k) for k in conta}
    scelto = {k: maiuscole(max(v.items(), key=lambda kv: (not kv[0].isupper(), kv[1], kv[0]))[0]) for k, v in conta.items()}
    for sale in tutte:
        for x in sale:
            for f in x["f"]:
                f["t"] = scelto[intero[nrm(f["t"])]]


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


# Terza fonte: Webtic, la biglietteria online di centinaia di sale (indipendenti, piccole catene, multisala).
# Una richiesta per l'elenco delle sale e dei titoli, poi una per ogni sala che oggi ha film (non teatro o concerti).
WT = "https://restapi.webtic.it"
WT_HEADERS = {**UA, "Accept": "application/json", "Content-Type": "application/json",
              "Origin": "https://www.webtic.it", "Referer": "https://www.webtic.it/"}
# Sigla della provincia -> slug, dove il nome di Webtic e' diverso dal nostro (le altre si trovano per nome).
WT_SIGLE = {"AO": "aosta", "BZ": "bolzano", "FC": "forli", "MB": "monza-e-brianza", "MS": "massa", "PU": "pesaro",
            "RC": "reggio-calabria", "RE": "reggio-emilia", "VB": "verbania"}


def post_wt(path, corpo):
    for i in range(3):
        try:
            req = urllib.request.Request(WT + path, data=json.dumps(corpo).encode(), headers=WT_HEADERS, method="POST")
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            time.sleep(2 + 3 * i)
    return None


def nome_sala(t):
    """'CINE CITY ARISTON CATANIA' -> 'Cine City Ariston Catania' (le sigle corte restano: 'UCI')."""
    if not t.isupper(): return t
    return " ".join(w if w in ("UCI", "VIP", "AMC") else w.capitalize() for w in t.split())


def sale_cinema_wt(portale, slug_di):
    """Le sale Webtic con almeno un film in programma: [(slug, sala)]. Salta The Space (ha la sua fonte)."""
    dati = (portale or {}).get("Data") or {}
    sale = dati.get("WebticLocals") or {}
    con_film = {int(l["LocalId"]) for t in (dati.get("WebticTitles") or {}).values() if t.get("ClassType") == "Cinema"
                for p in t.get("Provinces") or [] for l in p.get("Locals") or []}
    out = []
    for l in sale.values():
        slug = WT_SIGLE.get(l.get("ProvinceId")) or slug_di.get(nrm(l.get("Province")))
        if int(l["LocalId"]) in con_film and slug and "space" not in nrm(l.get("Description")).split():
            out.append((slug, l))
    return out


# Le sale scrivono nel titolo la versione: '(O.V.) Dune', '3d - Avengers', 'Dune (It)', 'Exit 8 (H 1.35)',
# 'Avengers: Doomsday Infinity Vision-Atmos'. Per Popcorno conta il film: le versioni si uniscono.
TAG_DAVANTI = re.compile(r"^\s*(?:\([^)]{1,25}\)|(?:3d|2d|4dx|vos|ov|atmos|premiere|anteprima|cinemamma|imax|70mm energia|energia"
                         r"|dolby vision \+ atmos|dolby atmos)\b\s*-?)\s*", re.I)
TAG_DIETRO = re.compile(r"\s*(?:\([^)]{1,25}\)|-?\s*(?:3d|2d|4dx|ov|vos|imax|sala imax|in 4k|4k|laser.*|atmos.*|infinity.*|dolby.*"
                        r"|original version.*|v\.?m\.? ?\d\d|sala xl|xl))\s*$", re.I)


def pulisci_titolo(t):
    t = re.sub(r"\s+", " ", t or "").strip()
    for _ in range(4):
        nuovo = TAG_DIETRO.sub("", TAG_DAVANTI.sub("", t)).strip(" -")
        if nuovo == t or not nuovo: break
        t = nuovo
    return re.sub(r"(\w):(\w)", r"\1: \2", t)


def parse_wt(dati, giorno=None):
    """Film e orari di oggi dalla programmazione di una sala Webtic (getFullScheduling)."""
    giorno = giorno or OGGI
    films = []
    for e in (((dati or {}).get("DS") or {}).get("Scheduling") or {}).get("Events") or []:
        if str(e.get("Type", "")).upper() != "CINEMA": continue
        orari = sorted({p["Time"][:5] for d in e.get("Days") or [] if str(d.get("Day", ""))[:10] == giorno
                        for p in d.get("Performances") or [] if re.match(r"^\d\d:\d\d", str(p.get("Time", "")))})
        t = pulisci_titolo(e.get("Title"))
        if not (t and orari): continue
        stesso = next((f for f in films if nrm(f["t"]) == nrm(t)), None)
        if stesso:
            stesso["o"] = sorted(set(stesso["o"]) | set(orari))
        else:
            films.append({"t": t, "o": orari})
    return films


def sale_wt(slug_di):
    """Provincia -> sale Webtic con gli orari di oggi."""
    elenco = sale_cinema_wt(post_wt("/WebticPortal/WebticPortalData", {}), slug_di)
    print("Webtic: sale con film", len(elenco), file=sys.stderr)

    def una(item):
        slug, l = item
        time.sleep(0.5)
        f = parse_wt(post_wt("/Webtic/CallOldWebtic", {"OldWebticRequest": {"meta": {"QueryParams": {
            "wtid": "getFullScheduling", "localid": l["LocalId"], "trackid": 33}}}}))
        citta = (l.get("Town") or "").strip()
        return slug, ({"n": nome_sala(l.get("Description", "").strip()), "ind": citta.title() if citta.isupper() else citta,
                       "url": f"https://www.webtic.it/app/shopping/loadLocal/{l.get('ProvinceId')}/{l['LocalId']}", "f": f} if f else None)

    out = {}
    with ThreadPoolExecutor(3) as ex:
        for slug, sala in ex.map(una, elenco):
            if sala: out.setdefault(slug, []).append(sala)
    return out


SPACE_OGGI = {}
WT_OGGI = {}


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
    sale = unisci(sale, WT_OGGI.get(s, []), nome)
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
    note = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "citta.json"), encoding="utf-8"))
    nomi = {**note, **dict(prov)}
    try:
        WT_OGGI.update(sale_wt({nrm(n): s for s, n in nomi.items()}))
    except Exception as e:  # senza Webtic restano le altre fonti
        print(f"Webtic: {e}", file=sys.stderr)
    print("Webtic:", sum(len(v) for v in WT_OGGI.values()), "sale", file=sys.stderr)
    # Le province che solo Webtic conosce (es. Caserta, Chieti) hanno comunque la loro pagina.
    prov = prov + [(s, nomi.get(s, s.replace("-", " ").title())) for s in sorted(set(WT_OGGI) - {s for s, _ in prov})]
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
