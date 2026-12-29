import React, { useState } from 'react'
import { Plus, Sprout, CalendarDays, Check, ChevronRight, MapPin, Pencil, ArrowRight, FlaskConical, Shovel, RefreshCw, Wheat, CloudSun } from 'lucide-react'
import { byKind, today, round, seasons, seasonOf, careWindows, harvestEstimate, sum } from '../domain.mjs'
import { fmt, num, kes, PageTitle, Panel, Empty, Records, order, Export } from './common'
import { Weather } from './weather'
import { production, isCost, guidance, rotation, weatherAdvice } from './crop-report.mjs'
import './crops.css'

const margin = (x) => (x == null ? '—' : num(x) + '%')
const yieldKg = (x) => num(x) + ' kg'
const periodName = (s) => s.variety + ' · ' + fmt(s.planted)
function Metric({ name, value, sub }) {
  return (
    <div className="crop-stat">
      <small>{name}</small>
      <strong>{value}</strong>
      <small>{sub}</small>
    </div>
  )
}
function Money({ stats: s, area, finished }) {
  return (
    <Panel title={finished ? 'Production results' : 'Production to date'} cls="crop-money">
      <div className="crop-metrics">
        <Metric
          name="Output"
          value={yieldKg(s.kg)}
          sub={area ? num(round(s.kg / area)) + ' kg/acre' : 'All pickings'}
        />
        <Metric
          name="Production cost"
          value={kes(s.cost)}
          sub={s.perKg == null ? 'Per kg pending' : kes(s.perKg) + ' per kg'}
        />
        <Metric name="Sales received" value={kes(s.revenue)} sub={yieldKg(s.sold) + ' sold'} />
        <Metric
          name="Profit on sales"
          value={kes(s.profit)}
          sub={s.margin == null ? 'No margin yet' : margin(s.margin) + ' margin'}
        />
      </div>
      <div className="crop-inventory">
        <span>
          Home use <b>{yieldKg(s.home)}</b>
          {s.homeValue > 0 ? ' (' + kes(s.homeValue) + ')' : ''}
        </span>
        <span>
          Still in store <b>{yieldKg(s.stored)}</b>
        </span>
        {area > 0 && (
          <span>
            Cost per acre <b>{kes(round(s.cost / area))}</b>
          </span>
        )}
      </div>
      {s.unpriced > 0 && (
        <p className="warn">
          {yieldKg(s.unpriced)} sold without a price. Open the harvest to confirm the sale.
        </p>
      )}
      {s.unvalued > 0 && <p className="warn">Missing input values. Cost totals are incomplete.</p>}
      {s.unpaid > 0 && <p>{s.unpaid} unpaid expense(s) included at their recorded cost.</p>}
      {s.breakdown.length ? (
        <div className="cost-lines">
          {s.breakdown.map(([label, amount]) => (
            <div key={label}>
              <span>{label}</span>
              <span className="crop-bar">
                <i style={{ width: (s.cost ? (100 * amount) / s.cost : 0) + '%' }} />
              </span>
              <b>{kes(amount)}</b>
            </div>
          ))}
        </div>
      ) : (
        <p>No costs recorded. Add expenses, wages and stock use before relying on profit.</p>
      )}
      {s.excluded > 0 && (
        <p>{kes(s.excluded)} in inventory purchases excluded. Used stock is costed when issued.</p>
      )}
      <details>
        <summary>How this is calculated</summary>
      <p className="crop-note">
        Profit is received sales less recorded production costs. Margin divides that profit by sales. Home use
        and unsold produce carry no cash revenue. Count each cost once.
      </p>
      </details>
    </Panel>
  )
}

const stepLook = {
  'Review nutrition': ['Feed', FlaskConical],
  'Check weeds': ['Weeds', Shovel],
  'Recheck weeds': ['Recheck', RefreshCw],
}
const daysTo = (date) => Math.round((Date.parse(date) - Date.parse(today())) / 86400000)
function status(step, closed) {
  if (step.done) return ['done', 'Done']
  if (closed) return ['past', 'Not logged']
  if (step.waiting) return ['due', 'Waiting']
  if (step.activity !== 'Harvest' && step.last && today() > step.last) return ['late', 'Late']
  const wait = daysTo(step.date)
  if (wait > 0) return ['next', wait === 1 ? 'Tomorrow' : 'In ' + wait + ' days']
  return wait < -14 && !step.last ? ['past', 'Not logged'] : ['due', 'Due']
}

function Care({ ctx, season: s, farm, log }) {
  const [site, setSite] = useState(null)
  const [picked, pick] = useState(null)
  const weather = weatherAdvice(site, farm.id, ctx.offline)
  const guide = guidance(s)
  const estimate = harvestEstimate(s)
  const harvests = ctx.rows.filter((x) => x.kind === 'harvest' && seasonOf(x) === s.id)
  const plan = [
    ...careWindows(ctx.rows, s),
    {
      name: harvests.length ? 'Review next picking' : 'Check harvest',
      date: estimate?.first || s.harvest,
      last: estimate?.last,
      activity: 'Harvest',
      basis: estimate?.source || 'Recorded date',
    },
  ]
  const step =
    plan.find((p) => p.name === picked) ||
    plan.find((p) => !p.done && (p.waiting || (p.last || p.date) >= today())) ||
    plan[plan.length - 1]
  const harvest = step.activity === 'Harvest'
  const left = daysTo(s.harvest)
  const span = Date.parse(s.harvest) - Date.parse(s.planted)
  const done = span > 0 ? Math.min(100, Math.max(0, (100 * (Date.parse(today()) - Date.parse(s.planted))) / span)) : 100
  const rain = weather.days.reduce((total, d) => total + d.rain_mm, 0)
  return (
    <Panel
      title="Crop calendar"
      cls="crop-calendar"
      action={
        <b className="crop-pill">
          {s.end ? 'Closed' : left > 0 ? left + (left === 1 ? ' day' : ' days') + ' to harvest' : 'Harvest time'}
        </b>
      }
    >
      <div className="crop-progress" aria-hidden="true">
        <i style={{ width: done + '%' }} />
      </div>
      <div className="crop-dates">
        <small>Planted {fmt(s.planted)}</small>
        <small>Harvest {fmt(s.harvest)}</small>
      </div>
      <div className="step-rail">
        {plan.map((p) => {
          const [tone, label] = status(p, !!s.end)
          const [short, Icon] = stepLook[p.name] || ['Harvest', Wheat]
          return (
            <button
              key={p.name}
              className={'step-tab ' + tone}
              aria-pressed={p === step}
              onClick={() => pick(p.name)}
            >
              <span className="step-icon">{p.done ? <Check size={20} /> : <Icon size={20} />}</span>
              <b>{short}</b>
              <small>{label}</small>
            </button>
          )
        })}
      </div>
      <div className="step-card">
        <div>
          <b>{step.name}</b>
          <small>
            {step.waiting
              ? step.basis
              : fmt(step.date) + (step.last && step.last !== step.date ? ' – ' + fmt(step.last) : '')}
          </small>
        </div>
        {step.done ? (
          <button className="link" onClick={() => ctx.open('detail', step.done)}>
            View log
          </button>
        ) : (
          !s.end && (
            <button
              className="primary"
              onClick={() =>
                log(
                  harvest ? 'harvest' : 'fieldwork',
                  harvest ? {} : { activity: step.waiting ? 'Emergence' : step.activity },
                )
              }
            >
              {step.waiting ? 'Log emergence' : 'Log'}
            </button>
          )
        )}
        <details key={step.name}>
          <summary>Tips</summary>
          <p>{guide[harvest ? 2 : step.activity === 'Weeding' ? 0 : 1]}</p>
          <p>{step.basis}</p>
          <p>Follow soil-test advice, product labels and harvest intervals.</p>
        </details>
      </div>
      {!s.end && (
        <details className="crop-weather">
          <summary>
            <CloudSun size={18} />
            {!weather.days.length ? 'Weather' : rain ? num(round(rain)) + ' mm rain ahead' : 'Dry ahead'}
          </summary>
          <p>{weather.note}</p>
          <Weather ctx={ctx} kind="plot" target={farm.id} onSite={setSite} />
        </details>
      )}
    </Panel>
  )
}

function Rotation({ ctx, farm, history }) {
  const plan = rotation(farm, history, ctx.rows)
  return (
    <Panel title="What to plant next" cls="rotation">
      <p>{plan.note}</p>
      {plan.choices.map((c) => (
        <div key={c.crop} className="care-step">
          <Sprout size={20} />
          <div>
            <b>{c.crop}</b>
            <small>
              {c.family} · pH {c.min}–{c.max}
            </small>
            <p>{c.reason}</p>
          </div>
          <button className="link" onClick={() => ctx.open('planting', { plot: farm.id, variety: c.crop })}>
            Plan <ArrowRight size={15} />
          </button>
        </div>
      ))}
      <div className="farm-actions">
        <button className="secondary" onClick={() => ctx.open('soil', { plot: farm.id })}>
          Record soil condition
        </button>
        <button className="link" onClick={() => ctx.open('plot', farm)}>
          Edit region
        </button>
      </div>
      <p className="crop-note">
        Regional screening for Kenya. A previous crop cannot establish current soil fertility. Confirm the
        choice with local extension.
      </p>
    </Panel>
  )
}

function History({ ctx, farm, history, choose }) {
  const { rows, owner } = ctx
  const all = production(rows, farm.id)
  const dates = history.map((s) => ({ s, t: production(rows, farm.id, s.id) }))
  const between = production(rows, farm.id, 'between')
  const table = [
    [
      'Farm',
      'Crop',
      'Planted',
      'Closed',
      'Harvest kg',
      'Sold kg',
      'Home kg',
      'Stored kg',
      'Cost KES',
      'KES/kg',
      'Sales KES',
      'Profit KES',
      'Margin %',
    ],
    ...[...dates, { t: between }, { s: { variety: 'Farm total' }, t: all }].map(({ s, t }) => [
      farm.name,
      s?.variety || 'Between seasons',
      s?.planted,
      s?.end?.date,
      t.kg,
      t.sold,
      t.home,
      t.stored,
      t.cost,
      t.perKg,
      t.revenue,
      t.profit,
      t.margin,
    ]),
  ]
  return (
    <>
      {owner && <Money stats={all} />}
      <Panel
        title="Season comparison"
        action={
          owner && (
            <div className="actions">
              <Export table={table} name="crop-seasons" />
            </div>
          )
        }
      >
        {dates.map(({ s, t }) => (
          <button key={s.id} className="season-line" onClick={() => choose(s.id)}>
            <div>
              <b>{s.variety}</b>
              <small>
                {fmt(s.planted)} – {s.end ? fmt(s.end.date) : 'Open'}
              </small>
            </div>
            <div>
              {yieldKg(t.kg)}
              <small>Yield</small>
            </div>
            {owner && (
              <>
                <div>
                  {kes(t.cost)}
                  <small>Cost</small>
                </div>
                <div>
                  {kes(t.profit)}
                  <small>Profit · {margin(t.margin)}</small>
                </div>
              </>
            )}
            <ChevronRight size={18} />
          </button>
        ))}
        <button className="season-line" onClick={() => choose('between')}>
          <div>
            <b>Between seasons</b>
            <small>Land care and unplanted periods</small>
          </div>
          {owner && (
            <div>
              {kes(between.cost)}
              <small>Cost</small>
            </div>
          )}
          <ChevronRight size={18} />
        </button>
      </Panel>
      <FarmLog
        ctx={ctx}
        items={rows.filter((r) => r.plot === farm.id || r.id === farm.id)}
        title="Full farm history"
      />
    </>
  )
}
function FarmLog({ ctx, items, title }) {
  const [filter, set] = useState('All')
  const tests = {
    All: () => true,
    Work: (r) => ['fieldwork', 'task'].includes(r.kind),
    Harvests: (r) => ['harvest', 'cropSale'].includes(r.kind),
    Costs: isCost,
    Soil: (r) => r.kind === 'soil',
  }
  const list = order(items.filter(tests[filter]))
  return (
    <Panel
      title={title}
      action={
        <select aria-label="Filter farm history" value={filter} onChange={(e) => set(e.target.value)}>
          {Object.keys(tests)
            .filter((k) => ctx.owner || !['Soil', 'Costs'].includes(k))
            .map((x) => (
              <option key={x}>{x}</option>
            ))}
        </select>
      }
    >
      {list.length ? (
        <Records ctx={ctx} items={list} key={filter} />
      ) : (
        <Empty text="No entries for this view yet." />
      )}
    </Panel>
  )
}

function Farm({ ctx, farm, farms }) {
  const { rows, owner, open } = ctx
  const history = seasons(rows, farm.id)
  const [choice, choose] = useState('current')
  const [view, show] = useState('Season')
  const current = history.find((s) => !s.end) || history[0]
  const season = choice === 'between' ? null : history.find((s) => s.id === choice) || current
  const id = season?.id || 'between'
  const entries = rows.filter((x) => x.plot === farm.id && seasonOf(x) === id)
  const stats = production(rows, farm.id, id)
  const work = entries.filter((x) => x.kind === 'fieldwork')
  const active = season && !season.end
  function log(kind, extra = {}) {
    open(kind, {
      enterprise: 'Crops',
      plot: farm.id,
      season: id,
      ...(kind === 'harvest' ? { product: season.variety } : {}),
      ...extra,
    })
  }
  const unassigned = owner ? rows.filter((r) => isCost(r) && !r.plot) : []
  const pending = owner
    ? ctx.pending?.filter((r) => r.kind === 'expense' && r.plot === farm.id && r.season === id) || []
    : []
  return (
    <div className="farm-ledger">
      <div className="farm-strip">
        <div className="farm-place">
          <MapPin size={19} />
          <div>
            <label htmlFor="farm-list">Crop farm</label>
            <select
              id="farm-list"
              value={farm.id}
              onChange={(e) => ctx.go('Crops', 'farm-' + e.target.value)}
            >
              {farms.map((f) => (
                <option value={f.id} key={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <small>
              {[farm.location, farm.zone, farm.acres && num(farm.acres) + ' acres']
                .filter(Boolean)
                .join(' · ') || 'Permanent farm record'}
            </small>
          </div>
        </div>
        {owner && (
          <div className="farm-actions">
            <button className="link" onClick={() => open('plot', farm)}>
              <Pencil size={15} />
              Edit farm
            </button>
            <button
              className="secondary"
              onClick={() => {
                show('Season')
                choose('current')
                open('planting', { plot: farm.id })
              }}
            >
              <Sprout size={17} />
              Start season
            </button>
          </div>
        )}
      </div>
      <nav className="tabs" aria-label="Crop farm views">
        {['Season', 'Farm history', ...(owner ? ['Soil & rotation'] : []), 'All harvests'].map((t) => (
          <button
            key={t}
            className={view === t ? 'selected' : ''}
            aria-current={view === t ? 'page' : undefined}
            onClick={() => (t === 'All harvests' ? ctx.go('Crops', 'Harvests') : show(t))}
          >
            {t}
          </button>
        ))}
      </nav>
      {view === 'Farm history' ? (
        <History
          ctx={ctx}
          farm={farm}
          history={history}
          choose={(k) => {
            choose(k)
            show('Season')
          }}
        />
      ) : view === 'Soil & rotation' && owner ? (
        <>
          <Rotation ctx={ctx} farm={farm} history={history} />
          <Panel title="Soil history">
            {order(rows.filter((r) => r.kind === 'soil' && r.plot === farm.id)).map((r) => (
              <button className="season-line" key={r.id} onClick={() => open('detail', r)}>
                <div>
                  <b>{fmt(r.date)}</b>
                  <small>{r.method}</small>
                </div>
                <div>
                  {r.ph ? 'pH ' + r.ph : 'No pH test'}
                  <small>{r.fertility} fertility</small>
                </div>
                <div>
                  {r.drainage}
                  <small>{r.organic != null ? num(r.organic) + '% organic matter' : r.notes}</small>
                </div>
                <ChevronRight size={16} />
              </button>
            ))}
            {!rows.some((r) => r.kind === 'soil' && r.plot === farm.id) && (
              <Empty text="No soil assessments recorded yet." />
            )}
          </Panel>
        </>
      ) : (
        <>
          <div className="season-tools">
            <label>
              Season
              <select value={id} onChange={(e) => choose(e.target.value)}>
                {history.map((s) => (
                  <option key={s.id} value={s.id}>
                    {periodName(s)} · {s.end ? 'Closed' : 'Open'}
                  </option>
                ))}
                <option value="between">Between seasons</option>
              </select>
            </label>
            {season && owner && active && (
              <button className="link" onClick={() => log('seasonEnd')}>
                Close season
              </button>
            )}
            {season?.end && (
              <span>
                {season.end.outcome} · {fmt(season.end.date)}
              </span>
            )}
          </div>
          <div className="farm-actions">
            {active && (
              <button className="primary" onClick={() => log('harvest')}>
                Log harvest
              </button>
            )}
            {!season?.end && (
              <>
                <button className="secondary" onClick={() => log('fieldwork')}>
                  Log fieldwork
                </button>
                <button className="secondary" onClick={() => log(owner ? 'task' : 'draft')}>
                  {owner ? 'Plan work' : 'Suggest work'}
                </button>
              </>
            )}
            <button className="secondary" onClick={() => log('expense')}>
              Log expense
            </button>
            {owner && (
              <button className="secondary" onClick={() => log('labour')}>
                Log labour
              </button>
            )}
            <button className="secondary" onClick={() => log('movement', { direction: 'Use' })}>
              Use stock
            </button>
            {owner && stats.stored > 0 && (
              <button className="secondary" onClick={() => log('cropSale')}>
                Sell stored harvest
              </button>
            )}
          </div>
          {!season && (
            <p className="crop-note">
              Use this view for upkeep while the land rests. These costs count toward the farm total. Assign
              preparation for a specific planting directly to its season.
            </p>
          )}
          {pending.length > 0 && (
            <button className="link" onClick={() => ctx.go('Review')}>
              {pending.length} expense(s) awaiting approval, excluded from costs
            </button>
          )}
          {season && <Care key={'care-' + id} ctx={ctx} season={season} farm={farm} log={log} />}
          {owner && (
            <details className="crop-fold" key={'money-' + id}>
              <summary>Money: {kes(stats.profit)} profit</summary>
              <Money stats={stats} area={season?.acres} finished={!!season?.end} />
            </details>
          )}
          {owner && (season?.end || stats.kg > 0) && <Rotation ctx={ctx} farm={farm} history={history} />}
          {work.length > 0 && (
            <Panel title="Fieldwork" action={<b>{num(sum(work, (r) => r.hours))} hours logged</b>}>
              {order(work).map((w) => (
                <button className="season-line" key={w.id} onClick={() => open('detail', w)}>
                  <div>
                    <b>{w.activity}</b>
                    <small>
                      {fmt(w.date)} {w.startTime} {w.hours ? num(w.hours) + ' h' : ''}
                    </small>
                  </div>
                  <div>
                    {w.input} {w.qty ? num(w.qty) + ' ' + w.unit : ''}
                    <small>{w.conditions || w.notes}</small>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))}
            </Panel>
          )}
          <FarmLog ctx={ctx} items={entries} title="Season records" key={'log-' + id} />
        </>
      )}
      {owner && unassigned.length > 0 && (
        <Panel title="Crop costs awaiting allocation">
          <p>
            These older entries are excluded from individual farm totals. Open an entry and choose Assign to
            farm.
          </p>
          <Records ctx={ctx} items={order(unassigned)} />
        </Panel>
      )}
    </div>
  )
}

export function CropFarms({ ctx }) {
  const farms = byKind(ctx.rows, 'plot')
  const farm = farms.find((f) => 'farm-' + f.id === ctx.tab) || farms[0]
  return (
    <>
      <PageTitle ctx={ctx} title="Crop farms">
        {ctx.owner && (
          <button className="primary" onClick={() => ctx.open('plot')}>
            <Plus size={18} /> Add farm
          </button>
        )}
      </PageTitle>
      {farm ? (
        <Farm key={farm.id} ctx={ctx} farm={farm} farms={farms} />
      ) : (
        <Panel title="Farm register">
          <Empty
            text={
              ctx.owner
                ? 'Add a farm to start tracking its seasons.'
                : 'Ask an owner to register a crop farm.'
            }
          />
        </Panel>
      )}
    </>
  )
}
