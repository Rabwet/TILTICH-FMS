import React, { useEffect, useRef } from 'react'
import {
  Milk,
  Sprout,
  Wallet,
  ClipboardList,
  Package,
  UsersRound,
  ArrowRight,
  X,
  ChevronRight,
  CalendarDays,
  ChevronDown,
  Plus,
  Search,
  FileDown,
  Printer,
} from 'lucide-react'
import { TeaShoot, Bee } from './art'
import { period, today, cowTag, pluckerCentre, pluckerRate, milkTotal, round, byKind, sum } from '../domain.mjs'

export const num = (x) => (x == null ? '—' : x.toLocaleString('en-KE', { maximumFractionDigits: 2 }))
export const kes = (n) => (n == null ? 'Pending' : 'KES ' + num(n))
export const fmt = (s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  s
    ? new Date(s.length === 7 ? s + '-01' : s).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' })
    : '—'
export const monthName = (m) => fmt(m, { month: 'long', year: 'numeric' })
export function shift(m, n) {
  const d = new Date(m + '-01')
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 7)
}
export const titles = {
  cow: 'Add animal',
  milk: 'Log milk',
  event: 'Herd event',
  block: 'Add tea block',
  plucking: 'Tea weigh-in',
  payout: 'Tea payout',
  hive: 'Add hive',
  inspection: 'Hive inspection',
  plot: 'Add farm',
  planting:'Start season',fieldwork:'Log fieldwork',soil:'Record soil condition',seasonEnd:'Close season',cropSale:'Sell stored harvest',allocate:'Assign crop cost',
  harvest: 'Log harvest',
  task: 'New task',
  labour: 'Log labour',
  stock: 'Add stock item',
  movement: 'Stock movement',
  expense: 'Log expense',
  income: 'Log income',
  contact: 'New contact',
  draft: 'Suggest a task',
  price: 'Confirm sale price',
  settle: 'Confirm payment',
  worker: 'Worker access',
}
export const kinds = {
  cow: 'Animal',
  weight: 'Milk delivery',
  milk: 'Milking',
  event: 'Herd event',
  block: 'Tea block',
  teaMonth: 'Tea statement',
  plucking: 'Tea delivery',
  payout: 'Tea payout',
  hive: 'Hive',
  inspection: 'Hive inspection',
  plot: 'Farm',
  planting:'Planting',fieldwork:'Fieldwork',soil:'Soil assessment',seasonEnd:'Season closed',cropSale:'Stored crop sale',
  harvest: 'Harvest',
  task: 'Task',
  labour: 'Labour',
  stock: 'Stock item',
  movement: 'Stock movement',
  expense: 'Expense',
  income: 'Income',
  contact: 'Contact',
  draft: 'Suggestion',
}
export const enterpriseIcon = { Dairy: Milk, Tea: TeaShoot, Crops: Sprout, Apiary: Bee, Unassigned: Wallet }
export const iconFor = (r) =>
  (['Tea', 'Apiary'].includes(r.enterprise) && enterpriseIcon[r.enterprise]) ||
  ({ expense: Wallet, task: ClipboardList, stock: Package, movement: Package, contact: UsersRound })[
    r.kind
  ] ||
  enterpriseIcon[r.enterprise] ||
  ClipboardList
export const order = (rows) =>
  [...rows].reverse().sort((a, b) => (b.date || b.month || '').localeCompare(a.date || a.month || ''))
export const inMonth = (rows, m) => rows.filter((x) => period(x) === m)
export const named = (rows, id) => rows.find((r) => r.id === id)?.name || id
export const label = (r, rows) =>
  ({
    weight: 'Milk delivery',
    milk: r.session + ' milking',
    event: r.event + ' · ' + named(rows, r.cow),
    teaMonth: 'Tea delivery · ' + monthName(r.month || '2026-01'),
    plucking: 'Tea delivery · ' + (pluckerCentre(r.centre) || r.centre),
    payout: (pluckerCentre(r.centre) || r.centre) + ' · ' + r.payment,
    inspection: 'Inspection · ' + named(rows, r.hive),
    harvest: r.product + ' harvest',
    planting:r.variety+' planting',
    movement: r.direction + ' · ' + named(rows, r.stock),
  })[r.kind] ||
  r.name ||
  kinds[r.kind]
export function quantity(r) {
  if (r.kind === 'teaMonth')
    return r.ktda == null && r.green == null
      ? 'Unrecorded'
      : num(round((r.ktda || 0) + (r.green || 0))) + ' kg'
  if (r.kind === 'harvest') return num(round(r.sold + r.home + (r.stored||0))) + ' kg'
  if (r.kind === 'milk') return num(milkTotal(r)) + ' L'
  if (r.kind === 'event') return r.sire || r.until || r.provider
  if (r.kind === 'fieldwork') return r.hours ? num(r.hours) + ' h' : r.input
  if (r.kind === 'soil') return r.ph ? 'pH ' + num(r.ph) : r.drainage
  if (r.kind === 'cropSale') return kes(round(r.qty*r.price))
  if (r.kind === 'labour') return kes(round(r.wage * r.days))
  if (r.kind === 'movement') return num(r.qty)
  if (r.kg != null) return num(r.kg) + ' kg'
  if (['income', 'expense', 'payout'].includes(r.kind)) return kes(r.amount)
  return r.status || r.strength || r.variety || r.role || r.assigned
}
export function teaDetails(rows, m) {
  const r = rows.find((i) => i.kind === 'teaMonth' && i.month === m)
  const logs = inMonth(byKind(rows, 'plucking'), m)
  const part = (key, name) => {
    const x = logs.filter((i) => pluckerCentre(i.centre) === name)
    return r?.[key] == null && !x.length ? null : round((r?.[key] || 0) + sum(x, (i) => i.kg))
  }
  const k = part('ktda', 'KTDA'),
    g = part('green', 'Green leaf')
  const total = k == null && g == null ? null : round((k || 0) + (g || 0))
  function estimate(key,name,index){
    const historic = r?.rates?.[index] ?? pluckerRate(name)
    const delivered = logs.filter(x=>pluckerCentre(x.centre)===name)
    return round((r?.[key]||0)*historic + sum(delivered,x=>round(x.kg*(x.rate_per_kg ?? x.pluckers?.[0]?.rate_per_kg ?? pluckerRate(name)))))
  }
  const kWage=estimate('ktda','KTDA',0), gWage=estimate('green','Green leaf',1)
  return {k,g,total,kWage,gWage,wage:total==null?null:round(kWage+gWage)}
}
export function Modal({ children, title, close, wide }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    const trigger = document.activeElement
    d.showModal()
    d.querySelector('.filter input')?.focus()
    return () => {
      d.close()
      if (trigger?.isConnected) trigger.focus({preventScroll:true})
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={typeof title === 'string' ? title : undefined}
      className={wide ? 'wide' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export function Month({ ctx }) {
  const { month: m, setMonth } = ctx
  const months = new Set([today().slice(0, 7), m, ...ctx.rows.map(period).filter(Boolean)])
  for (let i = 0; i < 12; i++) months.add(shift(today().slice(0, 7), -i))
  return (
    <div className="month">
      <CalendarDays size={17} />
      <select aria-label="Report month" value={m} onChange={(e) => setMonth(e.target.value)}>
        {[...months]
          .sort()
          .reverse()
          .map((x) => (
            <option key={x} value={x}>
              {monthName(x)}
            </option>
          ))}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}
export function PageTitle({ ctx, title, action, monthly, children }) {
  return (
    <div className="page-title">
      <h1>{title}</h1>
      <div className="actions">
        {monthly && <Month ctx={ctx} />}
        {children}
        {action && (
          <button type="button" className="primary" onClick={() => ctx.open(action)}>
            <Plus size={19} />
            {titles[action] || 'Log activity'}
          </button>
        )}
      </div>
    </div>
  )
}
export function Panel({ title, children, action, cls = '' }) {
  return (
    <section className={'panel ' + cls}>
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}
export function More({ onClick, text = 'View all' }) {
  return (
    <button type="button" className="link" onClick={onClick}>
      {text} <ArrowRight size={15} />
    </button>
  )
}
export function Empty({ text = 'No records for this period.', children }) {
  return (
    <div className="empty">
      {text}
      {children}
    </div>
  )
}
export function Records({ ctx, items, limit = 20, short = false }) {
  const [n, set] = React.useState(limit)
  if (!items.length) return <Empty />
  return (
    <>
      <div className="records">
        {items.slice(0, n).map((r) => {
          const Icon = iconFor(r)
          return (
            <button type="button" className="record" key={r.id} onClick={() => ctx.open('detail', r)}>
              <span className={'tile ' + (r.kind === 'expense' ? 'cost' : r.enterprise || '')}>
                <Icon size={19} />
              </span>
              <span className="stretch">
                <b>{label(r, ctx.rows)}</b>
                {r.withdrawal_conflict && <small className="withdrawal-flag">Withdrawal conflict</small>}
                <small>
                  {!r.date && !r.month
                    ? (r.kind === 'cow' ? cowTag(r) : kinds[r.kind] || '—')
                    : fmt(r.date || r.month, r.date ? undefined : { month: 'short', year: 'numeric' })}
                  {r.kind === 'task' && !r.done && r.date < today() && <span className="overdue late">Overdue</span>}
                  {r.plot && ' / '+named(ctx.rows,r.plot)}
                  {r.season==='between' && ' / Between seasons'}
                  {r.season && r.season!=='between' && ' / '+(ctx.rows.find(s=>s.id===r.season)?.variety||'Season')}
                  {!short && r.category ? ' · ' + r.category : ''}
                  {!short && r.kind === 'expense' ? ' · ' + r.status : ''}
                  {ctx.owner && r.submittedBy && r.author ? ' · ' + r.author : ''}
                </small>
              </span>
              {r.enterprise && <span className={'tag ' + r.enterprise}>{r.enterprise}</span>}
              <strong>{String(quantity(r) ?? '').trim() || '—'}</strong>
              <ChevronRight size={15} />
            </button>
          )
        })}
      </div>
      {n < items.length && (
        <button type="button" className="link more" onClick={() => set(n + limit)}>
          Show more ({items.length - n})
        </button>
      )}
    </>
  )
}
export function Filter({ value, onChange, placeholder = 'Search records' }) {
  return (
    <label className="filter">
      <Search size={17} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function download(name, table) {
  const csv = table
    .map((row) =>
      row
        .map((x) => {
          let s = String(x ?? '')
          if (typeof x === 'string' && /^[\s=+@-]/.test(s)) s = "'" + s
          return '"' + s.replaceAll('"', '""') + '"'
        })
        .join(','),
    )
    .join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }))
  a.download = 'Tiltich-' + name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export function Export({ name, table }) {
  return (
    <>
      <button type="button" className="secondary" onClick={() => download(name, table)}>
        <FileDown size={17} />
        CSV
      </button>
      <button type="button" className="secondary" onClick={() => window.print()}>
        <Printer size={17} />
        Print / PDF
      </button>
    </>
  )
}
