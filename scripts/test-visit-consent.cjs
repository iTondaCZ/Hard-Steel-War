// Isolated PostgreSQL. Uses the same local PGlite installation as test-roadmap-security.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = path.join(__dirname, '../tmp/roadmap-security');
const installed = path.join(base, 'node_modules/@electric-sql/pglite');
const { PGlite } = require(fs.existsSync(installed) ? installed : path.join(base, 'package/dist/index.cjs'));
const sql = name => fs.readFileSync(path.join(__dirname, '../supabase', name + '.sql'), 'utf8');

async function test() {
  const db = new PGlite();
  const scalar = async query => (await db.query('select ' + query)).rows[0].result;
  try {
    await db.exec(`create role anon; create role authenticated;
      create schema cron;
      create table cron.job (name text, schedule text, command text);
      create function cron.schedule(text,text,text) returns void language sql as
        $$ insert into cron.job values ($1,$2,$3) $$;`);
    await db.exec(sql('migrations/202611100001_visit_tracking'));
    await db.exec(`insert into public.hsw_visits values (gen_random_uuid(), now() - interval '100 days','direct','mobile','cs')`);
    await db.exec(sql('migrations/20261216000100_visit_consent'));
    const record = (version = '1', day = 'current_date', provider = 'google', id = 'gen_random_uuid()') =>
      `select public.record_hsw_visit_v2(${id},${version}::smallint,${day},'search','${provider}','news','mobile','sk','cs','chrome','android','xs','web')`;
    const id = "'10000000-0000-4000-8000-000000000001'";
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.exec('select * from public.hsw_visits'), /permission denied/);
      await assert.rejects(db.exec("select public.record_hsw_visit(gen_random_uuid(),'direct','mobile','cs')"), /permission denied/);
      await assert.rejects(db.exec(record('null')), /Invalid visit/);
      await assert.rejects(db.exec(record('2')), /Invalid visit/);
      await assert.rejects(db.exec(record('1','current_date - 366')), /Invalid visit/);
      await assert.rejects(db.exec(record('1','current_date + 1')), /Invalid visit/);
      await assert.rejects(db.exec(record('1','current_date','arbitrary.domain')), /check constraint/);
      await db.exec(record('1','current_date','google',id));
      await db.exec('reset role');
    }
    const count = () => scalar('count(*)::int as result from public.hsw_visits');
    assert.equal(await count(), 2);
    await db.exec("update public.hsw_visits set created_at=now() - interval '91 days' where consent_version=1");
    await db.exec(record() + ' from generate_series(1,65)');
    assert.equal(await count(), 62);
    await db.exec(await scalar('command as result from cron.job'));
    assert.equal(await count(), 61);
    assert.equal(await scalar('count(*)::int as result from public.hsw_visits where consent_version is null'), 1);
    const reports = await db.exec(sql('visit-report'));
    assert.equal(reports[0].rows.length, 30);
    assert.ok(reports[1].rows.some(r => r.hodnota === 'google' && Number(r.navstevy) === 60));
    console.log('PASS visit migration, permissions, consent, validation, deduplication, cap, retention and reports');
  } finally { await db.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
