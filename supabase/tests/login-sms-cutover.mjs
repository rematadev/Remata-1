// Run only against the disposable local DB with the login-SMS schema applied:
// node supabase/tests/login-sms-cutover.mjs supabase_db_remata-cutover-local-6421
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [container, ...extra] = process.argv.slice(2);
if (container !== 'supabase_db_remata-cutover-local-6421' || extra.length) {
  throw new Error('Supply the designated disposable DB container explicitly.');
}
const migration = readFileSync(new URL('../migrations/20270121100000_login_sms_equipo.sql', import.meta.url), 'utf8');
const snapshots = [...migration.matchAll(/^insert into private\.sesiones_login_aprobadas\([\s\S]*?;/gm)];
if (snapshots.length !== 1) throw new Error('Expected exactly one top-level cutover statement.');

const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-X', '-q', '-w', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
  encoding: 'utf8',
  input: `
begin;
do $$begin
  if exists (select 1 from auth.sessions) then
    raise exception 'The disposable database must start without sessions';
  end if;
end$$;

create temp table cutover_cases (
  n integer primary key, label text, password text, exclusion text, survives boolean
);
insert into cutover_cases values
  (1, 'old with password', 'fixture', null, true),
  (2, 'old with null password', null, null, true),
  (3, 'old with empty password', '', null, true),
  (4, 'old at expiration boundary', 'fixture', 'expired', false),
  (5, 'old from deleted account', 'fixture', 'deleted', false),
  (6, 'old from banned account', 'fixture', 'banned', false),
  (7, 'old from moderated account', 'fixture', 'moderated', false),
  (8, 'old without username', 'fixture', 'unnamed', false);

insert into auth.users (id, phone, encrypted_password, deleted_at, banned_until)
  select md5('cutover-user-' || n)::uuid, '5917106420' || n, password,
    case when exclusion = 'deleted' then now() end,
    case when exclusion = 'banned' then now() + interval '1 day' end
  from cutover_cases;
insert into public.usuarios (id, telefono, nombre_completo, nombre_usuario, es_vendedor)
  select md5('cutover-user-' || n)::uuid, '7106420' || n, 'Prueba de corte',
    case when exclusion is distinct from 'unnamed' then 'cutover' || n end, false
  from cutover_cases;
insert into moderacion.cuentas (usuario_id, estado)
  select md5('cutover-user-' || n)::uuid, 'en_revision' from cutover_cases where exclusion = 'moderated';
insert into auth.sessions (id, user_id, not_after)
  select md5('cutover-old-' || n)::uuid, md5('cutover-user-' || n)::uuid,
    case when exclusion = 'expired' then now() when n = 2 then now() + interval '1 day' end
  from cutover_cases;

${snapshots[0][0]}

insert into auth.sessions (id, user_id)
  select md5('cutover-new-' || n)::uuid, md5('cutover-user-' || n)::uuid from cutover_cases where survives;

-- Verify through the token hook, including repeated refreshes of later sessions.
do $$
declare
  probe record;
  claims jsonb;
  actual jsonb;
  failures text[] := '{}';
  checked integer := 0;
begin
  for probe in
    select label, md5('cutover-user-' || n)::uuid as usuario, md5('cutover-old-' || n)::uuid as sesion,
      case when survives then 'authenticated' else 'remata_pendiente' end as expected
    from cutover_cases
    union all
    select 'new session after ' || label, md5('cutover-user-' || n)::uuid, md5('cutover-new-' || n)::uuid,
      'remata_pendiente' from cutover_cases where survives
  loop
    claims := jsonb_build_object('session_id', probe.sesion, 'role', 'authenticated', 'aud', 'authenticated');
    for intento in 1..2 loop
      actual := public.login_access_token_hook(jsonb_build_object(
        'user_id', probe.usuario, 'authentication_method', 'token_refresh', 'claims', claims));
      checked := checked + 1;
      if actual is distinct from jsonb_build_object('claims', claims || jsonb_build_object('role', probe.expected)) then
        failures := array_append(failures, format('%s (refresh %s): expected %s, got %s',
          probe.label, intento, probe.expected, actual #>> '{claims,role}'));
      end if;
    end loop;
  end loop;
  if cardinality(failures) > 0 then
    raise exception '% of % cutover checks failed: %', cardinality(failures), checked, array_to_string(failures, '; ');
  end if;
  raise notice '% cutover checks passed', checked;
end$$;
rollback;
`,
});
if (result.error) throw result.error;
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exitCode = result.status ?? 1;
