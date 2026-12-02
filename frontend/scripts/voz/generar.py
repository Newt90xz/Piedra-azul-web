"""Genera los audios de la voz de la app con Pocket-TTS de Kyutai (voz «Lola», español).

Lee scripts/voz/trozos.json (lo escribe scripts/frasesVoz.ts) y deja un MP3 por
trozo en public/voz/<clave>.mp3, más public/voz/indice.json con las claves
disponibles. Retoma donde quedó: lo que ya existe no se vuelve a generar. Un
audio grabado por una persona con el mismo nombre de archivo nunca se pisa.

    python scripts/voz/generar.py                  # todo lo que falte
    python scripts/voz/generar.py --max 20         # solo unos pocos, para probar
    python scripts/voz/generar.py --calidad alta   # modelo de 24 capas: mejor voz, ~3 veces más lento
    python scripts/voz/generar.py --voz ref.wav    # imita la voz de una grabación (ver README)

Pocket-TTS corre en el procesador, sin GPU: en un i5 de escritorio el modelo
normal genera ~2,5 veces más rápido que el tiempo real.

Ver scripts/voz/README.md para instalar el entorno.
"""

import argparse
import json
import os
import re
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from pocket_tts import TTSModel

AQUI = Path(__file__).resolve().parent
SALIDA = AQUI.parent.parent / "public" / "voz"

# Modelo en español: «spanish» (rápido) o «spanish_24l» (más natural, más lento).
MODELOS = {"normal": "spanish", "alta": "spanish_24l"}
# Voz española del catálogo de Kyutai. Otra voz: --voz con un .wav limpio de ~5-10 s.
VOZ = "lola"
# Silencio que se deja al inicio y al final de cada trozo (la app los encadena).
MARGEN_S = 0.04
UMBRAL_SILENCIO = 0.01
PICO = 0.89  # ≈ -1 dBFS: todos los trozos suenan igual de fuerte
# Con textos muy cortos el modelo a veces divaga: si el audio dura más que esto
# para su texto, se reintenta; si sigue mal, se descarta (la app usa la voz del navegador).
SEGUNDOS_POR_LETRA = 0.18
SEGUNDOS_BASE = 1.2
INTENTOS = 3
# Sílabas y palabras de 2 o 3 letras («ma», «que.»): con el margen de las frases
# pasaban audios cortados (0,08 s) o con ruido de más (1,5 s). Tienen su propio
# rango. No aplica a los que llevan «…» (sílabas alargadas a propósito en las
# pistas) ni a una letra sola (una «p» dura menos de 0,2 s).
CORTO_MIN_S = 0.2
CORTO_MAX_S = 0.9
INTENTOS_CORTO = 6


# Sonidos sueltos alargados («maaaa», «mmmm», «beeee», «mmmmaaaa…»): Pocket-TTS casi
# no los alarga por repetir letras («maaaa» dura casi lo mismo que «ma»), y con
# «…» a veces repite el sonido. Se generan sin la puntuación y después se estira
# su parte final, sin cambiar el tono, hasta SONIDO_MIN_S. Ver P1b en las reglas.
SONIDO_MIN_S = 0.8
SONIDO_INICIO = 0.4  # en una sílaba, lo primero (consonante y ataque) no se estira
SONIDO_MAX_ESTIRAR = 4.0
SONIDO_FUNDIDO_S = 0.04


def sonido_largo(texto: str) -> str | None:
    """El sonido sin puntuación si el trozo es un sonido suelto alargado; si no, None."""
    nucleo = texto.strip().lstrip("¡").rstrip(".…:!,").lower()
    return nucleo if re.fullmatch(r"[a-zñ]*?([a-zñ])\1{2,}", nucleo) else None


def estirar(audio: np.ndarray, sr: int, sostenido: bool) -> np.ndarray:
    """Alarga el final del sonido hasta SONIDO_MIN_S; un sostenido («mmmm») se estira entero."""
    import librosa  # solo hace falta para los sonidos sueltos

    if len(audio) / sr >= SONIDO_MIN_S:
        return audio
    corte = 0 if sostenido else int(len(audio) * SONIDO_INICIO)
    inicio, final = audio[:corte], audio[corte:]
    factor = min(SONIDO_MAX_ESTIRAR, (SONIDO_MIN_S * sr - corte) / max(len(final), 1))
    largo = librosa.effects.time_stretch(final, rate=1 / factor).astype(np.float32)
    fundido = int(SONIDO_FUNDIDO_S * sr)
    if fundido < len(largo):
        largo[-fundido:] *= np.linspace(1, 0, fundido, dtype=np.float32)
    return np.concatenate([inicio, largo])


def rango(texto: str) -> tuple[float, float, int]:
    """Duración aceptable (mínima, máxima) e intentos para el audio de un trozo."""
    if sonido_largo(texto):
        # Antes de estirarlo: que haya algo de sonido y que no divague.
        return 0.12, 1.6, INTENTOS_CORTO
    letras = re.sub(r"[^\wñáéíóú]", "", texto.lower())
    if 2 <= len(letras) <= 3 and "…" not in texto:
        return CORTO_MIN_S, CORTO_MAX_S, INTENTOS_CORTO
    return 0.0, SEGUNDOS_BASE + SEGUNDOS_POR_LETRA * len(texto), INTENTOS

UNIDADES = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split()
DECENAS = {30: "treinta", 40: "cuarenta", 50: "cincuenta", 60: "sesenta", 70: "setenta", 80: "ochenta", 90: "noventa"}
CENTENAS = {100: "ciento", 200: "doscientos", 300: "trescientos", 400: "cuatrocientos", 500: "quinientos", 600: "seiscientos", 700: "setecientos", 800: "ochocientos", 900: "novecientos"}


def numero_en_palabras(n: int) -> str:
    if n < 30:
        return UNIDADES[n]
    if n < 100:
        d, u = divmod(n, 10)
        return DECENAS[d * 10] + (f" y {UNIDADES[u]}" if u else "")
    if n == 100:
        return "cien"
    if n >= 1000:
        # Sin artículos de mil monedas o más: se dice cifra por cifra antes que fallar.
        return " ".join(UNIDADES[int(d)] for d in str(n))
    c, r = divmod(n, 100)
    return CENTENAS[c * 100] + (f" {numero_en_palabras(r)}" if r else "")


def para_leer(texto: str) -> str:
    # «Ganaste 50 monedas» → «Ganaste cincuenta monedas»; la clave del archivo no cambia.
    texto = re.sub(r"\d+", lambda m: numero_en_palabras(int(m.group())), texto)
    # Concordancia: «un globo», «veintiún monedas», «una sílaba».
    texto = re.sub(r"\buno(?= sílaba)", "una", texto)
    return re.sub(r"\b(veinti)?uno(?= (monedas|globos))", lambda m: "veintiún" if m.group(1) else "un", texto)


def recortar(audio: np.ndarray, sr: int) -> np.ndarray:
    sonoro = np.flatnonzero(np.abs(audio) > UMBRAL_SILENCIO)
    if sonoro.size == 0:
        return audio
    margen = int(MARGEN_S * sr)
    return audio[max(0, sonoro[0] - margen) : sonoro[-1] + margen]


def normalizar(audio: np.ndarray) -> np.ndarray:
    pico = np.max(np.abs(audio))
    return audio if pico == 0 else audio * (PICO / pico)


def escribir_indice() -> int:
    claves = sorted(p.stem for p in SALIDA.glob("*.mp3"))
    (SALIDA / "indice.json").write_text(json.dumps(claves), encoding="utf-8")
    return len(claves)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--max", type=int, default=0, help="generar como mucho N trozos")
    parser.add_argument("--calidad", choices=list(MODELOS), default="normal", help="modelo normal o de alta calidad")
    parser.add_argument("--voz", default=VOZ, help="voz del catálogo (lola) o un .wav para imitar")
    args = parser.parse_args()

    trozos = json.loads((AQUI / "trozos.json").read_text(encoding="utf-8"))
    SALIDA.mkdir(parents=True, exist_ok=True)
    pendientes = [t for t in trozos if not (SALIDA / f"{t['clave']}.mp3").exists()]
    if args.max:
        pendientes = pendientes[: args.max]
    print(f"{len(trozos)} trozos, faltan {len(pendientes)}", flush=True)
    if not pendientes:
        print(f"índice: {escribir_indice()} audios")
        return

    torch.set_num_threads(os.cpu_count() or 4)
    modelo = TTSModel.load_model(language=MODELOS[args.calidad])
    voz = modelo.get_state_for_audio_prompt(args.voz)
    sr = modelo.sample_rate

    inicio = time.time()
    descartados = []
    for i, t in enumerate(pendientes, 1):
        texto = para_leer(t["texto"])
        minimo, maximo, intentos = rango(texto)
        sonido = sonido_largo(texto)
        audio = None
        for _ in range(intentos):
            generado = modelo.generate_audio(voz, sonido or texto).numpy().astype(np.float32)
            candidato = recortar(generado, sr)
            if minimo <= len(candidato) / sr <= maximo:
                if sonido:
                    candidato = estirar(candidato, sr, sostenido=bool(re.fullmatch(r"([a-zñ])\1+", sonido)))
                audio = normalizar(candidato)
                break
        if audio is None:
            descartados.append(t["texto"])
            print(f"[{i}/{len(pendientes)}] DESCARTADO (duración fuera de rango): {t['texto']}", flush=True)
            continue
        destino = SALIDA / f"{t['clave']}.mp3"
        # Se escribe aparte y se renombra: un corte a medias no deja un MP3 roto.
        temporal = destino.with_suffix(".tmp.mp3")
        sf.write(temporal, audio, sr, format="MP3")
        temporal.replace(destino)
        transcurrido = time.time() - inicio
        restante = transcurrido / i * (len(pendientes) - i)
        print(f"[{i}/{len(pendientes)}] {t['texto'][:50]:50}  quedan ~{restante / 60:.0f} min", flush=True)
        if i % 25 == 0:
            escribir_indice()

    print(f"índice: {escribir_indice()} audios")
    if descartados:
        print(f"{len(descartados)} descartados (quedan con la voz del navegador):", *descartados, sep="\n  ")


if __name__ == "__main__":
    main()
