"""Achica un PDF de manual para el Drive, que no acepta más de 7 MB: recomprime sus capturas en JPEG.

    python3 herramientas/manuales/achicar-pdf.py salida/Manual-de-X.pdf Manual-de-X-drive.pdf 1400 62
"""
import sys
from pypdf import PdfReader, PdfWriter

origen, destino, ancho, calidad = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
escritor = PdfWriter(clone_from=origen)
for pagina in escritor.pages:
    for imagen in pagina.images:
        img = imagen.image
        # El logo es transparente y pesa poco: en JPEG le saldría un recuadro negro. Se queda como está.
        if 'A' in img.getbands():
            continue
        if img.width > ancho:
            img = img.resize((ancho, round(img.height * ancho / img.width)))
        if img.mode not in ('RGB', 'L'):
            img = img.convert('RGB')
        imagen.replace(img, quality=calidad)
escritor.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
with open(destino, 'wb') as f:
    escritor.write(f)
