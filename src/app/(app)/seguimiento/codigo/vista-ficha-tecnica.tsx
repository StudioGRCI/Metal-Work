import { FichaTecnicaDeLaUnidad } from '@/components/codigo-interno/ficha-tecnica'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { fichasTecnicasDeCodigos, puedeVerFichaTecnica, type ArchivoDeFicha } from '@/lib/datos/ficha-tecnica'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { loQueFaltaDeLaFicha } from '@/lib/dominio/ficha-tecnica'

/**
 * La ficha técnica de la unidad (las medidas generales y las vistas que Diseño
 * adjunta a la OT) para quien sigue el código sin abrir la OT: la Gerencia de
 * Producción (`diseno.ver_ficha_tecnica`, migración 20261203300000, StudioGRCI
 * el 2026-12-03: «Sí, también la Gerencia»). Va con los planos, que es donde se
 * buscan los dibujos de la unidad. Quién la ve lo decide la base
 * (`puede_ver_ficha_tecnica`): a Almacén y a la Supervisión general, que siguen
 * los códigos con el mismo permiso, la tarjeta no les sale. Solo lectura.
 */
export async function VistaFichaTecnica({ codigo }: { codigo: string }) {
  const ve = await puedeVerFichaTecnica()
  if (ve === false) return null
  // `null`: no se pudo leer. Se dice, en vez de dejar la tarjeta fuera como si no tocara.
  const archivos: ArchivoDeFicha[] | null =
    ve === null
      ? null
      : await fichasTecnicasDeCodigos([codigo])
          .then((porCodigo) => porCodigo.get(normalizarCodigo(codigo)) ?? [])
          .catch((error: unknown) => {
            console.error('Ficha técnica: no se pudo leer la del código.', error)
            return null
          })
  const falta = archivos && archivos.length > 0 ? loQueFaltaDeLaFicha(archivos.map((a) => a.parte)) : null

  return (
    <Tarjeta id="ficha-tecnica" data-ficha-de-la-unidad>
      <TarjetaCabecera
        titulo="Ficha técnica de la unidad"
        // A la vista, solo lo que cambia: si ya está completa o qué le falta.
        descripcion={archivos === null || archivos.length === 0 ? undefined : falta ? `Faltan ${falta}` : 'Medidas generales y vistas adjuntas'}
        ayuda="Las medidas generales y las vistas de la unidad, que Diseño adjunta a su OT. Aquí solo se consultan: las adjunta y las cambia Diseño."
      />
      <TarjetaCuerpo>
        {archivos === null ? (
          <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-ficha-sin-leer>
            No se pudo leer la ficha técnica. Recarga la página para verla.
          </p>
        ) : archivos.length === 0 ? (
          <SinDatos
            compacto
            titulo="Todavía no hay ficha técnica de esta unidad"
            descripcion="Cuando Diseño adjunte las medidas generales y las vistas de la unidad a su OT, aparecen aquí."
          />
        ) : (
          <FichaTecnicaDeLaUnidad archivos={archivos} />
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
