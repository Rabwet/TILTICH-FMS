import React, { Fragment, useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, Download, Leaf, Scale, UsersRound, Wallet } from 'lucide-react'
import { today } from '../domain.mjs'
import { fmt, monthName, num } from './common'
import { payoutSummary, payoutCSV, payoutFilename, payoutMonths } from './tea-payout.mjs'

const money = n => 'KSh ' + num(n)
const centreLabel = (centre, rate) => centre + ' (' + (rate == null ? 'multiple rates' : money(rate) + '/kg') + ')'

function saveCsv(summary) {
  const blob = new Blob([payoutCSV(summary)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = payoutFilename(summary)
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function Ledger({ summary }) {
  const [expanded, setExpanded] = useState(null)
  const { rows, totals } = summary
  if (!rows.length) return (
    <div className="tp-empty" role="status">
      <Leaf size={27} />
      <h2>No plucker weights recorded</h2>
      <p>Choose a different month or centre, or add names and weights in Tea weigh-in.</p>
    </div>
  )
  return (
    <div className="tp-ledger" tabIndex={0} role="region" aria-label="Plucker payments">
      <table aria-label="Monthly plucker payouts">
        <thead><tr>
          <th scope="col">Plucker</th>
          <th scope="col">KTDA (kg)</th>
          <th scope="col">Green leaf (kg)</th>
          <th scope="col">Total (kg)</th>
          <th scope="col" aria-sort="descending">Total Pay</th>
        </tr></thead>
        <tbody>
          {rows.map(r => {
            const open = expanded === r.name
            return <Fragment key={r.name}>
              <tr className={open ? 'tp-open' : undefined}>
                <th scope="row">
                  <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : r.name)}>
                    <ChevronDown size={15} /><span>{r.name}</span>
                  </button>
                </th>
                <td>{num(r.ktdaKg)}</td>
                <td>{num(r.greenKg)}</td>
                <td>{num(r.kg)}</td>
                <td>{money(r.pay)}</td>
              </tr>
              {open && <tr className="tp-breakdown"><td colSpan={5}>
                <ul aria-label={'Weigh-ins for ' + r.name}>
                  {r.details.map((d, i) => (
                    <li key={(d.id || i) + '-' + d.rate}>
                      <time dateTime={d.date}>{fmt(d.date)}</time>
                      <span>{d.centre === 'KTDA' ? 'KTDA' : 'Green leaf'}</span>
                      <span>{num(d.kg)} kg</span>
                      <b>{money(d.wage)}</b>
                      <small>{money(d.rate)}/kg{d.receipt && ' · Receipt ' + d.receipt}</small>
                    </li>
                  ))}
                </ul>
              </td></tr>}
            </Fragment>
          })}
        </tbody>
        <tfoot><tr>
          <th scope="row">Total</th>
          <td>{num(totals.ktdaKg)}</td>
          <td>{num(totals.greenKg)}</td>
          <td>{num(totals.kg)}</td>
          <td>{money(totals.pay)}</td>
        </tr></tfoot>
      </table>
    </div>
  )
}

export function PluckerSummary({ ctx, back }) {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [filter, setFilter] = useState('all')
  if (!ctx.owner) return null
  const summary = payoutSummary(ctx.rows, month, filter)
  const { totals, active, unallocated, mismatched, rates } = summary
  const ktda = centreLabel('KTDA', rates.KTDA)
  const green = centreLabel('Green leaf', rates['Green leaf'])
  const filters = [['all', 'All centres'], ['ktda', ktda], ['green-leaf', green]]
  const mixed = (filter !== 'green-leaf' && rates.KTDA == null) || (filter !== 'ktda' && rates['Green leaf'] == null)
  const months = [...new Set([month, ...payoutMonths(ctx.rows)])].sort().reverse()
  return (
    <div className="tea-pay" aria-label="Tea payouts" role="region">
      <button type="button" className="tp-back" onClick={back}>← Tea weigh-in</button>
      <div className="tp-heading">
        <div>
          <h1>Plucker Payout Summary</h1>
          <p>Monthly wages by plucker based on {ktda} and {green}.</p>
        </div>
        <div className="tp-controls">
          <label>
            <CalendarDays size={17}/>
            <select aria-label="Payout month" value={month} onChange={e => setMonth(e.target.value)}>
              {months.map(m => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
            <ChevronDown size={16} />
          </label>
          <button type="button" className="tp-export" onClick={() => saveCsv(summary)}>
            <Download size={17}/> Export CSV
          </button>
        </div>
      </div>
      <div className="tp-kpis" aria-live="polite" aria-atomic="true">
        {[
          [Scale, 'Total Plucked', num(totals.kg) + ' kg'],
          [Wallet, 'Total Payout', money(totals.pay)],
          [UsersRound, 'Active Pluckers', num(active)]
        ].map(([Icon, label, value]) => (
          <div key={label}><span><Icon size={17}/>{label}</span><strong>{value}</strong></div>
        ))}
      </div>
      <div className="tp-filters" role="group" aria-label="Buying centre">
        {filters.map(([id, text]) => (
          <button type="button" key={id} aria-pressed={id === filter} onClick={() => setFilter(id)}>{text}</button>
        ))}
      </div>
      {mixed && <p className="tp-rate-note">Expand a name to check saved rates. The CSV separates multiple rates for the same plucker and centre. A blank rate means no single rate applies.</p>}
      {(ctx.offline || ctx.queue?.length > 0 || ctx.error) && (
        <p className="tp-warning" role="status">This device may have unsynced changes. Sync before signing off wages.</p>
      )}
      <Ledger key={month + filter} summary={summary}/>
      {(unallocated > 0 || mismatched > 0) && (
        <div className="tp-notes">
          {unallocated > 0 && <p>{unallocated} {unallocated === 1 ? 'weigh-in has' : 'weigh-ins have'} no named weights and {unallocated === 1 ? 'is' : 'are'} excluded from pay.</p>}
          {mismatched > 0 && <p>{mismatched} {mismatched === 1 ? 'weigh-in has a different delivery total' : 'weigh-ins have different delivery totals'}. Pay uses the named weights.</p>}
        </div>
      )}
    </div>
  )
}

// A second native dialog keeps the weigh-in mounted and returns focus to its button.
export function PayoutDialog({ ctx, back }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} aria-label="Plucker Payout Summary" className="tp-dialog"
    onCancel={back} onClick={e => { if (e.target === ref.current) back() }}>
    <PluckerSummary ctx={ctx} back={back} />
  </dialog>
}
