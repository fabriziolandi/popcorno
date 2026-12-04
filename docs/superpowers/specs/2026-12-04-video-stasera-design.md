# Video "Stasera in TV" per Instagram e TikTok

Data: 2026-12-04

## Perché
Il sito ha quasi zero visitatori nuovi (dopo il lancio 1-5 al giorno, Google non porta ancora nessuno).
Serve una fonte di persone nuove: un video verticale ogni giorno su Instagram (Reels) e TikTok,
utile da solo ("cosa danno stasera di buono") e che porta su popcorno.it.

## Obiettivi
- Un video al giorno, 25-35 secondi, 1080x1920, generato da solo con i dati del giorno.
- Contenuto utile: il film consigliato di stasera in TV più 2 alternative per voglie diverse.
- Finale che manda su popcorno.it ("Non ti convince? Popcorno trova quello giusto per te").
- Pronto verso le 15:30, così l'utente lo pubblica tra le 18 e le 20.

## Non obiettivi
- Pubblicare da solo su Instagram/TikTok nella prima versione: l'utente sta creando gli account; la pubblicazione
  automatica è una fase successiva (4/12: "poi mandiamo tutto in automatico"). Instagram: account professionale
  collegato a una pagina Facebook e Graph API (Content Publishing). TikTok: Content Posting API, che finché l'app
  non passa la verifica di TikTok pubblica solo video privati.
- Il video "spot" del sito (strada A): forse più avanti, come video fisso del profilo.
- Musica: la si aggiunge nell'app (i suoni di tendenza aiutano la diffusione).

## Da evitare (anti-obiettivi)
- Locandine, loghi dei canali, foto: materiale protetto. Solo grafica nostra (titoli, colori, emoji).
- Promozioni a pagamento di film: niente monetizzazione prima della licenza TMDB.
- Testi sbagliati (orario o canale errato): meglio niente video che un video falso.

## Approcci considerati
| | Come | Pro | Contro |
|---|---|---|---|
| **Remotion (scelto)** | Scene in React/CSS, render in MP4 | Animazioni fluide, stesso stile e font del sito, codice nostro | Pacchetto grande (Chrome headless), render 1-2 minuti |
| HTML + screenshot + ffmpeg | Pagine statiche fotografate e montate | Leggero | Animazioni povere, a scatti |
| Editor online (Canva, Creatomate) | Template visuale | Facile da ritoccare | A mano o a pagamento, niente automazione vera |
L'utente ha scelto la strada B (video quotidiano "Stasera in TV") e ha lasciato a Claude il come.

## Come
- Cartella `video/` nel repository, con un suo `package.json` (Remotion): il sito non cambia.
- `video/scegli.ts`: legge `public/data/oggi.json` e sceglie
  - il film principale: film in TV che iniziano tra 20:30 e 21:45, voto pesato e popolarità (come le proposte del sito),
    preferendo i canali gratis;
  - 2 alternative con voglie diverse dal principale (es. ridere, adrenalina), usando `voglie()` di `src/lib/genres.ts`;
  - niente programmi per bambini, niente repliche di serie (solo film).
  Se stasera non ci sono almeno 2 film adatti, niente video (il workflow lo dice e va avanti).
- Testo scritto da regole (niente LLM): frasi a modello con titolo, canale, orario, voto, durata, voglia.
- Voce italiana con edge-tts (gratuita); sottotitoli sempre a schermo, così il video si capisce anche senza audio.
  Nota: edge-tts usa il servizio di lettura di Microsoft Edge, non un'API con licenza commerciale; se diventa un
  problema si passa a una voce a pagamento (ElevenLabs) o a un video solo testo.
- Scene (circa 30 secondi):
  1. Gancio (2-3 s): "Cosa guardi stasera? Te lo dico in 30 secondi".
  2. Film principale (10 s): titolo grande, canale e orario, voto, durata, perché (voglia), barra del voto che si riempie.
  3. Alternativa 1 (5 s), alternativa 2 (5 s).
  4. Finale (4 s): "Non ti convince? Popcorno trova quello giusto per te" + popcorno.it.
- Stile: colori e font del sito (notte #151a44, luce #ffb547, in onda #ff4d6d, Bricolage Grotesque e Figtree),
  i colori di ogni titolo (campo `c`) e la sua emoji.
- Testo del post pronto (didascalia con orari e hashtag) in un file accanto al video.
- Automazione: nel giro delle 15:10 del workflow `aggiorna.yml`, dopo i dati, si genera il video e lo si pubblica
  su `popcorno.it/video/stasera.mp4` e `popcorno.it/video/stasera.txt` (didascalia), da scaricare col telefono.
  Il link porta `?utm_source=instagram` / `tiktok` nella didascalia per misurare con PostHog.

## Lasciato a chi costruisce
- Tempi esatti delle scene (dalla durata dell'audio), animazioni, voce (Diego o Isabella).
- Prima versione da provare in locale e far vedere all'utente prima di collegarla al workflow.
