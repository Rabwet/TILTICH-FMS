import React, { useEffect, useState } from 'react'
import { Sun, Moon, CloudSun, CloudMoon, Cloud, CloudRain, CloudFog, CloudLightning, ChevronDown, Wind, Droplets, Umbrella, RefreshCw } from 'lucide-react'
import { api } from './store'
import { fmt, num } from './common'
import { today } from '../domain.mjs'

function conditions(code, hour) {
  const night = hour < 6 || hour >= 19
  if (code === 0) return [night ? Moon : Sun, 'Clear']
  if (code <= 2) return [night ? CloudMoon : CloudSun, 'Partly cloudy']
  if (code === 3) return [Cloud, 'Overcast']
  if (code <= 48) return [CloudFog, 'Fog']
  if (code < 60) return [CloudRain, 'Drizzle']
  if (code >= 95) return [CloudLightning, 'Thunderstorms']
  if (code <= 67 || (code >= 80 && code <= 82)) return [CloudRain, 'Rain']
  return [Cloud, 'Precipitation']
}

// Multiple farm ledgers can open together. Share one in-flight weather read per account snapshot.
const inFlight = new WeakMap()
function readForecast(rows) {
  if(!inFlight.has(rows)) inFlight.set(rows, api("weather").finally(()=>inFlight.delete(rows)))
  return inFlight.get(rows)
}

// Only the Sites server can request these summaries. Do not persist them on a shared phone.
export function Weather({ ctx, kind, target, onSite }) {
  const [sites, set] = useState(null)
  const [selected, select] = useState('')
  const [expanded, expand] = useState(false)
  const [error, fail] = useState(false)
  const [attempt, tryAgain] = useState(0)
  const [time, tick] = useState(Date.now)
  const enabled = ctx.owner && ctx.cloud
  useEffect(() => {
    if (!enabled || ctx.offline) return
    let active = true, busy = false
    async function refresh() {
      if (busy || document.hidden) return
      busy = true
      try {
        const data = await readForecast(ctx.rows)
        if (!Array.isArray(data)) throw Error()
        if (active) { set(data); fail(false) }
      } catch {
        if (active) fail(true)
      } finally {
        busy = false
        if (active) tick(Date.now())
      }
    }
    refresh()
    const timer = setInterval(refresh, 300000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [enabled, ctx.offline, attempt])
  const list = (sites || []).filter(s => (!kind || s.kind === kind) && (!target || s.target===target))
  const site = list.find(s => s.name === selected) || list[0]
  useEffect(()=>{
    onSite?.(enabled && !ctx.offline && !error ? site : null)
  },[onSite,site,enabled,ctx.offline,error])
  if (!enabled) return null
  if (!site) {
    if (ctx.offline || (sites && !list.length)) return null
    return <div className="weather-wait" role="status">
      <Cloud size={18} />{error ? 'Weather unavailable' : 'Updating weather…'}
      {error && <button type="button" className="link" onClick={() => { fail(false); tryAgain(attempt + 1) }}>Retry</button>}
    </div>
  }
  const observed = Date.parse(site.observed_at)
  const c = Number.isFinite(observed) && site.conditions
  const old = !c || error || ctx.offline || site.status !== 'current' || time - observed > 2700000
  const local = new Date(observed + 10800000)
  const [Icon, label] = c ? conditions(c.weather_code, local.getUTCHours()) : [Cloud,'Awaiting weather']
  const stamp = c && local.toLocaleTimeString('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'})
  const forecast = (site.forecast || []).filter(d => d.date >= today())
  const rain = forecast.find(d => d.date === today())?.rain_mm
  return (
    <section className="weather" aria-label="Farm weather">
      <div className="weather-top">
        <div className="weather-place">
          <Icon size={32} />
          <div>
            <div className="weather-select">
              <select aria-label="Weather location" value={site.name} onChange={e=>select(e.target.value)}>
                {list.map(s=><option key={s.target || s.name} value={s.name}>{s.name}</option>)}
              </select>
              <ChevronDown size={15} />
            </div>
            <small>{label}</small>
          </div>
        </div>
        {c && <strong>{num(c.temperature_c)}°C</strong>}
        {c && <div className="weather-info">
          <span><Droplets />{num(c.humidity_pct)}% <span>humidity</span></span>
          <span><Wind />{num(c.wind_kmh)} km/h</span>
          {rain != null && !old && <span><Umbrella />{num(rain)} mm today</span>}
        </div>}
        <div className="weather-clock">
          {c && <small>{old ? 'Last reading · '+fmt(local.toISOString().slice(0,10),{day:'numeric',month:'short'})+' ' : ''}{stamp} EAT</small>}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
        </div>
        {error && !ctx.offline && <button type="button" className="icon" aria-label="Retry weather" onClick={()=>tryAgain(attempt+1)}><RefreshCw size={17}/></button>}
      </div>
      {!old && forecast.length > 0 && <>
        <button type="button" className="forecast-toggle" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          Forecast <ChevronDown size={15}/>
        </button>
        {expanded && <div className="forecasts">
          {forecast.map(d=><div key={d.date}>
            <b>{d.date === today() ? 'Today' : fmt(d.date,{weekday:'short',day:'numeric',month:'short'})}</b>
            <span>{num(d.min_c)}° – {num(d.max_c)}°C</span>
            <span>{num(d.rain_mm)} mm rain</span>
          </div>)}
        </div>}
      </>}
    </section>
  )
}
