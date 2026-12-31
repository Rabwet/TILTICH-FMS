import React, { useState } from 'react'
import { CalendarPlus } from 'lucide-react'
import { numeric, pluckerCentre, pluckerRate, today, validDate, visible } from '../domain.mjs'
import { fmt, num, Panel } from './common'
import { Field } from './fields'

const centres = ['KTDA', 'Green leaf']
const firstDay = '1900-01-01'

export function TeaRates({ ctx }) {
  const [centre, setCentre] = useState(centres[0])
  const [date, setDate] = useState(today)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!ctx.owner) return null
  const current = today()
  const history = visible(ctx.rows)
    .filter((r) => r.kind === 'teaRate')
    .map((r) => ({ ...r, centre: pluckerCentre(r.centre ?? r.buying_centre) }))
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))
  const duplicate = history.some((r) => r.centre === centre && date === r.effective_from)
  const locked = busy || ctx.offline
  async function save(event) {
    event.preventDefault()
    if (locked || duplicate || !ctx.owner) return
    setError('')
    const rate = Number(amount)
    if (!numeric(rate, true) || rate > 10000 || !validDate(date) || date < firstDay) {
      setError('Enter a rate from KSh 0.01 to 10,000 and a valid effective date.')
      return
    }
    setBusy(true)
    try {
      const saved = await ctx.submit({
        op: 'update_rates',
        centre,
        rate_per_kg: rate,
        effective_from: date,
      })
      if (saved) setAmount('')
    } catch (e) {
      setError(e.message || 'Could not save this rate.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title="Tea plucker rates" cls="tea-settings">
      <p>New weigh-ins use the buying centre’s rate on the delivery date. Saved wages stay unchanged.</p>
      <div className="tr-current">
        {centres.map((name) => (
          <div key={name}>
            <span>{name}</span>
            <strong>KSh {num(pluckerRate(name, current, ctx.rows))}/kg</strong>
            <small>Active today</small>
          </div>
        ))}
      </div>
      <form onSubmit={save} aria-label="Set tea plucker rate">
        <Field label="Buying centre">
          <select
            name="centre"
            value={centre}
            disabled={locked}
            onChange={(e) => setCentre(e.target.value)}
          >
            {centres.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
        <Field label="Rate (KSh/kg)">
          <input
            name="rate_per_kg"
            type="number"
            min="0.01"
            max="10000"
            step="0.01"
            inputMode="decimal"
            required
            disabled={locked}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Effective from">
          <input
            name="effective_from"
            type="date"
            min={firstDay}
            required
            disabled={locked}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <button type="submit" className="primary" disabled={locked || duplicate}>
          <CalendarPlus size={17} aria-hidden="true" />
          {busy ? 'Saving…' : 'Save rate'}
        </button>
      </form>
      {ctx.offline && <p role="status">Reconnect to save a rate.</p>}
      {duplicate && (
        <p role="status">A {centre} rate already starts on that date. Choose a different date.</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <details>
        <summary>Rate history</summary>
        <div className="scroll">
          <table aria-label="Tea plucker rate history">
            <thead>
              <tr>
                <th scope="col">Buying centre</th>
                <th scope="col">KSh/kg</th>
                <th scope="col">Effective from</th>
                <th scope="col">Updated by</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.id}>
                  <td>{r.centre}</td>
                  <td>{num(r.rate_per_kg)}</td>
                  <td>
                    {fmt(r.effective_from)}
                    {r.effective_from > current && <small> · Scheduled</small>}
                  </td>
                  <td>{r.updated_by || '—'}</td>
                </tr>
              ))}
              {centres
                .filter(
                  (name) => !history.some((r) => r.centre === name && r.effective_from === firstDay),
                )
                .map((name) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{num(pluckerRate(name))}</td>
                    <td>Initial rate</td>
                    <td>System</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  )
}
