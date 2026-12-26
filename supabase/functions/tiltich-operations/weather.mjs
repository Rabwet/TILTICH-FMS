import { day, round, today } from '../../../domain.mjs'

const current = [
  'temperature_2m',
  'relative_humidity_2m',
  'precipitation',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
]
const daily = ['precipitation_sum', 'temperature_2m_min', 'temperature_2m_max']
const inRange = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi
const localDate = (unix) => new Date((unix + 3 * 3600) * 1000).toISOString().slice(0, 10)

export async function readWeather(site, apiKey, fetcher = fetch) {
  if (!inRange(site.latitude, -90, 90) || !inRange(site.longitude, -180, 180))
    throw Error('Invalid weather location')
  const commercial = site.api_mode === 'commercial'
  if (commercial ? !apiKey : site.api_mode !== 'noncommercial') throw Error('Missing weather access')
  const url = new URL(
    commercial ? 'https://customer-api.open-meteo.com/v1/forecast' : 'https://api.open-meteo.com/v1/forecast',
  )
  url.search = new URLSearchParams({
    latitude: String(site.latitude),
    longitude: String(site.longitude),
    timezone: 'Africa/Nairobi',
    timeformat: 'unixtime',
    forecast_days: '2',
    current: current.join(','),
    daily: daily.join(','),
    temperature_unit: 'celsius',
    precipitation_unit: 'mm',
    wind_speed_unit: 'kmh',
  }).toString()
  if (commercial) url.searchParams.set('apikey', apiKey)
  const res = await fetcher(url.href, { redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw Error('Weather request failed')
  const { current: c, daily: d } = await res.json()
  const now = Date.now() / 1000
  if (
    !inRange(c?.time, now - 2700, now + 300) ||
    !inRange(c.interval, 1, 3600) ||
    !current.every((k) => Number.isFinite(c[k])) ||
    !inRange(c.relative_humidity_2m, 0, 100) ||
    c.precipitation < 0 ||
    c.wind_speed_10m < 0 ||
    c.wind_gusts_10m < 0 ||
    !inRange(c.wind_direction_10m, 0, 360) ||
    !inRange(c.weather_code, 0, 99) ||
    !['time', ...daily].every(
      (k) => Array.isArray(d?.[k]) && d[k].length === 2 && d[k].every(Number.isFinite),
    )
  )
    throw Error('Invalid or stale weather')
  const forecast = d.time.map((time, i) => {
    const date = localDate(time)
    const rain_mm = d.precipitation_sum[i],
      min_c = d.temperature_2m_min[i],
      max_c = d.temperature_2m_max[i]
    if (date !== day(today(), i) || min_c > max_c || rain_mm < 0) throw Error('Invalid weather forecast')
    return { date, rain_mm, min_c, max_c }
  })
  return {
    current: {
      time: c.time,
      interval_seconds: c.interval,
      temperature_c: c.temperature_2m,
      humidity_pct: c.relative_humidity_2m,
      precipitation_mm: c.precipitation,
      wind_kmh: c.wind_speed_10m,
      wind_degrees: c.wind_direction_10m,
      gust_kmh: c.wind_gusts_10m,
      weather_code: c.weather_code,
    },
    daily: forecast,
  }
}

export function weatherAdvice(site, date) {
  const d = site?.forecast
  if (
    site?.status !== 'current' ||
    !Array.isArray(d) ||
    d.length !== 2 ||
    !d.every((r, i) => r?.date === day(date, i) && [r.rain_mm, r.min_c, r.max_c].every(Number.isFinite))
  )
    return null
  return {
    source: 'Open-Meteo',
    day: date,
    rain_mm: round(d[0].rain_mm + d[1].rain_mm),
    min_c: Math.min(d[0].min_c, d[1].min_c),
    max_c: Math.max(d[0].max_c, d[1].max_c),
  }
}

export async function refreshWeather(rpc, env, fetcher) {
  const sites = await rpc('claim', {}, 'tiltich_weather')
  const apiKey = env('OPEN_METEO_API_KEY')?.trim()
  let updated = 0
  async function update(site) {
    const change = { id: site.id, ticket: site.ticket }
    if (site.api_mode === 'commercial' && !apiKey) change.failure = 'key_required'
    else {
      try {
        change.reading = await readWeather(site, apiKey, fetcher)
      } catch {
        // Never persist provider exceptions, URLs, coordinates or keys.
        change.failure = 'unavailable'
      }
    }
    const result = await rpc('finish', change, 'tiltich_weather')
    if (result.saved && change.reading) updated++
  }
  for (let i = 0; i < sites.length; i += 5) await Promise.allSettled(sites.slice(i, i + 5).map(update))
  const failed = sites.length - updated
  return { action: 'weather', state: failed ? 'review' : updated ? 'updated' : 'idle', updated, failed }
}
