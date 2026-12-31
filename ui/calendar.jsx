import React, { useState } from 'react'
import { Check, FlaskConical, Shovel, RefreshCw, Wheat, CloudSun } from 'lucide-react'
import { careWindows, harvestEstimate, round, seasonOf, today } from '../domain.mjs'
import { Weather } from './weather'
import { Panel, fmt, num } from './common'
import { weatherAdvice, guidance } from './crop-report.mjs'

const stepLook = {
  'Review nutrition': ['Feed', FlaskConical],
  'Check weeds': ['Weeds', Shovel],
  'Recheck weeds': ['Recheck', RefreshCw],
}
const daysTo = (date, now) => Math.round((Date.parse(date) - Date.parse(now)) / 864e5)
function status(step, closed, now) {
  if (step.done) return ['done', 'Done']
  if (closed) return ['past', 'Not logged']
  if (step.waiting) return ['due', 'Waiting']
  if (step.activity !== 'Harvest' && step.last && now > step.last) return ['late', 'Late']
  const wait = step.daysLeft ?? daysTo(step.date, now)
  if (wait > 0) return ['next', wait === 1 ? 'Tomorrow' : 'In ' + wait + ' days']
  if (step.activity === 'Harvest') return wait === 0 ? ['due', 'Today'] : ['due', 'Harvest time']
  return wait < -14 && !step.last ? ['past', 'Not logged'] : ['due', 'Due']
}
export function Care({ ctx, season: s, farm, log }) {
  const [site, setSite] = useState(null)
  const [picked, pick] = useState(null)
  const weather = weatherAdvice(site, farm.id, ctx.offline)
  const guide = guidance(s)
  const estimate = harvestEstimate(s)
  const now = today()
  const harvestDate = s.harvest_date || s.harvest || estimate?.harvest
  const left = daysTo(harvestDate, now)
  const harvests = ctx.rows.filter((x) => x.kind === 'harvest' && seasonOf(x) === s.id)
  const plan = [
    ...careWindows(ctx.rows, s),
    {
      name: harvests.length ? 'Review next picking' : 'Check harvest',
      date: harvestDate,
      daysLeft: left,
      activity: 'Harvest',
      basis:
        estimate && estimate.first !== estimate.last
          ? 'Maturity window: ' +
            fmt(estimate.first) +
            ' – ' +
            fmt(estimate.last) +
            ' (' +
            estimate.source +
            ')'
          : 'Recorded date',
    },
  ]
  const step =
    plan.find((p) => p.name === picked) ||
    plan.find((p) => !p.done && (p.waiting || (p.last || p.date) >= now)) ||
    plan[plan.length - 1]
  const harvest = step.activity === 'Harvest'
  const span = Date.parse(harvestDate) - Date.parse(s.planted)
  const done =
    span > 0 ? Math.min(100, Math.max(0, (100 * (Date.parse(now) - Date.parse(s.planted))) / span)) : 100
  const rain = weather.days.reduce((total, d) => total + d.rain_mm, 0)
  return React.createElement(
    Panel,
    {
      title: 'Crop calendar',
      cls: 'crop-calendar',
      action: React.createElement(
        'b',
        { className: 'crop-pill' },
        s.end ? 'Closed' : left > 0 ? left + (left === 1 ? ' day' : ' days') + ' to harvest' : 'Harvest time',
      ),
    },
    React.createElement(
      'div',
      { className: 'crop-progress', 'aria-hidden': 'true' },
      React.createElement('i', { style: { width: done + '%' } }),
    ),
    React.createElement(
      'div',
      { className: 'crop-dates' },
      React.createElement('small', null, 'Planted ', fmt(s.planted)),
      React.createElement('small', null, 'Harvest ', fmt(harvestDate)),
    ),
    React.createElement(
      'div',
      { className: 'step-rail' },
      plan.map((p) => {
        const [tone, label] = status(p, !!s.end, now)
        const [short, Icon] = stepLook[p.name] || ['Harvest', Wheat]
        return React.createElement(
          'button',
          {
            type: 'button',
            key: p.name,
            className: 'step-tab ' + tone,
            'aria-pressed': p === step,
            onClick: () => pick(p.name),
          },
          React.createElement(
            'span',
            { className: 'step-icon' },
            p.done ? React.createElement(Check, { size: 20 }) : React.createElement(Icon, { size: 20 }),
          ),
          React.createElement('b', null, short),
          React.createElement('small', null, label),
        )
      }),
    ),
    React.createElement(
      'div',
      { className: 'step-card' },
      React.createElement(
        'div',
        null,
        React.createElement('b', null, step.name),
        React.createElement(
          'small',
          null,
          step.waiting
            ? step.basis
            : fmt(step.date) + (step.last && step.last !== step.date ? ' \u2013 ' + fmt(step.last) : ''),
        ),
      ),
      step.done
        ? React.createElement(
            'button',
            { type: 'button', className: 'link', onClick: () => ctx.open('detail', step.done) },
            'View log',
          )
        : !s.end &&
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'primary',
                onClick: () =>
                  log(
                    harvest ? 'harvest' : 'fieldwork',
                    harvest ? {} : { activity: step.waiting ? 'Emergence' : step.activity },
                  ),
              },
              step.waiting ? 'Log emergence' : 'Log',
            ),
      React.createElement(
        'details',
        { key: step.name },
        React.createElement('summary', null, 'Tips'),
        React.createElement('p', null, guide[harvest ? 2 : step.activity === 'Weeding' ? 0 : 1]),
        React.createElement('p', null, step.basis),
        React.createElement('p', null, 'Follow soil-test advice, product labels and harvest intervals.'),
      ),
    ),
    !s.end &&
      React.createElement(
        'details',
        { className: 'crop-weather' },
        React.createElement(
          'summary',
          null,
          React.createElement(CloudSun, { size: 18 }),
          !weather.days.length ? 'Weather' : rain ? num(round(rain)) + ' mm rain ahead' : 'Dry ahead',
        ),
        React.createElement('p', null, weather.note),
        React.createElement(Weather, { ctx, kind: 'plot', target: farm.id, onSite: setSite }),
      ),
  )
}
