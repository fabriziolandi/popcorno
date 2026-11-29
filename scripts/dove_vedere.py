#!/usr/bin/env python3
"""Pagine "dove vedere [titolo]" per Google: /dove-vedere/<slug>-film-<id>/ e /dove-vedere/<slug>-serie-<id>/.

Le usa scripts/pagine.py (che passa se stesso come `pg`, per riusare template, slug ed escape):
    DV = dove_vedere.DoveVedere(pg)   # prima delle altre pagine: sceglie i titoli
    DV.link(tipo, id)                 # "/dove-vedere/.../" se il titolo ha la pagina, altrimenti ""
    DV.pagine()                       # scrive le pagine e l'indice /dove-vedere/, restituisce gli indirizzi

L'id TMDB da solo non basta: film e serie hanno numerazioni separate e lo stesso numero puo' essere
un film e una serie (nel catalogo di novembre 2026 capita 252 volte), quindi nell'indirizzo c'e' anche il tipo.
L'id resta in fondo: se TMDB cambia il titolo italiano cambia lo slug, ma la pagina resta la stessa.

Titoli scelti: prima quelli gia' pubblicati (PUBBLICATE, data/dove-vedere.json), poi i nuovi fino a LIMITE:
quelli dei cataloghi (data/catalogo/*.json) con la trama italiana (data/trame/*.json) e i film oggi in sala
con scheda TMDB e trama, prima i film in sala e poi per popolarita' TMDB.
Indirizzi stabili, mai 404: un titolo pubblicato tiene per sempre la sua pagina e il suo slug, anche se cambia
il titolo italiano. Se non e' piu' su una piattaforma ne' al cinema la pagina resta, minima, con "noindex, follow"
e fuori dalla sitemap. L'elenco nel workflow e' public/data/dove-vedere.json, salvato nel repository con la guida TV;
DOVE_VEDERE_NUOVE=0 (pubblicazioni da push, che non lo salvano) non aggiunge titoli.
I titoli solo in TV oggi non hanno una pagina propria (domani sparirebbe): la guida TV arricchisce solo
le pagine degli altri ("In TV oggi").
Con TMDB_KEY, per i titoli scelti si leggono trama completa, cast, regia e durata (append_to_response=credits),
salvati in data/cinema/_schede.json con la data di lettura (nel workflow quella cartella e' nella cache del giorno):
a ogni esecuzione al massimo NUOVE_SCHEDE letture, prima le mancanti, poi quelle piu' vecchie di RILEGGI_GIORNI.
Niente link che guadagnano: solo link interni (le piattaforme portano a /cosa-vedere-su-<p>/).
"""
import datetime, json, os, sys
from concurrent.futures import ThreadPoolExecutor

# Quante pagine al massimo (si parte con 1.000; il design prevede un tetto di ~5.000).
# DOVE_VEDERE_LIMITE la cambia senza toccare il codice (lo usano i test).
LIMITE = int(os.environ.get("DOVE_VEDERE_LIMITE") or 1000)
# Schede TMDB lette a ogni esecuzione (le altre restano in cache) e dopo quanti giorni si rileggono
NUOVE_SCHEDE = 400
RILEGGI_GIORNI = 30
# Pagine gia' pubblicate: chiave m<id>/t<id> -> {"s": slug, "t", "y", "g", "p": ultimi dati, "dal": data}
PUBBLICATE = "data/dove-vedere.json"
SIMILI = 6
CACHE = "data/cinema/_schede.json"
TIPO = {0: ("film", "Film", "movie"), 1: ("serie", "Serie TV", "tv")}
# Piattaforme gratuite (con pubblicita'), come FREE in scripts/tmdb.py e "free" in src/lib/sources.ts;
# le altre sono in abbonamento. Il catalogo non ha noleggio e acquisto.
GRATIS = {"raiplay", "infinity", "pluto", "rakuten"}


class DoveVedere:
    def __init__(self, pg):
        self.pg = pg
        cand = {}   # (tipo, id) -> scheda del titolo
        righe = 0

        # Cataloghi delle piattaforme
        for key, slug in pg.STREAMING:
            for r in (pg.carica(f"data/catalogo/{key}.json", None) or {}).get("t") or []:
                k = (r[1], r[0])
                righe += 1
                if k not in cand:
                    # anche senza trama: un titolo gia' pubblicato resta "vivo" se e' su una piattaforma
                    cand[k] = {"tipo": r[1], "id": r[0], "t": r[2], "y": str(r[3] or ""), "v": r[4], "vc": r[8],
                               "gen": [pg.GENERI[g] for g in (r[5] or []) if g in pg.GENERI], "pop": r[6],
                               "p": r[7], "d": pg.trama(r), "piatt": [], "tv": [], "cinema": [], "uscita": ""}
                if slug not in [s for _, s in cand[k]["piatt"]]:
                    cand[k]["piatt"].append((key, slug))

        # Film in sala oggi: anche quelli che non sono ancora su una piattaforma
        tutte = pg.leggi_cinema()
        titoli = sorted({t for _, _, film in tutte.values() for t in film})
        info = pg.info_film_tmdb(titoli) if titoli else {}
        pop_sala = {x.get("tmdb"): x.get("pop") or 0 for x in (pg.carica("data/oggi.json", {}) or {}).get("cinema") or []}
        for slug, (nome, _, film) in sorted(tutte.items(), key=lambda kv: kv[1][0]):
            for t, sale in film.items():
                i = info.get(pg.nrm(t)) or {}
                k = id_tmdb(i.get("tmdb"))
                if not k or k[0] != 0:
                    continue
                if k not in cand:
                    cand[k] = {"tipo": 0, "id": k[1], "t": i.get("t") or t, "y": str(i.get("y") or ""), "v": i.get("v") or 0,
                               "vc": i.get("vc") or 0, "gen": [i["g"]] if i.get("g") else [], "pop": 0, "p": i.get("p") or "",
                               "d": i.get("d") or "", "piatt": [], "tv": [], "cinema": [], "uscita": ""}
                c = cand[k]
                c["sala_t"] = t
                c["uscita"] = c["uscita"] or i.get("uscita") or ""
                c["dur"] = c.get("dur") or i.get("dur") or 0
                c["pop"] = max(c["pop"], pop_sala.get(i.get("tmdb")) or 0)
                c["cinema"].append((slug, nome, len(sale)))

        # Pagine gia' pubblicate e senza piu' dati: restano, con gli ultimi dati salvati
        self.pubblicate = leggi_pubblicate(pg)
        for ch, e in self.pubblicate.items():
            k = da_chiave(ch)
            if k and k not in cand:
                cand[k] = {"tipo": k[0], "id": k[1], "t": e.get("t") or "", "y": str(e.get("y") or ""), "v": 0, "vc": 0,
                           "gen": e.get("g") or [], "pop": 0, "p": e.get("p") or "", "d": "",
                           "piatt": [], "tv": [], "cinema": [], "uscita": ""}

        # Guida TV di oggi: arricchisce le pagine, non ne crea
        for x in pg.tv:
            k = id_tmdb(x.get("tmdb"))
            if k in cand:
                cand[k]["tv"].append(x)
        for c in cand.values():
            c["vivo"] = bool(c["piatt"] or c["cinema"])
        # Senza nessun catalogo il problema e' la fonte, non il titolo: niente noindex
        self.fonti_ok = righe > 0

        scelti = []
        for ch, e in self.pubblicate.items():
            k = da_chiave(ch)
            if k in cand:
                cand[k]["slug"] = e.get("s") or ""
                scelti.append(cand[k])
        if os.environ.get("DOVE_VEDERE_NUOVE", "1") != "0":
            gia = {(c["tipo"], c["id"]) for c in scelti}
            liberi = [c for k, c in cand.items() if k not in gia and c["d"] and c["vivo"]]
            liberi.sort(key=lambda c: (not c["cinema"], -c["pop"], -c["vc"], c["t"]))
            for c in liberi[:max(0, LIMITE - len(scelti))]:
                c["slug"] = pg.slugify(c["t"])[:60].strip("-") if pg.nrm(c["t"]) else ""
                scelti.append(c)
        for c in scelti:
            c["path"] = "dove-vedere/" + "-".join(x for x in (c["slug"], TIPO[c["tipo"]][0], str(c["id"])) if x)
            c["indicizza"] = c["vivo"] or not self.fonti_ok
        self.scelti = scelti
        self.per_chiave = {(c["tipo"], c["id"]): c for c in scelti}
        self.schede = self._schede()

    def link(self, tipo, i):
        """Indirizzo della pagina del titolo (tipo 0 film / 1 serie, id TMDB), o "" se non c'e'."""
        c = self.per_chiave.get((tipo, i))
        return f"/{c['path']}/" if c else ""

    def link_tmdb(self, tmdb):
        """Come link(), da "movie/123" o "tv/123"."""
        k = id_tmdb(tmdb)
        return self.link(*k) if k else ""

    def _schede(self):
        """Trama completa, cast, regia e durata da TMDB, con cache. Senza TMDB_KEY solo la cache."""
        cache = self.pg.carica(CACHE, {}) or {}
        key = os.environ.get("TMDB_KEY", "")
        mancano = da_leggere([chiave(c) for c in self.scelti], cache, self.pg.oggi, NUOVE_SCHEDE) if key else []
        if mancano:
            with ThreadPoolExecutor(8) as ex:
                for ch, s in zip(mancano, ex.map(lambda ch: scheda_tmdb(*da_chiave(ch), key), mancano)):
                    if s is not None:
                        cache[ch] = {**s, "agg": self.pg.oggi}
            # solo i titoli scelti: la cache non cresce senza limite
            tieni = {chiave(c) for c in self.scelti}
            try:
                os.makedirs(os.path.dirname(self.pg.P(CACHE)), exist_ok=True)
                with open(self.pg.P(CACHE), "w", encoding="utf-8") as f:
                    json.dump({k: v for k, v in cache.items() if k in tieni}, f, ensure_ascii=False, separators=(",", ":"))
            except Exception:
                pass
        return {(c["tipo"], c["id"]): cache.get(chiave(c)) or {} for c in self.scelti}

    def simili(self, c):
        """Stesso tipo e almeno un genere in comune, prima chi ne ha di piu', poi i piu' popolari.
        Solo pagine indicizzabili."""
        g = set(c["gen"])
        if not g:
            return []
        voti = [(len(g & set(x["gen"])), x) for x in self.scelti
                if x is not c and x["tipo"] == c["tipo"] and x["indicizza"]]
        voti = [(n, x) for n, x in voti if n]
        voti.sort(key=lambda nx: (-nx[0], -nx[1]["pop"], nx[1]["t"]))
        return [x for _, x in voti[:SIMILI]]

    def pagine(self):
        pg = self.pg
        esc = pg.esc
        urls = [u for c in self.scelti for u in [self._pagina(c)] if c["indicizza"]]
        vive = [c for c in self.scelti if c["indicizza"]]
        # Indice: tutti i titoli, per tipo, cosi' Google li trova anche senza passare dalle piattaforme
        corpo = (f'<p class="lead">Dove vedere in Italia {len(vive)} film e serie TV: piattaforme streaming, '
                 f'TV e cinema, titolo per titolo. Aggiornato il {esc(pg.data_it(pg.oggi))}.</p>'
                 f'<a class="cta" href="/">🍿 Non sai cosa scegliere? Scegli per me</a>')
        for tipo in (0, 1):
            voci = sorted((c for c in vive if c["tipo"] == tipo), key=lambda c: pg.nrm(c["t"]))
            if voci:
                corpo += (f'<h2>{TIPO[tipo][1]}</h2><div class="citta">'
                          + "".join(f'<a href="/{c["path"]}/">{esc(c["t"])}'
                                    + (f' <span>· {esc(c["y"])}</span>' if c["y"] else "") + '</a>' for c in voci)
                          + '</div>')
        ld = {"@context": "https://schema.org", "@graph": [
            {"@type": "CollectionPage", "name": "Dove vedere film e serie TV", "url": f"{pg.BASE}/dove-vedere/", "inLanguage": "it"},
            pg.briciole(("Popcorno", "/"), ("Dove vedere", "/dove-vedere/"))]}
        urls.insert(0, pg.pagina("dove-vedere", "Dove vedere film e serie TV in Italia: streaming, TV e cinema | Popcorno",
                                 "Dove vedere film e serie TV in Italia: su quali piattaforme streaming sono, "
                                 "se passano in TV oggi o sono al cinema, con trame e titoli simili.",
                                 "Dove vedere film e serie TV", corpo, "streaming", ld))
        self._salva_pubblicate()
        return urls

    def _salva_pubblicate(self):
        """Aggiorna l'elenco delle pagine pubblicate: slug e data restano, gli altri dati si rinfrescano.
        Una riga per titolo, cosi' nel repository le differenze sono piccole."""
        for c in self.scelti:
            e = self.pubblicate.setdefault(chiave(c), {"s": c["slug"], "dal": self.pg.oggi})
            if c["vivo"]:
                e.update({k: v for k, v in (("t", c["t"]), ("y", c["y"]), ("g", c["gen"][:3]), ("p", c["p"])) if v})
        righe = [f'{json.dumps(k)}:{json.dumps(v, ensure_ascii=False, sort_keys=True)}' for k, v in sorted(self.pubblicate.items())]
        f = self.pg.P(PUBBLICATE)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with open(f + ".tmp", "w", encoding="utf-8", newline="\n") as out:
            out.write("{\n" + ",\n".join(righe) + ("\n" if righe else "") + "}\n")
        os.replace(f + ".tmp", f)

    def _pagina(self, c):
        pg = self.pg
        esc = pg.esc
        tipo, lab, kind = TIPO[c["tipo"]]
        s = self.schede.get((c["tipo"], c["id"])) or {}
        t = c["t"]
        trama = s.get("d") or c["d"]
        dur = s.get("dur") or c.get("dur") or 0
        cast, regia = s.get("cast") or [], s.get("regia") or []
        url = f"{pg.BASE}/{c['path']}/"
        lo_la = "lo" if c["tipo"] == 0 else "la"
        if not c["vivo"]:
            return self._pagina_minima(c, s, trama, cast, regia)

        # Modi per vederlo: abbonamento / gratis
        gratis = [(k, sl) for k, sl in c["piatt"] if k in GRATIS]
        abb = [(k, sl) for k, sl in c["piatt"] if (k, sl) not in gratis]
        nomi = lambda pp: [pg.nome_streaming(k) for k, _ in pp]
        modi = []
        if abb:
            modi.append("in abbonamento su " + elenco(nomi(abb)))
        if gratis:
            modi.append("gratis su " + elenco(nomi(gratis)))
        if c["tv"]:
            modi.append("in TV oggi su " + elenco(sorted({pg.canale(x)[0] for x in c["tv"]})))
        if c["cinema"]:
            n = len(c["cinema"])
            modi.append(f"al cinema in {n} città" if n > 1 else f"al cinema a {c['cinema'][0][1]}")

        # Riga sotto il titolo e testa con locandina
        meta = [lab] + c["gen"][:3] + ([c["y"]] if c["y"] else [])
        if dur and c["tipo"] == 0:
            meta.append(f"{dur // 60} h {dur % 60:02d} min" if dur >= 60 else f"{dur} min")
        if s.get("stagioni"):
            meta.append(f"{s['stagioni']} stagion{'i' if s['stagioni'] > 1 else 'e'}")
        voto = f"<b>★ {c['v']:.1f}</b> " if c["v"] and c["vc"] >= 20 else ""
        img = (f'<img src="https://image.tmdb.org/t/p/w185{esc(c["p"])}" alt="Locandina di {esc(t)}" '
               f'style="width:120px;height:180px" width="120" height="180">' if c["p"] else
               f'<div class="ph" style="width:120px;height:180px">{"🎬" if c["tipo"] == 0 else "📺"}</div>')
        testa = (f'<div class="it" style="grid-template-columns:120px 1fr">{img}<div>'
                 f'<div class="rg">{voto}{esc(" · ".join(meta))}</div><p>{esc(trama)}</p></div></div>')

        intro = (f"{t} è {'un film' if c['tipo'] == 0 else 'una serie TV'}"
                 + (f" del {c['y']}" if c["y"] else "") + ". "
                 + (f"In Italia puoi veder{lo_la} {elenco(modi)}." if modi else ""))
        corpo = (f'<p class="lead">{esc(intro)} Aggiornato il {esc(pg.data_it(pg.oggi))}.</p>' + testa)

        if c["piatt"]:
            corpo += "<h2>Dove vederlo in streaming</h2>"
            for etich, pp in (("In abbonamento", abb), ("Gratis", gratis)):
                if pp:
                    corpo += (f'<p class="lead" style="margin:10px 0 0"><b>{etich}</b></p><div class="citta">'
                              + "".join(f'<a href="/cosa-vedere-su-{sl}/">{esc(pg.nome_streaming(k))} '
                                        f'<span>· cosa vedere su {esc(pg.nome_streaming(k))}</span></a>' for k, sl in pp)
                              + '</div>')
        if c["tv"]:
            pagina_tv = {"film": "film-stasera-in-tv", "serie": "serie-tv-stasera"}.get(c["tv"][0].get("ty"), "stasera-in-tv")
            righe = "".join(
                f'<div class="sala"><div class="ore"><span>{esc(x.get("time", ""))}</span></div> '
                f'{esc(pg.canale(x)[0])}' + (f' ({pg.canale(x)[1]})' if pg.canale(x)[1] else "") + '</div>'
                for x in sorted(c["tv"], key=lambda x: x.get("time", "99")))
            corpo += (f'<h2>In TV oggi, {esc(pg.etichetta)}</h2>{righe}'
                      f'<p class="lead" style="margin-top:10px"><a href="/{pagina_tv}/">Tutta la TV di stasera →</a></p>')
        if c["cinema"]:
            film_sala = getattr(pg, "FILM_AL_CINEMA", {}).get(pg.nrm(c.get("sala_t") or t))
            n_sale = sum(n for _, _, n in c["cinema"])
            corpo += (f'<h2>Al cinema</h2><p class="lead">Oggi è in programmazione in {n_sale} '
                      f'{"sale" if n_sale > 1 else "sala"}:</p><div class="citta">'
                      + "".join(f'<a href="/cinema/{sl}/">{esc(nome)} <span>· {n} {"sale" if n > 1 else "sala"}</span></a>'
                                for sl, nome, n in sorted(c["cinema"], key=lambda x: (-x[2], x[1])))
                      + '</div>'
                      + (f'<p class="lead" style="margin-top:10px"><a href="/film-al-cinema/{film_sala}/">'
                         f'Orari di {esc(t)} al cinema oggi →</a></p>' if film_sala else ""))

        corpo += self._cast(c, cast, regia) + self._simili_html(c)

        ritorno = [f'<a href="/cosa-vedere-su-{c["piatt"][0][1]}/">← Cosa vedere su {esc(pg.nome_streaming(c["piatt"][0][0]))}</a>'] \
            if c["piatt"] else ['<a href="/film-al-cinema/">← Film al cinema</a>']
        ritorno.append('<a href="/dove-vedere/">Tutti i titoli</a>')
        corpo += f'<p class="lead" style="margin-top:20px">{" · ".join(ritorno)}</p>'

        h1 = f"Dove vedere {t}"
        ld = self._ld(c, s, trama, dur, cast, regia, h1)
        dove = elenco(nomi(abb + gratis)[:3] + (["in TV oggi"] if c["tv"] else []) + (["al cinema"] if c["cinema"] else []))
        title = f"Dove vedere {t}" + (f" ({c['y']})" if c["y"] else "") + (f": {dove}" if dove else "") + " | Popcorno"
        desc = (f"Dove vedere {t} in Italia: " + (elenco(modi) if modi else "streaming, TV e cinema") + f". {trama}")[:300]
        return pg.pagina(c["path"], title, desc, h1, corpo, "streaming", ld)

    def _pagina_minima(self, c, s, trama, cast, regia):
        """Titolo pubblicato che oggi non e' ne' in streaming ne' al cinema: la pagina resta (mai 404),
        onesta, con noindex finche' non torna disponibile."""
        pg, esc, t = self.pg, self.pg.esc, c["t"]
        lab = TIPO[c["tipo"]][1]
        meta = [lab] + c["gen"][:3] + ([c["y"]] if c["y"] else [])
        img = (f'<img src="https://image.tmdb.org/t/p/w185{esc(c["p"])}" alt="Locandina di {esc(t)}" '
               f'style="width:120px;height:180px" width="120" height="180">' if c["p"] else
               f'<div class="ph" style="width:120px;height:180px">{"🎬" if c["tipo"] == 0 else "📺"}</div>')
        avviso = ("Al momento non lo troviamo in streaming né al cinema in Italia. I cataloghi cambiano spesso: "
                  "questa pagina si aggiorna ogni giorno." if self.fonti_ok else
                  "Oggi non riusciamo a leggere i cataloghi delle piattaforme: riprova più tardi.")
        corpo = (f'<p class="lead">{esc(avviso)} Aggiornato il {esc(pg.data_it(pg.oggi))}.</p>'
                 f'<div class="it" style="grid-template-columns:120px 1fr">{img}<div>'
                 f'<div class="rg">{esc(" · ".join(meta))}</div>' + (f'<p>{esc(trama)}</p>' if trama else "") + '</div></div>')
        if c["tv"]:
            corpo += (f'<h2>In TV oggi, {esc(pg.etichetta)}</h2>' + "".join(
                f'<div class="sala"><div class="ore"><span>{esc(x.get("time", ""))}</span></div> {esc(pg.canale(x)[0])}</div>'
                for x in sorted(c["tv"], key=lambda x: x.get("time", "99"))))
        corpo += (self._cast(c, cast, regia) + self._simili_html(c)
                  + '<p class="lead" style="margin-top:20px"><a href="/dove-vedere/">← Tutti i titoli</a> · '
                    '<a href="/streaming/">Cosa vedere in streaming</a></p>')
        h1 = f"Dove vedere {t}"
        ld = self._ld(c, s, trama, s.get("dur") or 0, cast, regia, h1)
        f = pg.pagina(c["path"], f"Dove vedere {t}" + (f" ({c['y']})" if c["y"] else "") + " | Popcorno",
                      f"Dove vedere {t} in Italia. {trama}"[:300], h1, corpo, "streaming", ld)
        # noindex senza toccare il template di pagine.py
        p = pg.P(c["path"], "index.html")
        with open(p, encoding="utf-8") as fh:
            doc = fh.read()
        with open(p, "w", encoding="utf-8") as fh:
            fh.write(doc.replace('<meta name="viewport"', '<meta name="robots" content="noindex, follow">\n<meta name="viewport"', 1))
        return f

    def _cast(self, c, cast, regia):
        if not (cast or regia):
            return ""
        return "<h2>Cast</h2><p>" + self.pg.esc(" ".join(
            ([f"Con {elenco(cast)}."] if cast else [])
            + ([(f"Regia di {elenco(regia)}." if c["tipo"] == 0 else f"Ideata da {elenco(regia)}.")] if regia else []))) + "</p>"

    def _simili_html(self, c):
        esc = self.pg.esc
        sim = self.simili(c)
        if not sim:
            return ""
        return "<h2>Titoli simili</h2>" + "".join(
            f'<div class="it">' + (f'<img src="https://image.tmdb.org/t/p/w92{esc(x["p"])}" alt="" loading="lazy" '
                                   f'width="60" height="90">' if x["p"] else f'<div class="ph">{"🎬" if x["tipo"] == 0 else "📺"}</div>')
            + f'<div><h3><a href="/{x["path"]}/">{esc(x["t"])}</a></h3><div class="rg">'
            + (f"<b>★ {x['v']:.1f}</b> " if x["v"] and x["vc"] >= 20 else "")
            + esc(" · ".join(x["gen"][:2] + ([x["y"]] if x["y"] else []))) + '</div></div></div>' for x in sim)

    def _ld(self, c, s, trama, dur, cast, regia, h1):
        pg, t, url = self.pg, c["t"], f"{self.pg.BASE}/{c['path']}/"
        # Dati strutturati: solo i campi che abbiamo. Niente aggregateRating: i voti sono di TMDB, non nostri.
        opera = {"@type": "Movie" if c["tipo"] == 0 else "TVSeries", "name": t, "url": url}
        if c["p"]:
            opera["image"] = f"https://image.tmdb.org/t/p/w342{c['p']}"
        if trama:
            opera["description"] = trama
        if c["gen"]:
            opera["genre"] = c["gen"]
        if c["tipo"] == 0 and (c["uscita"] or c["y"]):
            opera["datePublished"] = c["uscita"][:10] or c["y"]
        if c["tipo"] == 1 and c["y"]:
            opera["startDate"] = c["y"]
        if dur and c["tipo"] == 0:
            opera["duration"] = f"PT{dur // 60}H{dur % 60}M"
        if s.get("stagioni"):
            opera["numberOfSeasons"] = s["stagioni"]
        if cast:
            opera["actor"] = [{"@type": "Person", "name": n} for n in cast]
        if regia:
            opera["director" if c["tipo"] == 0 else "creator"] = [{"@type": "Person", "name": n} for n in regia]
        return {"@context": "https://schema.org", "@graph": [
            {"@type": "WebPage", "name": h1, "url": url, "inLanguage": "it", "dateModified": pg.oggi},
            opera,
            pg.briciole(("Popcorno", "/"), ("Dove vedere", "/dove-vedere/"), (t, f"/{c['path']}/"))]}


def elenco(v):
    """["a", "b", "c"] -> "a, b e c"."""
    v = [x for x in v if x]
    if len(v) < 2:
        return "".join(v)
    return ", ".join(v[:-1]) + " e " + v[-1]


def chiave(c):
    """Chiave di elenco e cache: "m123" film, "t123" serie (come data/trame)."""
    return ("m" if c["tipo"] == 0 else "t") + str(c["id"])


def da_chiave(ch):
    """"m123" -> (0, 123), "t123" -> (1, 123), altrimenti None."""
    try:
        return ({"m": 0, "t": 1}[ch[0]], int(ch[1:]))
    except Exception:
        return None


def leggi_pubblicate(pg):
    """Elenco delle pagine pubblicate. Se il file c'e' ma non si legge il generatore si ferma:
    ripartire da zero toglierebbe pagine gia' indicizzate."""
    f = pg.P(PUBBLICATE)
    if not os.path.exists(f):
        return {}
    with open(f, encoding="utf-8") as fh:
        d = json.load(fh)
    if not isinstance(d, dict) or not all(isinstance(v, dict) and v.get("s") is not None for v in d.values()):
        raise ValueError(f"{PUBBLICATE} non valido")
    return d


def da_leggere(chiavi, cache, oggi, n):
    """Schede da chiedere a TMDB: prima le mancanti, poi quelle lette piu' di RILEGGI_GIORNI fa
    (le piu' vecchie prima; senza data contano come vecchissime), al massimo n."""
    limite = (datetime.date.fromisoformat(oggi) - datetime.timedelta(days=RILEGGI_GIORNI)).isoformat()
    mancano = [k for k in chiavi if k not in cache]
    vecchie = sorted((k for k in chiavi if k in cache and (cache[k].get("agg") or "") < limite),
                     key=lambda k: cache[k].get("agg") or "")
    return (mancano + vecchie)[:n]


def id_tmdb(s):
    """"movie/123" -> (0, 123), "tv/123" -> (1, 123), altrimenti None."""
    try:
        kind, i = str(s or "").split("/")
        return ({"movie": 0, "tv": 1}[kind], int(i))
    except Exception:
        return None


def scheda_tmdb(tipo, i, key):
    import urllib.parse, urllib.request
    kind = TIPO[tipo][2]
    url = f"https://api.themoviedb.org/3/{kind}/{i}?" + urllib.parse.urlencode(
        {"api_key": key, "language": "it-IT", "append_to_response": "credits"})
    try:
        with urllib.request.urlopen(url, timeout=15) as r:
            d = json.load(r)
    except Exception:
        return None
    crediti = d.get("credits") or {}
    s = {"d": (d.get("overview") or "").strip(),
         "cast": [p["name"] for p in (crediti.get("cast") or [])[:5] if p.get("name")]}
    if tipo == 0:
        s["regia"] = [p["name"] for p in crediti.get("crew") or [] if p.get("job") == "Director" and p.get("name")][:2]
        s["dur"] = d.get("runtime") or 0
    else:
        s["regia"] = [p["name"] for p in d.get("created_by") or [] if p.get("name")][:2]
        s["stagioni"] = d.get("number_of_seasons") or 0
    return {k: v for k, v in s.items() if v}


if __name__ == "__main__":
    print("Si usa da scripts/pagine.py", file=sys.stderr)
