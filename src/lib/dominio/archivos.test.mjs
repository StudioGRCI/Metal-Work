import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { claseDelArchivo, enlaceParaAparte, enlaceVueltoAFirmar, esEnlaceDeArchivo, esEnlaceQueVence, nombreParaGuardar, nombreQueDiceElServidor, prometeDescargar, RUTAS_DE_ARCHIVO, seVeEnElVisor, tituloDelEnlace, verOBajar } from './archivos.ts'

const AQUI = 'https://metalwork.test/ordenes/1'
const bytes = (t) => Uint8Array.from([...t].map((c) => c.charCodeAt(0)))

test('las rutas que entregan un archivo son las que hay en src/app', () => {
  const app = fileURLToPath(new URL('../../app/', import.meta.url))
  const rutas = readdirSync(app, { recursive: true })
    .map((r) => String(r).replaceAll('\\', '/'))
    .filter((r) => /(^|\/)route\.tsx?$/.test(r))
    .map((r) => `/${r.replace(/\/route\.tsx?$/, '')}`.replace(/\/\([^)]+\)/g, ''))
  // Lo que no es un archivo de un documento: los reportes que se descargan (Excel y PDF del mes, de todos), lo que
  // solo lleva a otra pantalla, y la miniatura del diseño de un código, que se pinta en su cuadro y no se
  // enlaza.
  const aparte = (r) => /^\/auth\//.test(r) || r === '/avisos/abrir/[id]' || r === '/codigos-internos/imagen/[id]' || r === '/rrhh/personal/[id]/perfil' || !r.includes('[')
  const comoSePide = (r) => r.replace(/\[[^\]]+\]/g, 'a1-b2')
  const sinVisor = rutas.filter((r) => !aparte(r) && !RUTAS_DE_ARCHIVO.some((x) => x.test(comoSePide(r))))
  assert.deepEqual(sinVisor, [], 'una ruta nueva que entrega un archivo va en RUTAS_DE_ARCHIVO')
  const sobran = RUTAS_DE_ARCHIVO.filter((x) => !rutas.some((r) => x.test(comoSePide(r))) && !rutas.some((r) => x.test(comoSePide(r).replace('a1-b2', 'dxf'))))
  assert.deepEqual(sobran.map(String), [], 'una ruta que ya no existe sale de RUTAS_DE_ARCHIVO')
})

test('qué enlaces abre el visor', () => {
  const abre = (h) => esEnlaceDeArchivo(h, AQUI)
  assert.equal(abre('https://x.supabase.co/storage/v1/object/sign/ot/1/plano.pdf?token=a'), true)
  assert.equal(abre('https://x.supabase.co/storage/v1/object/sign/ot/1/foto.jpg?token=a'), true)
  assert.equal(abre('/planos/dxf/0f1a'), true)
  assert.equal(abre('/codigos-internos/imagen/0f1a/pdf'), true)
  assert.equal(abre('/codigos-internos/imagen/0f1a'), false)
  assert.equal(abre('/ordenes/1/documento?formato=pdf&ver=1'), true)
  // Lo que se pide para bajar, o el navegador no muestra, sigue como siempre.
  assert.equal(abre('https://x.supabase.co/storage/v1/object/sign/ot/1/plano.pdf?token=a&download=plano.pdf'), false)
  assert.equal(abre('https://x.supabase.co/storage/v1/object/sign/ot/1/Cronograma%20marzo.xlsx?token=a'), false)
  assert.equal(abre('/ordenes/1/documento?formato=excel'), false)
  assert.equal(abre('/compras/guia/7?descargar=1'), false)
  // Una pantalla, otro sitio, un correo.
  assert.equal(abre('/ordenes/2'), false)
  assert.equal(abre('/almacen/movimientos/3/formato'), false)
  assert.equal(abre('https://otro.test/planos/dxf/0f1a'), false)
  assert.equal(abre('mailto:a@b.test'), false)
  assert.equal(esEnlaceQueVence('https://x.supabase.co/storage/v1/object/sign/ot/1/plano.pdf?token=a'), true)
  assert.equal(esEnlaceQueVence('/planos/dxf/0f1a'), false)
})

test('el que promete descargar, descarga', () => {
  assert.equal(prometeDescargar('Descargar el PDF de la OC 0012-2026'), true)
  assert.equal(prometeDescargar(' Bajar el Word'), true)
  assert.equal(prometeDescargar('Ver comprobante'), false)
})

test('el título sale de lo que dice el enlace', () => {
  assert.equal(tituloDelEnlace('Ver la captura del saldo'), 'Captura del saldo')
  assert.equal(tituloDelEnlace('Ver: Informe de avance'), 'Informe de avance')
  assert.equal(tituloDelEnlace('verla: captura de BCP soles'), 'Captura de BCP soles')
  assert.equal(tituloDelEnlace('Abrir PDF (4 KB)'), 'PDF')
  assert.equal(tituloDelEnlace('  Boleta\n B001-77 '), 'Boleta B001-77')
  // Un nombre que solo empieza parecido no se toca.
  assert.equal(tituloDelEnlace('Verificación de medidas.pdf'), 'Verificación de medidas.pdf')
  assert.equal(tituloDelEnlace('Ver'), 'Ver')
  assert.equal(tituloDelEnlace(''), 'Archivo')
})

test('qué es el archivo por dentro', () => {
  assert.equal(claseDelArchivo(bytes('%PDF-1.7\n'), 'application/octet-stream'), 'pdf')
  assert.equal(claseDelArchivo(bytes('\n\n%PDF-1.4'), ''), 'pdf')
  assert.equal(claseDelArchivo(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'), 'imagen')
  assert.equal(claseDelArchivo(bytes('RIFF1234WEBPVP8 '), ''), 'imagen')
  assert.equal(claseDelArchivo(bytes('  0\r\nSECTION\r\n  2\r\nHEADER\r\n'), 'application/octet-stream'), 'dxf')
  assert.equal(claseDelArchivo(bytes('999\nhecho por un programa\n  0\nSECTION\n'), ''), 'dxf')
  assert.equal(claseDelArchivo(bytes('PK\u0003\u0004'), 'application/zip'), 'otro')
  // El nombre o el tipo no bastan: una página de error no es un PDF.
  assert.equal(claseDelArchivo(bytes('<html>'), 'application/pdf'), 'otro')
})

test('con qué nombre se guarda', () => {
  assert.equal(nombreQueDiceElServidor('attachment; filename="MW-OC-0012.pdf"'), 'MW-OC-0012.pdf')
  assert.equal(nombreQueDiceElServidor("attachment; filename*=UTF-8''Cotizaci%C3%B3n%201.pdf"), 'Cotización 1.pdf')
  assert.equal(nombreQueDiceElServidor('inline'), null)
  assert.equal(nombreParaGuardar('PDF de la OC 0012', 'MW-OC-0012.pdf', 'pdf', 'application/pdf'), 'MW-OC-0012.pdf')
  assert.equal(nombreParaGuardar('Plano 12/A: chasis', null, 'pdf', 'application/pdf'), 'Plano 12 A chasis.pdf')
  assert.equal(nombreParaGuardar('Foto 1 del reporte', null, 'imagen', 'image/jpeg'), 'Foto 1 del reporte.jpg')
  assert.equal(nombreParaGuardar('PIEZA_A_3-8 IN.DXF', null, 'dxf', ''), 'PIEZA_A_3-8 IN.DXF')
})

test('«Abrir aparte» pide ver el PDF que arma la aplicación, y no toca el enlace firmado', () => {
  assert.equal(enlaceParaAparte('https://metalwork.test/compras/1/pdf'), 'https://metalwork.test/compras/1/pdf?ver=1')
  assert.equal(enlaceParaAparte('https://metalwork.test/ordenes/1/documento?formato=pdf&ver=1'), 'https://metalwork.test/ordenes/1/documento?formato=pdf&ver=1')
  const firmado = 'https://x.supabase.co/storage/v1/object/sign/fotos/a%20b.jpg?token=abc'
  assert.equal(enlaceParaAparte(firmado), firmado)
  assert.equal(verOBajar('https://metalwork.test/compras/1/pdf?ver=1'), 'inline')
  assert.equal(verOBajar('https://metalwork.test/compras/1/pdf'), 'attachment')
})

test('un enlace vencido toma la firma nueva de la página pedida otra vez, y solo la de su archivo', () => {
  const enlace = (archivo, token, resto = '') => `https://x.supabase.test/storage/v1/object/sign/pagos/${archivo}?token=${token}${resto}`
  const vencido = enlace('ot/a%20b.pdf', 'aaa.bbb-1.ccc_2', '&otro=1')
  // En un enlace de la página, y en los datos de una ventana que todavía no se abrió.
  assert.equal(enlaceVueltoAFirmar(vencido, `<a href="${enlace('ot/a%20b.pdf', 'ddd.eee.fff', '&amp;otro=1')}">Ver</a>`), enlace('ot/a%20b.pdf', 'ddd.eee.fff', '&otro=1'))
  assert.equal(enlaceVueltoAFirmar(vencido, `self.__next_f.push([1,"{\\"url\\":\\"${enlace('ot/a%20b.pdf', 'ddd.eee.fff')}\\"}"])`), enlace('ot/a%20b.pdf', 'ddd.eee.fff', '&otro=1'))
  assert.equal(enlaceVueltoAFirmar(vencido, enlace('ot/a%20b.pdf', 'aaa.bbb-1.ccc_2') + ' ' + enlace('ot/a%20b.pdf', 'ggg.hhh.iii')), enlace('ot/a%20b.pdf', 'ggg.hhh.iii', '&otro=1'))
  // El de otro archivo, el mismo vencido o ninguno.
  assert.equal(enlaceVueltoAFirmar(vencido, enlace('ot/otro.pdf', 'ddd.eee.fff')), null)
  assert.equal(enlaceVueltoAFirmar(vencido, enlace('ot/a%20b.pdf', 'aaa.bbb-1.ccc_2')), null)
  assert.equal(enlaceVueltoAFirmar('https://metalwork.test/planos/dxf/1', 'lo que sea'), null)
})

test('el archivo que el navegador no muestra se sabe por su nombre', () => {
  for (const n of ['Avance.pdf', 'foto.JPG', 'pieza.dxf', 'sin extensión']) assert.equal(seVeEnElVisor(n), true, n)
  for (const n of ['Cuadro.xlsx', 'Informe.DOCX ', 'planos.zip', 'foto.heic']) assert.equal(seVeEnElVisor(n), false, n)
})
