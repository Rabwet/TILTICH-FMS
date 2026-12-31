import React, { useState } from 'react'
import { AccessPanel } from './phones'
import { Appearance } from './appearance'
import { PluckerSummary } from './tea-summary'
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

import {Group, Stats} from './pages'
import {TeaRates} from './tea-rates'
import {MilkReview} from './withdrawal'
export function Reports({ ctx }) {
  const { month, rows } = ctx
  const { data, entries } = finances(rows, month)
  const fields = ['income', 'cost', 'labour', 'net', 'stock', 'home']
  const header = ['Enterprise', 'Income', 'Expenses', 'Wages', 'Cash net', 'Stock used', 'Home value']
  const lines = data.map((d) => [d.enterprise, ...fields.map((k) => d[k])])
  const total = ['Total', ...fields.map((k) => sum(data, (x) => x[k]))]
  const pending = inMonth(rows, month).filter(
    (r) =>
      (r.kind === 'expense' && r.status !== 'Paid') ||
      (r.sold > 0 && !r.price) ||
      (r.home > 0 && !r.homePrice),
  )
  const table = [
    ['Tiltich Smart Farm', month, 'KES'],
    header,
    ...lines,
    total,
    [],
    ['Date', 'Enterprise', 'Description', 'Type', 'KES', 'ID'],
    ...entries.map((r) => [r.date, r.enterprise, r.name, r.field, r.total, r.id]),
  ]
  return (
    <>
      <PageTitle title="Enterprise reports" ctx={ctx} monthly>
        <Export name={month + '-report'} table={table} />
      </PageTitle>
      <Stats
        data={[
          ['Income', kes(total[1])],
          ['Expenses & wages', kes(round(total[2] + total[3]))],
          ['Net cash', kes(total[4])],
          ['Household value', kes(total[6])],
        ]}
      />
      <Panel title={monthName(month) + ' · Confirmed cash (KES)'}>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {header.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...lines, total].map((line) => (
                <tr key={line[0]}>
                  {line.map((x, i) => (
                    <td key={i}>{num(x)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Net cash uses receipts less paid expenses and wages. Stock used shows allocated input value
          separately to avoid counting purchases twice. Household use, milk statements and estimates do not
          enter net cash.
        </p>
        {pending.length > 0 && (
          <p className="warn">
            {pending.length} entries have unconfirmed payments or missing values. This cash report is
            partial.
          </p>
        )}
      </Panel>
      <Panel title="Posted entries">
        {entries.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Date</th>
                  <th>Enterprise</th>
                  <th>Type</th>
                  <th>KES</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td>{fmt(r.date)}</td>
                    <td>{r.enterprise}</td>
                    <td>{r.field}</td>
                    <td>{num(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="No confirmed entries this month." />
        )}
      </Panel>
      {pending.length > 0 && (
        <Panel title="Awaiting confirmation">
          <Records ctx={ctx} items={pending} />
        </Panel>
      )}
    </>
  )
}
function FinanceTotals({shown,q}){return <>
          {true && (
            <Stats
              data={[
                [q ? 'Matching amount' : 'Recorded by billing month', kes(sum(shown, (r) => r.amount))],
                ['Entries', shown.length],
                ['Paid entries', shown.filter((r) => r.status === 'Paid').length],
                ['Amount missing', shown.filter((r) => r.amount == null).length],
              ]}
            />
          )}
</>}
function FinanceHelp({kind,tab}){return <>
            {kind === 'expense' && (
              <p>
                Recorded amounts include unpaid and brought-forward lines. Open a record to confirm payment.
                Cash reports use the payment date.
              </p>
            )}
            {tab === 'Sales' && (
              <p>
                Open a sale to confirm its price. Milk and harvest sales with prices are included
                automatically in the cash report.
              </p>
            )}
</>}
export default function OwnerScreen({ ctx }) {
 const {open,owner,go}=ctx
 if(!owner)return null
 const suggestions=ctx.reminders.filter(t=>!t.target && t.date<=day(today(),14))
 switch(ctx.page){
 case 'Finance':return <Group ctx={ctx} finance={{tabs:{Expenses:'expense',Income:'income',Sales:'milk',Labour:'labour'},Totals: FinanceTotals,Help: FinanceHelp}}/>
 case 'Reports':return <Reports ctx={ctx}/>
    case 'Review':
      return (
        <>
          <PageTitle title="Owner review" ctx={ctx} action="draft" />
          <MilkReview ctx={ctx}/>
          <Panel title="Pending approvals">
            <p>Review worker expenses and suggested tasks before they enter the farm records.</p>
            {ctx.pending.length ? (
              <Records ctx={ctx} items={ctx.pending} />
            ) : (
              <Empty text="No suggestions or expenses are waiting for approval." />
            )}
          </Panel>
          {suggestions.length > 0 && (
            <Panel title="Suggested follow-ups">
              <p>
                These dates come from the farm schedule for the next two weeks. Check each date before
                adding a task.
              </p>
              {suggestions.map((t, i) => (
                <div key={i} className="due">
                  <span className="stretch">
                    <b>{t.name}</b>
                    <small>
                      {fmt(t.date)}{t.date < today() ? ' · Overdue' : ''} · {t.enterprise}
                    </small>
                  </span>
                  <button type="button"
                    className="secondary"
                    onClick={() => ctx.submit({ op: 'add', data: { ...t, kind: 'task' } })}
                  >
                    <Plus size={16} />
                    Add task
                  </button>
                </div>
              ))}
            </Panel>
          )}
        </>
      )
    case 'Settings':
      return (
        <>
          <PageTitle title="Farm settings" ctx={ctx} />
          <Appearance />
          <TeaRates ctx={ctx} />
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
          {owner && !ctx.cloud && (
            <Panel
              title="Worker access"
              action={
                <button type="button" className="secondary" onClick={() => open('worker', { name: ctx.worker })}>
                  {ctx.worker ? 'Change login' : 'Set up worker'}
                </button>
              }
            >
              <p>
                {ctx.worker || 'No worker login configured.'} Workers can log field activities and submit
                expenses. Only owners can see financial records, contacts and reports.
              </p>
            </Panel>
          )}
          {ctx.cloud ? (
            <AccessPanel ctx={ctx} />
          ) : (
            <Panel title="Local storage" action={<More onClick={() => open('sync')} text="Sync details" />}>
              <p>
                The farm database is on this computer. This browser keeps a local copy for offline use. Sign
                out before sharing this browser.
              </p>
              {owner && (
                <p>
                  The server takes a local snapshot on startup and checks hourly for a new day. It retains
                  30 daily snapshots under %LOCALAPPDATA%\Tiltich\backups. These copies are on the same
                  drive.
                </p>
              )}
            </Panel>
          )}
        </>
      )
 default:return null
 }
}
