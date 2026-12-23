/**
 * Lee un DXF y lo deja listo para dibujarlo en la pantalla.
 *
 * Los DXF de los códigos internos solo se podían descargar: para saber qué
 * pieza era `012_0001_01-01-26_012_AE_3-8 IN_C02_ID.DXF` había que bajarlo y
 * abrirlo en un programa de dibujo, que en el teléfono del taller no hay. Aquí
 * se leen las entidades que usan los planos de corte y se devuelven como trazos
 * de SVG, con la medida de la pieza.
 *
 * No es un programa de dibujo: lo que no sabe dibujar (rellenos, imágenes) lo
 * cuenta en `sinDibujar`, para que la pantalla lo diga y nadie corte de la
 * vista previa. El archivo que manda es el que se descarga.
 *
 * Puro y sin dependencias: corre en el navegador y en las pruebas.
 */

/** Con qué color del sistema se pinta cada trazo: el color 7 de AutoCAD es «blanco o negro», según el fondo. */
export type TintaDxf = 'base' | 'rojo' | 'amarillo' | 'verde' | 'celeste' | 'azul' | 'magenta' | 'gris'

export type TextoDxf = { x: number; y: number; alto: number; giro: number; ancla: 'start' | 'middle' | 'end'; tinta: TintaDxf; lineas: string[] }

export type DibujoDxf = {
  /** Un trazo por color. `d` va en coordenadas de SVG: la «y» crece hacia abajo. */
  trazos: Array<{ tinta: TintaDxf; d: string }>
  textos: TextoDxf[]
  /** Lo que ocupa todo lo dibujado. */
  caja: { x: number; y: number; ancho: number; alto: number }
  /** Lo que mide la pieza: sin textos, cotas ni líneas de guía. */
  medida: { ancho: number; alto: number; unidad: string | null }
  /** Lo que el archivo trae y aquí no se dibuja, con cuántos hay. */
  sinDibujar: Array<{ tipo: string; cuantos: number }>
}

type Par = readonly [codigo: number, valor: string]
/** `peso`: lo que cuesta leerla, por cuántos datos trae y lo largos que son. */
type Entidad = { tipo: string; pares: Par[]; peso: number }
type Punto = readonly [x: number, y: number]
/** x' = a·x + c·y + e · y' = b·x + d·y + f */
type Matriz = readonly [a: number, b: number, c: number, d: number, e: number, f: number]
type Trazo = { tinta: TintaDxf; puntos: Punto[]; deLaPieza: boolean }

const IDENTIDAD: Matriz = [1, 0, 0, 1, 0, 0]
const VUELTA = Math.PI * 2
/** Tramos de un círculo entero: a 800 % de aumento todavía se ve redondo. */
const TRAMOS = 96
/**
 * Puntos, entidades visitadas y copias de bloques que se dibujan como mucho.
 * Más que esto no es un plano de corte y cuelga el teléfono: la lista dibuja
 * sola cada archivo, y uno dañado de 200 bytes la dejaba sin responder.
 */
const TRABAJO_A_LO_MAS = 1_500_000
/** Cada texto es un elemento de la página; los demás se cuentan entre lo que no se dibuja. */
const TEXTOS_A_LO_MAS = 3000
/** El grado más alto que guarda AutoCAD; con uno disparatado, la cuenta de la curva no termina. */
const GRADO_A_LO_MAS = 25
const BLOQUES_DENTRO_DE_BLOQUES = 8

const UNIDADES: Record<number, string> = { 1: 'pulg', 2: 'pies', 4: 'mm', 5: 'cm', 6: 'm' }

/** No es un DXF de texto, o no trae nada que dibujar. */
export class DxfIlegible extends Error {}

/** El texto del archivo: UTF-8 desde AutoCAD 2007, Windows antes. */
export function textoDelDxf(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Si por dentro es un DXF de texto: empieza por un comentario (999) o por su primera sección. */
export function pareceDxf(inicio: string): boolean {
  return /^\uFEFF?\s*(999\r?\n[^\n]*\n\s*)*0\r?\n\s*SECTION\b/.test(inicio)
}

function pares(texto: string): Par[] {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  const salida: Par[] = []
  for (let i = 0; i + 1 < lineas.length; i += 2) {
    const codigo = Number(lineas[i].trim())
    if (!Number.isInteger(codigo) || lineas[i].trim() === '') throw new DxfIlegible('El archivo no tiene la forma de un DXF.')
    salida.push([codigo, lineas[i + 1]])
  }
  return salida
}

const texto = (e: Entidad, codigo: number) => e.pares.find((p) => p[0] === codigo)?.[1]
const numero = (e: Entidad, codigo: number, porOmision = 0) => {
  const v = Number(texto(e, codigo))
  return texto(e, codigo) !== undefined && Number.isFinite(v) ? v : porOmision
}
/** Los puntos de una entidad que repite su par (10/20, 11/21), en orden. */
function puntosDe(e: Entidad, codigoX: number): Punto[] {
  const puntos: Array<[number, number]> = []
  for (const [codigo, valor] of e.pares) {
    if (codigo === codigoX) puntos.push([Number(valor), 0])
    else if (codigo === codigoX + 10 && puntos.length > 0) puntos[puntos.length - 1][1] = Number(valor)
  }
  return puntos
}

const aplicar = (m: Matriz, [x, y]: Punto): Punto => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const componer = (f: Matriz, d: Matriz): Matriz => [
  f[0] * d[0] + f[2] * d[1],
  f[1] * d[0] + f[3] * d[1],
  f[0] * d[2] + f[2] * d[3],
  f[1] * d[2] + f[3] * d[3],
  f[0] * d[4] + f[2] * d[5] + f[4],
  f[1] * d[4] + f[3] * d[5] + f[5],
]

/**
 * Lo que barre un arco contra el reloj: más que nada y nunca más de una vuelta,
 * diga lo que diga el archivo.
 */
function barridoDe(desde: number, hasta: number): number {
  const crudo = hasta - desde
  // Una vuelta entera, escrita con seis decimales, puede pasarse por un pelo.
  if (crudo === 0 || Math.abs(Math.abs(crudo) - VUELTA) < 1e-4) return VUELTA
  const barrido = crudo % VUELTA
  return barrido > 0 ? barrido : barrido + VUELTA
}

/** Los puntos de un arco de `desde` a `hasta` (radianes, contra el reloj). */
function arco(cx: number, cy: number, r: number, desde: number, hasta: number): Punto[] {
  const barrido = hasta - desde
  const n = Math.max(2, Math.ceil((Math.abs(barrido) / VUELTA) * TRAMOS))
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = desde + (barrido * i) / n
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const
  })
}

/** Cuántos puntos da una comba, para no empezar una polilínea que no se va a dibujar. */
const puntosDeLaComba = (comba: number) => (comba ? Math.max(2, Math.ceil((Math.abs(4 * Math.atan(comba)) / VUELTA) * TRAMOS)) : 1)

/** De un vértice al siguiente con su comba (`bulge`: la tangente de un cuarto del ángulo). */
function tramoConComba(a: Punto, b: Punto, comba: number): Punto[] {
  const cuerda = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (!comba || cuerda === 0) return [b]
  const angulo = 4 * Math.atan(comba)
  const r = cuerda / 2 / Math.sin(angulo / 2)
  const haciaElCentro = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2 - angulo / 2
  const cx = a[0] + r * Math.cos(haciaElCentro)
  const cy = a[1] + r * Math.sin(haciaElCentro)
  const desde = Math.atan2(a[1] - cy, a[0] - cx)
  return arco(cx, cy, Math.abs(r), desde, desde + angulo).slice(1)
}

function conCombas(vertices: Array<{ punto: Punto; comba: number }>, cerrada: boolean): Punto[] {
  if (vertices.length === 0) return []
  const puntos: Punto[] = [vertices[0].punto]
  for (let i = 0; i < vertices.length - (cerrada ? 0 : 1); i++) {
    puntos.push(...tramoConComba(vertices[i].punto, vertices[(i + 1) % vertices.length].punto, vertices[i].comba))
  }
  return puntos
}

/**
 * Una curva que solo trae los puntos por donde pasa (Catmull-Rom). El programa
 * de dibujo la redondea casi igual: sirve para reconocerla, no para medirla.
 */
function porSusPuntos(p: Punto[], cerrada: boolean): Punto[] {
  const uno = (i: number) => (cerrada ? p[(i + p.length) % p.length] : p[Math.min(p.length - 1, Math.max(0, i))])
  const salida: Punto[] = [p[0]]
  for (let i = 0; i < p.length - (cerrada ? 0 : 1); i++) {
    const [a, b, c, d] = [uno(i - 1), uno(i), uno(i + 1), uno(i + 2)]
    for (let s = 1; s <= 16; s++) {
      const t = s / 16
      const mezcla = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)
      salida.push([mezcla(0), mezcla(1)])
    }
  }
  return salida
}

/** Una curva por sus puntos de control (De Boor, con pesos). */
function curva(e: Entidad, gastar: (n: number) => void): Punto[] {
  const control = puntosDe(e, 10)
  const paso = puntosDe(e, 11)
  const grado = numero(e, 71, 3)
  const nudos = e.pares.filter((p) => p[0] === 40).map((p) => Number(p[1]))
  const seCalcula = Number.isInteger(grado) && grado > 0 && grado <= GRADO_A_LO_MAS && control.length > grado && nudos.length >= control.length + grado + 1
  if (!seCalcula) gastar(paso.length * 16)
  if (!seCalcula) return paso.length > 2 ? porSusPuntos(paso, (numero(e, 70) & 1) === 1) : paso.length > 1 ? paso : control
  const pesos = e.pares.filter((p) => p[0] === 41).map((p) => Number(p[1]))
  const desde = nudos[grado]
  const hasta = nudos[control.length]
  const n = Math.min(800, Math.max(96, control.length * 16))
  // Los puntos se cobran al sumarlos; aquí, lo que cuesta además cada uno con el grado alto.
  gastar((n * grado * grado) / 16)
  let k = grado
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = desde + ((hasta - desde) * i) / n
    while (k < control.length - 1 && t >= nudos[k + 1]) k++
    const d = Array.from({ length: grado + 1 }, (_, j) => {
      const w = pesos[j + k - grado] ?? 1
      return [control[j + k - grado][0] * w, control[j + k - grado][1] * w, w]
    })
    for (let r = 1; r <= grado; r++) {
      for (let j = grado; j >= r; j--) {
        const izq = nudos[j + k - grado]
        const der = nudos[j + 1 + k - r]
        const a = der === izq ? 0 : (t - izq) / (der - izq)
        for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c]
      }
    }
    return [d[grado][0] / d[grado][2], d[grado][1] / d[grado][2]] as const
  })
}

const TINTAS: Record<number, TintaDxf> = { 1: 'rojo', 2: 'amarillo', 3: 'verde', 4: 'celeste', 5: 'azul', 6: 'magenta', 7: 'base', 8: 'gris', 9: 'gris' }

/** Lo que se lee de un texto de AutoCAD, sin sus códigos de formato. */
export function limpiarTexto(crudo: string): string {
  return crudo
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%c/gi, 'Ø')
    .replace(/%%d/gi, '°')
    .replace(/%%p/gi, '±')
    .replace(/%%[uo]/gi, '')
    .replace(/\\S([^;^/#\\]*)[\^/#]([^;\\]*);/g, '$1/$2')
    .replace(/\\[ACFHQTWacfhqtwp][^;\\{}]*;/g, '')
    .replace(/\\[LlOoKkNX]/g, '')
    .replace(/\\~/g, ' ')
    .replace(/[{}]/g, '')
}

type Archivo = {
  entidades: Entidad[]
  bloques: Map<string, { base: Punto; entidades: Entidad[] }>
  capas: Map<string, { color: number; apagada: boolean }>
  unidad: string | null
}

function ordenar(todos: Par[]): Archivo {
  const archivo: Archivo = { entidades: [], bloques: new Map(), capas: new Map(), unidad: null }
  let seccion = ''
  let bloque: { base: Punto; entidades: Entidad[] } | null = null
  let actual: Entidad | null = null
  const cerrar = () => {
    if (!actual) return
    if (seccion === 'ENTITIES') archivo.entidades.push(actual)
    else if (seccion === 'BLOCKS') {
      if (actual.tipo === 'BLOCK') {
        bloque = { base: [numero(actual, 10), numero(actual, 20)], entidades: [] }
        archivo.bloques.set((texto(actual, 2) ?? '').toUpperCase(), bloque)
      } else if (actual.tipo === 'ENDBLK') bloque = null
      else bloque?.entidades.push(actual)
    } else if (seccion === 'TABLES' && actual.tipo === 'LAYER') {
      const color = numero(actual, 62, 7)
      archivo.capas.set((texto(actual, 2) ?? '').toUpperCase(), { color: Math.abs(color), apagada: color < 0 || (numero(actual, 70) & 1) === 1 })
    }
    actual = null
  }
  for (let i = 0; i < todos.length; i++) {
    const [codigo, valor] = todos[i]
    if (codigo === 0) {
      const tipo = valor.trim().toUpperCase()
      cerrar()
      if (tipo === 'SECTION') seccion = (todos[i + 1]?.[1] ?? '').trim().toUpperCase()
      else if (tipo === 'ENDSEC') seccion = ''
      else if (tipo === 'EOF') break
      else actual = { tipo, pares: [], peso: 5 }
    } else if (seccion === 'HEADER' && codigo === 9 && valor.trim() === '$INSUNITS') archivo.unidad = UNIDADES[Number(todos[i + 1]?.[1])] ?? null
    else if (actual) {
      actual.pares.push([codigo, valor])
      actual.peso += 1 + valor.length / 4
    }
  }
  cerrar()
  return archivo
}

/** Lo que no se dibuja y tampoco hace falta decir: no se ve en el programa de dibujo. */
const CALLADAS = new Set(['VIEWPORT', 'ATTDEF', 'SEQEND', 'VERTEX', 'ACAD_PROXY_ENTITY', 'XLINE', 'RAY'])
const DE_COTA = new Set(['DIMENSION', 'LEADER', 'ARC_DIMENSION'])

export function leerDxf(contenido: string): DibujoDxf {
  if (!pareceDxf(contenido.slice(0, 4000))) throw new DxfIlegible('El archivo no tiene la forma de un DXF.')
  const archivo = ordenar(pares(contenido))
  const trazos: Trazo[] = []
  const textos: TextoDxf[] = []
  const sinDibujar = new Map<string, number>()
  let trabajo = 0
  const gastar = (n: number) => {
    trabajo += n
    if (trabajo > TRABAJO_A_LO_MAS) throw new DxfIlegible('El dibujo es demasiado grande para verlo aquí.')
  }

  function tintaDe(e: Entidad, delBloque: TintaDxf): TintaDxf {
    const propio = numero(e, 62, 256)
    if (propio === 0) return delBloque
    const color = propio === 256 ? (archivo.capas.get((texto(e, 8) ?? '0').trim().toUpperCase())?.color ?? 7) : propio
    return TINTAS[color] ?? 'gris'
  }

  function dibujar(entidades: Entidad[], fuera: Matriz, delBloque: TintaDxf, nivel: number, deLaPieza: boolean) {
    const sumar = (e: Entidad, puntos: readonly Punto[], m: Matriz) => {
      gastar(puntos.length)
      const buenos = puntos.map((p) => aplicar(m, p)).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
      if (buenos.length === 0) return
      trazos.push({ tinta: tintaDe(e, delBloque), puntos: buenos, deLaPieza })
    }

    const sumarVertices = (e: Entidad, vertices: Array<{ punto: Punto; comba: number }>, m: Matriz) => {
      gastar(vertices.reduce((n, v) => n + puntosDeLaComba(v.comba), 0))
      sumar(e, conCombas(vertices, (numero(e, 70) & 1) === 1), m)
    }

    // Las sueltas se leen una vez; las de un bloque, una por copia: ahí cuenta lo que pesan.
    const leer = (e: Entidad) => gastar(nivel === 0 ? 5 : e.peso)
    for (let i = 0; i < entidades.length; i++) {
      const e = entidades[i]
      leer(e)
      const capa = archivo.capas.get((texto(e, 8) ?? '0').trim().toUpperCase())
      // Apagada, invisible o de la hoja de impresión: tampoco sale en el programa de dibujo.
      if (capa?.apagada || numero(e, 60) === 1 || numero(e, 67) === 1) continue
      // Dibujada «por detrás» (normal hacia −Z): AutoCAD la muestra en espejo.
      const m = numero(e, 230, 1) < 0 ? componer(fuera, [-1, 0, 0, 1, 0, 0]) : fuera
      const x = numero(e, 10)
      const y = numero(e, 20)

      if (e.tipo === 'LINE') sumar(e, [[x, y], [numero(e, 11), numero(e, 21)]], fuera)
      else if (e.tipo === 'POINT') sumar(e, [[x, y]], fuera)
      else if (e.tipo === 'CIRCLE') sumar(e, arco(x, y, numero(e, 40), 0, VUELTA), m)
      else if (e.tipo === 'ARC') {
        const desde = (numero(e, 50) * Math.PI) / 180
        sumar(e, arco(x, y, numero(e, 40), desde, desde + barridoDe(desde, (numero(e, 51, 360) * Math.PI) / 180)), m)
      } else if (e.tipo === 'ELLIPSE') {
        const [mx, my] = [numero(e, 11), numero(e, 21)]
        const razon = numero(e, 40, 1) * (numero(e, 230, 1) < 0 ? -1 : 1)
        const desde = numero(e, 41)
        sumar(e, arco(0, 0, 1, desde, desde + barridoDe(desde, numero(e, 42, VUELTA))).map(([c, s]) => [x + mx * c - my * razon * s, y + my * c + mx * razon * s] as const), fuera)
      } else if (e.tipo === 'LWPOLYLINE') {
        const vertices: Array<{ punto: [number, number]; comba: number }> = []
        for (const [codigo, valor] of e.pares) {
          if (codigo === 10) vertices.push({ punto: [Number(valor), 0], comba: 0 })
          else if (codigo === 20 && vertices.length > 0) vertices[vertices.length - 1].punto[1] = Number(valor)
          else if (codigo === 42 && vertices.length > 0) vertices[vertices.length - 1].comba = Number(valor)
        }
        sumarVertices(e, vertices, m)
      } else if (e.tipo === 'POLYLINE') {
        const vertices: Array<{ punto: Punto; comba: number }> = []
        const malla = (numero(e, 70) & (16 | 64)) !== 0
        while (entidades[i + 1]?.tipo === 'VERTEX') {
          const v = entidades[++i]
          leer(v)
          // Los puntos de control de una curva ajustada (16) no son del trazo.
          if ((numero(v, 70) & 16) === 0) vertices.push({ punto: [numero(v, 10), numero(v, 20)], comba: numero(v, 42) })
        }
        if (malla) sinDibujar.set('MALLA', (sinDibujar.get('MALLA') ?? 0) + 1)
        else sumarVertices(e, vertices, m)
      } else if (e.tipo === 'SPLINE') sumar(e, curva(e, gastar), fuera)
      else if (e.tipo === 'LEADER') sumar(e, puntosDe(e, 10), fuera)
      else if (e.tipo === 'SOLID' || e.tipo === 'TRACE' || e.tipo === '3DFACE') {
        const c = [10, 11, 12, 13].filter((k) => texto(e, k) !== undefined).map((k) => [numero(e, k), numero(e, k + 10)] as const)
        // SOLID da sus esquinas cruzadas: 1, 2, 4, 3.
        const enOrden = e.tipo !== '3DFACE' && c.length === 4 ? [c[0], c[1], c[3], c[2]] : c
        if (enOrden.length > 2) sumar(e, [...enOrden, enOrden[0]], e.tipo === '3DFACE' ? fuera : m)
      } else if (e.tipo === 'TEXT' || e.tipo === 'ATTRIB' || e.tipo === 'MTEXT') {
        const varias = e.tipo === 'MTEXT'
        const crudo = varias ? e.pares.filter((p) => p[0] === 3 || p[0] === 1).map((p) => p[1]).join('') : (texto(e, 1) ?? '')
        const lineas = (varias ? crudo.split(/\\P/) : [crudo]).map((l) => limpiarTexto(l).trimEnd())
        if (lineas.every((l) => !l.trim())) continue
        if (textos.length >= TEXTOS_A_LO_MAS) {
          sinDibujar.set('TEXTO', (sinDibujar.get('TEXTO') ?? 0) + 1)
          continue
        }
        const alineado = !varias && (numero(e, 72) !== 0 || numero(e, 73) !== 0) && texto(e, 11) !== undefined
        const [px, py] = aplicar(m, alineado ? [numero(e, 11), numero(e, 21)] : [x, y])
        const giroPropio = varias && texto(e, 11) !== undefined ? Math.atan2(numero(e, 21), numero(e, 11)) : (numero(e, 50) * Math.PI) / 180
        const [dx, dy] = [m[0] * Math.cos(giroPropio) + m[2] * Math.sin(giroPropio), m[1] * Math.cos(giroPropio) + m[3] * Math.sin(giroPropio)]
        const alto = numero(e, 40, 1) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
        const lado = varias ? (numero(e, 71, 1) - 1) % 3 : [0, 1, 2, 0, 1, 0][numero(e, 72)] ?? 0
        // Dónde cae la línea base respecto del punto: MTEXT cuelga de él, salvo que lo ancle al medio o abajo.
        const fila = varias ? Math.floor((numero(e, 71, 1) - 1) / 3) : 2
        const altoDelBloque = alto * (1 + (lineas.length - 1) * 1.6)
        const enLinea = numero(e, 73) === 3 ? alto : numero(e, 73) === 2 || numero(e, 72) === 4 ? alto / 2 : 0
        const baja = !varias ? (alineado ? enLinea : 0) : fila === 0 ? alto : fila === 1 ? alto - altoDelBloque / 2 : alto - altoDelBloque
        const giro = Math.atan2(dy, dx)
        if (!(alto > 0) || !Number.isFinite(px + py)) continue
        textos.push({
          x: px + baja * Math.sin(giro),
          y: -(py - baja * Math.cos(giro)),
          alto,
          giro: (-giro * 180) / Math.PI,
          ancla: (['start', 'middle', 'end'] as const)[lado],
          tinta: tintaDe(e, delBloque),
          lineas,
        })
      } else if (e.tipo === 'INSERT' || DE_COTA.has(e.tipo)) {
        const bloque = archivo.bloques.get((texto(e, 2) ?? '').toUpperCase())
        if (!bloque || nivel >= BLOQUES_DENTRO_DE_BLOQUES) continue
        const tinta = tintaDe(e, delBloque)
        if (e.tipo !== 'INSERT') {
          dibujar(bloque.entidades, fuera, tinta, nivel + 1, false)
          continue
        }
        const giro = (numero(e, 50) * Math.PI) / 180
        const [sx, sy] = [numero(e, 41, 1), numero(e, 42, 1)]
        const [cos, sen] = [Math.cos(giro), Math.sin(giro)]
        for (let col = 0; col < Math.min(500, Math.max(1, numero(e, 70, 1))); col++) {
          for (let fil = 0; fil < Math.min(500, Math.max(1, numero(e, 71, 1))); fil++) {
            gastar(2)
            const [cx, cy] = [col * numero(e, 44), fil * numero(e, 45)]
            const poner: Matriz = [cos * sx, sen * sx, -sen * sy, cos * sy, x + cos * cx - sen * cy, y + sen * cx + cos * cy]
            dibujar(bloque.entidades, componer(componer(m, poner), [1, 0, 0, 1, -bloque.base[0], -bloque.base[1]]), tinta, nivel + 1, deLaPieza)
          }
        }
      } else if (!CALLADAS.has(e.tipo)) sinDibujar.set(e.tipo, (sinDibujar.get(e.tipo) ?? 0) + 1)
    }
  }

  dibujar(archivo.entidades, IDENTIDAD, 'base', 0, true)
  if (trazos.length === 0 && textos.length === 0) throw new DxfIlegible('El DXF no trae nada que se pueda dibujar aquí.')

  const todo = limites(trazos.map((t) => t.puntos))
  // Los textos ensanchan la vista, no la medida: un rótulo fuera del contorno no se corta.
  const conTextos = limites([
    ...(todo ? [[[todo.x, todo.y] as const, [todo.x + todo.ancho, todo.y + todo.alto] as const]] : []),
    ...textos.map((t) => {
      const largo = Math.max(...t.lineas.map((l) => l.length)) * t.alto * 0.7
      const desde = t.ancla === 'middle' ? -largo / 2 : t.ancla === 'end' ? -largo : 0
      const g = (-t.giro * Math.PI) / 180
      return ([[desde, t.alto], [desde + largo, t.alto], [desde, -(t.lineas.length - 1) * t.alto * 1.6], [desde + largo, -(t.lineas.length - 1) * t.alto * 1.6]] as const).map(
        ([a, b]) => [t.x + a * Math.cos(g) - b * Math.sin(g), -t.y + a * Math.sin(g) + b * Math.cos(g)] as const,
      )
    }),
  ])!
  const pieza = limites(trazos.filter((t) => t.deLaPieza).map((t) => t.puntos)) ?? todo
  const decimales = Math.max(0, 5 - Math.ceil(Math.log10(Math.max(conTextos.ancho, conTextos.alto, 1e-6))))
  const n = (v: number) => String(Number(v.toFixed(Math.min(decimales, 12))))

  const porTinta = new Map<TintaDxf, string[]>()
  for (const t of trazos) {
    const d = t.puntos.length === 1 ? `M${n(t.puntos[0][0])} ${n(-t.puntos[0][1])}h0` : `M${t.puntos.map((p) => `${n(p[0])} ${n(-p[1])}`).join('L')}`
    const suyos = porTinta.get(t.tinta)
    if (suyos) suyos.push(d)
    else porTinta.set(t.tinta, [d])
  }

  return {
    trazos: [...porTinta].map(([tinta, ds]) => ({ tinta, d: ds.join('') })),
    textos,
    caja: { x: conTextos.x, y: -(conTextos.y + conTextos.alto), ancho: conTextos.ancho, alto: conTextos.alto },
    medida: { ancho: pieza?.ancho ?? 0, alto: pieza?.alto ?? 0, unidad: archivo.unidad },
    sinDibujar: [...sinDibujar].map(([tipo, cuantos]) => ({ tipo, cuantos })).sort((a, b) => b.cuantos - a.cuantos),
  }
}

/** Sin `Math.min(...puntos)`: con cien mil puntos, el navegador se queda sin pila. */
function limites(grupos: ReadonlyArray<readonly Punto[]>): { x: number; y: number; ancho: number; alto: number } | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const grupo of grupos) {
    for (const [x, y] of grupo) {
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x0 === Infinity ? null : { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 }
}
