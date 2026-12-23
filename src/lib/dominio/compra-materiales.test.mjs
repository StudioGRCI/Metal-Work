import test from 'node:test'
import assert from 'node:assert/strict'
import {cantidadDeLaLinea,escribirEn,igvCompra,importeDeLinea,lineasGuardadas,loEscrito,montosCompra,notaDeLaLinea,precioConIgv,precioEnTexto,precioSinIgv,precioValido,seVacio,unidadDeCompra,unidadesDelRechazo} from './compra-materiales.ts'

test('cada línea se redondea al céntimo y la que no tiene precio no suma',()=>{
 assert.equal(importeDeLinea({cantidad:0.005,precio:1},true),0.01)
 assert.equal(montosCompra([{cantidad:0.005,precio:1},{cantidad:0.005,precio:1},{cantidad:10,precio:null}],false).subtotal,0.02)
 assert.equal(montosCompra([{cantidad:3,precio:12.31},{cantidad:0.333,precio:3}],false).total,37.93)
})

test('el IGV y el total cuadran con la OC-5572 que la empresa dio de modelo',()=>{
 // Subtotal 355.93, IGV 64.07, total 420.00: seis unidades a 70.00 con IGV.
 assert.deepEqual(montosCompra([{cantidad:6,precio:'70.00',conIgv:true}],true),{subtotal:355.93,igv:64.07,total:420})
 // Con el precio sin IGV al céntimo (59.32) la misma OC no llegaba a 420.00.
 assert.deepEqual(montosCompra([{cantidad:6,precio:59.32}],true),{subtotal:355.92,igv:64.07,total:419.99})
 assert.equal(igvCompra(355.93),64.07)
})

// Los mismos números del check 543 de la base, hechos a mano.
test('la orden suma lo que cobra el proveedor, con líneas con IGV y sin IGV',()=>{
 const lineas=[
  {cantidad:7,precio:'25.00',conIgv:true},
  {cantidad:3,precio:'10.123456789',conIgv:false},
  {cantidad:2.5,precio:4.2,conIgv:true},
 ]
 assert.deepEqual(montosCompra(lineas,true),{subtotal:187.58,igv:33.76,total:221.34})
 assert.equal(importeDeLinea(lineas[0],true),148.31)
 assert.equal(importeDeLinea(lineas[1],true),30.37)
 assert.equal(importeDeLinea(lineas[2],true),8.9)
 lineas[1]={cantidad:3,precio:'11.95',conIgv:true}
 assert.deepEqual(montosCompra(lineas,true),{subtotal:187.59,igv:33.76,total:221.35})
 lineas[0]={cantidad:8,precio:'25.00',conIgv:true}
 assert.deepEqual(montosCompra(lineas,true),{subtotal:208.77,igv:37.58,total:246.35})
})

test('sin factura el precio es el final, se haya escrito con IGV o no',()=>{
 const lineas=[{cantidad:8,precio:25,conIgv:true},{cantidad:3,precio:11.95,conIgv:true},{cantidad:2.5,precio:4.2}]
 assert.deepEqual(montosCompra(lineas,false),{subtotal:246.35,igv:0,total:246.35})
 assert.equal(importeDeLinea(lineas[0],false),200)
})

test('la orden escrita sin IGV da lo de siempre',()=>{
 assert.deepEqual(montosCompra([{cantidad:3,precio:33.335}],true),{subtotal:100.01,igv:18,total:118.01})
 assert.deepEqual(montosCompra([{cantidad:2,precio:59,conIgv:true},{cantidad:3,precio:'0.123456789'},{cantidad:1,precio:10.13}],true),
  {subtotal:110.5,igv:19.89,total:130.39})
 assert.deepEqual(montosCompra([],true),{subtotal:0,igv:0,total:0})
})

test('el precio sin IGV sale del precio con IGV a diez decimales',()=>{
 assert.equal(precioSinIgv('25'),'21.1864406780')
 assert.equal(precioSinIgv(4.2),'3.5593220339')
 assert.equal(precioSinIgv('11.95'),'10.1271186441')
 assert.equal(precioSinIgv(59),'50.0000000000')
 assert.equal(precioSinIgv('11.80'),'10.0000000000')
 assert.equal(precioSinIgv('0'),'0.0000000000')
 assert.equal(precioSinIgv(''),null)
 assert.equal(precioSinIgv(null),null)
})

test('un precio lleva hasta diez decimales y no pasa del tope de la base',()=>{
 for(const bueno of ['25','25.00','0','0.0000000001','999999999','999999999.0000000000','999999998.9999999999','10.123456789'])assert.equal(precioValido(bueno),true,bueno)
 // «999999999.0000000001» como número de JavaScript es 999999999: el tope se mira con el entero exacto.
 for(const malo of ['','-1','1e3','1,5','.5','1.','1.12345678901','1000000000','999999999.5','999999999.0000000001','abc'])assert.equal(precioValido(malo),false,malo)
})

test('la OC anulada o rechazada saca sus montos de las líneas que guardó',()=>{
 // 0.001 × 25 con IGV → cobra 0.03 · base 0.03 ; 3 × 10.1271186441 sin IGV → 30.38 ; el disco, a 0.
 // subtotal 30.41 · IGV 5.47 · total 35.88. Sumando cantidad × precio sin IGV de corrido daba 30.40.
 const guardadas=[
  {material:'Plancha',cantidad:0.001,precio_unitario:21.186440678,precio_con_igv:25},
  {material:'Perno',cantidad:3,precio_unitario:10.1271186441,precio_con_igv:null},
  {material:'Disco',cantidad:2,precio_unitario:0},
 ]
 assert.deepEqual(lineasGuardadas(guardadas),[
  {cantidad:0.001,precio:25,conIgv:true},
  {cantidad:3,precio:10.1271186441,conIgv:false},
  {cantidad:2,precio:0,conIgv:false},
 ])
 assert.deepEqual(montosCompra(lineasGuardadas(guardadas),true),{subtotal:30.41,igv:5.47,total:35.88})
 // Las guardadas antes del precio con IGV no traen la llave: todas sin IGV. Y lo que no es una lista, nada.
 assert.deepEqual(montosCompra(lineasGuardadas([{cantidad:7,precio_unitario:21.19}]),true),{subtotal:148.33,igv:26.7,total:175.03})
 assert.deepEqual(lineasGuardadas(null),[])
 assert.deepEqual(lineasGuardadas([{cantidad:2,precio_unitario:null}]),[{cantidad:2,precio:null,conIgv:false}])
})

test('el número leído de la base se toma como lo escribe JavaScript, sin el error binario de toFixed',()=>{
 // 766120.07.toFixed(12) es 766120.069999999949: con él, 0.5 × 530874.07 con IGV daba 265437.03.
 assert.equal(precioEnTexto(766120.07),'766120.07')
 assert.deepEqual(montosCompra([{cantidad:0.5,precio:530874.07,conIgv:true}],true),{subtotal:224946.64,igv:40490.4,total:265437.04})
 assert.deepEqual(montosCompra([{cantidad:1,precio:766120.07}],true),montosCompra([{cantidad:1,precio:'766120.07'}],true))
})

test('el precio leído de la base vuelve al campo sin ceros de más ni notación científica',()=>{
 assert.equal(precioEnTexto(21.186440678),'21.186440678')
 assert.equal(precioEnTexto('25.0000000000'),'25')
 assert.equal(precioEnTexto(0.0000001),'0.0000001')
 assert.equal(precioEnTexto(10.5),'10.5')
 assert.equal(precioEnTexto(0),'0')
 assert.equal(precioEnTexto(null),'')
})

test('el precio con IGV de un precio sin IGV, para mostrarlo',()=>{
 assert.equal(precioConIgv('21.19'),'25.004200000000')
 assert.equal(precioConIgv(100),'118.000000000000')
 assert.equal(precioConIgv(''),null)
})

test('lo que se compra para un RQ va en la unidad en que se pidió',()=>{
 const porConfirmar={unidad:'UND',unidad_pendiente:true}
 // Pedido en KG, el material que figura en UND por confirmar se compra en KG.
 assert.deepEqual(unidadDeCompra(porConfirmar,['KG','KG']),
  {unidad:'KG',nota:'Su unidad está por confirmar: se compra en KG, como se pidió, y Almacén la confirma al recibirlo.',choca:false})
 // La directa no trae insumos: va en la del catálogo.
 assert.deepEqual(unidadDeCompra(porConfirmar,[]),
  {unidad:'UND',nota:'Su unidad está por confirmar: se compra en UND y Almacén la confirma al recibirlo.',choca:false})
 // Dos RQ en unidades distintas no se suman: la base no deja salir la orden.
 const dos=unidadDeCompra(porConfirmar,['UND','KG'])
 assert.equal(dos.unidad,null)
 assert.ok(dos.choca&&dos.nota.endsWith('pide a Almacén que confirme en qué se cuenta, o cancela y marca en la lista solo lo pedido en UND.'))
 // Si ninguno lo pidió en la que figura, quitar uno no alcanza.
 assert.ok(unidadDeCompra(porConfirmar,['KG','M']).nota.endsWith('pide a Almacén que confirme en qué se cuenta.'))
})

test('con la unidad confirmada se compra en ella, y se dice si se pidió en otra',()=>{
 const enUnd={unidad:'UND'}
 assert.deepEqual(unidadDeCompra(enUnd,['UND']),{unidad:'UND',nota:null,choca:false})
 assert.deepEqual(unidadDeCompra(enUnd,['KG']),
  {unidad:'UND',nota:'Se pidió en KG y este material se cuenta en UND',choca:true})
 // Sin material elegido, la cantidad que viene puesta es la que se pidió.
 assert.deepEqual(unidadDeCompra(undefined,['KG']),{unidad:'KG',nota:null,choca:false})
 assert.deepEqual(unidadDeCompra(undefined,[]),{unidad:null,nota:null,choca:false})
})

const enKg=unidadDeCompra({unidad:'UND',unidad_pendiente:true},['KG']),enUnd=unidadDeCompra({unidad:'UND'},['KG'])

test('la cantidad y el precio valen en la unidad en que se escribieron',()=>{
 // Sin escribir nada: lo que se pidió, y vacía si el material se cuenta en otra.
 assert.equal(cantidadDeLaLinea(null,enKg,'110'),'110')
 assert.equal(cantidadDeLaLinea(null,enUnd,'110'),'')
 // Lo escrito en KG se vacía si pasa a UND, y vuelve si vuelve a KG.
 const escrita=escribirEn(enKg,'100')
 assert.equal(cantidadDeLaLinea(escrita,enKg,'110'),'100')
 assert.equal(cantidadDeLaLinea(escrita,enUnd,'110'),'')
 assert.equal(cantidadDeLaLinea(escribirEn(enUnd,'12'),enUnd,'110'),'12')
 // S/ 6 el kilo no son S/ 6 la unidad.
 assert.equal(loEscrito(escribirEn(enKg,'6'),enUnd),'')
 assert.equal(loEscrito(escribirEn(enKg,'6'),enKg),'6')
 assert.equal(loEscrito(null,enKg),null)
 assert.equal(seVacio(escribirEn(enKg,'6'),enUnd),'KG')
 for(const e of [null,escribirEn(enKg,''),escribirEn(enUnd,'6')])assert.equal(seVacio(e,enUnd),null)
 // Al quitar el material de la directa lo escrito se queda; vale o se vacía con el que se elija.
 const ninguno=unidadDeCompra(undefined,[]),en=(u)=>unidadDeCompra({unidad:u},[]),noventa=escribirEn(en('KG'),'90')
 assert.deepEqual([ninguno,en('KG'),en('UND')].map((va)=>loEscrito(noventa,va)),['90','90',''])
 assert.equal(notaDeLaLinea(ninguno,noventa,noventa),null)
 // Borrarla la deja vacía: no vuelve a salir lo que se pidió.
 assert.equal(cantidadDeLaLinea(escribirEn(enKg,''),enKg,'110'),'')
 // En la directa se puede escribir antes de elegir el material.
 assert.equal(cantidadDeLaLinea(escribirEn(unidadDeCompra(undefined,[]),'5'),unidadDeCompra({unidad:'UND'},[]),''),'5')
 // Lo escrito mientras se pedía en dos unidades no vale para ninguna.
 const dos=unidadDeCompra({unidad:'UND',unidad_pendiente:true},['KG','UND'])
 assert.equal(cantidadDeLaLinea(escribirEn(dos,'6'),dos,'6'),'6')
 assert.equal(cantidadDeLaLinea(escribirEn(dos,'6'),unidadDeCompra({unidad:'UND'},['KG','UND']),'6'),'')
})

test('la nota dice qué se vació y en qué unidad se escribe',()=>{
 const nota=(...x)=>notaDeLaLinea(...x)
 assert.deepEqual(nota(enKg,null,null),{texto:'Su unidad está por confirmar: se compra en KG, como se pidió, y Almacén la confirma al recibirlo.',falta:false})
 assert.deepEqual(nota(enUnd,null,null),{texto:'Se pidió en KG y este material se cuenta en UND: escribe la cantidad en UND.',falta:true})
 // Con el precio ya escrito por kilo, los dos; escrita la cantidad, falta el precio; escritos los dos, ya no falta nada.
 const porKilo=escribirEn(enKg,'6'),doce=escribirEn(enUnd,'12')
 assert.deepEqual(nota(enUnd,null,porKilo),{texto:'Se pidió en KG y este material se cuenta en UND: escribe la cantidad y el precio en UND.',falta:true})
 assert.deepEqual(nota(enUnd,doce,porKilo),{texto:'Se pidió en KG y este material se cuenta en UND: escribe el precio en UND.',falta:true})
 assert.deepEqual(nota(enUnd,doce,escribirEn(enUnd,'50')),{texto:'Se pidió en KG y este material se cuenta en UND: se compra en UND.',falta:false})
 // La directa no trae insumos: lo escrito en UND, cuando el material pasó a KG.
 const directa=unidadDeCompra({unidad:'KG'},[]),enUnidades=escribirEn(unidadDeCompra({unidad:'UND'},[]),'25')
 assert.deepEqual(nota(directa,enUnidades,null),{texto:'Este material se cuenta en KG y estaba escrito en UND: escribe la cantidad en KG.',falta:true})
 assert.equal(nota(directa,escribirEn(directa,'25'),escribirEn(directa,'6')),null)
 assert.equal(nota(directa,null,null),null)
 // En dos unidades, solo lo que hay que resolver.
 assert.equal(nota(unidadDeCompra({unidad:'UND',unidad_pendiente:true},['KG','UND']),null,porKilo).falta,true)
})

test('del rechazo de la base salen los materiales que cambiaron y su unidad de ahora',()=>{
 // Tal como lo escribe `exigir_la_unidad_de_la_pantalla` (check 663).
 assert.deepEqual([...unidadesDelRechazo('La orden no salió: «Plancha (1/8)» (PL-1) se cuenta en UND y aquí la cantidad estaba en KG. Escribe otra vez la cantidad y el precio.')],[['PL-1','UND']])
 assert.deepEqual([...unidadesDelRechazo('La orden no salió: «Perfil» (PE-2) se cuenta en KG y aquí la cantidad estaba en UND; «Tubo» (TU-3) se cuenta en M2. Escribe otra vez la cantidad y el precio.')],[['PE-2','KG'],['TU-3','M2']])
 // El código lo escribe Diseño: con paréntesis propios también se lee, y la descripción con «» no confunde.
 assert.deepEqual([...unidadesDelRechazo('La orden no salió: «Tubo «liviano» (2)» (TU(1/2)) se cuenta en KG y aquí la cantidad estaba en UND; «Perfil» (PE 2) se cuenta en M. Escribe otra vez la cantidad y el precio.')],[['TU(1/2)','KG'],['PE 2','M']])
 for(const otro of [null,'','El insumo 1 del RQ-0001-2026 se pidió en KG y «Plancha» (PL-1) sigue en UND: hay 5 UND en el almacén.'])assert.equal(unidadesDelRechazo(otro).size,0)
})
