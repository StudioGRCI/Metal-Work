import type { DibujoDxf, TintaDxf } from '@/lib/dominio/dxf'
import { cn } from '@/lib/utils'

/**
 * El color de cada trazo del dibujo, con los del sistema y al menos 3 a 1 sobre
 * el fondo en claro y en oscuro: los de las gráficas, tal cual, dejaban el
 * amarillo en 2,2. Las notas van siempre en la tinta del texto.
 */
const COLOR: Record<TintaDxf, string> = {
  base: 'var(--texto)',
  rojo: 'var(--peligro)',
  amarillo: 'var(--aviso)',
  verde: 'var(--serie-6)',
  celeste: 'color-mix(in srgb, var(--serie-1), var(--serie-3))',
  azul: 'var(--serie-1)',
  magenta: 'color-mix(in srgb, var(--serie-5) 75%, var(--texto))',
  gris: 'var(--texto-tenue)',
}

/** El dibujo con un poco de aire alrededor; una línea sola no tiene alto y sin esto no se vería. */
export function cajaDelDibujo({ caja }: DibujoDxf) {
  const lado = Math.max(caja.ancho, caja.alto) || 1
  const aire = lado * 0.04
  const ancho = Math.max(caja.ancho, lado * 0.02) + aire * 2
  const alto = Math.max(caja.alto, lado * 0.02) + aire * 2
  return { x: caja.x + caja.ancho / 2 - ancho / 2, y: caja.y + caja.alto / 2 - alto / 2, ancho, alto }
}

/** El DXF dibujado: líneas del mismo grueso a cualquier aumento, como en el programa de dibujo. */
export function DibujoDelDxf({ dibujo, titulo, grueso = 1.5, conTextos = true, className, style }: { dibujo: DibujoDxf; titulo: string; grueso?: number; conTextos?: boolean; className?: string; style?: React.CSSProperties }) {
  const { x, y, ancho, alto } = cajaDelDibujo(dibujo)
  return (
    <svg viewBox={`${x} ${y} ${ancho} ${alto}`} role="img" aria-label={titulo} className={cn('block select-none', className)} style={style}>
      {/* El trazo del grupo es el que queda donde el navegador no sabe mezclar colores. */}
      <g fill="none" stroke={COLOR.base} strokeWidth={grueso} strokeLinecap="round" strokeLinejoin="round">
        {dibujo.trazos.map((t) => (
          <path key={t.tinta} d={t.d} stroke={COLOR[t.tinta]} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      {conTextos &&
        dibujo.textos.map((t, i) => (
          <text key={i} x={t.x} y={t.y} fontSize={t.alto * 1.35} textAnchor={t.ancla} fill={COLOR.base} transform={`rotate(${t.giro} ${t.x} ${t.y})`}>
            {t.lineas.map((l, j) => (
              <tspan key={j} x={t.x} dy={j === 0 ? 0 : t.alto * 1.6}>
                {l}
              </tspan>
            ))}
          </text>
        ))}
    </svg>
  )
}
