import React, { useState } from 'react'
import { Appearance } from './appearance'
const PluckerSummary=React.lazy(()=>import('./tea-summary').then(m=>({default:m.PluckerSummary})))
import {
  Plus,
  ChevronRight,
  Milk,
  Package,
  CalendarDays,
  ClipboardList,
  UsersRound,
  ArrowRight,
  Check,
  CheckCheck,
  LogOut,
  Download,
  BookOpen,
} from 'lucide-react'
import {
  byKind,
  sum,
  round,
  day,
  period,
  registries,
  today,
  finances,
  stockLevel,
  hiveStatus,
  colonyStrengths,
  pluckerCentre,
  enterprises,
  workerKinds,
  harvestEstimate,
} from '../domain.mjs'
import {
  PageTitle,
  fmt,
  monthName,
  Panel,
  More,
  Empty,
  Records,
  Filter,
  titles,
  kinds,
  order,
  inMonth,
  num,
  kes,
  label,
  quantity,
  teaDetails,
  download,
  Export,
} from './common'
import { Calendar } from './dashboard'
import { Quick } from './forms'
import { Weather } from './weather'

const groups = {
  Dairy: { Herd: 'cow', Sessions: 'milk', 'Milk history': 'weight', 'Breeding & health': 'event' },
  Tea: { Deliveries: 'plucking', Blocks: 'block', Payouts: 'payout' },
  Apiary: { Hives: 'hive', Inspections: 'inspection', Harvests: 'harvest' },
  Crops: { Farms: 'plot', Harvests: 'harvest' },
  Inventory: { Stock: 'stock', Movements: 'movement' },
  Tasks: { Upcoming: 'task', Completed: 'task' },
  Contacts: { Directory: 'contact' },
}
const headings = {
  Dairy: 'Dairy herd',
  Tea: 'Tea plantation',
  Crops: 'Crops & plots',
  Tasks: 'Farm tasks',
  Finance: 'Finance',
  Contacts: 'Contacts & vendors',
}
export function Stats({ data }) {
  return (
    <div className="stats">
      {data.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  )
}
function TeaSummary({ ctx }) {
  const { rows, month: m } = ctx
  const { k, g, total, wage, kWage, gWage } = teaDetails(rows, m)
  const payouts = byKind(rows, 'payout').filter((r) => r.billing === m)
  return (
    <>
      <Stats
        data={[
          ['KTDA (kg)', num(k)],
          ['Green leaf (kg)', num(g)],
          ['Total logged (kg)', num(total)],
          ['Estimated wages', wage == null ? '—' : kes(wage)],
        ]}
      />
      <Panel
        title={monthName(m) + ' deliveries'}
        action={<More text="Log payout" onClick={() => ctx.open('payout')} />}
      >
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Centre</th>
                <th>Weight (kg)</th>
                <th>Est. wages (KES)</th>
                <th>Payouts (KES)</th>
                <th>Paid / kg</th>
              </tr>
            </thead>
            <tbody>
              {[
                [k, 'KTDA', kWage],
                [g, 'Green leaf', gWage],
              ].map(([kg, name, rate]) => {
                const p = payouts.filter((r) => pluckerCentre(r.centre) === name),
                  paid = sum(p, (r) => r.amount)
                return (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{num(kg)}</td>
                    <td>{kg == null ? '—' : num(rate)}</td>
                    <td>{p.length ? num(paid) : '—'}</td>
                    <td>{kg && p.length ? num(round(paid / kg)) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          Estimates use the full delivery weight. Plucker payouts use only the weights assigned to each person.
        </p>
      </Panel>
    </>
  )
}
function HiveOverview({ hives, selected, select }) {
  const filters = ['All', 'Active', 'Inactive', ...colonyStrengths]
  return (
    <div className="hive-overview" role="group" aria-label="Filter registered hives">
      {filters.map((key) => (
        <button type="button" key={key} aria-pressed={selected === key} onClick={() => select(key)}>
          <span>{key === 'All' ? 'All hives' : key}</span>
          <b>{hives.filter((hive) => matchesHive(hive, key)).length}</b>
        </button>
      ))}
    </div>
  )
}
function matchesHive(hive, key) {
  return key === 'All' || hiveStatus(hive) === key || hive.strength === key
}
export function Group({ ctx,finance }) {
  const { rows, go, page, open, month, owner } = ctx
  const [queries, updateQueries] = useState({})
  const [hiveFilter, setHiveFilter] = useState('All')
  const config = finance?.tabs || groups[page]
  const tabs = Object.keys(config).filter((t) => owner || !['weight', 'payout'].includes(config[t]))
  const tab = tabs.includes(ctx.tab) ? ctx.tab : tabs[0],
    kind = config[tab]
  const q = queries[tab] || ''
  const set = value => updateQueries(prev => ({...prev, [tab]:value}))
  const monthly = ['weight', 'milk', 'plucking', 'expense', 'income', 'labour', 'payout'].includes(kind)
  let list = byKind(rows, kind)
  if (kind === 'hive') list.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  if (kind === 'harvest') list = list.filter((r) => r.enterprise === page)
  if (kind === 'task') list = list.filter((r) => !!r.done)
  if (tab === 'Sales') list = rows.filter((r) => r.kind === 'cropSale' || (['milk', 'harvest'].includes(r.kind) && r.sold > 0))
  if (monthly) list = inMonth(list, month)
  if (!registries.includes(kind)) list = order(list)
  const shown = list.filter(
    (x) =>
      (kind !== 'hive' || matchesHive(x, hiveFilter)) &&
      [label(x, rows), ...Object.values(x)].join(' ').toLowerCase().includes(q.toLowerCase()),
  )
  const actions = Object.values(config).filter(
    (x, i, a) =>
      a.indexOf(x) === i &&
      x !== 'weight' &&
      !(page === 'Finance' && x === 'milk') &&
      (owner || workerKinds.includes(x)),
  )
  const primary = {
    Dairy: 'milk',
    Tea: 'plucking',
    Apiary: 'inspection',
    Crops: 'harvest',
    Inventory: 'movement',
    Finance: 'expense',
    Contacts: 'contact',
    Tasks: 'task',
  }[page]
  const add = (k) => open(k, k === 'harvest' ? { enterprise: page } : undefined)
  const total = sum(shown, (r) => r.kg)
  const io = kind === 'income' || kind === 'expense'
  return (
    <>
      <PageTitle ctx={ctx} title={headings[page] || page} monthly={monthly}>
        {actions
          .filter((k) => k !== primary)
          .map((k) => (
            <button type="button" key={k} className="secondary" onClick={() => add(k)}>
              <Plus size={16} />
              {titles[k]}
            </button>
          ))}
        <button type="button" className="primary" onClick={() => add(primary)}>
          <Plus size={17} />
          {titles[primary]}
        </button>
      </PageTitle>
      {tabs.length > 1 && (
        <nav className="tabs" aria-label={(headings[page] || page)+' views'}>
          {tabs.map((t) => (
            <button type="button"
              key={t}
              aria-current={t === tab ? 'page' : undefined}
              className={t === tab ? 'selected' : ''}
              onClick={() => go(page, t)}
            >
              {t}
            </button>
          ))}
          {page === 'Tea' && owner && (
            <button type="button" onClick={() => go('Tea', 'Pluckers')}>Plucker Payout Summary</button>
          )}
        </nav>
      )}
      {(page === 'Crops' || page === 'Tea') && <Weather ctx={ctx} kind={page === 'Tea' ? 'block' : 'plot'} />}
      {tab === 'Upcoming' ? (
        <Panel title="Schedule" action={<More text="Suggest a task" onClick={() => open('draft')} />}>
          <Calendar ctx={ctx} />
        </Panel>
      ) : (
        <>
          {kind === 'plucking' && owner && <TeaSummary ctx={ctx} />}
          {kind === 'hive' && (
            <HiveOverview
              hives={list}
              selected={hiveFilter}
              select={(key) => {
                setHiveFilter(key)
                set('')
              }}
            />
          )}
          {kind === 'weight' && (
            <Stats
              data={[
                ['Days recorded', shown.length],
                ['Herd total (kg)', num(total)],
                ['Daily average (kg)', shown.length ? num(round(total / shown.length)) : '—'],
                [
                  'Statement value',
                  shown.some((r) => r.price) ? kes(sum(shown, (r) => r.price * r.kg)) : 'No verified price',
                ],
              ]}
            />
          )}
          {finance && io && <finance.Totals shown={shown} q={q}/>}
          <Panel
            title={
              (tab === 'Deliveries' && owner ? 'Individual weigh-ins' : tab) + ' (' + shown.length + ')'
            }
            action={<Filter value={q} onChange={set} placeholder={({ cow: "Search herd", hive: "Search hives", stock: "Search stock", block: "Search blocks" })[kind]} />}
          >
            {!shown.length ? (
              <Empty
                text={
                  q || (kind === 'hive' && hiveFilter !== 'All')
                    ? 'No matching entries.'
                    : 'No ' + tab.toLowerCase() + ' recorded' + (monthly ? ' for this month.' : '.')
                }
              >
                {!q &&
                  kind !== 'weight' &&
                  tab !== 'Completed' &&
                  (owner || workerKinds.includes(kind)) && (
                    <More text={titles[kind]} onClick={() => add(kind)} />
                  )}
              </Empty>
            ) : registries.includes(kind) ? (
              <div className={'registry ' + (kind === 'plot' ? 'plots' : '')}>
                {shown.map((r) => {
                  if (kind === 'plot') {
                    const estimate = harvestEstimate(r)
                    const progress = Math.max(0,Math.min(100,
                      (Date.parse(today())-Date.parse(r.planted))/Math.max(86400000,Date.parse(r.harvest)-Date.parse(r.planted))*100))
                    const harvested = rows.some(entry=>entry.kind==='harvest' && entry.plot===r.id)
                    return (
                      <button type="button" key={r.id} onClick={() => open('detail',r)} className="plot-row">
                        <span className="crop-name"><b>{r.name}</b><small>{r.variety}</small></span>
                        <span className="crop-dates">
                          <span><small>Planted</small>{fmt(r.planted)}</span>
                          <span><small>Expected harvest</small>{fmt(r.harvest)}</span>
                          <span className="season" aria-hidden="true"><i style={{width:progress+'%'}} /></span>
                          <small>{harvested ? 'Harvest recorded' : estimate?.harvest === r.harvest && estimate.first !== estimate.last ?
                            'Harvest window · '+fmt(estimate.first)+' – '+fmt(estimate.last) : 'Estimated from planting date'}</small>
                        </span>
                        <ChevronRight size={18} />
                      </button>
                    )
                  }
                  const cow = kind === 'cow',
                    stock = kind === 'stock',
                    level = stock ? stockLevel(rows, r) : null
                  const pendingDetails = cow && r.breed === 'Unspecified' && r.status === 'Unspecified'
                  const details = {
                    cow: [r.breed],
                    hive: [r.type, r.site],
                    block: [r.variety, r.acres ? r.acres + ' acres' : r.bushes + ' bushes'],
                    stock: [num(level) + ' ' + r.unit, 'Reorder at ' + r.threshold],
                    contact: [r.role, r.phone],
                  }[kind]
                  const portrait = cow && ctx.herdPhotos[r.id]?.front
                  const stat =
                    kind === 'hive'
                      ? r.strength || hiveStatus(r)
                      : stock && level <= r.threshold
                        ? 'Low stock'
                        : r.status || r.strength || ''
                  return (
                    <button type="button"
                      key={r.id}
                      className={cow ? 'cow-row' : undefined}
                      onClick={() => open('detail', r)}
                    >
                      {cow && (
                        <span className="cow-portrait" aria-hidden="true">
                          {portrait && <img src={portrait} alt="" />}
                        </span>
                      )}
                      <span className="stretch">
                        <b>{r.name}</b>
                        <small>{details.filter(Boolean).join(' · ')}</small>
                      </span>
                      {stat && !pendingDetails && (
                        <span
                          className={
                            'tag ' +
                            (stock ? 'cost' : stat === 'Inactive' ? '' : stat === 'Weak' ? 'cost' : 'Tea')
                          }
                        >
                          {stat}
                        </span>
                      )}
                      <ChevronRight size={16} />
                    </button>
                  )
                })}
              </div>
            ) : (
              <Records ctx={ctx} items={shown} />
            )}
            {finance && <finance.Help kind={kind} tab={tab}/>}
          </Panel>
        </>
      )}
    </>
  )
}

export function AllRecords({ ctx }) {
  const [kind, setKind] = useState(''),
    [search, set] = useState('')
  const list = order(
    inMonth(ctx.rows, ctx.month).filter(
      (x) =>
        (x.kind!=='teaRate' && (!kind || kind === x.kind)) &&
        Object.values(x).join(' ').toLowerCase().includes(search.toLowerCase()),
    ),
  )
  const keys = [...new Set(list.flatMap((x) => Object.keys(x)))].filter((key) => key !== 'photoRefs')
  const table = [
    keys,
    ...list.map((r) =>
      keys.map((k) => (typeof r[k] === 'object' && r[k] != null ? JSON.stringify(r[k]) : r[k])),
    ),
  ]
  return (
    <>
      <PageTitle ctx={ctx} title="Activity records" monthly>
        {ctx.owner && list.length > 0 && <Export name={'records-' + ctx.month} table={table} />}
      </PageTitle>
      <Panel
        title={list.length + ' records'}
        action={
          <div className="actions">
            <select aria-label="Filter by type" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(kinds)
                .filter(([k]) => ctx.rows.some((r) => r.kind === k))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
            <Filter value={search} onChange={set} />
          </div>
        }
      >
        <Records ctx={ctx} items={list} limit={500} />
      </Panel>
    </>
  )
}
export function Content({ ctx }) {
  const { open, owner, go } = ctx
  if (owner && ctx.page === 'Tea' && ctx.tab === 'Pluckers')
    return <PluckerSummary ctx={ctx} back={() => go('Tea', 'Deliveries')} />
  if (groups[ctx.page]) return <Group ctx={ctx} />
  switch (ctx.page) {
    case 'Records':
      return <AllRecords ctx={ctx} />
    case 'Field':
      return (
        <>
          <PageTitle title="Field log" ctx={ctx} />
          <Quick ctx={ctx} />
          <Panel title="Upcoming">
            <Calendar ctx={ctx} limit={6} />
          </Panel>
        </>
      )
    case 'Settings':
      return (
        <>
          <PageTitle title="Farm settings" ctx={ctx} />
          <Appearance />
          <Panel
            title="Account"
            action={
              <button type="button" className="secondary" onClick={ctx.logout}>
                <LogOut size={16} />
                Sign out
              </button>
            }
          >
            <h3>{ctx.name}</h3>
            <p>{ctx.role} · Tiltich Smart Farm · Olenguruone, Kenya</p>
          </Panel>
        </>
      )
    default:
      return null
  }
}
