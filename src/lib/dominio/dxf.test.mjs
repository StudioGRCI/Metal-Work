import assert from 'node:assert/strict'
import test from 'node:test'

import { DxfIlegible, leerDxf, limpiarTexto, pareceDxf, textoDelDxf } from './dxf.ts'

/** Arma un DXF con sus pares: cada entidad es [código, valor, código, valor…]. */
const pares = (...e) => e.flatMap((x) => x).reduce((t, v) => `${t}${v}\r\n`, '')
const dxf = ({ unidades = 4, tablas = [], bloques = [], entidades }) =>
  pares(
    [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, unidades, 0, 'ENDSEC'],
    [0, 'SECTION', 2, 'TABLES', ...tablas.flat(), 0, 'ENDSEC'],
    [0, 'SECTION', 2, 'BLOCKS', ...bloques.flat(), 0, 'ENDSEC'],
    [0, 'SECTION', 2, 'ENTITIES', ...entidades.flat(), 0, 'ENDSEC'],
    [0, 'EOF'],
  )
const linea = (x1, y1, x2, y2, capa = '0') => [0, 'LINE', 8, capa, 10, x1, 20, y1, 11, x2, 21, y2]
const cerca = (a, b, m = 0.01) => assert.ok(Math.abs(a - b) <= m, `${a} no es ${b}`)

test('una plancha con su agujero mide lo que mide la plancha', () => {
  const d = leerDxf(
    dxf({ entidades: [[0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 10, 0, 20, 0, 10, 260, 20, 0, 10, 260, 20, 240, 10, 0, 20, 240], [0, 'CIRCLE', 8, '0', 10, 50, 20, 60, 40, 10]] }),
  )
  assert.equal(d.medida.unidad, 'mm')
  cerca(d.medida.ancho, 260)
  cerca(d.medida.alto, 240)
  assert.deepEqual(d.sinDibujar, [])
  assert.ok(d.trazos[0].d.startsWith('M'))
})

test('un arco y una polilínea con curva se miden por la curva, no por sus puntas', () => {
  const arco = leerDxf(dxf({ entidades: [[0, 'ARC', 8, '0', 10, 0, 20, 0, 40, 100, 50, 0, 51, 180]] }))
  cerca(arco.medida.ancho, 200, 0.2)
  cerca(arco.medida.alto, 100, 0.2)
  // bulge 1: media vuelta entre (0,0) y (100,0).
  const curva = leerDxf(dxf({ entidades: [[0, 'LWPOLYLINE', 8, '0', 90, 2, 70, 0, 10, 0, 20, 0, 42, 1, 10, 100, 20, 0]] }))
  cerca(curva.medida.ancho, 100, 0.2)
  cerca(curva.medida.alto, 50, 0.2)
})

test('un bloque insertado va en su sitio, con su escala y su giro', () => {
  const d = leerDxf(
    dxf({
      bloques: [[0, 'BLOCK', 8, '0', 2, 'PIEZA', 70, 0, 10, 0, 20, 0, ...linea(0, 0, 10, 0), ...linea(10, 0, 10, 30), 0, 'ENDBLK', 8, '0']],
      entidades: [[0, 'INSERT', 8, '0', 2, 'PIEZA', 10, 500, 20, 100, 41, 2, 42, 2, 50, 90]],
    }),
  )
  // 20 × 60 girado 90°: 60 de ancho y 20 de alto.
  cerca(d.medida.ancho, 60, 0.05)
  cerca(d.medida.alto, 20, 0.05)
})

test('una capa apagada no se dibuja', () => {
  const capa = (nombre, color) => [0, 'LAYER', 2, nombre, 70, 0, 62, color, 6, 'CONTINUOUS']
  const d = leerDxf(dxf({ tablas: [[0, 'TABLE', 2, 'LAYER', ...capa('CORTE', 1), ...capa('GUIAS', -3), 0, 'ENDTAB']], entidades: [linea(0, 0, 100, 0, 'CORTE'), linea(0, 0, 100, 900, 'GUIAS')] }))
  cerca(d.medida.alto, 0)
  assert.deepEqual(d.trazos.map((t) => t.tinta), ['rojo'])
})

test('el texto se lee y no agranda la medida', () => {
  const d = leerDxf(dxf({ entidades: [linea(0, 0, 100, 50), [0, 'TEXT', 8, '0', 10, 400, 20, 400, 40, 5, 1, 'PL 3/8" %%c20']] }))
  assert.deepEqual(d.textos[0].lineas, ['PL 3/8" Ø20'])
  cerca(d.medida.ancho, 100)
  assert.ok(d.caja.ancho > 100, 'pero la caja del dibujo sí lo incluye')
  assert.equal(limpiarTexto('{\\fArial|b1;CORTE} \\H2x;45%%d').trim(), 'CORTE 45°')
})

test('lo que no se sabe dibujar se cuenta', () => {
  const d = leerDxf(dxf({ entidades: [linea(0, 0, 10, 10), [0, 'HATCH', 8, '0'], [0, 'HATCH', 8, '0']] }))
  assert.deepEqual(d.sinDibujar, [{ tipo: 'HATCH', cuantos: 2 }])
})

test('sin unidad declarada, la medida no inventa una', () => {
  assert.equal(leerDxf(dxf({ unidades: 0, entidades: [linea(0, 0, 10, 10)] })).medida.unidad, null)
})

test('lo que no es un DXF de texto se dice, y no se cuelga', () => {
  assert.equal(pareceDxf('<html>'), false)
  assert.throws(() => leerDxf('<html><body>no</body></html>'), DxfIlegible)
  assert.throws(() => leerDxf(dxf({ entidades: [] })), DxfIlegible)
  assert.throws(() => leerDxf('AutoCAD Binary DXF\r\n\u001a\u0000'), DxfIlegible)
  // Un bloque que se inserta a sí mismo.
  const vuelta = dxf({ bloques: [[0, 'BLOCK', 8, '0', 2, 'A', 70, 0, 10, 0, 20, 0, ...linea(0, 0, 1, 0), 0, 'INSERT', 8, '0', 2, 'A', 10, 1, 20, 0, 0, 'ENDBLK', 8, '0']], entidades: [[0, 'INSERT', 8, '0', 2, 'A', 10, 0, 20, 0]] })
  assert.ok(leerDxf(vuelta).trazos.length > 0)
})

test('un DXF dañado o disparatado no deja la pantalla sin responder', () => {
  const insertar = (nombre) => [0, 'INSERT', 8, '0', 2, nombre, 10, 0, 20, 0, 70, 500, 71, 500, 44, 1, 45, 1]
  const bloque = (nombre, dentro) => [0, 'BLOCK', 8, '0', 2, nombre, 70, 0, 10, 0, 20, 0, ...dentro, 0, 'ENDBLK', 8, '0']
  const deNada = [bloque('B', insertar('A'))]
  const muchos = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat()
  const disparatados = {
    'un arco que empieza en 1e20 grados': dxf({ entidades: [[0, 'ARC', 8, '0', 10, 0, 20, 0, 40, 5, 50, '1e20', 51, 90]] }),
    'una elipse de diez millones de vueltas': dxf({ entidades: [[0, 'ELLIPSE', 8, '0', 10, 0, 20, 0, 11, 5, 21, 0, 40, 0.5, 41, 0, 42, '1e8']] }),
    'sesenta mil millones de copias de un texto': dxf({ bloques: [bloque('A', [0, 'TEXT', 8, '0', 10, 0, 20, 0, 40, 1, 1, 'x']), ...deNada], entidades: [insertar('B')] }),
    'y de un bloque vacío': dxf({ bloques: [bloque('A', []), ...deNada], entidades: [insertar('B')] }),
    'una curva de grado 3000': dxf({ entidades: [[0, 'SPLINE', 8, '0', 70, 0, 71, 3000, ...Array.from({ length: 9001 }, (_, i) => [40, i]).flat(), ...Array.from({ length: 6000 }, (_, i) => [10, i, 20, i % 7]).flat()]] }),
    // Leer lo que no se dibuja también cuesta: 250 000 copias de un relleno de veinte mil puntos, o de una malla.
    'un relleno repetido': dxf({ bloques: [bloque('A', [0, 'HATCH', 8, '0', 2, 'SOLID', ...muchos(20000, (i) => [10, i, 20, i])])], entidades: [linea(0, 0, 1, 1), insertar('A')] }),
    'un texto largo repetido': dxf({ bloques: [bloque('A', [0, 'MTEXT', 8, '0', 10, 0, 20, 0, 40, 1, 1, 'a\\P'.repeat(20000)])], entidades: [linea(0, 0, 1, 1), insertar('A')] }),
    'un vértice cargado repetido': dxf({ bloques: [bloque('A', [0, 'POLYLINE', 8, '0', 70, 0, 0, 'VERTEX', 8, '0', 10, 0, 20, 0, ...muchos(20000, (i) => [91, i])])], entidades: [linea(0, 0, 1, 1), insertar('A')] }),
    'una malla repetida': dxf({ bloques: [bloque('A', [0, 'POLYLINE', 8, '0', 70, 64, ...muchos(5000, (i) => [0, 'VERTEX', 8, '0', 10, i, 20, i, 70, 64])])], entidades: [linea(0, 0, 1, 1), insertar('A')] }),
    'un texto con fracciones sin cerrar': dxf({ entidades: [linea(0, 0, 1, 1), [0, 'MTEXT', 8, '0', 10, 0, 20, 0, 40, 1, 1, '\\S'.repeat(200000)]] }),
  }
  for (const [caso, contenido] of Object.entries(disparatados)) {
    // El tiempo de procesador, no el del reloj: con la máquina ocupada el reloj corre sin que esto trabaje.
    const desde = process.cpuUsage()
    try {
      leerDxf(contenido)
    } catch (e) {
      assert.ok(e instanceof DxfIlegible, `${caso}: ${e.message}`)
    }
    const { user, system } = process.cpuUsage(desde)
    const ms = Math.round((user + system) / 1000)
    assert.ok(ms < 3000, `${caso}: tardó ${ms} ms`)
  }
})

test('un arco barre hasta una vuelta, aunque sus ángulos vengan de más o negativos', () => {
  const mide = (desde, hasta) => {
    const { ancho, alto } = leerDxf(dxf({ entidades: [[0, 'ARC', 8, '0', 10, 0, 20, 0, 40, 5, 50, desde, 51, hasta]] })).medida
    return [ancho, alto].map((v) => Math.round(v * 100) / 100)
  }
  assert.deepEqual(mide(0, 90), [5, 5])
  assert.deepEqual(mide(-90, 0), [5, 5])
  assert.deepEqual(mide(720, 810), [5, 5])
  assert.deepEqual(mide(350, 350), [10, 10])
  // La vuelta entera escrita con seis decimales se pasa por un pelo: es un círculo, no nada.
  const elipse = leerDxf(dxf({ entidades: [[0, 'ELLIPSE', 8, '0', 10, 0, 20, 0, 11, 5, 21, 0, 40, 0.5, 41, 0, 42, '6.283186']] })).medida
  assert.deepEqual([Math.round(elipse.ancho), Math.round(elipse.alto)], [10, 5])
})

test('las tildes de un DXF viejo de Windows se leen bien', () => {
  assert.equal(textoDelDxf(Uint8Array.from([0x47, 0x55, 0xcd, 0x41])), 'GUÍA')
  assert.equal(textoDelDxf(new TextEncoder().encode('GUÍA')), 'GUÍA')
})
