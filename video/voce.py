"""Video "Stasera in TV" (4/12/2026): legge ad alta voce ogni scena del copione con edge-tts e scrive
nel copione la durata di ogni scena (audio + RESPIRO secondi), che Remotion usa per i tempi.

    python video/voce.py <copione.json> <cartella voce>

Esce con 2 se la voce non risponde (dopo TENTATIVI prove per scena): il copione resta com'era.
"""
import asyncio
import json
import sys
from pathlib import Path

import edge_tts
from mutagen.mp3 import MP3

VOCE = "it-IT-DiegoNeural"
RITMO = "+12%"
RESPIRO = 0.35
TENTATIVI = 2


async def leggi(testo: str, dove: Path) -> None:
    for i in range(TENTATIVI):
        try:
            await edge_tts.Communicate(testo, VOCE, rate=RITMO).save(str(dove))
            return
        except Exception as e:  # rete o servizio: si riprova una volta
            if i == TENTATIVI - 1:
                raise RuntimeError(f"voce non disponibile: {e}") from e
            await asyncio.sleep(2)


async def main(copione: Path, cartella: Path) -> int:
    cop = json.loads(copione.read_text(encoding="utf-8"))
    cartella.mkdir(parents=True, exist_ok=True)
    try:
        for s in cop["scene"]:
            mp3 = cartella / f"{s['id']}.mp3"
            await leggi(s["voce"], mp3)
            s["durata"] = round(MP3(str(mp3)).info.length + RESPIRO, 3)
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 2
    copione.write_text(json.dumps(cop, ensure_ascii=False, indent=1), encoding="utf-8")
    print("voce:", ", ".join(f"{s['id']} {s['durata']:.1f}s" for s in cop["scene"]),
          f"(totale {sum(s['durata'] for s in cop['scene']):.1f}s)")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main(Path(sys.argv[1]), Path(sys.argv[2]))))
