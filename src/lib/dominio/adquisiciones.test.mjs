import test from 'node:test'
import assert from 'node:assert/strict'
import { documentosAlDia, documentosQueFaltan, enLaVista, enSituacion, nombreDeOc, partesDeNombreDeOc, textoDelDocumento, vistaDeCompras } from './adquisiciones.ts'

// Lo que arma `nombre_de_oc` en la base se separa otra vez para el título y la
// línea de abajo, sin perder nada.
test('el nombre de la OC se separa en número y referencia, y vuelve a armarse igual', () => {
  for (const oc of [
    { numero: 'OC-0001-MW', referencia: 'COT-77' },
    { numero: null, referencia: 'OC-0621' },
    { numero: null, referencia: 'PROFORMA (2) 15/10' },
    { numero: null, referencia: null },
  ]) {
    const nombre = nombreDeOc(oc)
    const partes = partesDeNombreDeOc(nombre)
    assert.equal(partes.numero, oc.numero)
    assert.equal(partes.referencia, oc.numero ? null : oc.referencia)
    assert.equal(nombreDeOc(partes), nombre)
  }
})

test('un número de la serie no se toma por una OC sin número', () => {
  assert.deepEqual(partesDeNombreDeOc('OC-0621-MW'), { numero: 'OC-0621-MW', referencia: null })
})

// Plan 10, entrega 10.2: lo que falta de cada compra se dice igual en la pantalla y en el Excel.
test('cada documento se nombra según falte, esté a medias o esté', () => {
  assert.equal(textoDelDocumento({ documento: 'FACTURA', situacion: 'FALTA', numeros: null }), 'Falta la factura')
  assert.equal(textoDelDocumento({ documento: 'FACTURA', situacion: 'EN_PARTE', numeros: 'F001-1' }), 'Facturada en parte · F001-1')
  assert.equal(textoDelDocumento({ documento: 'GUIA', situacion: 'ESTA', numeros: 'T001-12' }), 'Guía de remisión T001-12')
  assert.equal(textoDelDocumento({ documento: 'DETRACCION', situacion: 'ESTA', numeros: null }), 'Detracción depositada')
  assert.equal(textoDelDocumento({ documento: 'DETRACCION', situacion: 'EN_PARTE', numeros: 'OP-1' }), 'Detracción depositada en parte · (operación OP-1)')
  assert.equal(textoDelDocumento({ documento: 'NOTA_CREDITO', situacion: 'EN_PARTE', numeros: 'FC01-1' }), 'Falta la nota de crédito de otra devolución (ya está la FC01-1)')
  assert.equal(textoDelDocumento({ documento: 'NOTA_CREDITO', situacion: 'FALTA', numeros: null }), 'Falta la nota de crédito de lo devuelto')
  // El papel está y falta registrarlo: no se dice «falta la factura» al lado de la factura.
  assert.equal(textoDelDocumento({ documento: 'FACTURA', situacion: 'POR_REGISTRAR', numeros: 'E102-1' }), 'Factura E102-1 por registrar')
  assert.equal(textoDelDocumento({ documento: 'COMPROBANTE', situacion: 'POR_REGISTRAR', numeros: 'E555-1' }), 'Falta el PDF del comprobante E555-1 (anotado al pagar)')
  assert.equal(textoDelDocumento({ documento: 'BOLETA', situacion: 'POR_REGISTRAR', numeros: 'FH2-1' }), 'Comprobante FH2-1 por registrar')
})

test('lo que falta va del que más espera al que menos, y lo que está no cuenta', () => {
  const docs = [
    { documento: 'GUIA', situacion: 'FALTA', desde: null, dias: 2, numeros: null },
    { documento: 'FACTURA', situacion: 'ESTA', desde: null, dias: null, numeros: 'F001-1' },
    { documento: 'NOTA_CREDITO', situacion: 'FALTA', desde: null, dias: 9, numeros: null },
    { documento: 'DETRACCION', situacion: 'EN_PARTE', desde: null, dias: 2, numeros: 'OP-1' },
    { documento: 'COMPROBANTE', situacion: 'POR_REGISTRAR', desde: null, dias: 1, numeros: 'E555-1' },
  ]
  assert.deepEqual(documentosQueFaltan(docs).map((d) => d.documento), ['NOTA_CREDITO', 'GUIA', 'DETRACCION', 'COMPROBANTE'])
})

test('«Incompletas» es la que tiene algún documento que falta o está a medias', () => {
  const fila = { tipo: 'OC', aprobacion: 'APROBADA', con_factura: true, facturada_entera: true, pago: 'PAGADA', recojo: null, en_lista: false, peso_kg: null, guia: null }
  assert.equal(enSituacion({ ...fila, incompletos: 1 }, 'incompletas'), true)
  assert.equal(enSituacion({ ...fila, incompletos: 0 }, 'incompletas'), false)
  assert.equal(enSituacion(fila, 'incompletas'), false)
})

test('cada puesto abre en lo suyo, y «Todas» o una situación pedida le ganan', () => {
  assert.equal(vistaDeCompras({ pedida: null, busca: false, propia: 'por-facturar' }), 'por-facturar')
  assert.equal(vistaDeCompras({ pedida: null, busca: false, propia: null }), 'todas')
  assert.equal(vistaDeCompras({ pedida: 'todas', busca: false, propia: 'por-pagar' }), 'todas')
  assert.equal(vistaDeCompras({ pedida: 'pagadas', busca: false, propia: 'por-pagar' }), 'pagadas')
  // Una situación que ese puesto no tiene (la guía, para Tesorería) o que no existe no filtra a medias.
  assert.equal(vistaDeCompras({ pedida: 'guia', busca: false, propia: 'por-pagar' }, [{ valor: 'por-pagar' }]), 'por-pagar')
  assert.equal(vistaDeCompras({ pedida: 'cualquiera', busca: false, propia: null }), 'todas')
})

test('al buscar se busca en todas, salvo que se haya elegido una situación', () => {
  assert.equal(vistaDeCompras({ pedida: null, busca: true, propia: 'por-facturar' }), 'sin-excepcion')
  assert.equal(vistaDeCompras({ pedida: 'todas', busca: true, propia: 'por-facturar' }), 'sin-excepcion')
  assert.equal(vistaDeCompras({ pedida: 'por-pagar', busca: true, propia: 'por-facturar' }), 'por-pagar')
})

test('las rechazadas y anuladas salen en su filtro y al buscar, no en la lista general', () => {
  const rechazada = { tipo: 'OC', aprobacion: 'RECHAZADA', con_factura: true, facturada_entera: null, pago: 'NO_SE_PAGA', recojo: null, en_lista: false, peso_kg: null, guia: null }
  assert.equal(enLaVista(rechazada, 'todas'), false)
  assert.equal(enLaVista(rechazada, 'no-se-pagan'), true)
  assert.equal(enLaVista(rechazada, 'sin-excepcion'), true)
  assert.equal(enLaVista({ ...rechazada, aprobacion: 'APROBADA', pago: 'PAGADA' }, 'todas'), true)
})

test('los documentos se pliegan solo cuando no falta ninguno', () => {
  const pagada = { tipo: 'OC', aprobacion: 'APROBADA', con_factura: true, facturada_entera: true, pago: 'PAGADA', recojo: 'DEJADO', en_lista: true, peso_kg: 20, guia: { id: 'g' }, papeles: [], comprobantes: 1 }
  assert.equal(documentosAlDia(pagada, true), true)
  assert.equal(documentosAlDia(pagada, false), false)
  assert.equal(documentosAlDia({ ...pagada, papeles: [{ documento: 'FACTURA', situacion: 'FALTA', desde: null, dias: 3, numeros: null }] }, true), false)
  assert.equal(documentosAlDia({ ...pagada, facturada_entera: false }, true), false)
  assert.equal(documentosAlDia({ ...pagada, recojo: 'EN_RECOJO', guia: null }, true), false)
  assert.equal(documentosAlDia({ ...pagada, pago: 'ANEXO_POR_REVISAR' }, true), false)
  // La OC con boleta: con su comprobante, o de antes, que no lo pide.
  const conBoleta = { ...pagada, con_factura: false, facturada_entera: null, comprobantes: 0 }
  assert.equal(documentosAlDia(conBoleta, true), false)
  assert.equal(documentosAlDia({ ...conBoleta, comprobantes: 1 }, true), true)
  assert.equal(documentosAlDia({ ...conBoleta, pago: 'SIN_FACTURA' }, true), true)
  // La rechazada no espera ningún documento.
  assert.equal(documentosAlDia({ ...pagada, aprobacion: 'RECHAZADA', facturada_entera: null, pago: 'NO_SE_PAGA', guia: null, recojo: null }, true), true)
})
