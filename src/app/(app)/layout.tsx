import { cookies } from 'next/headers'

import { VisorDeArchivos } from '@/components/archivos/visor-de-archivos'
import { BarraInferior } from '@/components/estructura/barra-inferior'
import { ContextoMenu } from '@/components/estructura/contexto-menu'
import { BarraLateral } from '@/components/estructura/barra-lateral'
import { BarraSuperior } from '@/components/estructura/barra-superior'
import { CuentaDeLaPestana } from '@/components/estructura/cuenta-de-la-pestana'
import { PendientesDelMenu, type CuentasDelMenu } from '@/components/estructura/pendientes-del-menu'
import { PerfilMenu } from '@/components/estructura/perfil-menu'
import { IdaQueNoSalio } from '@/components/estructura/ida-que-no-salio'
import { AbrirAvisoDelCelular, AvisoActivarAvisos } from '@/components/estructura/avisos-en-el-celular'
import { AvisoInstalar } from '@/components/estructura/instalar-app'
import { RefrescoAlVolver } from '@/components/estructura/refresco-al-volver'
import { compilacionDelServidor } from '@/lib/compilacion'
import { avisosDeLaCampana } from '@/lib/datos/notificaciones'
import { pendientesGlobales, rutasConCuenta } from '@/lib/datos/pendientes-globales'
import { cookieDelMenu } from '@/lib/navegacion'
import { exigirSesion, type PerfilSesion } from '@/lib/sesion'

import { contarAvisosYDespliegue } from './acciones-avisos'

export default async function LayoutAplicacion({ children }: LayoutProps<'/'>) {
  const perfil = await exigirSesion()
  const esAdmin = perfil.rol.codigo === 'ADMIN'

  const [galletas, rutas] = await Promise.all([cookies(), rutasConCuenta(perfil)])
  // Los grupos que esta persona plegó: el menú sale así desde el servidor, sin saltar al hidratar.
  const plegado = leerPlegado(galletas.get(cookieDelMenu(perfil.rol.codigo))?.value)

  // Lo que le toca a este puesto y sus avisos se empiezan a leer y no se
  // esperan: son hasta treinta cuentas, y la pantalla no salía hasta la última.
  // El menú dice «contando» mientras llegan (`PendientesDelMenu`).
  const cuentas = cuentasParaElMenu(perfil)
  const avisos = avisosDeLaCampana()

  return (
    <ContextoMenu><PendientesDelMenu cuentas={cuentas} rutas={rutas}><div className="flex min-h-dvh flex-col">
      <CuentaDeLaPestana usuario={perfil.id} puesto={perfil.puesto} nombre={`${perfil.nombres} ${perfil.apellidos}`} />
      <BarraSuperior avisos={avisos} />
      <AvisoInstalar />
      <AvisoActivarAvisos usuario={perfil.id} />
      <AbrirAvisoDelCelular usuario={perfil.id} />
      <RefrescoAlVolver avisos={avisos} compilacion={compilacionDelServidor()} contar={contarAvisosYDespliegue} />
      <IdaQueNoSalio />
      <VisorDeArchivos />
      <div className="flex flex-1">
        <BarraLateral plegado={plegado} permisos={perfil.permisos} esAdmin={esAdmin} rolCodigo={perfil.rol.codigo}>
          <PerfilMenu puesto={perfil.puesto} rol={perfil.rol.nombre} />
        </BarraLateral>
        {/* En el teléfono el contenido deja abajo el alto de la barra de
            pestañas, más el borde del iPhone: así la última fila de una lista
            nunca queda debajo de la barra. */}
        <main tabIndex={-1} className="min-w-0 flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none lg:px-6 lg:pb-6 print:p-0">
          {/* Tope de ancho para los monitores grandes: a 2560 px una tabla de
              seis columnas dejaba metro y medio entre el número de la OT y su
              estado, y el ojo perdía la fila. En 1440 y 1920 no cambia nada. */}
          <div className="mx-auto w-full max-w-[100rem]">{children}</div>
        </main>
      </div>
      <BarraInferior plegado={plegado} usuario={perfil.id} permisos={perfil.permisos} esAdmin={esAdmin} rolCodigo={perfil.rol.codigo}>
        <PerfilMenu puesto={perfil.puesto} rol={perfil.rol.nombre} />
      </BarraInferior>
    </div></PendientesDelMenu></ContextoMenu>
  )
}

/** Solo lo que pinta el menú: el resto de `pendientesGlobales` es del Dashboard y no viaja al navegador. */
async function cuentasParaElMenu(perfil: PerfilSesion): Promise<CuentasDelMenu | null> {
  try {
    const { porRuta, sinComprobar } = await pendientesGlobales(perfil)
    return { porRuta, sinComprobar }
  } catch (e) {
    console.error('Menú: no se pudo contar lo pendiente.', e)
    return null
  }
}

/** El valor de la cookie del menú, con o sin codificar: una cookie dañada deja el menú como lo fija el puesto. */
function leerPlegado(valor: string | undefined) {
  try {
    const texto = valor?.startsWith('%') ? decodeURIComponent(valor) : valor
    if (!texto) return '{}'
    const v: unknown = JSON.parse(texto)
    return v && typeof v === 'object' && !Array.isArray(v) ? texto : '{}'
  } catch {
    return '{}'
  }
}
