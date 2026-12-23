'use client'
import {useState} from 'react'
import {Boton} from '@/components/ui/boton'
import {Campo,Entrada,Seleccion} from '@/components/ui/campos'
import {Ventana} from '@/components/ui/ventana'
import {AbiertosDelMaterial} from '@/components/compras/abiertos-del-material'
import {PrecioConOSinIgv,problemaDelPrecio} from '@/components/compras/precio-con-o-sin-igv'
import {cn} from '@/lib/utils'
import {useEnvio} from '@/lib/envio'
import type {MaterialParaConteo} from '@/lib/datos/atencion-materiales'
import {unidadConSuDuda} from '@/lib/dominio/almacen'
import {coincide,palabrasDeBusqueda} from '@/lib/dominio/busqueda'
import {registrarIngresoGeneral} from '../../materiales/atencion/acciones'
import {EntregaDeLaDevolucion} from './entrega-que-vuelve'
import {unidadDePartida,UnidadPorConfirmar,type UnidadDeMedida} from './unidad-por-confirmar'

const etiquetaDe=(m:MaterialParaConteo)=>`${m.codigo} · ${m.descripcion}${unidadConSuDuda(m)?` (${unidadConSuDuda(m)})`:''}`

/**
 * Ingreso a Almacén. El material se escribe: si coincide con uno del catálogo
 * se usa ese, y si no, entra como material nuevo con la unidad que se elija.
 * Obligar a elegirlo de la lista dejaba fuera lo que el catálogo no tiene.
 *
 * El catálogo trae también lo que tiene la unidad por confirmar: antes no
 * aparecía, y al escribirlo entraba como un material nuevo al lado del que ya
 * estaba. Almacén elige en qué se cuenta y el ingreso la confirma.
 */
export function NuevoIngreso({materiales,unidades}:{materiales:(MaterialParaConteo&{saldo:number})[];unidades:UnidadDeMedida[]}) {
 const [abierta,setAbierta]=useState(false)
 const [id,setId]=useState(()=>crypto.randomUUID())
 const [materialNuevo,setMaterialNuevo]=useState(()=>crypto.randomUUID())
 const [texto,setTexto]=useState('')
 const [origen,setOrigen]=useState('INGRESO_GENERAL')
 const [precio,setPrecio]=useState('')
 const [conIgv,setConIgv]=useState(false)
 const [moneda,setMoneda]=useState<'PEN'|'USD'>('PEN')
 const [unidadElegida,setUnidadElegida]=useState({material:'',unidad:''})
 const [entregas,setEntregas]=useState<{material:string;cuantas:number}|null>(null)
 const envio=useEnvio(registrarIngresoGeneral,()=>{setId(crypto.randomUUID());setMaterialNuevo(crypto.randomUUID());setTexto('');setPrecio('');setConIgv(false);setMoneda('PEN');setAbierta(false)})
 const escrito=texto.trim().toUpperCase()
 // Escrito igual que uno del catálogo, aunque sea sin tildes, es ese: si no,
 // «angulo 2 x 1/4» entraba como material nuevo al lado del ÁNGULO.
 // Los puntos y las barras se quedan: «1.5» no es «15» ni «3/16» es «316».
 // Y solo si es uno: con dos iguales se pregunta.
 const llano=(t:string)=>t.normalize('NFD').replace(/\p{Diacritic}/gu,'').toUpperCase().replace(/[^A-Z0-9./]+/g,'')
 const iguales=escrito?materiales.filter(m=>llano(m.descripcion)===llano(texto)):[]
 const elegido=escrito?materiales.find(m=>etiquetaDe(m).toUpperCase()===escrito||m.codigo.toUpperCase()===escrito)??(iguales.length===1?iguales[0]:undefined):undefined
 const libre=Boolean(escrito)&&!elegido
 // Con dos iguales en el catálogo, confirmar sin tocar uno daba de alta un
 // tercero (si la unidad no calzaba) o elegía por su cuenta el más antiguo.
 const ambiguo=libre&&iguales.length>1
 // Una devolución es de un material del catálogo: al escribir otro, vuelve a ser un ingreso.
 const devuelve=origen==='DEVOLUCION'&&!libre
 const porConfirmar=elegido?.unidad_pendiente&&!devuelve?elegido:undefined
 const sinEntregas=devuelve&&elegido!==undefined&&entregas?.material===elegido.id&&entregas.cuantas===0
 // Como todo buscador: «angulo» sugiere «ÁNGULO 2 X 1/4». Antes era un datalist,
 // que el navegador vuelve a filtrar a su modo (con tilde) y no lo sugería: el
 // material entraba como nuevo y quedaba duplicado en «Por clasificar».
 const palabras=palabrasDeBusqueda(texto)
 const parecidos=palabras.length&&!elegido?materiales.filter(m=>coincide(palabras,[m.descripcion,m.codigo])).slice(0,8):[]
 return <><Boton onClick={()=>setAbierta(true)}>Registrar ingreso</Boton>
 <Ventana abierta={abierta} alCerrar={()=>setAbierta(false)} titulo="Ingreso a Almacén" descripcion="Registra lo que entró físicamente. Las compras de una OT se reciben desde Materiales de esa OT." ancho="lg">
 <form key={id} onSubmit={envio.alEnviar} className="space-y-5">
 <input type="hidden" name="operacion_id" value={id}/>
 {elegido?<input type="hidden" name="material_id" value={elegido.id}/>:<input type="hidden" name="material_nuevo_id" value={materialNuevo}/>}
 <Campo etiqueta="Material" htmlFor="ing-material" requerido ayuda="Escríbelo como lo conoces. Si aparece en la lista, elígelo; si no, entra como material nuevo.">
 <Entrada id="ing-material" name="descripcion" value={texto} onChange={e=>setTexto(e.target.value)} required minLength={3} maxLength={200} autoComplete="off" placeholder="Ej.: Disco de corte 7 pulgadas"/>
 {parecidos.length>0&&<ul aria-label="Del catálogo" className="mt-1 divide-y divide-borde rounded-[var(--radius-base)] border border-borde">{parecidos.map(m=><li key={m.id}><button type="button" onClick={()=>{setTexto(etiquetaDe(m));document.getElementById('ing-material')?.focus()}} className="flex min-h-11 w-full items-center px-3 py-1.5 text-left text-sm text-texto hover:bg-superficie-2 sm:min-h-9"><span className="line-clamp-2">{etiquetaDe(m)}</span></button></li>)}</ul>}
 </Campo>
 {elegido&&<p className="-mt-3 text-xs text-exito">Del catálogo: {elegido.descripcion}{elegido.unidad?`, en ${unidadConSuDuda(elegido)}`:''}.</p>}
 {libre&&<p className={cn('-mt-3 text-xs',ambiguo?'text-aviso':'text-texto-suave')}>{ambiguo?'Hay más de uno con ese nombre en el catálogo: toca el que es.':parecidos.length>0?'¿Es uno de estos? Tócalo. Si no, se dará de alta como material nuevo, por clasificar.':'No está en el catálogo: se dará de alta como material nuevo, por clasificar.'}</p>}
 <div className="grid gap-4 sm:grid-cols-2">
 {libre&&!ambiguo&&<Campo etiqueta="Unidad" htmlFor="ing-unidad" requerido><Seleccion id="ing-unidad" name="unidad_id" required defaultValue={unidades.find(u=>u.codigo==='UND')?.id??''}><option value="">Elige la unidad</option>{unidades.map(u=><option key={u.id} value={u.id}>{u.nombre} ({u.codigo})</option>)}</Seleccion></Campo>}
 {porConfirmar&&<UnidadPorConfirmar key={porConfirmar.id} id="ing-unidad-confirmada" material={porConfirmar} unidades={unidades} con="este ingreso" valor={unidadElegida.material===porConfirmar.id?unidadElegida.unidad:unidadDePartida(porConfirmar)} alCambiar={unidad=>setUnidadElegida({material:porConfirmar.id,unidad})}/>}
 <Campo etiqueta="Tipo de ingreso" htmlFor="ing-origen"><Seleccion id="ing-origen" name="origen" value={devuelve||origen!=='DEVOLUCION'?origen:'INGRESO_GENERAL'} onChange={e=>setOrigen(e.target.value)}><option value="INGRESO_GENERAL">Ingreso general</option><option value="SALDO_INICIAL">Saldo inicial</option>{!libre&&<option value="DEVOLUCION">Devolución de una entrega</option>}</Seleccion></Campo>
 <Campo etiqueta="Cantidad" htmlFor="ing-cantidad" requerido><Entrada id="ing-cantidad" name="cantidad" type="number" step="0.001" min="0.001" required inputMode="decimal"/></Campo>
 <Campo etiqueta="Guía, acta o documento" htmlFor="ing-doc" requerido><Entrada id="ing-doc" name="documento" required minLength={2} maxLength={100}/></Campo>
 {/* Lo devuelto entra con el precio con que salió: la base no lee otro. */}
 {devuelve?<input type="hidden" name="moneda" value="PEN"/>:<>
 <Campo etiqueta="Moneda" htmlFor="ing-moneda"><Seleccion id="ing-moneda" name="moneda" value={moneda} onChange={e=>setMoneda(e.target.value==='USD'?'USD':'PEN')}><option value="PEN">Soles</option><option value="USD">Dólares</option></Seleccion></Campo>
 {/* Como lo dice la factura, con IGV o sin IGV: el kardex guarda el precio sin IGV. */}
 <PrecioConOSinIgv id="ing-precio" name="precio" nameConIgv="con_igv" de="este ingreso" valor={precio} conIgv={conIgv} moneda={moneda} alCambiar={setPrecio} alCambiarIgv={setConIgv} ayuda="Si no se conoce, quedará pendiente de valorización."/>
 </>}
 </div>
 {/* Lo que entra por fuera de una compra y ya tiene una OC o un RQ abiertos: lo dice, para unirlo (entrega 4). */}
 {!devuelve&&origen!=='SALDO_INICIAL'&&<AbiertosDelMaterial para="ingreso" materiales={elegido?[elegido.id]:[]} unidades={elegido?{[elegido.id]:elegido.unidad}:undefined}/>}
 {devuelve&&(elegido?<EntregaDeLaDevolucion key={elegido.id} material={elegido} alLeer={setEntregas}/>:<p className="text-sm text-texto-suave">Elige arriba el material que vuelve para ver de qué entrega es.</p>)}
 {envio.error&&<p role="alert" className="text-sm text-peligro">{envio.error}</p>}
 <Boton type="submit" cargando={envio.enviando} disabled={ambiguo||(devuelve?!elegido||sinEntregas:problemaDelPrecio(precio)!==null)}>Confirmar ingreso</Boton>
 </form></Ventana>{envio.resultado?.ok&&<p role="status" className="mt-2 text-sm text-exito">{envio.resultado.mensaje}</p>}</>
}
