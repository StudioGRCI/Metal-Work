/**
 * Recorre con clic real la entrega 3 del plan de áreas conectadas pero
 * independientes (migración 20261225100000): compras y pagos que ya no esperan
 * a otra área. Con la cuenta de cada puesto, nunca ADMIN, a 1440 y a 390 px:
 *
 *   1. Almacén (regla 18): en el Control de compras, una OC aprobada que
 *      Logística no marcó como entregada ofrece «Recibir». La ventana dice qué
 *      falta y de quién, pide la guía y el motivo; al recibir, el material entra
 *      al kardex, la entrega queda hecha con la recepción y Logística tiene el
 *      pendiente abierto.
 *   2. Logística: en Órdenes de compra la OC dice quién la recibió sin su
 *      entrega y con qué motivo; «Dar por revisada» cierra el pendiente.
 *   3. Tesorería (regla 24, en «Avisa» desde la entrega 24A, migración
 *      20261231100000): lo pagado a cuenta es un anticipo del RUC del
 *      proveedor.
 *      a. Si el proveedor ya tiene facturas registradas con saldo, la base lo
 *         descuenta de ellas al instante: el pendiente se cierra solo y
 *         «Facturas por pagar» ya muestra el saldo menor.
 *      b. Sin facturas con saldo, queda a cuenta con el pendiente abierto para
 *         Contabilidad, y la factura de la OC lo toma al registrarse.
 *   4. Gerencia (regla 28): la OS cuyo proveedor no tiene cuenta bancaria se
 *      aprueba con un motivo; Logística tiene el pendiente abierto.
 *
 * Antes de empezar deja sin cuenta activa al proveedor de las OS por aprobar de
 * la demostración (solo en el banco): para volver a como estaba, preparar el
 * banco de nuevo. Usa dos OC y una OS distintas en cada ancho.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import pg from "pg";
import { chromium } from "playwright-core";

import { conReact } from "./con-react.mjs";

const BASE = process.env.BASE ?? "http://localhost:3111";
const CLAVE = process.env.BANCO_CLAVE;
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? "/opt/pw-browsers/chromium";
const CAPTURAS = process.env.CAPTURAS ?? "/tmp/banco-capturas";
const ANCHOS = (process.env.ANCHOS ?? "1440,390").split(",").map(Number);
// Para repetir una sola parte sin preparar el banco: PARTES=pagar. «instante» va antes que «pagar»:
// las dos usan las facturas del mismo proveedor, y «pagar» las deja pagadas.
const PARTES = new Set(
  (process.env.PARTES ?? "recibir,instante,pagar,aprobar").split(","),
);
if (!CLAVE) {
  console.error("Falta BANCO_CLAVE.");
  process.exit(1);
}
mkdirSync(CAPTURAS, { recursive: true });
// Un voucher de prueba: un PNG de un píxel.
const VOUCHER = join(CAPTURAS, "voucher-de-prueba.png");
writeFileSync(
  VOUCHER,
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

const base = new pg.Client({
  host: process.env.PGHOST ?? "/tmp",
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? "postgres",
  database: process.env.BANCO_BASE ?? "mw_demo",
});
await base.connect();
const consulta = async (sql, valores = []) =>
  (await base.query(sql, valores)).rows;

const fallas = [];
function comprobar(cond, texto) {
  console.log(`${cond ? "  ok" : "FALLA"} · ${texto}`);
  if (!cond) fallas.push(texto);
}
const limpio = (t) => (t ?? "").replace(/\s+/g, " ").trim();

async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms;
  let valor = await leer();
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 250));
    valor = await leer();
  }
  return valor;
}

// ------------------------------------------------------------ lo que se usa del banco
const reglas = await consulta(
  `select codigo, modo from public.reglas_entre_areas
    where codigo in ('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'FACTURA_REGISTRADA_PARA_PAGAR', 'CUENTA_BANCARIA_PARA_APROBAR')`,
);
if (reglas.length !== 3 || reglas.some((r) => r.modo !== "AVISA")) {
  throw new Error(
    `Las reglas 18, 24 y 28 no están en «Avisa» (${JSON.stringify(reglas)}): prepara el banco de nuevo.`,
  );
}

const usuario = async (puesto) =>
  (
    await consulta(`select id::text from public.usuarios where correo = $1`, [
      `${puesto}.local@metalwork.test`,
    ])
  )[0]?.id;

/** Lo que Almacén puede recibir sin entrega: OC aprobadas, sin recepción y sin factura de por medio. */
const porRecibir = await consulta(
  `select o.id::text, o.numero
     from public.ordenes_compra_materiales o
    where o.aprobacion in ('APROBADA', 'NO_REQUERIDA') and o.anulada_en is null and o.entregado_almacen_en is null
      and coalesce(o.recojo, 'POR_RECOGER') = 'POR_RECOGER' and not o.con_factura
      and not exists (select 1 from public.ingresos_pendientes_almacen i where i.orden_compra_id = o.id and i.estado = 'PENDIENTE')
      and not exists (select 1 from public.movimientos_materiales m
                        join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
                       where d.orden_compra_id = o.id)
    order by o.numero`,
);

/** Lo que Tesorería puede pagar a cuenta: la lista que le da la base con su sesión. */
async function comoPuesto(puesto, sql) {
  const id = await usuario(puesto);
  await base.query("begin");
  try {
    await base.query(
      `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
      [JSON.stringify({ sub: id, role: "authenticated" }), id],
    );
    await base.query("set local role authenticated");
    return (await base.query(sql)).rows;
  } finally {
    await base.query("rollback");
  }
}
const aCuenta = (
  await comoPuesto(
    "tesoreria",
    `select id::text, numero, total from public.compras_con_factura_sin_registrar()
      where not sin_precio and factura_anexada is null and factura_comun is null and factura_otra_moneda is null
        and facturas_parciales is null and coalesce(pagado, 0) = 0 order by numero`,
  )
).filter((c) => Number(c.total) > 0);

const osPorAprobar = await consulta(
  `select id::text, numero, proveedor_id::text from public.ordenes_servicio where aprobacion = 'POR_APROBAR' order by numero`,
);
const faltan = (parte, lista) =>
  PARTES.has(parte) && lista.length < ANCHOS.length;
// «instante» usa la primera OC (se paga en el primer ancho y se mira en todos); «pagar», una por ancho.
const conInstante = PARTES.has("instante") ? 1 : 0;
if (
  faltan("recibir", porRecibir) ||
  (PARTES.has("pagar") && aCuenta.length < conInstante + ANCHOS.length) ||
  (PARTES.has("instante") && aCuenta.length < 1) ||
  faltan("aprobar", osPorAprobar)
) {
  throw new Error(
    `El banco no tiene con qué probar: ${porRecibir.length} OC por recibir, ${aCuenta.length} por pagar a cuenta, ${osPorAprobar.length} OS por aprobar. Prepara el banco de nuevo.`,
  );
}
// Las OS de la demostración son de un proveedor con cuenta: se le desactiva para probar la regla 28.
await consulta(
  `update public.proveedor_cuentas set activo = false where proveedor_id = any($1::uuid[])`,
  [[...new Set(osPorAprobar.map((o) => o.proveedor_id))]],
);

const pendiente = async (regla, documento) =>
  (
    await consulta(
      `select estado, motivo from public.pendientes_entre_areas
        where regla_codigo = $1 and documento_id = $2 order by abierto_en desc nulls last limit 1`,
      [regla, documento],
    )
  )[0] ?? null;

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({
  executablePath: NAVEGADOR,
  args: ["--no-sandbox"],
});
const errores = [];
const abiertas = new Map();

async function sesion(puesto, ancho) {
  const llave = `${puesto}:${ancho}`;
  if (abiertas.has(llave)) return abiertas.get(llave).pagina;
  const telefono = ancho <= 480;
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: "America/Lima",
  });
  const pagina = await contexto.newPage();
  const anotar = (texto) =>
    errores.push(`${puesto} (${ancho}): ${limpio(texto).slice(0, 400)}`);
  pagina.on("console", (m) => {
    if (
      m.type() === "error" &&
      !m.text().includes("_next/hmr") &&
      !m.text().includes("WebSocket")
    )
      anotar(m.text());
  });
  pagina.on("pageerror", (e) => anotar(String(e)));
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`);
  await pagina.fill('input[type="password"]', CLAVE);
  await Promise.all([
    pagina
      .waitForURL((u) => !u.pathname.startsWith("/ingresar"), {
        timeout: 30000,
      })
      .catch(() => {}),
    pagina.click('button[type="submit"]'),
  ]);
  if (pagina.url().includes("/ingresar"))
    throw new Error(`No se pudo entrar como ${puesto}`);
  await conReact(pagina);
  abiertas.set(llave, { pagina, contexto });
  return pagina;
}

async function cerrarSesiones() {
  for (const { contexto } of abiertas.values()) await contexto.close();
  abiertas.clear();
}

async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: "networkidle" });
  await conReact(pagina);
}

async function capturar(pagina, archivo, en = null) {
  await pagina.addStyleTag({
    content: "nextjs-portal { display: none !important }",
  });
  if (en) await en.evaluate((el) => el.scrollIntoView({ block: "center" }));
  else await pagina.evaluate(() => window.scrollTo(0, 0));
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` });
}

async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  comprobar(
    sobra <= 0,
    `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`,
  );
}

// ------------------------------------------------------------ 1 y 2. Almacén recibe, Logística revisa
async function recibir(ancho, oc) {
  console.log(
    `\n— ${ancho} px · Almacén recibe la ${oc.numero} sin la entrega de Logística`,
  );
  const alm = await sesion("almacen", ancho);
  await ir(
    alm,
    `/almacen/compras?vista=pendientes&q=${encodeURIComponent(oc.numero)}`,
  );
  const boton = alm.locator(`[data-recibir-sin-entrega="${oc.numero}"]`);
  comprobar((await boton.count()) >= 1, `«Recibir» aparece en la ${oc.numero}`);
  const nota = alm.locator("[data-espera-entrega]").first();
  comprobar(
    (await nota.count()) >= 1 &&
      /Logística no marcó la entrega/.test(await nota.innerText()),
    "la fila dice que Logística no marcó la entrega",
  );
  await capturar(
    alm,
    `compras-sin-esperar-${ancho}-01-almacen-lista.png`,
    boton.first(),
  );
  await sinDesborde(alm, "Control de compras");
  await boton.first().click();
  const ventana = alm.locator(`form#recibir-${oc.id}`);
  await ventana.waitFor({ timeout: 10000 });
  const texto = limpio(await ventana.innerText());
  comprobar(
    /Logística todavía no marcó la entrega/.test(texto) &&
      /Por qué sigues sin esperar a Logística/.test(texto),
    "la ventana dice qué falta, de quién, y pide el motivo",
  );
  // Sin motivo, el navegador no deja enviar.
  await ventana.locator(`#doc-${oc.id}`).fill(`GR-PRUEBA-${ancho}`);
  await capturar(
    alm,
    `compras-sin-esperar-${ancho}-02-almacen-ventana.png`,
    ventana.locator("[data-seguir-sin-esperar]"),
  );
  await ventana
    .locator('input[name="motivo_para_seguir"]')
    .fill("El proveedor dejó la compra en el almacén");
  // Llega una parte: de la primera línea, una unidad; de las demás, nada.
  const cantidades = ventana.locator('input[name^="cantidad_"]');
  const tope = Number((await cantidades.first().getAttribute("max")) ?? 0);
  const enPartes = tope > 1;
  if (enPartes) {
    await cantidades.first().fill("1");
    for (let i = 1; i < (await cantidades.count()); i++)
      await cantidades.nth(i).fill("0");
  }
  await ventana.locator('button[type="submit"]').click();
  if (enPartes) {
    const resto = alm
      .locator(`[data-recibir-sin-entrega="${oc.numero}"][data-ya-recibida]`)
      .first();
    await resto.waitFor({ timeout: 15000 }).catch(() => {});
    comprobar(
      (await resto.count()) === 1,
      "recibida una parte, la fila ofrece «Recibir el resto»",
    );
    const verde = limpio(
      await alm
        .locator(`[data-recibido-sin-entrega="${oc.numero}"]`)
        .first()
        .innerText()
        .catch(() => ""),
    );
    comprobar(
      /recibido 1 material/.test(verde),
      `y dice lo que entró: «${verde}»`,
    );
    const celda = limpio(
      await alm.locator(`tr[data-compra="${oc.numero}"]`).first().innerText(),
    );
    comprobar(
      !/Nada todavía/.test(celda) &&
        new RegExp(`Guía GR-PRUEBA-${ancho}`, "i").test(celda) &&
        /Falta la factura/.test(celda) &&
        !/Falta anotar la factura y la guía/.test(celda),
      `«Almacén recibió» anota la guía con que llegó y pide solo la factura: «${celda.slice(0, 200)}»`,
    );
    await capturar(
      alm,
      `compras-sin-esperar-${ancho}-02b-almacen-en-partes.png`,
      resto,
    );
    await resto.click();
    const otra = alm.locator(`form#recibir-${oc.id}`);
    await otra.waitFor({ timeout: 10000 });
    comprobar(
      (await otra.locator('input[name="motivo_para_seguir"]').count()) === 0,
      "lo que falta entra sin otro motivo",
    );
    await otra.locator(`#doc-${oc.id}`).fill(`GR-RESTO-${ancho}`);
    await otra.locator('button[type="submit"]').click();
  }
  const movidos = await hasta(
    async () =>
      Number(
        (
          await consulta(
            `select count(*)::int as n from public.movimientos_materiales m
                join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
               where d.orden_compra_id = $1`,
            [oc.id],
          )
        )[0].n,
      ),
    (n) => n > 0,
  );
  comprobar(
    movidos > 0,
    `el material entró al kardex (${movidos} movimientos)`,
  );
  const [orden] = await consulta(
    `select entregado_almacen_en is not null as entregada from public.ordenes_compra_materiales where id = $1`,
    [oc.id],
  );
  comprobar(orden.entregada, "la entrega queda hecha con la recepción");
  const p = await pendiente("ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA", oc.id);
  comprobar(
    p?.estado === "ABIERTO" && /dejó la compra/.test(p.motivo ?? ""),
    `Logística tiene el pendiente abierto con el motivo (${p?.estado})`,
  );
  await alm
    .locator(`[data-recibir-sin-entrega="${oc.numero}"]`)
    .first()
    .waitFor({ state: "detached", timeout: 15000 })
    .catch(() => {});
  comprobar(
    (await alm.locator(`[data-recibir-sin-entrega="${oc.numero}"]`).count()) ===
      0,
    "«Recibir» ya no se ofrece en esa OC",
  );
  const alFinal = limpio(
    await alm
      .locator(`[data-recibido-sin-entrega="${oc.numero}"]`)
      .first()
      .innerText()
      .catch(() => ""),
  );
  comprobar(
    /recibido/.test(alFinal),
    `recibida entera, el verde se queda en la fila: «${alFinal}»`,
  );
  if (enPartes) {
    const [{ n }] = await consulta(
      `select count(*)::int as n from public.pendientes_entre_areas
                                    where regla_codigo = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA' and documento_id = $1`,
      [oc.id],
    );
    comprobar(
      n === 1,
      `en dos recepciones, un solo pendiente para Logística (${n})`,
    );
  }

  console.log(`— ${ancho} px · Logística revisa la recepción`);
  const log = await sesion("logistica", ancho);
  await ir(log, `/compras/ordenes?q=${encodeURIComponent(oc.numero)}`);
  const aviso = log
    .locator(`[data-recibida-sin-entrega="${oc.numero}"]:visible`)
    .first();
  comprobar(
    (await aviso.count()) === 1,
    "la OC dice que Almacén la recibió sin su entrega",
  );
  if ((await aviso.count()) === 0) return;
  const dice = limpio(await aviso.innerText());
  comprobar(
    /sin tu entrega marcada/.test(dice) && /dejó la compra/.test(dice),
    `con quién y el motivo: «${dice.slice(0, 160)}»`,
  );
  await capturar(
    log,
    `compras-sin-esperar-${ancho}-03-logistica-revisa.png`,
    aviso,
  );
  await sinDesborde(log, "Órdenes de compra");
  await aviso.locator('button[type="submit"]').click();
  const cerrado = await hasta(
    () => pendiente("ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA", oc.id),
    (x) => x?.estado === "CERRADO",
  );
  comprobar(
    cerrado?.estado === "CERRADO",
    "«Dar por revisada» cierra el pendiente",
  );
}

// ------------------------------------------------------------ 3. Lo que Tesorería paga a cuenta
/** Las facturas registradas del RUC de la OC, con lo que les falta pagar: las que toman lo pagado a cuenta. */
const facturasDelRuc = (oc) =>
  consulta(
    `select a.id::text, a.numero_documento,
            round(a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                       where x.adquisicion_id = a.id and x.anulado_en is null), 0), 2)::numeric as saldo
       from public.facturas_a_cuenta_del_ruc(public.ruc_de_la_compra($1::uuid),
              (select o.moneda from public.ordenes_compra_materiales o where o.id = $1::uuid)) f
       join public.adquisiciones a on a.id = f.adquisicion_id
      order by a.numero_documento`,
    [oc.id],
  );
const soles = (n) =>
  `S/ ${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Abre «Pagar a cuenta» de la OC, lo llena con su voucher y lo envía. Devuelve desde cuándo contar sus pagos. */
async function enviarPagoACuenta(tes, oc, ancho, monto, motivo) {
  await ir(tes, "/tesoreria/por-pagar");
  const seccion = tes.locator("#compras-a-cuenta");
  if (!(await seccion.evaluate((d) => d.open)))
    await seccion.locator("summary").click();
  await seccion
    .locator(
      `[data-compra-a-cuenta="${oc.numero}"] [data-pagar-compra="${oc.numero}"]`,
    )
    .click();
  const dialogo = tes
    .locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])')
    .last();
  await dialogo.waitFor({ timeout: 10000 });
  await dialogo.locator('input[name="monto"]').fill(monto);
  await dialogo.locator('input[name="operacion"]').fill(`OP-${ancho}-A`);
  const caja = dialogo.locator('select[name="caja_id"]');
  if ((await caja.count()) && !(await caja.inputValue())) {
    const opcion = await caja
      .locator('option:not([value=""])', { hasText: "soles" })
      .first()
      .getAttribute("value");
    if (opcion) await caja.selectOption(opcion);
  }
  await dialogo
    .locator('input[type="file"][name="archivo"]')
    .setInputFiles(VOUCHER);
  await dialogo.locator('input[name="motivo_para_seguir"]').fill(motivo);
  const desde = (await consulta("select clock_timestamp()::text as t"))[0].t;
  await dialogo.locator('button[type="submit"]').last().click();
  await dialogo.waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
  return desde;
}

// 3a. El proveedor ya tiene facturas con saldo: lo pagado a cuenta se descuenta de ellas al instante.
async function seDescuentaAlInstante(ancho, oc) {
  console.log(
    `\n— ${ancho} px (y se mira en ${ANCHOS.join(" y ")}) · Tesorería paga a cuenta la ${oc.numero} y se descuenta al instante de una factura del proveedor`,
  );
  const antes = (await facturasDelRuc(oc)).filter((f) => Number(f.saldo) > 0);
  const enTotal = antes.reduce((t, f) => t + Number(f.saldo), 0);
  comprobar(
    antes.length > 0,
    `el proveedor de la ${oc.numero} tiene facturas registradas con saldo (${antes.length}, ${soles(enTotal)})`,
  );
  if (antes.length === 0) return;
  const monto = Math.min(100, Number(oc.total), enTotal).toFixed(2);
  const tes = await sesion("tesoreria", ancho);
  const desde = await enviarPagoACuenta(
    tes,
    oc,
    ancho,
    monto,
    "El proveedor no despacha sin el adelanto",
  );
  const pagos = await hasta(
    () =>
      consulta(
        `select id::text, monto from public.pagos_orden_compra where orden_compra_id = $1 and anulado_en is null and creado_en >= $2`,
        [oc.id, desde],
      ),
    (f) => f.length > 0,
  );
  comprobar(
    pagos.length === 1 && Number(pagos[0].monto) === Number(monto),
    `un pago a cuenta de ${monto} (${JSON.stringify(pagos.map((x) => x.monto))})`,
  );
  if (pagos.length !== 1) return;
  const tomas = await consulta(
    `select a.numero_documento, x.monto from public.pagos_adquisicion x join public.adquisiciones a on a.id = x.adquisicion_id
      where x.pago_orden_compra_id = $1 and x.anulado_en is null`,
    [pagos[0].id],
  );
  const tomado = tomas.reduce((t, x) => t + Number(x.monto), 0);
  comprobar(
    Math.abs(tomado - Number(monto)) < 0.005,
    `la base lo descuenta entero de las facturas del proveedor: ${JSON.stringify(tomas)}`,
  );
  const p = await pendiente("FACTURA_REGISTRADA_PARA_PAGAR", oc.id);
  comprobar(
    p?.estado === "CERRADO",
    `el pendiente de Contabilidad se cierra solo: ya no hay nada que esperar (${p?.estado})`,
  );
  const despues = await facturasDelRuc(oc);
  const enTotalDespues = despues.reduce(
    (t, f) => t + Math.max(Number(f.saldo), 0),
    0,
  );
  comprobar(
    Math.abs(enTotal - enTotalDespues - Number(monto)) < 0.005,
    `al proveedor se le debe ${monto} menos (${soles(enTotal)} → ${soles(enTotalDespues)})`,
  );
  // En «Facturas por pagar» la factura que lo tomó ya sale con el saldo menor, en cada ancho.
  for (const a of ANCHOS) {
    const tes = await sesion("tesoreria", a);
    await ir(tes, "/tesoreria/por-pagar");
    for (const t of tomas) {
      const f = despues.find((d) => d.numero_documento === t.numero_documento);
      const caja = tes.locator(`#factura-${f?.id}`);
      const texto = (await caja.count()) ? limpio(await caja.innerText()) : "";
      if (Number(f?.saldo) > 0) {
        comprobar(
          texto.includes(soles(f.saldo)),
          `«Facturas por pagar» dice lo que le falta a la ${t.numero_documento}: ${soles(f.saldo)} («${texto.slice(0, 220)}»)`,
        );
      } else {
        comprobar(
          (await tes
            .locator(`[data-pagar-factura="${t.numero_documento}"]`)
            .count()) === 0,
          `la ${t.numero_documento} ya no se ofrece pagar: quedó pagada`,
        );
      }
      if (await caja.count())
        await capturar(
          tes,
          `compras-sin-esperar-${a}-04-tesoreria-descontado.png`,
          caja,
        );
    }
    await sinDesborde(tes, "Por pagar");
  }
}

/** Paga lo que les queda a las facturas del proveedor, con la sesión de Tesorería, para que «pagar» parta sin ellas. */
async function pagarLasFacturasDelRuc(oc) {
  const id = await usuario("tesoreria");
  const [caja] = await consulta(
    `select id::text from public.cajas where moneda = 'PEN' order by creado_en limit 1`,
  );
  for (const f of (await facturasDelRuc(oc)).filter(
    (x) => Number(x.saldo) > 0,
  )) {
    const ruta = `${f.id}/${(await consulta("select gen_random_uuid()::text as id"))[0].id}.pdf`;
    await consulta(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
       values ('pagos-facturas', $1, $2::uuid, $2, '{"mimetype": "application/pdf", "size": 2048}')`,
      [ruta, id],
    );
    await base.query("begin");
    try {
      await base.query(
        `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub: id, role: "authenticated" }), id],
      );
      await base.query("set local role authenticated");
      await base.query(
        `select public.registrar_pago_factura(gen_random_uuid(), $1, current_date, $2, 'OP-BANCO', $3, $4, null)`,
        [f.id, f.saldo, ruta, caja.id],
      );
      await base.query("commit");
    } catch (e) {
      await base.query("rollback");
      throw e;
    }
  }
  const quedan = (await facturasDelRuc(oc)).filter((x) => Number(x.saldo) > 0);
  comprobar(
    quedan.length === 0,
    `antes de «pagar», Tesorería deja pagadas las facturas del proveedor (${quedan.length} con saldo)`,
  );
}

// ------------------------------------------------------------ 3b. Sin facturas con saldo: queda a cuenta
async function pagarACuenta(ancho, oc) {
  console.log(`\n— ${ancho} px · Tesorería paga a cuenta la ${oc.numero}`);
  const tes = await sesion("tesoreria", ancho);
  await ir(tes, "/tesoreria/por-pagar");
  const seccion = tes.locator("#compras-a-cuenta");
  comprobar(
    (await seccion.count()) === 1,
    "Por pagar tiene «OC con factura que Contabilidad no registra»",
  );
  if ((await seccion.count()) === 0) return;
  if (!(await seccion.evaluate((d) => d.open)))
    await seccion.locator("summary").click();
  const fila = seccion.locator(`[data-compra-a-cuenta="${oc.numero}"]`);
  comprobar((await fila.count()) === 1, `la ${oc.numero} está en la lista`);
  await capturar(
    tes,
    `compras-sin-esperar-${ancho}-04-tesoreria-lista.png`,
    fila,
  );
  await sinDesborde(tes, "Por pagar");
  await fila.locator(`[data-pagar-compra="${oc.numero}"]`).click();
  const dialogo = tes
    .locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])')
    .last();
  await dialogo.waitFor({ timeout: 10000 });
  const texto = limpio(await dialogo.innerText());
  comprobar(
    /Contabilidad todavía no registra la factura/.test(texto) &&
      /queda a cuenta/.test(texto),
    "la ventana dice que el pago queda a cuenta y de quién se espera la factura",
  );
  comprobar(
    !/¿Cancela la OC\?/.test(texto),
    "no pregunta si cancela ni pide la boleta",
  );
  const monto = Math.min(100, Number(oc.total)).toFixed(2);
  comprobar(
    (await dialogo.locator('input[name="monto"]').inputValue()) === "",
    "a cuenta no propone el total: el importe empieza vacío",
  );
  await dialogo.locator('input[name="monto"]').fill(monto);
  await dialogo.locator('input[name="operacion"]').fill(`OP-${ancho}`);
  const caja = dialogo.locator('select[name="caja_id"]');
  if ((await caja.count()) && !(await caja.inputValue())) {
    // Una cuenta en soles, como la OC: en otra moneda pide además lo que salió de la cuenta.
    const opcion = await caja
      .locator('option:not([value=""])', { hasText: "soles" })
      .first()
      .getAttribute("value");
    if (opcion) await caja.selectOption(opcion);
  }
  await dialogo
    .locator('input[type="file"][name="archivo"]')
    .setInputFiles(VOUCHER);
  // Un motivo de puros espacios pasa el navegador: se rechaza antes de subir el voucher, en su campo.
  const subidosAntes = Number(
    (
      await consulta(
        `select count(*)::int as n from storage.objects where bucket_id = 'pagos-compras' and name like $1`,
        [`${oc.id}/%`],
      )
    )[0].n,
  );
  await dialogo.locator('input[name="motivo_para_seguir"]').fill("        ");
  await dialogo.locator('button[type="submit"]').last().click();
  const campoMotivo = dialogo.locator('input[name="motivo_para_seguir"]');
  await hasta(
    async () => campoMotivo.getAttribute("aria-invalid"),
    (v) => v === "true",
    10000,
  );
  comprobar(
    (await campoMotivo.getAttribute("aria-invalid")) === "true",
    "el motivo vacío se dice en su campo",
  );
  comprobar(
    await campoMotivo.evaluate((e) => e === document.activeElement),
    "y el cursor va a él",
  );
  const subidosDespues = Number(
    (
      await consulta(
        `select count(*)::int as n from storage.objects where bucket_id = 'pagos-compras' and name like $1`,
        [`${oc.id}/%`],
      )
    )[0].n,
  );
  comprobar(subidosDespues === subidosAntes, "sin subir el voucher");
  await campoMotivo.fill("El proveedor no despacha sin el adelanto");
  await capturar(
    tes,
    `compras-sin-esperar-${ancho}-05-tesoreria-ventana.png`,
    dialogo.locator("[data-seguir-sin-esperar]"),
  );
  const desde = (await consulta("select clock_timestamp()::text as t"))[0].t;
  await dialogo.locator('button[type="submit"]').last().click();
  await new Promise((r) => setTimeout(r, 4000));
  if (await dialogo.count()) {
    const invalidos = await dialogo
      .locator("form")
      .evaluate((f) =>
        [...f.elements]
          .filter((e) => e.willValidate && !e.checkValidity())
          .map((e) => `${e.name}: ${e.validationMessage} (${e.value})`),
      );
    console.log(
      `      la ventana sigue abierta; campos que no pasan: ${JSON.stringify(invalidos)}`,
    );
    await capturar(
      tes,
      `compras-sin-esperar-${ancho}-05b-tesoreria-tras-enviar.png`,
      dialogo.locator('button[type="submit"]').last(),
    );
  }
  const pagos = await hasta(
    () =>
      consulta(
        `select monto, cancela, anulado_en from public.pagos_orden_compra where orden_compra_id = $1 and creado_en >= $2`,
        [oc.id, desde],
      ),
    (f) => f.length > 0,
  );
  comprobar(
    pagos.length === 1 &&
      Number(pagos[0].monto) === Number(monto) &&
      !pagos[0].cancela,
    `un pago a cuenta de ${monto}, sin cancelar la OC (${JSON.stringify(pagos)})`,
  );
  const p = await pendiente("FACTURA_REGISTRADA_PARA_PAGAR", oc.id);
  comprobar(
    p?.estado === "ABIERTO" && /adelanto/.test(p.motivo ?? ""),
    `Contabilidad tiene el pendiente abierto con el motivo (${p?.estado})`,
  );
  await dialogo.waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
  await ir(tes, "/tesoreria/por-pagar");
  const despues = tes.locator(
    `#compras-a-cuenta [data-compra-a-cuenta="${oc.numero}"]`,
  );
  const dice = (await despues.count()) ? limpio(await despues.innerText()) : "";
  comprobar(
    /pagado a cuenta/.test(dice) && /sin esperar a Contabilidad/.test(dice),
    `la fila dice lo pagado a cuenta y quién siguió sin esperar: «${dice.slice(0, 200)}»`,
  );
  if (await despues.count())
    await capturar(
      tes,
      `compras-sin-esperar-${ancho}-06-tesoreria-pagada.png`,
      despues,
    );

  // Contabilidad registra una factura parcial por menos de lo pagado: la toma, la OC sigue
  // en la lista con el resto por facturar, y la fila lo dice.
  const parcial = await registrarFacturaParcial(oc, ancho, 40);
  await ir(tes, "/tesoreria/por-pagar");
  const conParcial = tes.locator(
    `#compras-a-cuenta [data-compra-a-cuenta="${oc.numero}"]`,
  );
  const linea = (await conParcial.locator("[data-factura-parcial]").count())
    ? limpio(await conParcial.locator("[data-factura-parcial]").innerText())
    : "";
  comprobar(
    linea.includes(parcial) &&
      /tomó S\/ 40\.00 de lo pagado a cuenta/.test(linea) &&
      /factura del resto/.test(linea),
    `tras la factura parcial, la OC sigue con lo que tomó y lo que falta: «${linea}»`,
  );
  const sigue = await pendiente("FACTURA_REGISTRADA_PARA_PAGAR", oc.id);
  comprobar(
    sigue?.estado === "ABIERTO",
    `el pendiente sigue abierto hasta la factura del resto (${sigue?.estado})`,
  );
  if (await conParcial.count())
    await capturar(
      tes,
      `compras-sin-esperar-${ancho}-06b-tesoreria-factura-parcial.png`,
      conParcial,
    );
  // Lo que la factura parcial cubre se paga por ella: a cuenta, solo lo que falta facturar (el pago doble que vieron los auditores).
  const [cuenta] = await consulta(
    `select round(public.total_orden_compra($1) - 40 - (100 - 40), 2)::numeric as tope`,
    [oc.id],
  );
  const tope = `S/ ${Number(cuenta.tope).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cabecera = (await conParcial.count())
    ? limpio(await conParcial.innerText())
    : "";
  comprobar(
    cabecera.includes(`Falta pagar ${tope}`),
    `la fila dice lo que le falta pagar a la OC (${tope})`,
  );
  await conParcial.locator(`[data-pagar-compra="${oc.numero}"]`).click();
  const ventana = tes
    .locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])')
    .last();
  await ventana.waitFor({ timeout: 10000 });
  const enLaVentana = limpio(await ventana.innerText());
  comprobar(
    enLaVentana.includes(`A cuenta, hasta ${tope}`) &&
      enLaVentana.includes(parcial) &&
      /La parcial ya está cubierta/.test(enLaVentana),
    `la ventana dice la factura parcial, ya cubierta, y el tope junto al importe: «${enLaVentana.slice(0, 260)}»`,
  );
  comprobar(
    (await ventana.locator('input[name="monto"]').getAttribute("max")) ===
      Number(cuenta.tope).toFixed(2),
    "y el importe no deja pasar del tope",
  );
  await tes.keyboard.press("Escape");
  await ventana.waitFor({ state: "detached", timeout: 10000 }).catch(() => {});

  // Anular el pago a cuenta, con clic: la ventana va por un solo camino y la base lo anula.
  const [suPago] = await consulta(
    `select id::text from public.pagos_orden_compra where orden_compra_id = $1 and anulado_en is null and creado_en >= $2 order by creado_en limit 1`,
    [oc.id, desde],
  );
  await conParcial.locator(`[data-anular-pago-compra="${suPago.id}"]`).click();
  const anular = tes
    .locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])')
    .last();
  await anular.waitFor({ timeout: 10000 });
  comprobar(
    (await anular.locator('input[type="radio"]').count()) === 0,
    "anular un pago a cuenta no pide elegir qué pasó",
  );
  await anular
    .locator('[name="motivo"]')
    .fill("Salió de otra cuenta: se registra bien");
  await anular.locator('button[type="submit"]').last().click();
  const anulado = await hasta(
    async () =>
      (
        await consulta(
          `select anulado_en is not null as si from public.pagos_orden_compra where id = $1`,
          [suPago.id],
        )
      )[0].si,
    (si) => si === true,
  );
  comprobar(anulado === true, "el pago a cuenta queda anulado en la base");
  const aviso = limpio(
    await tes
      .locator('[role="status"]')
      .allInnerTexts()
      .then((x) => x.join(" ")),
  );
  comprobar(
    /Pago a cuenta anulado/.test(aviso),
    `y la pantalla lo dice: «${aviso.slice(0, 200)}»`,
  );
  // Sin ese pago, la parcial vuelve a esperar sus S/ 40 de la OC, y la fila lo dice con la cifra.
  await ir(tes, "/tesoreria/por-pagar");
  const sinPago = tes.locator(
    `#compras-a-cuenta [data-compra-a-cuenta="${oc.numero}"]`,
  );
  const lineaSin = (await sinPago.locator("[data-factura-parcial]").count())
    ? limpio(await sinPago.locator("[data-factura-parcial]").innerText())
    : "";
  comprobar(
    /Espera de esta OC S\/ 40\.00/.test(lineaSin),
    `la fila dice lo que la parcial espera de la OC: «${lineaSin}»`,
  );
  const [falta] = await consulta(
    `select round(public.total_orden_compra($1), 2)::numeric as t`,
    [oc.id],
  );
  const todo = `S/ ${Number(falta.t).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cabeceraSin = limpio(await sinPago.innerText());
  comprobar(
    cabeceraSin.includes(`Total ${todo}`) &&
      !cabeceraSin.includes("Falta pagar"),
    `y que le falta su total (${todo}), dicho una sola vez`,
  );
}

/** La factura parcial que registra Contabilidad, con su sesión y su PDF en Storage. */
async function registrarFacturaParcial(oc, ancho, total) {
  const id = await usuario("contabilidad");
  const numero = `F001-${ancho === 390 ? "7390" : "7440"}`;
  const [fila] = await consulta(
    `select p.razon_social, p.numero_documento, o.moneda, o.condicion_pago, coalesce(o.dias_credito, 0) as dias from public.ordenes_compra_materiales o
       join public.proveedores p on p.id = o.proveedor_id where o.id = $1`,
    [oc.id],
  );
  const factura = (await consulta("select gen_random_uuid()::text as id"))[0]
    .id;
  const ruta = `adquisiciones/${factura}/comprobante.pdf`;
  await consulta(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('comprobantes-financieros', $1, $2::uuid, $2, '{"mimetype": "application/pdf", "size": 2048}')`,
    [ruta, id],
  );
  await base.query("begin");
  try {
    await base.query(
      `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
      [JSON.stringify({ sub: id, role: "authenticated" }), id],
    );
    await base.query("set local role authenticated");
    await base.query(
      `insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
       values ($1, 'FACTURA_COMPRA', $2, $3, $4, current_date, current_date + $7::int, $5, $6, $8)`,
      // La factura va en la condición de la OC: al crédito, con su vencimiento.
      [
        factura,
        fila.razon_social,
        fila.numero_documento,
        numero,
        fila.moneda,
        total,
        fila.condicion_pago === "CREDITO" ? fila.dias : 0,
        fila.condicion_pago,
      ],
    );
    await base.query(
      `insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values ($1, $2, true)`,
      [factura, oc.id],
    );
    await base.query(
      `update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = $2 where id = $1`,
      [factura, ruta],
    );
    await base.query("commit");
  } catch (e) {
    await base.query("rollback");
    throw e;
  }
  return numero;
}

// ------------------------------------------------------------ 4. Gerencia aprueba la OS sin cuenta
async function aprobarSinCuenta(ancho, os) {
  console.log(
    `\n— ${ancho} px · Gerencia aprueba la ${os.numero} sin la cuenta del proveedor`,
  );
  const ger = await sesion("gerencia", ancho);
  await ir(ger, "/compras/aprobacion");
  const tarjeta = ger.locator(`#OS-${os.id}`);
  comprobar((await tarjeta.count()) === 1, `la ${os.numero} está por aprobar`);
  if ((await tarjeta.count()) === 0) return;
  const nota = limpio(
    await tarjeta.locator("[data-sin-cuenta-proveedor]").innerText(),
  );
  comprobar(
    /puedes aprobarla igual con un motivo/.test(nota),
    `la tarjeta dice que se puede aprobar con un motivo: «${nota.slice(0, 160)}»`,
  );
  // El motivo va en la misma tarjeta, junto a «Aprobar sin la cuenta», sin ventana.
  const form = tarjeta.locator(
    `form[data-aprobar-sin-cuenta-form="${os.numero}"]`,
  );
  comprobar(
    (await form.count()) === 1,
    "la tarjeta pide el motivo junto al botón, sin ventana",
  );
  if ((await form.count()) === 0) return;
  const aprobar = form.locator(`[data-aprobar-sin-cuenta="${os.numero}"]`);
  comprobar(await aprobar.isEnabled(), "«Aprobar sin la cuenta» está activo");
  const campo = form.locator('input[name="motivo_para_seguir"]');
  const describe = (await campo.getAttribute("aria-describedby")) ?? "";
  comprobar(
    describe.split(" ").includes(`sin-cuenta-${os.id}`),
    "el campo lo describe el aviso de la tarjeta",
  );
  await sinDesborde(ger, "Aprobación de compras");
  await campo.fill("El servicio es urgente; el proveedor envía su cuenta hoy");
  await capturar(
    ger,
    `compras-sin-esperar-${ancho}-07-gerencia-tarjeta.png`,
    form,
  );
  await aprobar.click();
  const aprobada = await hasta(
    async () =>
      (
        await consulta(
          `select aprobacion from public.ordenes_servicio where id = $1`,
          [os.id],
        )
      )[0].aprobacion,
    (a) => a === "APROBADA",
  );
  comprobar(aprobada === "APROBADA", "la OS queda aprobada");
  const p = await pendiente("CUENTA_BANCARIA_PARA_APROBAR", os.id);
  comprobar(
    p?.estado === "ABIERTO" && /urgente/.test(p.motivo ?? ""),
    `Logística tiene el pendiente abierto con el motivo (${p?.estado})`,
  );
}

// ============================================================ el recorrido
try {
  if (PARTES.has("instante")) {
    await seDescuentaAlInstante(ANCHOS[0], aCuenta[0]);
    await cerrarSesiones();
  }
  if (PARTES.has("pagar")) await pagarLasFacturasDelRuc(aCuenta[conInstante]);
  for (const [i, ancho] of ANCHOS.entries()) {
    if (PARTES.has("recibir")) await recibir(ancho, porRecibir[i]);
    if (PARTES.has("pagar"))
      await pagarACuenta(ancho, aCuenta[conInstante + i]);
    if (PARTES.has("aprobar")) await aprobarSinCuenta(ancho, osPorAprobar[i]);
    await cerrarSesiones();
  }
  console.log("");
  const distintos = [...new Set(errores)];
  comprobar(
    distintos.length === 0,
    `sin errores en la consola del navegador (${distintos.length})`,
  );
  for (const e of distintos.slice(0, 8)) console.log(`      · ${e}`);
} catch (e) {
  console.error(`\nLa prueba se cortó: ${e.stack ?? e}`);
  fallas.push(`se cortó: ${String(e).split("\n")[0]}`);
} finally {
  await navegador.close();
  await base.end();
}

console.log(
  fallas.length
    ? `\n${fallas.length} comprobaciones fallaron:\n${fallas.map((f) => `  · ${f}`).join("\n")}`
    : "\nTodo pasa.",
);
process.exit(fallas.length ? 1 : 0);
