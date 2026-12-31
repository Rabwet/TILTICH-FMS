import React, { useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Plus,
  Check,
  CalendarDays,
} from 'lucide-react'
import { sum, byKind, milkTotal, round, today, period, registries } from '../domain.mjs'
import {
  num,
  kes,
  fmt,
  shift,
  Month,
  PageTitle,
  Panel,
  Records,
  More,
  Empty,
  order,
  inMonth,
  teaDetails,
  enterpriseIcon,
  named,
} from './common'
import { Illustration } from './art'
import { Weather } from './weather'

const palette = ['#1c6547', '#90b95f', '#eeb863', '#85b5c4', '#ba90a7', '#909b88']
const costs = (rows, m) => inMonth(rows, m).filter((x) => x.kind === 'expense' || x.kind === 'labour')
const cost = (r) => (r.kind === 'labour' ? r.wage * r.days : r.amount)
function metrics(rows, m, litres) {
  const milk = inMonth(byKind(rows, litres ? 'milk' : 'weight'), m)
  const exp = costs(rows, m)
  return [
    milk.length ? sum(milk, litres ? milkTotal : (r) => r.kg) : null,
    teaDetails(rows, m).total,
    exp.length ? sum(exp, cost) : null,
    byKind(rows, 'cow').length,
  ]
}
function Metrics({ ctx, litres }) {
  const { rows, month: m, go } = ctx
  const vals = metrics(rows, m, litres),
    prior = metrics(rows, shift(m, -1), litres)
  return (
    <div className="metrics">
      {['Milk production', 'Tea delivered', 'Expenditure', 'Herd size'].map((title, i) => {
        const v = vals[i],
          p = prior[i],
          up = v >= p,
          Arrow = up ? ArrowUpRight : ArrowDownRight
        return (
          <button type="button"
            className={'metric m' + i}
            key={title}
            onClick={() =>
              go(
                ...[
                  ['Dairy', litres ? 'Sessions' : 'Milk history'],
                  ['Tea', 'Deliveries'],
                  ['Finance', 'Expenses'],
                  ['Dairy', 'Herd'],
                ][i],
              )
            }
          >
            <span>{title}</span>
            <div>
              {i === 2 && v != null && <em>KES </em>}
              {num(v)} <em>{v == null ? '' : [litres ? 'L' : 'kg', 'kg', '', v === 1 ? 'animal' : 'animals'][i]}</em>
            </div>
            <small>
              {i === 3 ? (
                'Currently registered'
              ) : v == null ? (
                'No entries'
              ) : !p ? (
                (p === 0 ? 'Zero in ' : 'No data in ') + fmt(shift(m,-1), {month:'short'})
              ) : (
                <>
                  <b className={up === (i === 2) ? 'negative' : ''}>
                    <Arrow size={14} />
                    {num(Math.abs(((v - p) / p) * 100).toFixed(1) * 1)}%
                  </b>{' '}
                  vs {fmt(shift(m, -1), { month: 'short' })}
                </>
              )}
            </small>
            <Illustration kind={i} />
          </button>
        )
      })}
    </div>
  )
}
function series(rows, m, litres) {
  const n = (new Date(shift(m, 1) + '-01') - new Date(m + '-01')) / 86400000
  const values = Array(n).fill(null)
  for (const r of inMonth(byKind(rows, litres ? 'milk' : 'weight'), m)) {
    const i = +r.date.slice(-2) - 1
    values[i] = round(values[i] + (litres ? milkTotal(r) : r.kg))
  }
  return values
}
function Chart({ ctx, litres, setLitres }) {
  const { rows, month: m } = ctx
  const [hover, setHover] = useState(null),
    [compare, setCompare] = useState(false)
  const points = series(rows, m, litres),
    before = series(rows, shift(m, -1), litres)
  const count = Math.max(points.length, compare ? before.length : 0)
  const max = Math.max(...points, ...(compare ? before : []), 1)
  const step =
    [1, 2, 5, 10, 15, 20, 25, 30, 50, 100, 200, 500].find((x) => x * 5 >= max) || Math.ceil(max / 5)
  const top = step * 5,
    unit = litres ? 'L' : 'kg',
    present = points.filter((x) => x != null)
  const x = (i) => (i * 600) / (count - 1),
    y = (v) => 200 - (v / top) * 200
  function path(arr, fill) {
    const parts = []
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] == null) continue
      const start = i
      let d = 'M' + x(i) + ' ' + y(arr[i])
      while (i + 1 < arr.length && arr[i + 1] != null) {
        const k = (x(i) + x(i + 1)) / 2
        d +=
          ' C' + k + ' ' + y(arr[i]) + ' ' + k + ' ' + y(arr[i + 1]) + ' ' + x(i + 1) + ' ' + y(arr[i + 1])
        i++
      }
      if (start === i && !fill)
        parts.push(<circle key={'p' + i} cx={x(i)} cy={y(arr[i])} r="4" fill="#267d55" />)
      if (fill) d += ' L' + x(i) + ' 200 L' + x(start) + ' 200 Z'
      parts.push(
        <path key={i} d={d} fill={fill ? 'url(#area)' : 'none'} vectorEffect="non-scaling-stroke" />,
      )
    }
    return parts
  }
  const h = hover == null ? null : Math.min(count - 1, hover)
  const describe = (v) => v == null ? 'No entry' : num(v) + ' ' + unit
  return (
    <Panel
      title="Milk production"
      cls="chart"
      action={
        <div className="smallselect">
          <select
            aria-label="Milk units"
            value={litres ? 'L' : 'kg'}
            onChange={(e) => setLitres(e.target.value === 'L')}
          >
            <option value="kg">Daily kg</option>
            <option value="L">Daily litres</option>
          </select>
          <ChevronDown size={14} />
        </div>
      }
    >
      <div className="legend">
        <span>
          <i />
          {fmt(m, { month: 'long' })}
        </span>
        <button type="button" aria-pressed={compare} onClick={() => setCompare(!compare)}>
          <i className={compare ? 'dashed' : 'box'}></i>
          {compare ? fmt(shift(m, -1), { month: 'long' }) : 'Compare last month'}
        </button>
        <span className="avg">
          {present.length
            ? 'Avg. ' + num(round(sum(present, (x) => x) / present.length)) + ' ' + unit + '/day'
            : ''}
        </span>
      </div>
      {present.length || (compare && before.some(v => v != null)) ? (
        <div
          className="plot"
          role="slider"
          tabIndex={0}
          aria-label="Milk production by day"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={(h ?? 0)+1}
          aria-valuetext={'Day '+((h ?? 0)+1)+', '+describe(points[h ?? 0])+(compare?', previous month '+describe(before[h ?? 0]):'')}
          onFocus={()=>setHover(0)}
          onBlur={()=>setHover(null)}
          onKeyDown={e=>{
            const moves = {ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1,Home:-count,End:count}
            if(!Object.hasOwn(moves,e.key)) return
            e.preventDefault()
            setHover(Math.max(0,Math.min(count-1,(h ?? 0)+moves[e.key])))
          }}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect()
            setHover(Math.max(0, Math.round(((e.clientX - b.left) / b.width) * (count - 1))))
          }}
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="gridline" style={{ top: i * 20 + '%' }}>
              <span>{top - i * step}</span>
            </div>
          ))}
          <svg
            viewBox="0 0 600 200"
            preserveAspectRatio="none"
            role="img"
            aria-label={'Daily milk production in ' + unit}
          >
            <defs>
              <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#5ead77" stopOpacity=".36" />
                <stop offset="1" stopColor="#a1d298" stopOpacity=".03" />
              </linearGradient>
            </defs>
            {path(points, true)}
            {compare && (
              <g stroke="#d49d45" strokeWidth="2" strokeDasharray="4 4">
                {path(before, false)}
              </g>
            )}
            <g stroke="#227851" strokeWidth="2.7" strokeLinejoin="round" strokeLinecap="round">
              {path(points, false)}
            </g>
          </svg>
          {[1, 5, 10, 15, 20, 25, count].map((v) => (
            <span className="xlabel" key={v} style={{ left: x(v - 1) / 6 + '%' }}>
              {v === 1 ? '1 ' + fmt(m, { month: 'short' }) : v}
            </span>
          ))}
          {h != null && (
            <div className="cross" style={{ left: x(h) / 6 + '%' }}>
              <div className={'tip ' + (h > count * 0.65 ? 'flip' : '')}>
                {h + 1} {fmt(m, { month: 'short' })} · {describe(points[h])}
                {compare && (
                  <div>
                    Prior · {describe(before[h])}
                  </div>
                )}
              </div>
              {points[h] != null && <i style={{ top: y(points[h]) / 2 + '%' }} />}
            </div>
          )}
        </div>
      ) : (
        <Empty text={'No ' + unit + ' records this month.'}>
          <More text="Log milk" onClick={() => ctx.open('milk')} />
        </Empty>
      )}
    </Panel>
  )
}
function Breakdown({ ctx }) {
  const entries = costs(ctx.rows, ctx.month)
  const groups = {}
  for (const r of entries) {
    if (!cost(r)) continue
    const k = r.kind === 'labour' ? 'Labor / Workers' : r.category
    groups[k] = round((groups[k] || 0) + cost(r))
  }
  let items = Object.entries(groups).sort((a, b) => b[1] - a[1])
  const total = sum(items, (x) => x[1])
  if (items.length > 5) items = [...items.slice(0, 4), ['Other', sum(items.slice(4), (x) => x[1])]]
  let pos = 0
  const arcs = items.map(([k, v], i) => {
    const start = pos
    pos += (100 * v) / total
    return (
      <circle
        key={k}
        cx="70"
        cy="70"
        r="57"
        pathLength="100"
        fill="none"
        stroke={palette[i]}
        strokeWidth="22"
        strokeDasharray={Math.max(0.15, pos - start - (items.length > 1 ? 0.65 : 0)) + ' 100'}
        strokeDashoffset={-start}
        transform="rotate(-90 70 70)"
      >
        <title>{k + ' · ' + kes(v)}</title>
      </circle>
    )
  })
  return (
    <Panel
      title="Expense breakdown"
      cls="breakdown"
      action={
        <button type="button"
          className="icon small"
          aria-label="Open expenses"
          onClick={() => ctx.go('Finance', 'Expenses')}
        >
          <ChevronRight size={19} />
        </button>
      }
    >
      {!total ? (
        <Empty text="No expenditure recorded." />
      ) : (
        <div className="cost-wrap">
          <div className="donut">
            <svg viewBox="0 0 140 140">{arcs}</svg>
            <div>
              <small>Total KES</small>
              <b>{num(total)}</b>
            </div>
          </div>
          <div className="labels">
            {items.map(([k, v], i) => (
              <button type="button" key={k} onClick={() => ctx.go('Finance', 'Expenses')}>
                <i style={{ background: palette[i] }} />
                {k === 'Labor / Workers' ? 'Labour' : k}
                <b>{Math.round((100 * v) / total)}%</b>
              </button>
            ))}
          </div>
        </div>
      )}
    </Panel>
  )
}
export function Calendar({ ctx, limit }) {
  const tasks = ctx.reminders.slice(0, limit)
  return tasks.length ? (
    <div>
      {tasks.map((t, i) => (
        <button type="button"
          className="due"
          key={i}
          onClick={() =>
            t.target
              ? ctx.open(
                  'detail',
                  ctx.rows.find((r) => r.id === t.target),
                )
              : ctx.open('reminder', t)
          }
        >
          <span className={'datebox ' + (t.date < today() ? 'late' : '')}>
            <small>{fmt(t.date, { month: 'short' })}</small>
            {t.date.slice(-2)}
          </span>
          <span className="stretch">
            {t.date < today() && <span className="overdue late">Overdue</span>}
            <b>{t.name}</b>
            <small>
              {t.enterprise}
              {t.detail ? ' · ' + t.detail : ''}
            </small>
          </span>
          <ChevronRight size={17} />
        </button>
      ))}
    </div>
  ) : (
    <Empty text="No upcoming tasks.">
      <More text="Plan a task" onClick={() => ctx.open('task')} />
    </Empty>
  )
}
export function Overview({ ctx }) {
  const [preference, set] = useState(null)
  const litres =
    preference ??
    (!inMonth(byKind(ctx.rows, 'weight'), ctx.month).length &&
      inMonth(byKind(ctx.rows, 'milk'), ctx.month).length > 0)
  const items = order(
    inMonth(ctx.rows, ctx.month).filter(
      (r) =>
        !registries.includes(r.kind) &&
        r.kind !== 'task' &&
        (r.kind !== 'teaMonth' || r.ktda != null || r.green != null),
    ),
  )
  return (
    <>
      <PageTitle ctx={ctx} title="Farm overview" monthly action="quick" />
      <Weather ctx={ctx} />
      <Metrics ctx={ctx} litres={litres} />
      <div className="board">
        <Chart ctx={ctx} litres={litres} setLitres={set} />
        <Panel cls="next-work" title="Upcoming" action={<More onClick={() => ctx.go('Tasks')} />}>
          <Calendar ctx={ctx} limit={4} />
        </Panel>
        <Panel title="Recent activity" action={<More onClick={() => ctx.go('Records')} />}>
          <Records ctx={ctx} short items={items.slice(0, 5)} />
        </Panel>
        <Breakdown ctx={ctx} />
      </div>
    </>
  )
}
