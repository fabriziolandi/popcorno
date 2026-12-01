"""Riserva della guida TV: il file XMLTV italiano di epgshare01 (circa 200 canali, oggi e i giorni dopo).
scripts/guida.py lo usa solo se superguidatv.it non da' programmi (sito giu' o pagine cambiate): i canali
in chiaro e Sky restano coperti. Lo sport (NOW, DAZN) non c'e'. Confronto del 1/12/2026 con superguidatv:
69 programmi su 78 con lo stesso titolo e orario (sui canali Sky il titolo e' spesso in inglese).
Restituisce i programmi nel formato di guida.blocks(): {canale: [[ora, titolo, genere, extra], ...]},
con il genere tradotto nelle etichette di superguidatv (Film, Serie TV, Cartoni, Sport, ...)."""
import gzip, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

URL = "https://epgshare01.online/epgshare01/epg_ripper_IT1.xml.gz"
MAX_BYTES = 80 * 1024 * 1024   # file decompresso (oggi ~30 MB)

# canale di Popcorno -> id nel file (il primo con programmi)
CANALI = {
    "rai1": ["Rai1.it", "Rai.1.HD..101.it"], "rai2": ["Rai2.it", "Rai.2.HD..102.it"], "rai3": ["Rai3.it", "Rai.3.HD..103.it"],
    "r4": ["Rete.4.it"], "c5": ["Canale.5.it"], "i1": ["Italia.1.it"], "la7": ["LA7.HD.it"], "tv8": ["TV8.HD.it"],
    "nove": ["Nove.it", "NOVE.HD..149.it"], "venti": ["20.it"], "rai4": ["Rai4.it", "Rai.4..5021.it"], "iris": ["Iris.it"],
    "rai5": ["Rai5.it", "Rai.5..5023.it"], "raimovie": ["RaiMovie.it", "Rai.Movie..5024.it"],
    "raipremium": ["RaiPremium.it", "Rai.Premium..5025.it"], "cielo": ["cielo.it"], "realtime": ["Real.Time.it"],
    "cine34": ["Cine34.it"], "focus": ["Focus.it"], "giallo": ["Giallo.TV.it"], "topcrime": ["TOPcrime.HD..168.it", "Top.Crime.it"],
    "boing": ["Boing.it"], "raigulp": ["RaiGulp.it", "Rai.Gulp..5042.it"], "raiyoyo": ["RaiYoyo.it", "Rai.Yoyo..5043.it"],
    "cartoonito": ["Cartoonito.it"], "italia2": ["Italia.2.it"], "dmax": ["DMAX.it"], "raistoria": ["RaiStoria.it", "Rai.Storia..5054.it"],
    "skyuno": ["Sky.Uno.it"], "skyatlantic": ["Sky.Atlantic.it"], "skyserie": ["Sky.Serie.it"], "skyinv": ["Sky.Investigation.it"],
    "skycrime": ["Sky.Crime.it"], "history": ["History.it"], "skydocs": ["Sky.Documentaries.it"], "skynature": ["Sky.Nature.it"],
    "skyarte": ["Sky.Arte.it"], "skycin1": ["Sky.Cinema.Uno.it"], "skycin2": ["Sky.Cinema.Due.it"],
    "skycoll": ["Sky.Cinema.Collection.it"], "skyfam": ["Sky.Cinema.Family.it"], "skyact": ["Sky.Cinema.Action.it"],
    "skysus": ["Sky.Cinema.Suspense.it"], "skyrom": ["Sky.Cinema.Romance.it"], "skydra": ["Sky.Cinema.Drama.it"],
    "skycom": ["Sky.Cinema.Comedy.it"], "skycin24": ["Sky.Cinema.Uno.+24.it"],
}
SKY = {k for k in CANALI if k.startswith("sky") or k == "history"}
BAMBINI = {"boing", "raigulp", "raiyoyo", "cartoonito"}

NO = {"Telegiornale", "Notiziario", "News", "Informazione", "Meteo", "Economia", "Rubrica", "Televendita", "Religione"}
SPORT = {"Sport", "Calcio", "Motori", "Tennis", "Basket", "Ciclismo", "Rugby", "Volley", "Pallavolo", "Sci", "Atletica"}
CARTONI = {"Cartoni Animati", "Anime", "Bambini", "Per i bimbi piccoli", "Ragazzi e Musica", "Ragazzi"}
SERIE = {"Fiction", "Serie TV", "Telefilm", "Sit Com", "Sitcom", "Soap Opera", "Miniserie", "Telenovela"}
DOC = ("Mondo e Tendenze", "Documentar", "Scien", "Storia", "Natura", "Meraviglie", "Il regno", "Spazio", "Personaggi",
       "Scoperta", "Viaggi", "Arte", "Societa", "Attualita", "Biografico")
FILM_G = {"Avventura", "Azione", "Drammatico", "Commedia", "Western", "Thriller", "Storico", "Family", "Horror", "Fantascienza",
          "Giallo", "Poliziesco", "Romantico", "Fantasy", "Guerra", "Musical", "Animazione", "Sentimentale", "Comico", "Noir",
          "Crime", "Commedia Romantica", "Sportivo", "Mistero", "Altro"}


# Senza categoria (succede spesso sui canali Rai e Mediaset): si decide dal canale e dalla durata.
CANALI_FILM = {"raimovie", "iris", "cine34", "rai4", "venti", "italia2"}
CANALI_SERIE = {"raipremium", "giallo", "topcrime", "rai4"}
TG = re.compile(r"^(tg\d?|tg ?la ?7|tg2 post|telegiornale|notiziario|meteo|cinque minuti)\b", re.I)


def genere(cats, dur, src, title=""):
    """Etichetta di superguidatv per guida.make(); "" = programma da saltare (notiziari, programmi brevi)."""
    c = set(cats)
    if c & NO or TG.match(title) or 0 <= dur < 20: return ""
    if src in BAMBINI or c & CARTONI: return "Cartoni"
    if not c:
        if src in CANALI_FILM and dur >= 75: return "Film"
        if src in CANALI_SERIE: return "Serie TV"
        return "Intrattenimento" if src not in SKY else ""
    if c & SPORT and "Film" not in c and not c & FILM_G: return "Sport"
    if "Film" in c: return "Film"
    if c & SERIE: return "Serie TV"
    if c & {"Reality show", "Reality"}: return "Reality"
    if c & {"Talent Show", "Talent"}: return "Talent Show"
    if c & {"Intrattenimento", "Show", "Talk Show", "Quiz", "Varieta"}: return "Intrattenimento"
    if any(x.startswith(DOC) for x in c): return "Documentario"
    if c & FILM_G: return "Film" if dur >= 75 else "Serie TV"
    return ""


def _ora(s, tz):
    return datetime.strptime(s, "%Y%m%d%H%M%S %z").astimezone(tz)


def programmi(xml, giorno, tz):
    """Programmi della serata di `giorno` (data locale), dalle 18 alle 3 di notte, per i canali in CANALI.
    xml: contenuto del file (decompresso)."""
    root = ET.fromstring(xml)
    da = datetime.combine(giorno, datetime.min.time(), tz) + timedelta(hours=18)
    a = da + timedelta(hours=9)
    per_id = {}
    for p in root.iter("programme"):
        try:
            st, en = _ora(p.get("start"), tz), _ora(p.get("stop"), tz)
        except (TypeError, ValueError):
            continue
        if not (da <= st < a): continue
        per_id.setdefault(p.get("channel"), []).append((st, en, p))
    out = {}
    for src, ids in CANALI.items():
        lista = next((per_id[i] for i in ids if per_id.get(i)), [])
        progs = []
        for st, en, p in sorted(lista, key=lambda x: x[0]):
            dur = int((en - st).total_seconds() // 60)
            title = " ".join((p.findtext("title") or "").split())
            g = genere([(x.text or "").strip() for x in p.findall("category")], dur, src, title)
            extra = ["Prima TV"] if p.find("premiere") is not None or "1^TV" in title else []
            title = title.replace("- Anteprima 1^TV", "").replace("1^TV", "").strip(" -")
            # il genere vuoto si tiene: guida.pick() calcola la durata dal programma dopo
            if title: progs.append([st.strftime("%H:%M"), title, g, extra])
        if progs: out[src] = progs
    return out


def scarica(url=URL):
    req = urllib.request.Request(url, headers={"User-Agent": "PopcornoBot/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        dati = r.read(MAX_BYTES)
    with gzip.GzipFile(fileobj=__import__("io").BytesIO(dati)) as f:
        xml = f.read(MAX_BYTES + 1)
    if len(xml) > MAX_BYTES: raise ValueError("file della guida troppo grande")
    return xml


if __name__ == "__main__":   # prova a mano: python3 scripts/riserva_epg.py [file.xml.gz]
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo("Europe/Rome")
    except Exception:   # Windows senza tzdata: ora solare italiana
        from datetime import timezone
        tz = timezone(timedelta(hours=1))
    xml = gzip.open(sys.argv[1]).read() if len(sys.argv) > 1 else scarica()
    for src, progs in programmi(xml, datetime.now(tz).date(), tz).items():
        print(src, [p[:3] for p in progs if "20:00" <= p[0] <= "22:30"])
