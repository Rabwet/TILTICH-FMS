import React, { useRef, useState } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import {
  teaKgLimit,
  pluckerCentre,
  pluckerNameLimit,
  pluckerRate,
  pluckerRowLimit,
  pluckerWage,
  sum,
  today,
  validDate,
} from '../domain.mjs'
import { num } from './common'
import { Field } from './fields'
import './tea-fields.css'

export function TeaIntro({ owner }) {
  return (
    <div className="tea-intro">
      <p>Enter new deliveries only. Monthly workbook totals are already included.</p>
      {owner && (
        <button
          className="tea-payout-link"
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('tiltich:payouts'))}
        >
          Plucker Payout Summary <ArrowRight size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

// Old free-text notes cannot reliably identify a plucker's share of a delivery.
// Carry them forward on a retry without inferring weights or counting them twice.
export function teaDelivery(form, legacy) {
  const weights = form.getAll('pluckerKg')
  const pluckers = []
  form.getAll('pluckerName').forEach((value, i) => {
    const name = value.trim(),
      kg = weights[i]
    if (!name && kg === '') return
    if (!name || kg === '') throw Error('Enter both a name and a weight for each plucker.')
    pluckers.push({ name, kg: Number(kg) })
  })
  return {
    kg: Number(form.get('kg')),
    centre: form.get('centre'),
    receipt: form.get('receipt').trim(),
    pluckers,
    ...(legacy?.trim() ? { plucker: legacy } : {}),
  }
}

function weightOf(rows) {
  const weighed = rows.filter((row) => row.name.trim() && row.kg !== '' && Number(row.kg) >= 0)
  return weighed.length ? sum(weighed, (row) => row.kg) : null
}

export function TeaFields({ initial, owner, rows: records = [], date = initial.date || today() }) {
  const [centre, setCentre] = useState(initial.centre ? pluckerCentre(initial.centre) || '' : 'KTDA')
  const [rows, setRows] = useState(() =>
    (initial.pluckers || []).map(({ name, kg }, key) => ({ key, name, kg: String(kg ?? '') })),
  )
  const nextKey = useRef(rows.length)
  // null means automatic. An explicit total remains manual even if the sum
  // temporarily matches it, a row is removed, or the centre changes.
  const [manual, setManual] = useState(() => {
    const value = initial.kg ?? initial.total_kg
    return value == null ? null : String(value)
  })
  const weighed = weightOf(rows)
  const total = manual ?? weighed ?? ''
  const mismatch = manual !== null && manual !== '' && weighed !== null && Number(manual) !== weighed
  const rate = owner && centre && validDate(date) ? pluckerRate(centre, date, records) : null
  const wage = ({ name, kg }) => (rate && name.trim() ? pluckerWage(kg, centre, date, records) : 0)
  const wages = rate ? sum(rows, wage) : null

  function changeRows(next) {
    if (manual === '') setManual(null)
    setRows(next)
  }
  function editRow(key, field, value) {
    changeRows(rows.map((entry) => (entry.key === key ? { ...entry, [field]: value } : entry)))
  }
  function addRow() {
    setRows([...rows, { key: nextKey.current++, name: '', kg: '' }])
  }
  return (
    <>
      <Field label="Total (kg)">
        <input
          name="kg"
          type="number"
          inputMode="decimal"
          min="0.01"
          max={teaKgLimit}
          step="0.01"
          value={total}
          onChange={(event) => setManual(event.target.value)}
          required
        />
      </Field>
      <Field label="Buying centre">
        <select name="centre" value={centre} onChange={(event) => setCentre(event.target.value)} required>
          {!centre && (
            <option value="" disabled>
              Choose a centre
            </option>
          )}
          <option value="KTDA">KTDA</option>
          <option value="Green leaf">Green leaf</option>
        </select>
      </Field>
      <Field label="Receipt number" className="full">
        <input
          name="receipt"
          type="text"
          required
          pattern=".*\S.*"
          maxLength={500}
          defaultValue={initial.receipt}
        />
      </Field>
      <div className="full tea-pluckers" role="group" aria-label="Pluckers">
        <div className="tea-split">
          <b>
            Pluckers <small>optional</small>
          </b>
          {owner && (
            <span className="tea-rate" aria-live="polite">
              {rate ? `Rate: KSh ${num(rate)}/kg (${centre})` : 'Choose a date and centre'}
            </span>
          )}
        </div>
        {initial.plucker && <p className="tea-legacy">Previous plucker note: {initial.plucker}</p>}
        {rows.length > 0 && (
          <div className={owner ? 'tea-list' : 'tea-list tea-list-worker'}>
            <div className="tea-line tea-columns" aria-hidden="true">
              <span>Plucker name</span>
              <span>kg</span>
              {owner && <span className="tea-row-pay">Pay</span>}
            </div>
            {rows.map(({ key, name, kg }, i) => (
              <div className="tea-line" key={key}>
                <input
                  aria-label={'Plucker ' + (i + 1) + ' name'}
                  name="pluckerName"
                  autoComplete="off"
                  autoFocus={key >= (initial.pluckers?.length || 0)}
                  placeholder="Name"
                  value={name}
                  required={kg !== ''}
                  pattern={kg === '' ? undefined : '.*\\S.*'}
                  maxLength={pluckerNameLimit}
                  onChange={(event) => editRow(key, 'name', event.target.value)}
                />
                <input
                  aria-label={'Plucker ' + (i + 1) + ' weight (kg)'}
                  type="number"
                  name="pluckerKg"
                  inputMode="decimal"
                  placeholder="0.00"
                  min="0"
                  max={teaKgLimit}
                  step="0.01"
                  value={kg}
                  required={!!name.trim()}
                  onChange={(event) => editRow(key, 'kg', event.target.value)}
                />
                {owner && (
                  <output className="tea-row-pay" aria-label={'Plucker ' + (i + 1) + ' pay'}>
                    {name.trim() && rate && kg !== '' ? 'KSh ' + num(wage({ name, kg })) : '—'}
                  </output>
                )}
                <button
                  type="button"
                  className="tea-remove"
                  aria-label={'Remove plucker ' + (i + 1)}
                  onClick={() => changeRows(rows.filter((entry) => entry.key !== key))}
                >
                  ×
                </button>
                {kg !== '' && !name.trim() && (
                  <small className="field-error tea-name-error" role="alert">
                    Enter a name for plucker {i + 1}. This weight isn’t included yet.
                  </small>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="tea-split tea-totals">
          <button
            className="tea-add"
            type="button"
            onClick={addRow}
            disabled={rows.length >= pluckerRowLimit}
          >
            <Plus size={16} aria-hidden="true" /> Add plucker
          </button>
          {owner && (
            <span aria-live="polite">
              Total wages: <b>{wages == null ? '—' : 'KSh ' + num(wages)}</b>
            </span>
          )}
        </div>
        {rows.length >= pluckerRowLimit && (
          <small>Maximum of {pluckerRowLimit} pluckers per delivery.</small>
        )}
        {mismatch && (
          <div className="tea-difference" role="status">
            <span>
              Plucker weights sum to {num(weighed)} kg vs. {num(Number(manual))} kg total.
            </span>
            <button type="button" onClick={() => setManual(null)}>
              Use {num(weighed)} kg
            </button>
          </div>
        )}
      </div>
    </>
  )
}
