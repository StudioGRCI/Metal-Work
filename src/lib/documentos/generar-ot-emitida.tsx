import 'server-only'

import { renderToBuffer } from '@react-pdf/renderer'

import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoOtEmitida, type OtEmitida } from '@/lib/documentos/orden-de-trabajo-emitida'

/** El PDF de la OT creada en el sistema, con el logo de la empresa. */
export async function pdfDeOtEmitida(ot: OtEmitida): Promise<Buffer> {
  const logo = await leerLogoDocumento()
  return renderToBuffer(<DocumentoOtEmitida ot={ot} logo={logo} />)
}
