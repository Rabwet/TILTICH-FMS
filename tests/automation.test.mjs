import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { today, day } from '../domain.mjs'
test('Private database workflows, isolation, forecasts, owner postings and sensor dedupe', async () => {
  const db = new PGlite()
  try {
    await db.exec(
      'create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create schema storage;create table storage.objects(name text,bucket_id text);grant usage on schema storage to service_role;grant select on storage.objects to service_role;',
    )
    for (const file of [
      'supabase/migrations/202612200001_tiltich.sql',
      'supabase/migrations/20261221112844_farm_automation.sql',
    ])
      await db.exec(readFileSync(file, 'utf8'))
    const q = async (sql, params = []) => (await db.query(sql, params)).rows
    const run = async (op, p = {}) =>
      (await q('select public.tiltich_automation($1,$2) as r', [op, p]))[0].r
    let seq = 0
    async function add(b) {
      seq++
      await q("insert into public.farm_log values ($1,$2,'Owner',$3,$4,0,null)", [seq, 'm' + seq, b.id, b])
    }
    const cow = { kind: 'cow', name: 'A', id: 'C01', status: 'Active' }
    await add(cow)
    await add({ ...cow, id: 'C02' })
    await add({
      kind: 'event',
      cow: 'C01',
      event: 'Insemination',
      date: day(today(), -30),
      check: today(),
      id: 'E1',
    })
    for (let i = 1; i <= 14; i++)
      await add({
        kind: 'milk',
        date: day(today(), -i),
        session: 'AM',
        yields: [{ cow: 'C01', litres: i < 8 ? 0 : 12 }],
        id: 'M' + i,
      })
    await add({ kind: 'weight', kg: 920, date: today(), id: 'WT' })
    await add({
      kind: 'harvest',
      date: today(),
      product: 'Beans',
      enterprise: 'Crops',
      plot: 'P',
      sold: 10,
      home: 2,
      id: 'H',
    })
    await add({ kind: 'block', id: 'B1', interval: 10 })
    await db.exec(
      "insert into storage.objects values ('inbox/test.jpg','tiltich-receipts');insert into farm_ops.sensors(sensor,plot,low_pct,reset_pct,enabled) values ('sim','P',20,30,true);set role service_role;",
    )
    await run('refresh')
    await run('refresh')
    const herd = await q('select * from farm_ops.herd order by id')
    assert.equal(herd.length, 2)
    assert(herd[0].follow_up)
    assert.match(herd[0].breeding, /outstanding/)
    assert.equal(herd[0].session_yields.AM.last_7d_mean_l, 0)
    assert.match(herd[0].next_step, /feed/)
    assert.deepEqual(herd[1].session_yields, {})
    assert.equal(
      (await q("select details->>'state' state from farm_ops.harvest_ledger"))[0].state,
      'Awaiting sale price',
    )
    await add({
      kind: 'harvest',
      date: today(),
      id: 'H',
      product: 'Beans',
      sold: 10,
      price: 13.75,
      home: 2,
    })
    await run('refresh')
    assert.deepEqual(
      (await q('select details from farm_ops.harvest_ledger')).map((x) => x.details.sales_kes),
      [137.5],
    )
    const events = async (n, pct) =>
      run('sensor', { sensor: 'sim', observed: new Date(Date.now() - n * 1000).toISOString(), pct })
    await events(60, 10)
    await events(55, 10)
    await events(54, 24)
    assert((await events(80, 40)).ignored)
    await events(50, 32)
    await events(49, 15)
    assert.equal((await q("select * from farm_ops.jobs where topic='alerts'")).length, 2)
    const job = await run('claim', { topic: 'receipt' })
    assert(job.token)
    assert.deepEqual(await run('claim', { topic: 'receipt' }), {})
    const finish = {
      id: job.id,
      token: job.token,
      state: 'done',
      record: { rev: seq, row: { kind: 'draft', id: job.id, name: 'Test', review: 'Pending' } },
      result: {},
    }
    assert((await run('finish', { ...finish, record: { ...finish.record, rev: 1 } })).conflict)
    assert((await run('finish', finish)).ok)
    assert((await run('finish', finish)).expired)
    await db.exec('reset role;set role anon;')
    await assert.rejects(() => run('refresh'), /permission denied/)
    await assert.rejects(() => q('select * from farm_ops.herd'), /permission denied/)
  } catch (e) {
    throw Error(
      e.message +
        ' ' +
        (e.where || '') +
        ' ' +
        (e.position || '') +
        ' ' +
        (e.stack || '')
          .split('\n')
          .filter((l) => l.includes('test.mjs'))
          .join(' '),
    )
  } finally {
    await db.close()
  }
})
