#!/usr/bin/env python3
"""La revisión automática de un video terminado, antes de entregarlo.

    python3 scripts/revisar.py videos/como-pedir-un-rq [horizontal|vertical]

Sin formato, revisa el horizontal: es el único que se entrega.

Mira el MP4 final (`salida/<video>-<formato>.mp4`), no los intermedios, y
comprueba cuatro cosas:

1. EL FORMATO. Tamaño, 30 cuadros por segundo, H.264 + AAC y la duración que
   pide cada formato; el gancho, dentro de los primeros 5 s.
2. LA VOZ CONTRA EL GUION. Whisper transcribe el audio del video final y se
   compara palabra por palabra con el guion: nada cortado ni cambiado.
3. DATOS REALES. Se comparan todos los cuadros del video y se lee con OCR cada
   cuadro que cambia (y cada captura original, a su tamaño completo): no puede
   aparecer un RUC, un DNI, un monto, un correo, un teléfono ni una clave.
   Además las capturas tienen que venir del banco local con una cuenta de prueba.
4. LOS SUBTÍTULOS. Cada subtítulo se busca en pantalla con OCR en el cuadro en
   que debe entrar, y su entrada se compara con el momento en que Whisper oye
   su primera palabra en el video final: el desfase no pasa de 0,3 s.
5. EL SONIDO, medido: sonoridad, picos y recortes del audio final; la música
   25 dB por debajo de la voz; la calidad de la voz con DNSMOS (Microsoft, nota
   de 1 a 5 como la que daría una persona), y un segundo oído (otro modelo de
   Whisper) que anota dónde no oye lo mismo que el primero.

Escribe `salida/revision-<formato>.md` y termina con código distinto de cero si
algo falla. Lo que marca como dato real puede ser un error de lectura del OCR:
guarda el cuadro en `generado/<formato>/revision/` para mirarlo; no se da por
bueno sin mirarlo.

Necesita: `faster-whisper`, `speechmos` (con `librosa`), `pillow`, `ffmpeg` y
`tesseract` con el idioma `spa`.
"""
from __future__ import annotations

import difflib
import hashlib
import io
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parent))
from voz import FRECUENCIA, GANCHO_MAXIMO, ajustar_al_sonido, alinear, normalizar, oir, palabras_de, texto_del_formato, validar_guion, limites_de  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FORMATOS = json.loads((RAIZ / 'src' / 'plantilla' / 'formatos.json').read_text())
DESFASE_MAXIMO = 0.3
CUADROS_OCR_POR_SEGUNDO = 6

# Lo que no puede salir en un video. Ante la duda, se marca: una serie de 8 u
# 11 cifras es un DNI o un RUC tenga la puntuación que tenga al lado, y toda
# cifra con dos decimales es un monto aunque el OCR se haya comido la moneda.
MONEDA = r'(?:(?<![A-Za-z])S\s?/\.?|(?<![\d/])5\s?/\.?(?!\s*\d{1,2}\s*/)|US\s?\$|\$|\b(?:USD|PEN))'
DATOS = [
    ('RUC', re.compile(r'(?<!\d)\d{11}(?!\d)|(?<![\d-])[12]\d \d{3} \d{3} \d{3}(?![\d-])')),
    ('DNI', re.compile(r'(?<!\d)\d{8}(?!\d)|(?<![\d/.,:-])\d{4} \d{4}(?![\d/.,:-])')),
    ('teléfono', re.compile(r'(?<!\d)(?:\d{7}|\d{9}|\d{10})(?!\d)|(?<![\d-])9\d{2}[ -]\d{3}[ -]\d{3}(?![\d-])|\(0?\d{1,2}\)\s?\d{3}[ -]?\d{4}(?!\d)|(?<![\w-])0?1 \d{3} \d{4}(?!\d)'
                             # Con guion («452-1200», «01-452-1200»), sin tomar un número de documento leído sin su primera cifra («101-2026», «001-9001»).
                             r'|(?<![\d-])(?:0?1[ -])?[2-7]\d{2}-(?!20\d\d(?!\d))\d{4}(?![\d-])')),
    ('monto', re.compile(MONEDA + r'[ \t\u00a0]*\d[\d.,]*|(?<![\d.,])\d[\d,]*\.\d{2}(?![\d])(?!\s?%)|\d[\d.,]*\s?(?:soles|d[oó]lares)\b', re.I)),
    ('correo', re.compile(r'[\w.+-]+@[\w-]+\.[\w.-]+')),
    ('clave', re.compile(r'contrase[ñn]a|password|\bclave\b|\btoken\b|api[ _-]?key', re.I)),
]
MONTOS_INVENTADOS_MAXIMO = 4
CORREO_DE_PRUEBA = re.compile(r'@metalwork\.test$', re.I)
NUMEROS = {'uno': '1', 'dos': '2', 'tres': '3', 'cuatro': '4', 'cinco': '5', 'seis': '6', 'siete': '7', 'ocho': '8', 'nueve': '9', 'diez': '10',
           # Whisper escribe en cifras los números que se dicen («a los treinta, quince y siete días» → «30, 15»)
           'once': '11', 'doce': '12', 'trece': '13', 'catorce': '14', 'quince': '15', 'dieciseis': '16', 'diecisiete': '17', 'dieciocho': '18', 'diecinueve': '19', 'veinte': '20',
           'treinta': '30', 'cuarenta': '40', 'cincuenta': '50', 'sesenta': '60', 'noventa': '90', 'cien': '100'}


def correr(*args: str, binario: bool = False):
    r = subprocess.run(args, capture_output=True, text=not binario)
    if r.returncode != 0:
        raise SystemExit(f"Falló {' '.join(args[:3])}…: {r.stderr if not binario else r.stderr.decode(errors='replace')}")
    return r.stdout


def leer_texto(imagen: Path | Image.Image, modo: str = '11') -> str:
    """El texto de una imagen, con tesseract. `11` = texto suelto (una pantalla); `6` = un bloque (un subtítulo)."""
    # Un hilo por lectura: se leen varias a la vez, y tesseract con sus propios
    # hilos encima se estorba solo (ocho capturas tardaban más de diez minutos).
    entorno = {**os.environ, 'OMP_THREAD_LIMIT': '1'}
    if isinstance(imagen, Image.Image):
        r = subprocess.run(['tesseract', 'stdin', 'stdout', '-l', 'spa', '--psm', modo], input=_png(imagen), capture_output=True, env=entorno)
    else:
        r = subprocess.run(['tesseract', str(imagen), 'stdout', '-l', 'spa', '--psm', modo], capture_output=True, env=entorno)
    return r.stdout.decode(errors='replace')


def leer_pantalla(imagen: Path | Image.Image) -> tuple[str, str]:
    """Una pantalla leída de las dos maneras: como texto suelto y como un solo bloque.

    Como texto suelto (`11`) tesseract entiende mejor una pantalla con
    columnas, pero se salta renglones que son solo cifras; como un solo bloque
    (`6`) mezcla las columnas y los íconos le salen como letras, pero no se
    salta ninguno. Lo probó un DNI pintado en la cabecera, que como texto
    suelto no se leía a ningún tamaño.
    """
    return leer_texto(imagen, '11'), leer_texto(imagen, '6')


def datos_de_pantalla(lectura: tuple[str, str], inventados: tuple[tuple[str, float], ...] = (), vistos: set | None = None) -> list[tuple[str, str]]:
    """Los datos de una pantalla leída de las dos maneras.

    De la lectura suelta, todo. De la lectura en bloque, solo lo que la suelta
    se salta —las cifras: un RUC, un DNI, un teléfono o un monto con sus dos
    decimales—, porque en bloque un ícono del menú sale como «$8». Y un monto
    de menos de un sol sin moneda tampoco: en bloque, la campana con su «9+» y
    el ícono de al lado salen «TG 0.98».
    """
    suelto, bloque = lectura
    hallados = datos_en(suelto, inventados, vistos)
    for h in datos_en(bloque, inventados, vistos):
        de_icono = h[0] == 'monto' and not moneda_del_monto(h[1]) and (valor_del_monto(h[1]) or 0) < 1
        if h not in hallados and not de_icono and (h[0] in ('RUC', 'DNI', 'teléfono') or (h[0] == 'monto' and re.search(r'\.\d{2}(?!\d)', h[1]))):
            hallados.append(h)
    return hallados


def _png(imagen: Image.Image) -> bytes:
    import io

    b = io.BytesIO()
    imagen.save(b, 'PNG')
    return b.getvalue()


def valor_del_monto(escrito: str) -> float | None:
    """«US$ 135,000.00» → 135000.0. Lo que no se entiende como número no vale nada: no se perdona."""
    m = re.search(r'\d[\d.,]*', re.sub(r'^\s*5\s?/', '', escrito))
    if not m:
        return None
    numero = m.group(0).rstrip('.,')
    # «S/ 70,00»: el OCR lee el punto como coma. No es una coma de miles, que lleva tres cifras detrás
    # (se leía 7000 y tumbaba el video de la OC de Administración, que declara S/ 70.00).
    if re.fullmatch(r'\d+,\d{2}', numero):
        numero = numero.replace(',', '.')
    numero = numero.replace(',', '')
    try:
        return float(numero)
    except ValueError:
        return None


def moneda_del_monto(escrito: str) -> str | None:
    """La moneda con que está escrito, o None si el número va solo (el campo de un formulario)."""
    e = escrito.upper().replace(' ', '')
    if e.startswith(('US$', 'USD', '$')) or 'DOLARES' in e or 'DÓLARES' in e:
        return 'USD'
    if e.startswith(('S/', '5/', 'PEN')) or 'SOLES' in e:
        return 'PEN'
    return None


def cifras(escrito: str) -> str:
    return re.sub(r'\D', '', re.sub(r'^\s*5\s?/', '', escrito))


def datos_en(texto: str, inventados: tuple[tuple[str, float], ...] = (), vistos: set | None = None) -> list[tuple[str, str]]:
    """Lo que parece un dato real en un texto.

    `inventados` son los montos, con su moneda, que el `capturar.mjs` del video
    declaró haber inventado él mismo en el banco local: esos, y solo esos, se
    dejan pasar (y se anotan en `vistos`). Con la moneda escrita tiene que ser
    la declarada; el número solo —el campo de un formulario— pasa por su
    valor. Un RUC, un DNI, un teléfono, un correo o una clave no se pueden
    declarar.
    """
    hallados = []
    for nombre, patron in DATOS:
        for m in patron.finditer(texto):
            if nombre == 'correo' and CORREO_DE_PRUEBA.search(m.group(0)):
                continue
            if nombre == 'monto' and re.fullmatch(r'\$\s?\d', m.group(0)) and re.match(r'\s+[^\W\d_]{3}', texto[m.end() :]):
                # «$3 Reporte diario»: el ícono de un renglón del menú, no un monto. El sistema
                # escribe los dólares como «US$ 1,234.00», con su US y sus decimales.
                continue
            if nombre == 'monto':
                valor, moneda = valor_del_monto(m.group(0)), moneda_del_monto(m.group(0))
                suyo = next((d for d in inventados if d[1] == valor and moneda in (None, d[0])), None)
                if suyo:
                    if vistos is not None:
                        vistos.add(suyo)
                    continue
            hallados.append((nombre, m.group(0)))
    return hallados


def es_resto_de_inventado(escrito: str, inventados: tuple[tuple[str, float], ...]) -> bool:
    """Un monto inventado leído a medias: el OCR parte «135,000.00» en «135,» y «000.00», o un fundido tapa el final.

    Se compara con el monto como se escribe («135,000.00»). Con la moneda al
    lado tiene que ser la declarada y el comienzo del monto («US$ 13»); sin
    moneda, un comienzo cortado justo en una coma o en el punto («135»), o
    cualquier final con sus decimales («3,100.00» de «53,100.00»): el borde
    del encuadre o la letra chica se comen las primeras cifras. Un monto con
    moneda distinto («US$ 5,000.00», «S/ 45.00») no es un trozo: es otro monto.
    """
    moneda = moneda_del_monto(escrito)
    leido = re.sub(r'[^\d.,]', '', re.sub(r'^\s*5\s?/', '', escrito)).strip('.,')
    if not leido:
        return False
    if re.match(r'\s*\$', escrito) and '.' in leido and any(f'{valor:,.2f}'.endswith(f'5{leido}') for _, valor in inventados):
        # «$6.00» es el «56.00» de «756.00»: el borde corta el 5 y se lee «$». El sistema escribe los
        # dólares con su US («US$ 6.00»), así que un «$» solo no es una moneda suya.
        return True
    for suya, valor in inventados:
        entero = f'{valor:,.2f}'
        if moneda:
            if moneda == suya and entero.startswith(leido) and leido != entero:
                return True
            continue
        if entero.startswith(leido) and entero[len(leido) : len(leido) + 1] in (',', '.'):
            return True
        if entero.endswith(leido) and '.' in leido:
            return True
    return False


def es_inventado_mal_leido(escrito: str, inventados: tuple[tuple[str, float], ...]) -> bool:
    """Un monto inventado con una sola cifra cambiada: a medio fundido una raya cruza un «0» y sale «135,900.00»."""
    moneda, leidas = moneda_del_monto(escrito), cifras(escrito)
    for suya, valor in inventados:
        suyas = f'{valor:.2f}'.replace('.', '')
        if moneda in (None, suya) and len(leidas) == len(suyas) and sum(a != b for a, b in zip(leidas, suyas)) == 1:
            return True
    return False


def es_trozo_mal_leido(escrito: str, inventados: tuple[tuple[str, float], ...]) -> bool:
    """El comienzo o el final de un monto inventado con una sola cifra cambiada: el borde del encuadre corta un «4» y se lee «1,500.00» donde dice «14,500.00»."""
    moneda = moneda_del_monto(escrito)
    leido = re.sub(r'[^\d.,]', '', re.sub(r'^\s*5\s?/', '', escrito)).strip('.,')
    # Sin moneda, el trozo tiene que ser largo: un «8.00» suelto se parece al final de cualquier monto.
    if len(cifras(escrito)) < (2 if moneda else 5):
        return False
    for suya, valor in inventados:
        entero = f'{valor:,.2f}'
        if moneda not in (None, suya) or len(leido) >= len(entero):
            continue
        trozos = [entero[: len(leido)]] if moneda else [entero[: len(leido)], entero[-len(leido) :]]
        if any(sum(a != b for a, b in zip(leido, trozo)) == 1 for trozo in trozos):
            return True
    return False


def es_inventado_con_otra_puntuacion(escrito: str, inventados: tuple[tuple[str, float], ...]) -> bool:
    """Un monto inventado con las mismas cifras y la puntuación cambiada: «S/ 1,840,00,» es S/ 1,840.00."""
    moneda, leidas = moneda_del_monto(escrito), cifras(escrito)
    return any(moneda in (None, suya) and leidas == f'{valor:.2f}'.replace('.', '') for suya, valor in inventados)


def por_que_es_dudoso(hallado: tuple[str, str], repite: list[bool], inventados: tuple[tuple[str, float], ...], es_texto_pegado) -> str | None:
    """Por qué una lectura de un cuadro no se toma como dato, o None si es un dato.

    `repite` dice si la misma lectura sale al leer el cuadro al doble y al
    triple de tamaño. Un monto inventado con una cifra cambiada que sale igual
    en las tres lecturas es un dato: así se ve un monto pintado de verdad, no
    una raya de un fundido.
    """
    clase, valor = hallado
    if not any(repite):
        return 'no se repite al leer el cuadro al doble ni al triple'
    if clase == 'monto' and es_inventado_con_otra_puntuacion(valor, inventados):
        return 'monto inventado con la puntuación mal leída'
    if clase == 'monto' and es_inventado_mal_leido(valor, inventados):
        # Primero esta: «35,000.00» es 45,000.00 con una cifra cambiada y también el final de 135,000.00.
        return None if all(repite) else 'monto inventado con una cifra cambiada, que no sale igual en las tres lecturas'
    if clase == 'monto' and es_resto_de_inventado(valor, inventados):
        return 'trozo de un monto inventado'
    if es_texto_pegado(hallado):
        return 'texto de las capturas leído sin su guion o su espacio'
    return None


def mismo_dato(hallado: tuple[str, str]) -> tuple[str, object]:
    """Con qué se compara un dato entre dos lecturas del mismo cuadro: su clase y su valor, sin adornos."""
    clase, escrito = hallado
    if clase == 'monto':
        return clase, valor_del_monto(escrito)
    if clase in ('RUC', 'DNI', 'teléfono'):
        return clase, re.sub(r'\D', '', escrito)
    return clase, escrito.lower() if clase == 'correo' else None


def comparable(palabra: str) -> str:
    n = normalizar(palabra)
    return NUMEROS.get(n, n)


class Informe:
    def __init__(self, titulo: str):
        self.lineas = [f'# {titulo}', '']
        self.fallas: list[str] = []

    def seccion(self, titulo: str):
        self.lineas += ['', f'## {titulo}', '']

    def paso(self, bien: bool, texto: str):
        self.lineas.append(f"- {'✅' if bien else '❌'} {texto}")
        print(f"  {'ok   ' if bien else 'FALLA'} · {texto}")
        if not bien:
            self.fallas.append(texto)

    def nota(self, texto: str):
        self.lineas.append(f'  - {texto}')


SONORIDAD_FINAL = (-17.0, -13.0)  # LUFS del audio final: la voz va a -16 y la música suma poco
PICO_MAXIMO = -1.0  # dBTP: por encima, un teléfono o un parlante puede recortar
MUSICA_BAJO_LA_VOZ = 25  # dB, como la mezcla de hacer.mjs
# DNSMOS da notas de 1 a 5 como las de una encuesta de oyentes (P.808). Una voz
# limpia de Edge TTS saca alrededor de 3,9; la música de fondo baja la nota del
# video final a 3,5 o 3,6, porque DNSMOS la cuenta como ruido. Los topes dejan
# margen a eso y tumban una voz rota, robótica, saturada o tapada.
NOTA_MINIMA_VOZ = 3.5
NOTA_MINIMA_FINAL = 3.2
PALABRA_INSEGURA = 0.5


def sonoridad(archivo: Path, filtro: str = '') -> tuple[float, float | None]:
    """La sonoridad integrada (LUFS) y el pico verdadero (dBTP) de un audio, después de `filtro` si se da."""
    cadena = f'{filtro},ebur128=peak=true' if filtro else 'ebur128=peak=true'
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(archivo), '-af', cadena, '-f', 'null', '-'], capture_output=True, text=True)
    i = re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr)
    p = re.findall(r'Peak:\s+(-?[\d.]+|-inf) dBFS', r.stderr)
    return float(i[-1]), (float(p[-1]) if p and p[-1] != '-inf' else None)


def revisar_el_sonido(inf, carpeta: Path, video: Path, generado: Path, audio: np.ndarray, audio16: np.ndarray, oidas: list[dict], duracion: float) -> None:
    """Lo que se puede medir del sonido sin oírlo. No reemplaza escucharlo."""
    inf.seccion('5. El sonido, medido')
    lufs, pico = sonoridad(video)
    inf.paso(SONORIDAD_FINAL[0] <= lufs <= SONORIDAD_FINAL[1], f'sonoridad del audio final: {lufs:.1f} LUFS (se pide entre {SONORIDAD_FINAL[0]:.0f} y {SONORIDAD_FINAL[1]:.0f})')
    # Las muestras tal como vienen en el archivo: al pasarlas a mono y a 16 kHz, un pico de 0,7 puede salir de 1.
    nativas = np.frombuffer(correr('ffmpeg', '-v', 'error', '-i', str(video), '-f', 'f32le', '-', binario=True), dtype=np.float32)
    recortes = int(np.sum(np.abs(nativas) >= 0.999))
    inf.paso(pico is not None and pico <= PICO_MAXIMO and recortes == 0, f"pico verdadero {pico:.1f} dBTP (tope {PICO_MAXIMO:.0f}) y {recortes} muestra(s) recortada(s)" if pico is not None else 'no se pudo medir el pico')
    mezcla = json.loads((generado / 'mezcla.json').read_text())
    # La voz y la música por separado, con la ganancia que les dio la mezcla: juntas no se pueden separar.
    voz_lufs, _ = sonoridad(generado / 'voz.wav', f"volume={mezcla['voz_db']}dB")
    musica_lufs, _ = sonoridad(RAIZ / 'public' / 'musica' / 'base.m4a', f"atrim=0:{duracion:.2f},volume={mezcla['musica_db']}dB")
    debajo = voz_lufs - musica_lufs
    inf.paso(abs(debajo - MUSICA_BAJO_LA_VOZ) <= 1, f'la música va {debajo:.1f} dB por debajo de la voz (se piden {MUSICA_BAJO_LA_VOZ}): voz {voz_lufs:.1f} LUFS, música {musica_lufs:.1f} LUFS')

    from speechmos import dnsmos
    sola = dnsmos.run(np.clip(leer_16k(generado / "voz.wav"), -1, 1), 16000)
    final = dnsmos.run(np.clip(audio16, -1, 1).astype(np.float32), 16000)
    nota = lambda r: f"{r['p808_mos']:.2f} (voz {r['sig_mos']:.2f}, fondo {r['bak_mos']:.2f}, total {r['ovrl_mos']:.2f})"  # noqa: E731
    inf.paso(sola['p808_mos'] >= NOTA_MINIMA_VOZ, f'calidad de la voz sola (DNSMOS, de 1 a 5): {nota(sola)}; se pide {NOTA_MINIMA_VOZ} o más')
    inf.paso(final['p808_mos'] >= NOTA_MINIMA_FINAL, f'calidad del audio final, con la música (DNSMOS): {nota(final)}; se pide {NOTA_MINIMA_FINAL} o más')

    inseguras = [p for p in oidas if p.get('p', 1) < PALABRA_INSEGURA]
    if inseguras:
        inf.nota('palabras que el primer oído oye con poca seguridad, para escucharlas: ' + ', '.join(f"«{p['t']}» en {p['i']:.1f} s" for p in inseguras))
    from faster_whisper import WhisperModel
    segundo = WhisperModel(os.environ.get('WHISPER_SEGUNDO', 'small'), device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4)
    segmentos, _ = segundo.transcribe(audio16, language='es', word_timestamps=True, condition_on_previous_text=False)
    otras = [p.word.strip() for s in segmentos for p in (s.words or [])]
    a, b = [comparable(p['t']) for p in oidas], [comparable(p) for p in otras]
    distintas = [(oidas[i1]['i'] if i1 < len(oidas) else duracion, ' '.join(p['t'] for p in oidas[i1:i2]) or '—', ' '.join(otras[j1:j2]) or '—') for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if op != 'equal']
    inf.nota(f"segundo oído (Whisper {os.environ.get('WHISPER_SEGUNDO', 'small')}): no oye lo mismo que el primero en {len(distintas)} lugar(es), para escucharlos")
    for t, uno, otro in distintas:
        inf.nota(f'{t:.1f} s · primer oído «{uno}» · segundo «{otro}»')


def leer_16k(ruta: Path) -> np.ndarray:
    crudo = correr('ffmpeg', '-v', 'error', '-i', str(ruta), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-', binario=True)
    return np.frombuffer(crudo, dtype=np.float32)


def revisar(carpeta: Path, formato: str) -> bool:
    guion = json.loads((carpeta / 'guion.json').read_text())
    f = FORMATOS[formato]
    fps = f['fps']
    video = carpeta / 'salida' / f"{guion['id']}-{formato}.mp4"
    generado = carpeta / 'generado' / formato
    trabajo = generado / 'revision'
    trabajo.mkdir(parents=True, exist_ok=True)
    for viejo in trabajo.glob('*.png'):
        viejo.unlink()
    linea = json.loads((generado / 'linea.json').read_text())
    inf = Informe(f"Revisión automática · {guion['tarea']} · {f['nombre'].lower()}")
    inf.lineas += [f'Video: `salida/{video.name}`', '']
    print(f'{formato}:')

    # ------------------------------------------------------------ 1. formato
    inf.seccion('1. Formato')
    faltas = validar_guion(guion)
    inf.paso(not faltas, 'el guion trae las seis partes en su orden (gancho, portada, antes y después, pasos, por qué importa y cierre de 3 puntos) y la voz del formato' if not faltas else f"el guion no sigue el formato: {'; '.join(faltas)}")
    sonda = json.loads(correr('ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(video)))
    v = next(s for s in sonda['streams'] if s['codec_type'] == 'video')
    a = next((s for s in sonda['streams'] if s['codec_type'] == 'audio'), None)
    duracion = float(sonda['format']['duration'])
    inf.paso(v['width'] == f['ancho'] and v['height'] == f['alto'], f"{v['width']}×{v['height']} (se pide {f['ancho']}×{f['alto']})")
    inf.paso(v['r_frame_rate'] == f'{fps}/1', f"{v['r_frame_rate'].split('/')[0]} cuadros por segundo")
    inf.paso(v['codec_name'] == 'h264' and a is not None and a['codec_name'] == 'aac', f"video {v['codec_name']} y audio {a['codec_name'] if a else 'ninguno'} (se pide H.264 + AAC)")
    # Una pista que arranca tarde corre la voz contra la imagen en cualquier reproductor.
    arranques = {s['codec_type']: float(s.get('start_time') or 0) for s in sonda['streams']}
    inf.paso(all(abs(t) <= 0.05 for t in arranques.values()), 'el video y el audio arrancan juntos, en cero' if all(abs(t) <= 0.05 for t in arranques.values()) else f"las pistas no arrancan juntas: {', '.join(f'{c} en {t:.2f} s' for c, t in arranques.items())}")
    limites = limites_de(guion, formato)
    inf.paso(limites['minimo'] <= duracion <= limites['maximo'], f"dura {duracion:.1f} s ({'un recorrido' if guion.get('clase') == 'recorrido' else 'el formato'} pide de {limites['minimo']} a {limites['maximo']} s)")

    # ---------------------------------------------------- 2. voz contra guion
    inf.seccion('2. La voz del video final contra el guion (Whisper)')
    # El audio se mide donde lo pone el reproductor: si la pista arranca tarde, ese silencio cuenta.
    crudo = correr('ffmpeg', '-v', 'error', '-i', str(video), '-af', 'aresample=async=1:first_pts=0', '-f', 'f32le', '-ac', '1', '-ar', '16000', '-', binario=True)
    audio16 = np.frombuffer(crudo, dtype=np.float32)
    crudo = correr('ffmpeg', '-v', 'error', '-i', str(video), '-af', 'aresample=async=1:first_pts=0', '-f', 'f32le', '-ac', '1', '-ar', str(FRECUENCIA), '-', binario=True)
    audio = np.frombuffer(crudo, dtype=np.float32)
    oidas = oir(audio16, guion.get('pista_whisper', ''))
    frases = [t for e in guion['escenas'] for t in (texto_del_formato(x, formato) for x in e.get('frases', [])) if t]
    escritas = [p for t in frases for p in palabras_de(t)]
    # Whisper escribe junto lo que se dice junto: «Metal Work» sale «Metalwork» y «De Logística»,
    # «DeLogística». Si lo oído es exactamente dos palabras seguidas del guion pegadas, se separa.
    juntas = {}
    for a, b in zip(escritas, escritas[1:]):
        juntas.setdefault(comparable(a) + comparable(b), (a, b))
    separadas = []
    for p in oidas:
        par = juntas.get(comparable(p['t']))
        if par and comparable(p['t']) not in {comparable(x) for x in escritas}:
            separadas += [{**p, 't': par[0]}, {**p, 't': par[1]}]
        else:
            separadas.append(p)
    oidas = separadas
    g = [comparable(p) for p in escritas]
    o = [comparable(p['t']) for p in oidas]
    cruce = difflib.SequenceMatcher(None, g, o, autojunk=False)
    iguales = sum(b.size for b in cruce.get_matching_blocks())
    parecido = iguales / max(1, len(g))
    acertadas = [False] * len(g)
    for b in cruce.get_matching_blocks():
        for k in range(b.size):
            acertadas[b.a + k] = True
    inf.paso(parecido >= 0.93, f'Whisper oye {iguales} de las {len(g)} palabras del guion ({parecido:.0%}; se pide 93 % o más)')
    for orden, i1, i2, j1, j2 in cruce.get_opcodes():
        if orden != 'equal':
            inf.nota(f"guion «{' '.join(escritas[i1:i2]) or '—'}» · se oye «{' '.join(p['t'] for p in oidas[j1:j2]) or '—'}»")
    # «Nada cortado»: dos palabras seguidas del guion que no se oyen son un corte, esté donde esté.
    seguidas = [' '.join(escritas[i : i + 2]) for i in range(len(g) - 1) if not acertadas[i] and not acertadas[i + 1]]
    inf.paso(not seguidas, 'no faltan dos palabras seguidas del guion en ninguna parte' if not seguidas else f"faltan palabras seguidas del guion: {' | '.join(seguidas[:6])}")
    k = 0
    flojas = []
    for t in frases:
        n = len(palabras_de(t))
        perdidas = n - sum(acertadas[k : k + n])
        # Una palabra mal oída se tolera (Whisper oye «revise» por «revisa»); más de eso, no.
        if perdidas >= 2 and (n - perdidas) / n < 0.85:
            flojas.append(t)
        k += n
    inf.paso(not flojas, 'ninguna frase cortada ni cambiada' if not flojas else f"frases que no se oyen como en el guion: {' | '.join(flojas)}")
    inf.paso(acertadas[0] and acertadas[-1], 'se oyen la primera y la última palabra del guion: no está cortado al principio ni al final')
    tiempos = alinear(escritas, oidas, duracion)
    n_gancho = len(palabras_de(frases[0]))
    fin_gancho = tiempos[n_gancho - 1]['f']
    inf.paso(fin_gancho <= GANCHO_MAXIMO, f'el gancho termina de oírse en {fin_gancho:.1f} s (tiene los primeros {GANCHO_MAXIMO:.0f} s)')

    # ------------------------------------------------------- 3. datos reales
    inf.seccion('3. Datos reales, RUC/DNI, claves y montos')
    origen_archivo = carpeta / 'capturas' / formato / 'origen.json'
    origen = json.loads(origen_archivo.read_text()) if origen_archivo.exists() else {}
    local = bool(re.match(r'^https?://(localhost|127\.0\.0\.1)(:\d+)?$', origen.get('base', '')))
    cuentas = origen.get('cuentas') or [origen.get('cuenta', '')]
    inf.paso(local and all(c.endswith('.local@metalwork.test') for c in cuentas), f"las capturas salieron del banco local ({origen.get('base', 'sin origen')}) con las cuentas de prueba {', '.join(cuentas) or '—'}")

    # Los montos que el video inventó y declaró: una cotización de prueba no se entiende sin su total.
    declarados = origen.get('montosInventados', [])
    inventados = tuple((str(d['moneda']), float(d['valor'])) for d in declarados if isinstance(d, dict) and d.get('moneda') in ('USD', 'PEN'))
    inf.paso(
        len(inventados) == len(declarados) and len(inventados) <= MONTOS_INVENTADOS_MAXIMO,
        f'la captura declara {len(inventados)} monto(s) inventado(s), cada uno con su moneda (se admiten hasta {MONTOS_INVENTADOS_MAXIMO})',
    )
    vistos: set[tuple[str, float]] = set()
    sin_datos = 'sin RUC, DNI, teléfonos, correos ni claves' + (', y sin más montos que los inventados que declaró la captura' if inventados else ' ni montos')

    texto_guion = json.dumps(guion, ensure_ascii=False)
    en_guion = [h for h in datos_en(texto_guion) if h[0] != 'clave']
    inf.paso(not en_guion, 'el guion, los rótulos y los subtítulos no nombran ningún dato real' if not en_guion else f'el guion trae {en_guion}')

    # Las capturas son las que tomó `capturar.mjs`: su huella quedó anotada al tomarlas.
    anotadas = json.loads((carpeta / 'capturas' / formato / 'capturas.json').read_text())
    cambiadas = [c['archivo'] for c in anotadas.values() if hashlib.sha256((carpeta / 'capturas' / formato / c['archivo']).read_bytes()).hexdigest() != c.get('sha256')]
    inf.paso(not cambiadas, f'las {len(anotadas)} capturas son las que tomó la captura (huella sha256)' if not cambiadas else f"capturas sin huella o cambiadas después de tomarlas: {', '.join(cambiadas)}")
    # Y el video se armó con esas: Remotion lee la copia que `hacer.mjs` deja en generado/publico
    # justo antes de armar la imagen. Si se tomaron capturas nuevas y no se rehízo la imagen, lo
    # que se lee abajo sin perdonar nada no es lo que el video muestra.
    usadas = carpeta / 'generado' / 'publico' / 'capturas' / formato
    no_son = [c['archivo'] for c in anotadas.values() if not (usadas / c['archivo']).exists() or hashlib.sha256((usadas / c['archivo']).read_bytes()).hexdigest() != c.get('sha256')]
    inf.paso(
        not no_son,
        'el video se armó con esas mismas capturas (la copia que usó Remotion tiene la misma huella)'
        if not no_son
        else f"el video no se armó con estas capturas, o falta la copia que usó Remotion (generado/publico): {', '.join(no_son)}. Rehacer desde la imagen: node scripts/hacer.mjs <video> --desde=imagen",
    )

    capturas = sorted((carpeta / 'capturas' / formato).glob('*.png'))
    with ThreadPoolExecutor(4) as grupo:
        textos = list(grupo.map(leer_pantalla, capturas))
    en_capturas = [(c.name, h) for c, t in zip(capturas, textos) for h in datos_de_pantalla(t, inventados)]
    # Lo que las capturas dicen, pegado. En un cuadro chico el OCR se come el guion de «9001-2026»
    # o el espacio de «1. 10 KG» y quedan ocho cifras seguidas o un «1.10», que parecen un DNI o un
    # monto y no lo son: las capturas, leídas enteras, no los traen. Para el DNI solo se pegan
    # guiones y barras (un número de documento, una fecha): ocho cifras partidas por un espacio en
    # la captura sí pueden ser un DNI, y arriba ya se marcan.
    sin_guiones = [re.sub(r'[/-]+', '', '\n'.join(t)) for t in textos]
    sin_espacios = [re.sub(r'\s+', '', '\n'.join(t)) for t in textos]

    # Los números de documento con su año que las capturas muestran (9702-2026), sin el guion. A medio
    # fundido se ven dos «9702-2026» encimados y el OCR lee «0197022026»: diez cifras, como un teléfono.
    documentos = {m.group(1) + m.group(2) for t in textos for m in re.finditer(r'(?<!\d)(\d{4})[-/](20\d\d)(?!\d)', '\n'.join(t))}
    # Las fechas que las capturas muestran (12/12/2026). El OCR lee a veces cada barra como un «1» o un
    # «7» y sale «1211212026»: diez cifras, como un teléfono. Solo esa fecha, con sus barras mal leídas.
    fechas = {(m.group(1), m.group(2), m.group(3)) for t in textos for m in re.finditer(r'(?<!\d)(\d{2})/(\d{2})/(20\d\d)(?!\d)', '\n'.join(t))}

    def es_texto_pegado(hallado) -> bool:
        clase, valor = hallado
        if clase == 'teléfono':
            # Solo si es uno de esos documentos con, a lo más, dos cifras sueltas pegadas.
            digitos = re.sub(r'\D', '', valor)
            if any(re.fullmatch(rf'{d}[17]?{m}[17]?{a}', digitos) for d, m, a in fechas):
                return True
            # Y su final, si el borde del encuadre se come el comienzo («22/12/2026» leído «1212026»).
            if len(digitos) >= 7 and any(re.fullmatch(rf'.{{0,3}}{re.escape(digitos)}', f'{d}{x}{m}{y}{a}') for d, m, a in fechas for x in ('', '1', '7') for y in ('', '1', '7')):
                return True
            return any(d in digitos and len(digitos) - len(d) <= 2 for d in documentos)
        if clase == 'DNI':
            # «0004-2026» con el guion leído como un espacio: solo si es, cifra por cifra, un número de
            # documento con su año que las capturas muestran con su guion, igual que en las capturas.
            if re.fullmatch(r'\d{4} \d{4}', valor):
                return valor.replace(' ', '') in documentos
            return bool(re.fullmatch(r'\d{8}', valor)) and any(re.search(rf'(?<!\d){valor}(?!\d)', pegado) for pegado in sin_guiones)
        if clase == 'monto' and not moneda_del_monto(valor):
            # Con sus bordes: «5,000.00» no es lo que la captura dice si allí se lee «135,000.00».
            pegados = re.escape(re.sub(r'\s+', '', valor))
            return any(re.search(rf'(?<![\d.,]){pegados}(?!\d)', pegado) for pegado in sin_espacios)
        return False

    # Un número de documento con una cifra mal leída. La lectura en bloque junta una pantalla en una
    # sola tira y a veces se come el guion de «RQ-0015-2026» y cambia una cifra («00152020»): ocho
    # cifras, como un DNI. Se perdona solo si es eso, y queda anotado para mirarlo: un DNI que salió
    # solo en la lectura en bloque, que la lectura suelta de la misma captura no trae, y que difiere
    # en una cifra o en ninguna de un número de documento con su año (RQ-0015-2026, 9001-2026) que
    # esa lectura suelta sí muestra con su guion o su barra. También se come los dos guiones y deja un
    # espacio en cada uno («RQ 0015 2026»): cuatro y cuatro cifras, como un DNI partido. Ese se perdona
    # solo si son las mismas cifras, sin ninguna cambiada.
    def documento_mal_leido(texto, hallado) -> str | None:
        clase, valor = hallado
        suelto = texto[0]
        partido = re.fullmatch(r'\d{4} \d{4}', valor) is not None
        if clase != 'DNI' or not (partido or re.fullmatch(r'\d{8}', valor)) or hallado in datos_en(suelto, inventados):
            return None
        cifras = valor.replace(' ', '')
        for m in re.finditer(r'(?<!\d)(\d{4})[-/](20\d\d)(?!\d)', suelto):
            visto = m.group(1) + m.group(2)
            if sum(a != b for a, b in zip(visto, cifras)) <= (0 if partido else 1):
                return m.group(0)
        return None

    # La medida de un material leída pegada: «1/2" X 1500 X 6000» sale en bloque «112701500 X 6000», nueve
    # cifras, como un teléfono. Se perdona solo si salió nada más que en la lectura en bloque, si le sigue
    # «X» y otra medida, y si son las cifras de una medida que la lectura suelta de la misma captura muestra
    # entera, con la barra leída como «1» o «7» y las comillas con su «X» como una o dos cifras.
    def medida_mal_leida(texto, hallado) -> str | None:
        clase, valor = hallado
        suelto, bloque = texto
        if clase != 'teléfono' or not re.fullmatch(r'\d+', valor) or hallado in datos_en(suelto, inventados):
            return None
        for m in re.finditer(r'(?<!\d)(\d{1,2})/(\d{1,2})["”] ?X ?(\d{3,4}) ?X ?(\d{3,4})(?!\d)', suelto):
            a, b, ancho, largo = m.groups()
            if re.fullmatch(rf'{a}[17]?{b}\d{{0,2}}{ancho}', valor) and re.search(rf'(?<!\d){valor} ?X ?{largo}(?!\d)', bloque):
                return m.group(0)
        return None

    # La placa de un vehículo leída con un punto: «PRU-418» sale en bloque «PRU-4.18», como un monto de
    # cuatro soles. Se perdona solo si salió nada más que en la lectura en bloque, sin moneda, siempre
    # detrás de las tres letras y el guion de una placa que la lectura suelta de la misma captura muestra
    # entera, con las mismas cifras.
    def placa_mal_leida(texto, hallado) -> str | None:
        clase, valor = hallado
        suelto, bloque = texto
        if clase != 'monto' or not re.fullmatch(r'\d\.\d{2}', valor) or hallado in datos_en(suelto, inventados):
            return None
        veces = re.findall(rf'(\S*)(?<![\d.,]){re.escape(valor)}(?!\d)', bloque)
        for m in re.finditer(r'(?<![A-Z0-9])([A-Z][A-Z0-9]{2}-)(\d{3})(?!\d)', suelto):
            if m.group(2) == valor.replace('.', '') and veces and all(antes.endswith(m.group(1)) for antes in veces):
                return m.group(0)
        return None

    perdonados = []
    for c, t in zip(capturas, textos):
        for h in datos_de_pantalla(t, inventados):
            visto = documento_mal_leido(t, h) or medida_mal_leida(t, h) or placa_mal_leida(t, h)
            if visto and (c.name, h) in en_capturas:
                en_capturas.remove((c.name, h))
                perdonados.append(f'{c.name}: «{h[1]}» es «{visto}», que la captura muestra así, entero')
    inf.paso(not en_capturas, f'las {len(capturas)} capturas, leídas a su tamaño completo: {sin_datos}' if not en_capturas else f'en las capturas: {en_capturas}')
    for perdonado in perdonados:
        inf.nota(f'lectura dudosa en una captura, perdonada y para mirar: {perdonado}')

    # Todos los cuadros, en chico, para saber cuáles cambian; esos se leen.
    ancho_chico, alto_chico = 96, round(96 * f['alto'] / f['ancho'] / 2) * 2
    crudo = correr('ffmpeg', '-v', 'error', '-i', str(video), '-vf', f'scale={ancho_chico}:{alto_chico},format=gray', '-f', 'rawvideo', '-', binario=True)
    chicos = np.frombuffer(crudo, dtype=np.uint8).reshape(-1, alto_chico, ancho_chico).astype(np.int16)
    total = len(chicos)
    elegidos = [0]
    for i in range(1, total):
        distinto = float(np.mean(np.abs(chicos[i] - chicos[elegidos[-1]])))
        quieto = float(np.mean(np.abs(chicos[i] - chicos[i - 1]))) < 0.05
        # Se lee lo que cambió: enseguida si la imagen ya se detuvo, y si sigue en movimiento, como mucho unas veces por segundo.
        # Y uno por segundo aunque nada parezca cambiar: una letra chica que aparece sobre una imagen quieta casi no mueve la medida.
        if (distinto > 0.25 and quieto and i - elegidos[-1] >= 2) or (distinto > 1.0 and i - elegidos[-1] >= fps // CUADROS_OCR_POR_SEGUNDO) or i - elegidos[-1] >= fps:
            elegidos.append(i)
    seleccion = '+'.join(f'eq(n\\,{i})' for i in elegidos)
    # La selección se pasa por archivo: con cientos de cuadros no cabe en la línea de órdenes.
    filtro = trabajo / 'cuadros.txt'
    filtro.write_text(f"select='{seleccion}'")
    correr('ffmpeg', '-y', '-v', 'error', '-i', str(video), '-filter_script:v', str(filtro), '-vsync', '0', str(trabajo / 'c-%05d.png'))
    cuadros = sorted(trabajo.glob('c-*.png'))
    with ThreadPoolExecutor(4) as grupo:
        textos = list(grupo.map(leer_pantalla, cuadros))
    en_cuadros = []
    dudosos = []

    for archivo, numero, t in zip(cuadros, elegidos, textos):
        hallados = datos_de_pantalla(t, inventados, vistos)
        if not hallados:
            archivo.unlink()
            continue
        # En un cuadro de video la letra es chica y a medio fundido hay dos
        # pantallas encimadas: el OCR lee «90012026» donde dice «9001-2026», o
        # «135,900.00» donde dice «135,000.00». El cuadro se lee dos veces más,
        # al doble y al triple de tamaño: lo que está de verdad en pantalla sale
        # igual en otra lectura; el ruido, no. Esto vale porque todo lo que el
        # video muestra del sistema sale de las capturas, y esas se leyeron
        # arriba a su tamaño completo, sin perdonar más que el número de
        # documento mal leído, que queda anotado para mirarlo.
        gris = Image.open(archivo).convert('L')
        otras = []
        for veces in (2, 3):
            grande = gris.resize((gris.width * veces, gris.height * veces), Image.LANCZOS)
            otras.append({mismo_dato(h) for h in datos_de_pantalla(leer_pantalla(grande), inventados)})
        confirmados, por_que = [], []
        for h in hallados:
            repite = [mismo_dato(h) in lectura for lectura in otras]
            motivo = por_que_es_dudoso(h, repite, inventados, es_texto_pegado)
            if motivo:
                por_que.append((h, motivo))
            else:
                confirmados.append(h)
        if confirmados:
            en_cuadros.append((numero, confirmados))
            archivo.rename(trabajo / f'DATO-{numero / fps:07.2f}s.png')
        else:
            dudosos.append((numero, por_que))
            archivo.rename(trabajo / f'dudoso-{numero / fps:07.2f}s.png')
    filtro.unlink()
    # Un monto inventado con una cifra cambiada que sale en UN solo cuadro es el borde del resalte
    # cruzando la cifra mientras se mueve de un lugar a otro, o el del encuadre, que la corta por la
    # mitad: sale igual en las tres lecturas porque es el mismo cuadro, pero un monto pintado de verdad
    # se queda en pantalla varios cuadros. Y las
    # capturas, de donde sale todo lo que el video muestra, ya se leyeron limpias a su tamaño completo.
    veces = {}
    for _, hallados in en_cuadros:
        for h in hallados:
            veces[mismo_dato(h)] = veces.get(mismo_dato(h), 0) + 1
    def de_paso(h):
        return h[0] == 'monto' and (es_inventado_mal_leido(h[1], inventados) or es_trozo_mal_leido(h[1], inventados)) and veces[mismo_dato(h)] == 1
    for numero, hallados in [c for c in en_cuadros if all(de_paso(h) for h in c[1])]:
        en_cuadros.remove((numero, hallados))
        dudosos.append((numero, [(h, 'monto inventado con una cifra cambiada en un solo cuadro: el borde del resalte o del encuadre, de paso') for h in hallados]))
        (trabajo / f'DATO-{numero / fps:07.2f}s.png').rename(trabajo / f'dudoso-{numero / fps:07.2f}s.png')
    inf.paso(
        not en_cuadros,
        f'los {total} cuadros del video comparados uno por uno; leídos con OCR los {len(elegidos)} en que la imagen cambia: {sin_datos}'
        if not en_cuadros
        else f'{len(en_cuadros)} cuadro(s) con algo que parece un dato real; mirarlos en generado/{formato}/revision/',
    )
    for numero, hallados in en_cuadros:
        inf.nota(f"{numero / fps:.2f} s: {', '.join(f'{n} «{v}»' for n, v in hallados)}")
    # Las dudosas, todas, juntas por lo que se leyó y por qué no se tomó como dato: cada una con sus momentos.
    juntas = {}
    for numero, por_que in dudosos:
        for (clase, valor), motivo in por_que:
            juntas.setdefault((clase, ' '.join(valor.split()), motivo), set()).add(numero / fps)
    if juntas:
        inf.nota(f'lecturas dudosas, todas: cada cuadro queda en generado/{formato}/revision/dudoso-<segundo>s.png para mirarlo')
    for (clase, valor, motivo), momentos in sorted(((k, sorted(m)) for k, m in juntas.items()), key=lambda j: j[1][0]):
        inf.nota(f"{clase} «{valor}» · {motivo} · {len(momentos)} cuadro(s): {', '.join(f'{m:.2f} s' for m in momentos)}")

    if inventados:
        dicho = lambda d: f'{d[0]} {d[1]:,.2f}'  # noqa: E731
        sin_ver = [d for d in inventados if d not in vistos]
        inf.paso(
            not sin_ver,
            f"los montos inventados que declaró la captura ({', '.join(dicho(d) for d in inventados)}) se leen en los cuadros del video: no hay ninguno declarado de más. Los escribió el propio video en el banco local; no salen de ninguna cotización real"
            if not sin_ver
            else f"la captura declara montos que no salen en el video: {', '.join(dicho(d) for d in sin_ver)}; se quitan de `montosInventados`",
        )

    # ---------------------------------------------------------- 4. subtítulos
    inf.seccion('4. Subtítulos')
    franja = f['subtitulos']
    caja = (0, franja['y'] - 6, f['ancho'], franja['y'] + franja['alto'] + 6)

    def cuadro(numero: int) -> Image.Image:
        numero = max(0, min(total - 1, numero))
        png = correr('ffmpeg', '-v', 'error', '-ss', f'{numero / fps:.4f}', '-i', str(video), '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-', binario=True)
        return Image.open(io.BytesIO(png)).convert('L').crop(caja)

    def se_lee(numero: int, texto: str) -> float:
        # Letra blanca sobre fondo oscuro: invertida, tesseract la lee mejor.
        imagen = ImageOps.autocontrast(ImageOps.invert(cuadro(numero)).point(lambda p: 255 if p > 110 else 0))
        leido = normalizar(leer_texto(imagen, '6'))
        return difflib.SequenceMatcher(None, normalizar(texto), leido).ratio()

    def medir(sub):
        entra = round(sub['inicio'] * fps)
        sale = round(sub['fin'] * fps)
        return se_lee(entra + 3, sub['texto']), se_lee(entra - 2, sub['texto']), se_lee((entra + sale) // 2, sub['texto'])

    subtitulos = linea['subtitulos']
    with ThreadPoolExecutor(4) as grupo:
        lecturas = list(grupo.map(medir, subtitulos))
    no_estan = [s['texto'] for s, (ya, antes, medio) in zip(subtitulos, lecturas) if max(ya, medio) < 0.75]
    adelantados = [s['texto'] for i, (s, (ya, antes, medio)) in enumerate(zip(subtitulos, lecturas)) if antes >= 0.75 and not (i > 0 and normalizar(subtitulos[i - 1]['texto']) == normalizar(s['texto']))]
    inf.paso(not no_estan, f'los {len(subtitulos)} subtítulos se leen en pantalla en su momento (OCR sobre el video final)' if not no_estan else f"subtítulos que no se leen en pantalla: {' | '.join(no_estan)}")
    inf.paso(not adelantados, 'ninguno está en pantalla antes de su cuadro de entrada' if not adelantados else f"en pantalla antes de tiempo: {' | '.join(adelantados)}")

    # Sin huecos: mientras se habla hay un subtítulo en pantalla.
    hablado = sum(fr['fin'] - fr['inicio'] for e in linea['escenas'] for fr in e['frases'])
    cubierto = sum(s['fin'] - s['inicio'] for s in subtitulos)
    inf.paso(cubierto >= hablado * 0.97, f'hay subtítulo en pantalla todo el tiempo que se habla ({cubierto:.1f} s de {hablado:.1f} s de voz)')

    # El desfase: cuándo entra cada subtítulo contra cuándo se oye su primera palabra en el video final.
    k = 0
    desfases = []
    for s in subtitulos:
        n = len(palabras_de(s['texto']))
        # Whisper pega la primera palabra al final de la anterior: se lleva a donde de verdad arranca la voz,
        # con la misma regla con que se armó la línea de tiempo pero medida otra vez, sobre el sonido del MP4 final.
        oye, _ = ajustar_al_sonido(tiempos[k]['i'], tiempos[k + n - 1]['f'], audio, tiempos[k]['f'])
        en_pantalla = round(s['inicio'] * fps) / fps
        desfases.append((abs(en_pantalla - oye), en_pantalla - oye, s['texto']))
        k += n
    peor = max(desfases)
    medio = sum(d[0] for d in desfases) / len(desfases)
    inf.paso(peor[0] <= DESFASE_MAXIMO, f'desfase máximo entre el subtítulo y la voz: {peor[0]:.2f} s («{peor[2][:50]}»); promedio {medio:.2f} s (el tope es {DESFASE_MAXIMO} s)')
    for d in sorted(desfases, reverse=True)[:3]:
        inf.nota(f"{d[1]:+.2f} s · «{d[2]}»")

    # ------------------------------------------------------------- 5. sonido
    revisar_el_sonido(inf, carpeta, video, generado, audio, audio16, oidas, duracion)

    # --------------------------------------------------------------- veredicto
    inf.seccion('Veredicto')
    if inf.fallas:
        inf.lineas.append(f'**NO se entrega así: {len(inf.fallas)} comprobación(es) fallan.**')
    else:
        por_mirar = f' Hay {len(dudosos)} cuadro(s) con lecturas dudosas, anotadas arriba: se miran esos cuadros.' if dudosos else ''
        if perdonados:
            por_mirar += f' Y {len(perdonados)} lectura(s) dudosa(s) en las capturas, perdonadas y anotadas arriba: se miran esas capturas.'
        inf.lineas.append(f'**Pasa la revisión automática.**{por_mirar} Falta verlo completo, de principio a fin, antes de entregarlo.')
    (carpeta / 'salida' / f'revision-{formato}.md').write_text('\n'.join(inf.lineas) + '\n')
    print(f"  → salida/revision-{formato}.md · {'PASA' if not inf.fallas else 'NO PASA'}")
    return not inf.fallas


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    carpeta = Path(sys.argv[1]).resolve()
    formatos = sys.argv[2:] or ['horizontal']
    bien = True
    for formato in formatos:
        bien = revisar(carpeta, formato) and bien
    return 0 if bien else 1


if __name__ == '__main__':
    sys.exit(main())
