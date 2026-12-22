-- La regla va en «Frena» o en lo aprobado (migración 20261230200000, entrega 7
-- del plan «áreas conectadas pero independientes»). Una persona —el
-- administrador del sistema, con su cuenta y `set local role authenticated`—
-- pone una regla solo en «Frena» o en el modo que se aprobó en el plan: para
-- esos dos se prepararon su candado y sus pantallas. Una entrega del sistema
-- (sin sesión) sigue libre. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA590', 'Taller prueba 590') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA590' \gset
select test.crear_usuario('Ada', 'Admin', 'admin590@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select set_config('prueba.admin', :'admin_id', true);

-- Las reglas del check salen del catálogo: una que avisa, una que espera y una
-- que se quitó, todas ya conectadas a su candado.
select codigo as avisa from public.reglas_entre_areas
 where gobernada and modo_aprobado = 'AVISA' and modo = 'AVISA' order by numero limit 1 \gset
select codigo as espera, dias_aprobados as dias from public.reglas_entre_areas
 where gobernada and modo_aprobado = 'ESPERA' and modo = 'ESPERA' order by numero limit 1 \gset
select codigo as se_quita from public.reglas_entre_areas
 where gobernada and modo_aprobado = 'SE_QUITA' and modo = 'SE_QUITA' order by numero limit 1 \gset

-- Como el administrador, por la API.
create or replace function pg_temp.cambiar(p_codigo text, p_modo text, p_dias integer, p_motivo text) returns void
language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform public.cambiar_regla_entre_areas(p_codigo, p_modo, p_dias, p_motivo);
  reset role;
end $$;

-- 1. Fuera del par, ni la cuenta del administrador.
select test.debe_fallar(
  format('select pg_temp.cambiar(%L, %L, null, %L)', :'avisa', 'SE_QUITA', 'Check 590: que se quite.'),
  'la que se aprobó para avisar no se quita', 'lo aprobado en el plan');
reset role;
select test.debe_fallar(
  format('select pg_temp.cambiar(%L, %L, 2, %L)', :'avisa', 'ESPERA', 'Check 590: que espere dos días.'),
  'ni espera', 'lo aprobado en el plan');
reset role;
select test.debe_fallar(
  format('select pg_temp.cambiar(%L, %L, null, %L)', :'espera', 'AVISA', 'Check 590: que avise.'),
  'la que se aprobó para esperar no pasa a avisar', 'lo aprobado en el plan');
reset role;
select test.afirmar(
  (select modo from public.reglas_entre_areas where codigo = :'avisa') = 'AVISA'
  and (select modo from public.reglas_entre_areas where codigo = :'espera') = 'ESPERA'
  and (select modo from public.reglas_entre_areas where codigo = :'se_quita') = 'SE_QUITA'
  and not exists (select 1 from public.reglas_entre_areas_cambios where motivo like 'Check 590:%'),
  'lo rechazado no cambió ninguna regla ni dejó historial');

-- 2. «Frena» y la vuelta a lo aprobado, sí; también los días de la que espera.
select pg_temp.cambiar(:'avisa', 'FRENA', null, 'Check 590: vuelve a frenar.');
select pg_temp.cambiar(:'avisa', 'AVISA', null, 'Check 590: vuelve a avisar.');
select pg_temp.cambiar(:'espera', 'ESPERA', :'dias'::integer + 1, 'Check 590: un día más de espera.');
select pg_temp.cambiar(:'espera', 'FRENA', null, 'Check 590: vuelve a frenar.');
select pg_temp.cambiar(:'espera', 'ESPERA', :'dias'::integer, 'Check 590: vuelve a sus días.');
select pg_temp.cambiar(:'se_quita', 'FRENA', null, 'Check 590: vuelve a frenar.');
select pg_temp.cambiar(:'se_quita', 'SE_QUITA', null, 'Check 590: se vuelve a quitar.');
select test.afirmar(
  (select modo from public.reglas_entre_areas where codigo = :'avisa') = 'AVISA'
  and (select modo = 'ESPERA' and dias_de_espera = :'dias'::integer from public.reglas_entre_areas where codigo = :'espera')
  and (select modo from public.reglas_entre_areas where codigo = :'se_quita') = 'SE_QUITA'
  and (select count(*) from public.reglas_entre_areas_cambios where motivo like 'Check 590:%') = 7,
  'el administrador la pone en «Frena», la devuelve a lo aprobado y cambia los días de la que espera, con su historial');

-- 3. La que alguien dejó fuera del par vuelve a «Frena» o a lo aprobado.
-- Se la deja así una entrega del sistema: sin sesión ni rol de la API.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', '', true);
select public.cambiar_regla_entre_areas(:'avisa', 'SE_QUITA', null, 'Check 590: una entrega del sistema la quita.');
select test.afirmar(
  (select modo from public.reglas_entre_areas where codigo = :'avisa') = 'SE_QUITA',
  'una entrega del sistema sí la lleva a otro modo: es la que prepara uno nuevo');
select pg_temp.cambiar(:'avisa', 'AVISA', null, 'Check 590: vuelve a lo aprobado.');
select test.afirmar(
  (select modo from public.reglas_entre_areas where codigo = :'avisa') = 'AVISA',
  'y el administrador la devuelve a lo aprobado');

-- 4. «Frena» entra siempre: también en la que se aprobó frenando y alguien
-- dejó en otro modo (decisión 6: si vuelve a frenar, vuelve lo de antes).
update public.reglas_entre_areas set modo_aprobado = 'FRENA', dias_aprobados = null, entrega = null where codigo = :'se_quita';
select pg_temp.cambiar(:'se_quita', 'FRENA', null, 'Check 590: vuelve a frenar como se aprobó.');
select test.afirmar(
  (select modo from public.reglas_entre_areas where codigo = :'se_quita') = 'FRENA',
  'la que se aprobó frenando y estaba quitada vuelve a «Frena»');
select test.debe_fallar(
  format('select pg_temp.cambiar(%L, %L, null, %L)', :'se_quita', 'SE_QUITA', 'Check 590: que se vuelva a quitar.'),
  'y de ahí no sale a otro modo', 'se aprobó para que siga frenando');
reset role;

rollback;
