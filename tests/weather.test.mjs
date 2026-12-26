import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { day, today } from '../domain.mjs'
import { endpoint, operations } from '../supabase/functions/tiltich-operations/engine.mjs'
import {
  readWeather,
  refreshWeather,
  weatherAdvice,
} from '../supabase/functions/tiltich-operations/weather.mjs'

const site = { latitude: 0, longitude: -35.5, api_mode: 'noncommercial' }
const sample = () => ({
  current: {
    time: Math.floor(Date.now() / 1000),
    interval: 900,
    temperature_2m: 18,
    relative_humidity_2m: 61,
    precipitation: 0,
    weather_code: 2,
    wind_speed_10m: 12,
    wind_direction_10m: 270,
    wind_gusts_10m: 22,
  },
  daily: {
    time: [0, 1].map((i) => Date.parse(day(today(), i) + 'T00:00:00+03:00') / 1000),
    precipitation_sum: [1.5, 3],
    temperature_2m_min: [9, 10],
    temperature_2m_max: [22, 27],
  },
})

test('Open-Meteo access, private coordinates, dates and validation', async () => {
  const observed = []
  const request = async (url, init) => {
    observed.push(new URL(url))
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers, undefined)
    return Response.json(sample())
  }
  const reading = await readWeather({ ...site, name: 'Private name' }, 'key', request)
  assert.equal(observed[0].hostname, 'api.open-meteo.com')
  assert.equal(observed[0].searchParams.get('latitude'), '0')
  assert.equal(observed[0].searchParams.has('apikey'), false)
  assert.equal(observed[0].searchParams.has('name'), false)
  assert.equal(reading.current.temperature_c, 18)
  assert.equal(reading.daily[0].date, today())
  await readWeather({ ...site, api_mode: 'commercial' }, 'key', request)
  assert.equal(observed[1].hostname, 'customer-api.open-meteo.com')
  assert.equal(observed[1].searchParams.get('apikey'), 'key')
  await assert.rejects(readWeather({ ...site, latitude: 91 }, '', request))
  await assert.rejects(readWeather({ ...site, api_mode: 'commercial' }, '', request))
  assert.equal(observed.length, 2)
  for (const mutate of [
    (d) => (d.current.time -= 4000),
    (d) => (d.current.temperature_2m = null),
    (d) => (d.daily.time[1] = 0),
    (d) => (d.daily.precipitation_sum[0] = null),
  ]) {
    const d = sample()
    mutate(d)
    await assert.rejects(readWeather(site, '', async () => Response.json(d)))
  }
  const cached = { status: 'current', forecast: reading.daily }
  assert.equal(weatherAdvice({ ...cached, status: 'stale' }, today()), null)
  let result
  const { handle } = operations(
    () => '',
    async (url, init) => {
      if (url.endsWith('/tiltich_weather')) return Response.json([cached])
      result = JSON.parse(init.body).p.result
      return Response.json({ ok: true })
    },
  )
  await handle({ topic: 'crops', item: { id: 'a', kind: 'block' }, payload: { date: today() } })
  assert.equal(result.forecast.rain_mm, 4.5)
  assert.equal(result.forecast.max_c, 27)
})

test('A runner or sensor outside the internal scheduler cannot request updates', async () => {
  const token = 'a'.repeat(32)
  for (const header of ['X-Tiltich-Runner', 'X-Tiltich-Sensor']) {
    const req = new Request('https://example.invalid', {
      method: 'POST',
      headers: { [header]: token },
      body: '{"action":"weather"}',
    })
    assert.equal(
      (
        await endpoint(
          req,
          () => token,
          () => assert.fail(),
        )
      ).status,
      403,
    )
  }
})

test('Private weather storage, independent updates, failed sites, stale data and moved locations', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema farm_ops; grant usage on schema farm_ops to service_role;
      create schema cron; create function cron.schedule(text,text,text) returns int language sql as 'select 1';`)
    await db.exec(readFileSync('supabase/migrations/20261221165020_farm_weather.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261221172412_weather_free_default.sql', 'utf8'))
    const q = async (s, p = []) => (await db.query(s, p)).rows
    const rpc = async (op, p = {}) =>
      (await q('select public.tiltich_weather($1,$2) as result', [op, p]))[0].result
    assert.equal((await q('select farm_ops.weather_tick() as job'))[0].job, null)
    await q(`insert into farm_ops.weather_sites(name,kind,target,latitude,longitude,api_mode,enabled) values
      ('A','block','A1',0,10,default,true),('B','farm',null,1,11,'noncommercial',true),
      ('C','farm',null,2,12,'commercial',true),('D','plot',null,3,13,'noncommercial',false)`)
    await assert.rejects(
      q(
        "insert into farm_ops.weather_sites(name,kind,latitude,longitude,api_mode) values ('X','farm',0,181,'commercial')",
      ),
    )
    for (const role of ['anon', 'authenticated']) {
      await q('set role ' + role)
      await assert.rejects(rpc('current'))
      await assert.rejects(q('select * from farm_ops.weather_sites'))
      await q('reset role')
    }
    await q('set role service_role')
    const summary = await refreshWeather(
      rpc,
      () => undefined,
      async (url) =>
        new URL(url).searchParams.get('longitude') === '10'
          ? Response.json(sample())
          : new Response(null, { status: 503 }),
    )
    assert.deepEqual(summary, { action: 'weather', state: 'review', updated: 1, failed: 2 })
    assert.deepEqual(await rpc('claim'), [])
    const readings = await rpc('current')
    assert.deepEqual(
      readings.map((r) => r.status),
      ['current', 'unavailable', 'key_required'],
    )
    assert.equal('latitude' in readings[0], false)
    assert.equal((await rpc('current', { target: 'A1' }))[0].conditions.humidity_pct, 61)
    await q('reset role')
    await q(
      "update farm_ops.weather_sites set attempted_at=null, observed_at=now()-interval '1 hour' where name='A'",
    )
    assert.equal((await rpc('current'))[0].status, 'stale')
    const [lease] = await rpc('claim')
    await rpc('finish', { id: lease.id, ticket: lease.ticket, failure: 'unavailable' })
    assert.equal((await rpc('current'))[0].conditions.temperature_c, 18)
    await q("update farm_ops.weather_sites set attempted_at=null where name='A'")
    const [old] = await rpc('claim')
    await q("update farm_ops.weather_sites set latitude=5 where name='A'")
    assert.equal((await rpc('finish', { ...old, failure: 'unavailable' })).saved, false)
    assert.equal((await rpc('current'))[0].conditions, null)
  } finally {
    await db.close()
  }
})
