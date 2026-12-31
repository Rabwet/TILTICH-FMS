import React, { useState } from 'react'
import { Plus, Sprout, ChevronRight, MapPin, Pencil, ArrowRight } from 'lucide-react'
import { byKind, today, round, seasons, seasonOf, sum } from '../domain.mjs'
import { fmt, num, kes, PageTitle, Panel, Empty, Records, order, Export } from './common'
import { Care } from './calendar'
import { production, isCost, rotation } from './crop-report.mjs'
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
      <details><summary>How this is calculated</summary><p className="crop-note">
        Profit is received sales less recorded production costs. Margin divides that profit by sales. Home use
        and unsold produce carry no cash revenue. Count each cost once.
      </p></details>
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
          <button type="button" className="link" onClick={() => ctx.open('planting', { plot: farm.id, variety: c.crop })}>
            Plan <ArrowRight size={15} />
          </button>
        </div>
      ))}
      <div className="farm-actions">
        <button type="button" className="secondary" onClick={() => ctx.open('soil', { plot: farm.id })}>
          Record soil condition
        </button>
        <button type="button" className="link" onClick={() => ctx.open('plot', farm)}>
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
          <button type="button" key={s.id} className="season-line" onClick={() => choose(s.id)}>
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
        <button type="button" className="season-line" onClick={() => choose('between')}>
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

function Farm({ ctx, farm, history }) {
  const { rows, owner, open } = ctx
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
  const pending = owner
    ? ctx.pending?.filter((r) => r.kind === 'expense' && r.plot === farm.id && r.season === id) || []
    : []
  return (
    <div className="farm-ledger">
        {owner && (
          <div className="farm-actions">
            <button type="button" className="link" onClick={() => open('plot', farm)}>
              <Pencil size={15} />
              Edit farm
            </button>
            <button type="button"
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
      <nav className="tabs" aria-label={farm.name + " views"}>
        {['Season', 'Farm history', ...(owner ? ['Soil & rotation'] : [])].map((t) => (
          <button type="button"
            key={t}
            className={view === t ? 'selected' : ''}
            aria-current={view === t ? 'page' : undefined}
            onClick={() => show(t)}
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
              <button type="button" className="season-line" key={r.id} onClick={() => open('detail', r)}>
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
              <button type="button" className="link" onClick={() => log('seasonEnd')}>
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
              <button type="button" className="primary" onClick={() => log('harvest')}>
                Log harvest
              </button>
            )}
            {!season?.end && (
              <>
                <button type="button" className="secondary" onClick={() => log('fieldwork')}>
                  Log fieldwork
                </button>
                <button type="button" className="secondary" onClick={() => log(owner ? 'task' : 'draft')}>
                  {owner ? 'Plan work' : 'Suggest work'}
                </button>
              </>
            )}
            <button type="button" className="secondary" onClick={() => log('expense')}>
              Log expense
            </button>
            {owner && (
              <button type="button" className="secondary" onClick={() => log('labour')}>
                Log labour
              </button>
            )}
            <button type="button" className="secondary" onClick={() => log('movement', { direction: 'Use' })}>
              Use stock
            </button>
            {owner && stats.stored > 0 && (
              <button type="button" className="secondary" onClick={() => log('cropSale')}>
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
            <button type="button" className="link" onClick={() => ctx.go('Review')}>
              {pending.length} expense(s) awaiting approval, excluded from costs
            </button>
          )}
          {season && <Care key={"care-"+id} ctx={ctx} season={season} farm={farm} log={log} />}
          {owner && <details className="crop-fold" key={"money-"+id}><summary>Money: {kes(stats.profit)} profit</summary><Money stats={stats} area={season?.acres} finished={!!season?.end} /></details>}
          {owner && (season?.end || stats.kg > 0) && <Rotation ctx={ctx} farm={farm} history={history} />}
          {work.length > 0 && (
            <Panel title="Fieldwork" action={<b>{num(sum(work, (r) => r.hours))} hours logged</b>}>
              {order(work).map((w) => (
                <button type="button" className="season-line" key={w.id} onClick={() => open('detail', w)}>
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
          <FarmLog ctx={ctx} items={entries} title="Season records" key={"log-"+id} />
        </>
      )}
    </div>
  )
}

// The overview is always visible. Opening one ledger does not close another.
function FarmCard({ ctx, farm, history, expanded, toggle, linked }) {
  const node = React.useRef(null)
  const detailsId = React.useId()
  const current = history.find(s => !s.end)
  const last = current || history[0]
  const start = last?.planted
  const end = last?.end?.date || last?.harvest
  const growing = current && current.planted <= today()
  const harvest = growing && current.harvest <= today()
  const status = !current ? (last ? 'Between seasons' : 'No season') :
    !growing ? 'Planned' : harvest ? 'Harvest time' : 'Growing'
  const length = Date.parse(end) - Date.parse(start)
  const percent = !growing ? 0 : length > 0 ?
    Math.max(0, Math.min(100, Math.round(100 * (Date.parse(today()) - Date.parse(start)) / length))) : 100
  const location = [farm.location, farm.zone, farm.acres != null && num(farm.acres) + ' acres'].filter(Boolean)
  React.useEffect(() => {
    if (!linked) return
    const id = requestAnimationFrame(() => node.current?.scrollIntoView({block:'start'}))
    return () => cancelAnimationFrame(id)
  }, [linked])
  return (
    <article ref={node} className={'farm-entry' + (expanded ? ' is-open' : '')} aria-label={farm.name}>
      <div className="farm-overview">
        <div className="farm-ident">
          <span className="farm-mark" aria-hidden="true"><Sprout size={23}/></span>
          <div><h2>{farm.name}</h2>
            {location.length > 0 && <span className="farm-location"><MapPin size={14}/>{location.join(' · ')}</span>}
          </div>
        </div>
        <div className="farm-current">
          <span className={'farm-state ' + (harvest ? 'ready' : current ? 'active' : '')}>{status}</span>
          {last && <strong>{!current && 'Last crop · '}{last.variety}</strong>}
        </div>
        <div className="farm-dates">
          {last ? <>
            <div><span>{growing || !current ? 'Planted' : 'Planting'}</span><span>{current ? 'Harvest' : 'Closed'}</span></div>
            {current && <span aria-hidden="true" className="farm-track"><i style={{width:percent+'%'}}/></span>}
            <div><b>{fmt(start)}</b><b>{fmt(end)}</b></div>
          </> : <span>Ready for a new season</span>}
        </div>
        <button type="button" className="farm-more" aria-expanded={expanded} aria-controls={detailsId}
          aria-label={(expanded ? 'Hide details for ' : 'Show details for ') + farm.name} onClick={toggle}>
          {expanded ? 'Hide details' : 'Details'}<ChevronRight size={17} aria-hidden="true"/>
        </button>
      </div>
      <div hidden={!expanded} id={detailsId}>
        {expanded && <Farm ctx={ctx} farm={farm} history={history}/>}
      </div>
    </article>
  )
}

export function CropFarms({ ctx }) {
  const farms = byKind(ctx.rows, 'plot')
  const linked = farms.find((f) => 'farm-' + f.id === ctx.tab)?.id
  const [expanded, change] = useState(() => new Set(linked ? [linked] : farms.length === 1 ? [farms[0].id] : []))
  React.useEffect(() => {
    if (linked) change(old => old.has(linked) ? old : new Set([...old, linked]))
  }, [linked])
  const all = farms.every(f => expanded.has(f.id))
  const unassigned = ctx.owner ? ctx.rows.filter(r => isCost(r) && !r.plot) : []
  const history = farms.map(farm => seasons(ctx.rows, farm.id))
  const active = history.filter(h => h.some(s => !s.end && s.planted <= today())).length
  function toggle(id) {
    change(old => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  return (
    <>
      <PageTitle ctx={ctx} title="Crop farms">
        {farms.length > 0 && <button type="button" className="secondary" onClick={() => ctx.go('Crops','Harvests')}>All harvests</button>}
        {ctx.owner && (
          <button type="button" className="primary" onClick={() => ctx.open('plot')}>
            <Plus size={18} /> Add farm
          </button>
        )}
      </PageTitle>
      {farms.length ? (
        <section className="farm-directory" aria-label="All crop farms">
          <div className="farm-summary">
            <div><strong>{farms.length} {farms.length === 1 ? 'farm' : 'farms'}</strong>
              <span>{active} active</span>
              {farms.every(f=>f.acres != null) && <span>{num(sum(farms, f=>f.acres))} acres</span>}
            </div>
            {farms.length>1 && <button type="button" className="link" onClick={()=>change(new Set(all ? [] : farms.map(f=>f.id)))}>
              {all ? 'Collapse all' : 'Expand all'}
            </button>}
          </div>
          {farms.map((farm,index)=><FarmCard key={farm.id} ctx={ctx} farm={farm} history={history[index]}
            linked={linked===farm.id} expanded={expanded.has(farm.id)} toggle={()=>toggle(farm.id)}/>)}
        </section>
      ) : (
        <Panel title="Farm register">
          <Empty text={ctx.owner ? 'Add a farm to start tracking its seasons.' : 'Ask an owner to register a crop farm.'}/>
        </Panel>
      )}
      {unassigned.length>0 && <Panel title="Crop costs awaiting allocation">
        <p>These older entries are excluded from individual farm totals. Open an entry and choose Assign to farm.</p>
        <Records ctx={ctx} items={order(unassigned)} />
      </Panel>}
    </>
  )
}
