import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Menu,
  X,
  Plus,
  ArrowRight,
  LogOut,
  LayoutDashboard,
  Milk,
  Sprout,
  ClipboardList,
  Package,
  BookOpen,
  Wallet,
  ChartNoAxesCombined,
  CloudCheck,
  CloudOff,
  Search,
  Settings,
  MapPin,
  Bell,
  ChevronDown,
  ChevronRight,
  UsersRound,
  ClipboardCheck,
  RefreshCw,
  NotebookPen,
  CalendarDays,
  FileText,
  CheckCircle2,
} from 'lucide-react'
import {
  today,
  byKind,
  displayRecord, withdrawalMatches, flagWithdrawals,
  reminders,
  alerts,
  visible,
  isReview,
  period,
  workerKinds,
  day,
} from '../domain.mjs'
import { farmStore, api } from './store'
import { useHerdPhotos } from './herd-photos'
import { Brand, Hills, Valley, TeaShoot, Bee } from './art'
import { Modal, Panel, Empty, More, Records, Filter, order, titles, fmt } from './common'
import { Form, Detail, Quick } from './forms'
import { Content } from './pages'
import { CropFarms } from './crop-farms'
import { Overview, Calendar } from './dashboard'
import {useNotices,NoticeBanner,AlertOptions} from './notifications'
import { CloudSignIn } from './signin'
import { accountErrors, EntryForm, Field } from './fields'
import './style.css'
import './workspace.css'
class PageBoundary extends React.Component {
  state = { unavailable:false }
  static getDerivedStateFromError(){ return {unavailable:true} }
  render(){
    return this.state.unavailable ? <div role="alert" className="panel"><p>This screen could not load. Check your connection and reopen it.</p>
      <button type="button" className="secondary" onClick={()=>location.reload()}>Reload</button></div> : this.props.children
  }
}
const loadOwner = () => import('./owner')
const OwnerScreen = React.lazy(loadOwner)
const TreatmentCorrection = React.lazy(()=>import('./withdrawal').then(m=>({default:m.TreatmentCorrection})))
const PayoutDialog = React.lazy(()=>import('./tea-summary').then(m=>({default:m.PayoutDialog})))
const ownerPages=['Finance','Review','Reports','Settings']
import './tea-summary.css'
import { initAppearance } from './appearance'
import './theme.css'
import './release30.css'

function Login({ account, store }) {
  const [error, fail] = useState(account.error || ''),
    [busy, wait] = useState(false)
  const setup = account.setup
  async function login(data, report) {
    const { name, password, role = 'Owner' } = Object.fromEntries(data)
    fail('')
    wait(true)
    try {
      await store.login({ name, password, setup, role })
    } catch (e) {
      if (e.status === 401) report({ password: 'Check the account type and enter your password again.' })
      else fail(e.status ? e.message : 'Check that Tiltich is running on this computer and try again.')
      wait(false)
    }
  }
  return (
    <div className="login">
      <div className="welcome" data-drawn="">
        <Brand />
        <Valley />
        <span className="farm-place"><MapPin size={17} />Olenguruone, Kenya</span>
      </div>
      {account.cloud ? (
        <CloudSignIn account={account} store={store} />
      ) : (
        <EntryForm validate={accountErrors} onSave={login}>
          <h1>{setup ? 'Set up owner access' : 'Welcome back'}</h1>
          <p>
            {setup
              ? 'Choose a password to protect your farm records on this computer.'
              : 'Sign in to Tiltich Smart Farm.'}
          </p>
          {setup ? (
            <Field label="Your name">
              <input
                name="name"
                required
                maxLength="60"
                autoComplete="name"
                defaultValue={location.hostname === '127.0.0.1' ? 'Farm owner' : ''}
              />
            </Field>
          ) : (
            <Field label="Account type">
              <select name="role" defaultValue="Owner" disabled={busy}>
                <option>Owner</option>
                <option>Worker</option>
              </select>
            </Field>
          )}
          <Field label="Password" hint={setup ? 'Use at least 10 characters.' : undefined}>
            <input
              type="password"
              name="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete={setup ? 'new-password' : 'current-password'}
            />
          </Field>
          {setup && (
            <Field label="Confirm password">
              <input
                type="password"
                required
                name="confirm"
                maxLength={128}
                autoComplete="new-password"
              />
            </Field>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="primary">
            {busy ? 'Connecting…' : setup ? 'Create account' : 'Sign in'}
            <ArrowRight size={18} />
          </button>
        </EntryForm>
      )}
    </div>
  )
}
const sections = [
  [
    '',
    [
      ['Overview', LayoutDashboard],
      ['Field', NotebookPen],
      ['Tasks', ClipboardList],
      ['Records', BookOpen],
    ],
  ],
  [
    'Enterprises',
    [
      ['Dairy', Milk],
      ['Tea', TeaShoot],
      ['Apiary', Bee],
      ['Crops', Sprout],
    ],
  ],
  [
    'Management',
    [
      ['Inventory', Package],
      ['Finance', Wallet],
      ['Reports', ChartNoAxesCombined],
      ['Review', ClipboardCheck],
      ['Contacts', UsersRound],
    ],
  ],
]
const names = {
  Field: 'Field log',
  Records: 'Activity records',
  Dairy: 'Dairy herd',
  Tea: 'Tea plantation',
  Crops: 'Crop farms',
  Review: 'Review queue',
}
const workerPages = [
  'Field',
  'Tasks',
  'Records',
  'Inventory',
  'Tea',
  'Dairy',
  'Apiary',
  'Crops',
  'Settings',
]
function Sidebar({ ctx, menu, hide }) {
  const drawer = useRef(null)
  useEffect(() => {
    if (!menu) return
    const launcher = document.activeElement
    drawer.current.querySelector('button').focus()
    const desktop = matchMedia('(min-width: 961px)')
    const hideDrawer = () => hide()
    desktop.addEventListener('change', hideDrawer)
    return () => {
      desktop.removeEventListener('change', hideDrawer)
      requestAnimationFrame(() => {
        const button = launcher?.isConnected ? launcher : document.querySelector('.topbar .mobile')
        button?.focus({preventScroll:true})
      })
    }
  }, [menu])
  return (
    <>
      {menu && <button type="button" className="shade" onClick={hide} aria-label="Close menu" />}
      <aside ref={drawer} className={menu ? 'show' : ''} aria-label="Farm navigation">
        <div className="brandbar">
          <Brand />
          <button type="button" className="icon mobile" aria-label="Close navigation" onClick={hide}>
            <X />
          </button>
        </div>
        <div className="nav-area">
          {sections.map(([group, list]) => (
            <nav key={group} aria-label={group || 'Farm'}>
              {group && <h4>{group}</h4>}
              {list
                .filter(([key]) => (ctx.owner ? key !== 'Field' : workerPages.includes(key)))
                .map(([key, Icon]) => (
                  <button type="button"
                    key={key}
                    aria-current={ctx.page === key ? 'page' : undefined}
                    onClick={() => ctx.go(key)}
                  >
                    <Icon size={19} />
                    {names[key] || key}
                    {key === 'Review' && (ctx.pending.length+ctx.conflicts.length) > 0 && (
                      <span className="count">{ctx.pending.length+ctx.conflicts.length}</span>
                    )}
                  </button>
                ))}
            </nav>
          ))}
        </div>
        <Hills />
        <button type="button" className="settings" aria-current={ctx.page === 'Settings' ? 'page' : undefined} onClick={() => ctx.go('Settings')}>
          <Settings size={19} />
          Settings
        </button>
      </aside>
    </>
  )
}
function Header({ ctx, showMenu }) {
  const { open, queue, error, offline } = ctx
  return (
    <div className="topbar">
      <button type="button" className="icon mobile" aria-label="Menu" onClick={showMenu}>
        <Menu />
      </button>
      <span className="location">
        <MapPin size={17} />
        Olenguruone, Kenya
      </span>
      <b className="mobile">Tiltich</b>
      <span className="today-label">{fmt(today(), {weekday:'long', day:'numeric', month:'long'})}</span>
      <div className="right">
        <button type="button"
          aria-label="Sync status"
          className={'sync ' + (error || offline ? 'issue' : '')}
          onClick={() => open('sync')}
        >
          {offline ? <CloudOff size={18} /> : <CloudCheck size={19} />}
          <span>
            {error
              ? 'Sync issue'
              : offline
                ? 'Offline'
                : queue.length
                  ? queue.length + ' queued'
                  : 'Synced'}
          </span>
        </button>
        <button type="button"
          className="icon"
          title="Search records"
          aria-label="Search records"
          onClick={() => open('search')}
        >
          <Search />
        </button>
        <button type="button" className="icon bell" aria-label="Notifications" onClick={() => open('alerts')}>
          <Bell />
          {ctx.notices.summary.total>0&&<i/>}
        </button>
        <button type="button" className="profile" onClick={() => open('profile')}>
          <span className="avatar">
            {ctx.name
              .split(/\s+/)
              .slice(0, 2)
              .map((x) => x[0].toUpperCase())}
          </span>
          <span>
            {ctx.name}
            {ctx.name.toLowerCase() !== 'farm ' + ctx.role.toLowerCase() &&
              <small>Farm {ctx.role.toLowerCase()}</small>}
          </span>
          <ChevronDown size={16} />
        </button>
      </div>
    </div>
  )
}
function PhoneNav({ ctx, showMenu }) {
  const home = ctx.owner ? 'Overview' : 'Field'
  return (
    <nav className="phone-nav" aria-label="Quick navigation">
      {[[home,'Home',LayoutDashboard], ['Tasks','Tasks',ClipboardList], ['quick','Log',Plus],
        ['Records','Records',BookOpen], ['menu','More',Menu]].map(([key,label,Icon]) => (
        <button type="button" key={key} className={key === 'quick' ? 'log-button' : ''}
          aria-current={key === ctx.page ? 'page' : undefined}
          aria-label={key === 'quick' ? 'Quick log' : label}
          onClick={() => key === 'menu' ? showMenu() : key === 'quick' ? ctx.open('quick') : ctx.go(key)}>
          <Icon size={20} />{label}
        </button>
      ))}
    </nav>
  )
}
function Overlay({ ctx, modal }) {
  const { kind, item } = modal,
    { close, open } = ctx
  const [q, set] = useState('')
  if (kind==='correct_treatment' && ctx.owner) return <TreatmentCorrection ctx={ctx} record={item}/>
  if (titles[kind]) return <Form ctx={ctx} kind={kind} initial={item} />
  if (kind === 'detail') return <Detail ctx={ctx} item={item} />
  if (kind === 'quick')
    return (
      <Modal title="Log activity" close={close}>
        <Quick ctx={ctx} />
      </Modal>
    )
  if (kind === 'search')
    return (
      <Modal title="Search farm records" close={close}>
        <Filter value={q} onChange={set} placeholder="Animal, receipt, activity or date" />
        <Records
          ctx={ctx}
          items={order(
            ctx.rows.filter((r) => Object.values(r).join(' ').toLowerCase().includes(q.toLowerCase())),
          )}
        />
      </Modal>
    )
  if (kind === 'profile')
    return (
      <Modal title={ctx.name} close={close}>
        <p>Tiltich Smart Farm · {ctx.role}</p>
        <footer>
          <button type="button" className="secondary" onClick={() => ctx.go('Settings')}>
            <Settings />
            Settings
          </button>
          <button type="button" className="primary" onClick={ctx.logout}>
            <LogOut />
            Sign out
          </button>
        </footer>
      </Modal>
    )
  if (kind === 'reminder')
    return (
      <Modal title={item.name} close={close}>
        <p>
          {fmt(item.date)}{item.date < today() ? ' · Overdue' : ''} · {item.enterprise}{item.detail ? ' · ' + item.detail : ''}
        </p>
        <p>Suggested from farm records. Verify the date before planning field work.</p>
        <footer>
          <button type="button" className="secondary" onClick={() => ctx.go(item.enterprise,item.plot ? "farm-"+item.plot : undefined)}>
            View records
          </button>
          <button type="button" className="primary" onClick={() => open('task', item)}>
            Plan task
          </button>
        </footer>
      </Modal>
    )
  if (kind === 'alerts')
    return (
      <Modal title="Notifications" close={close}>
        <AlertOptions ctx={ctx}/>
        {ctx.pending.length > 0 && (
          <More text={ctx.pending.length + ' awaiting approval'} onClick={() => ctx.go('Review')} />
        )}
        {ctx.alerts.map((x) => (
          <p className="warn" key={x}>
            {x}
          </p>
        ))}
        <h3>Upcoming</h3>
        <Calendar ctx={ctx} limit={5} />
      </Modal>
    )
  if (kind === 'sync')
    return (
      <Modal title="Sync status" close={close}>
        <p>
          {ctx.offline
            ? 'Offline. Entries are saved in this browser until the server reconnects.'
            : ctx.cloud
              ? 'Connected to Tiltich online.'
              : 'Connected to the local farm server.'}
        </p>
        <p>
          {ctx.ready
            ? 'Ready for offline use.'
            : 'Preparing offline access. Stay connected until ready.'}{' '}
          {ctx.lastSync && 'Last refresh ' + new Date(ctx.lastSync).toLocaleString() + '.'}
        </p>
        <h3>{ctx.queue.length} pending</h3>
        {ctx.error && <p className="error">{ctx.error}</p>}
        {ctx.queue.map((m) => {
          const uncertain = m.last_http_status === 404 || m.last_http_status >= 500
          const children = ctx.queue.filter((item) => item.blocked_by?.includes(m.id)).length
          const parent = ctx.queue.find((item) => m.blocked_by?.includes(item.id))
          return (
            <p key={m.id}>
              <strong>{m.data?.kind || m.op} · {m.data?.name || m.data?.date || m.target}</strong>
              {parent && (
                <><br />Waiting for {parent.data?.name || parent.data?.kind || parent.op} to sync.</>
              )}
              {m.status === 'retrying' && (
                <><br />Retrying automatically · {m.retry_count} of 5 attempts failed (HTTP {m.last_http_status}).</>
              )}
              {m.problem && (
                <>
                  <br />
                  {m.last_http_status && <strong>HTTP {m.last_http_status} · </strong>}
                  {uncertain && <strong>{m.retry_count} failed attempts · </strong>}
                  {m.problem}
                  <br />
                  {!m.missing_parent && (
                    <button type="button" className="link" disabled={ctx.fetching} onClick={() => ctx.store.retry(m.id)}>
                      Retry entry
                    </button>
                  )}{' '}
                  {!uncertain && m.op === 'add' && (
                    <button type="button" className="link" disabled={ctx.fetching}
                      onClick={() => open(m.data.kind, { ...m.data, retry: m })}>
                      Correct entry
                    </button>
                  )}{' '}
                  {children > 0 ? (
                    <small>{children} linked {children === 1 ? 'entry is' : 'entries are'} waiting.</small>
                  ) : (
                    <button type="button" className="link danger" disabled={ctx.fetching}
                      onClick={() => {
                        const detail = uncertain ? 'Check the farm first. A saved server copy will remain. ' : ''
                        if (confirm(detail + 'Permanently discard this unsynced entry?')) ctx.store.discard(m.id)
                      }}
                    >
                      Discard this entry
                    </button>
                  )}
                </>
              )}
            </p>
          )
        })}
        <footer>
          <button type="button" className="primary" onClick={ctx.store.sync}>
            <RefreshCw size={16} />
            Retry sync
          </button>
        </footer>
      </Modal>
    )
}

function Dashboard({ account, store }) {
  const herdPhotos = useHerdPhotos(account)
  const owner = account.role === 'Owner',
    home = owner ? 'Overview' : 'Field'
  const rows = flagWithdrawals(visible(account.rows).map(displayRecord)),
    conflicts = owner ? withdrawalMatches(rows).filter(({m})=>m.sold>0) : [],
    pending = account.rows.filter(isReview)
  const [month, select] = useState(
    () =>
      localStorage.getItem('month-' + account.role) ||
      rows
        .filter((r) => r.submittedBy && r.date <= today())
        .map(period)
        .sort()
        .at(-1) ||
      byKind(rows, 'weight').map(period).sort().at(-1) ||
      today().slice(0, 7),
  )
  const route = () => {
    const [p, t] = location.hash.slice(1).split('/')
    return [(!owner && !workerPages.includes(p)) || !p ? home : p, decodeURIComponent(t || '')]
  }
  const [[page, tab], changePage] = useState(route)
  const [menu, show] = useState(false),
    [modal, set] = useState(null),
    [toast, say] = useState('')
  const [showPayouts, setPayouts] = useState(false)
  useEffect(() => {
    if (!owner || modal?.kind !== 'plucking') return
    const showSummary = () => setPayouts(true)
    window.addEventListener('tiltich:payouts', showSummary)
    return () => window.removeEventListener('tiltich:payouts', showSummary)
  }, [owner, modal?.kind])
  const timer = useRef()
  const notify = (text) => {
    say(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => say(''), 3500)
  }
  const close = () => {
      setPayouts(false)
      set(null)
    },
    open = (kind, item) => set({ kind, item })
  const go = (p, t) => {
    show(false)
    close()
    location.hash = p + (t ? '/' + encodeURIComponent(t) : '')
    window.scrollTo(0, 0)
  }
  function setMonth(m) {
    localStorage.setItem('month-' + account.role, m)
    select(m)
  }
  useEffect(() => {
    const nav = () => {
      changePage(route())
      close()
    }
    const keys = (e) => {
      if (e.key === 'Escape') show(false)
      if (e.key === 'k' && (e.ctrlKey || e.metaKey) && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        show(false)
        open('search')
      }
    }
    window.addEventListener('hashchange', nav)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('hashchange', nav)
      window.removeEventListener('keydown', keys)
    }
  }, [])
  const submit = async (payload) => {
    if (payload.op==='correct_treatment'||payload.op==='update_rates'){
      if(!owner||account.offline||!account.ready)throw Error('Reconnect as an owner and try again.')
      if(account.queue.length)throw Error('Sync pending entries before making this change.')
      const m={...payload,role:account.role,actor:account.actor||account.role,id:crypto.randomUUID()}
      await api('sync',m)
      await store.sync()
      close()
      notify('Saved.')
      return true
    }
    try {
      await store.submit(payload)
      close()
      notify('Saved.')
      return true
    } catch (e) {
      alert(e.message)
      return false
    }
  }
  const logout = () =>
    store.logout().catch((e) => {
      close()
      notify(account.offline ? 'Reconnect before signing out.' : e.message)
    })
  const ctx = {
    ...account,
    herdPhotos,
    owner,
    store,
    rows,
    pending,
    month,
    setMonth,
    page,
    tab,
    go,
    open,
    close,
    notify,
    submit,
    logout,
    reminders: reminders(rows),
    conflicts,
    alerts: [...(conflicts.length?['High priority · Review milk sold during withdrawal']:[]),...alerts(rows)],
  }
  ctx.notices=useNotices(ctx)
  return (
    <div className="app">
      <Sidebar ctx={ctx} menu={menu} hide={() => show(false)} />
      <main inert={menu}>
        <Header ctx={ctx} showMenu={() => show(true)} />
        <div className="body">
          <NoticeBanner ctx={ctx}/>
          {!account.cloud && (
            <a className="archive-banner" href="https://tiltich-smart-farm.nosh-6705.chatgpt.site/">
              Local copy · Open the shared farm for new entries
            </a>
          )}
          {account.cloud && !account.ready && (
            <button type="button" className="status-bar" onClick={() => open('sync')}>
              Preparing offline access. Keep this page open.
            </button>
          )}
          {(account.error || account.offline || account.queue.length > 0) && (
            <button type="button" className="status-bar" onClick={() => open('sync')} aria-live="polite">
              {account.queue.some((m) => m.problem) && <strong>Sync issues · </strong>}
              {account.error ||
                (account.offline ? 'Offline · ' : '') +
                  account.queue.length +
                  ' entries waiting to sync'}
              {account.queue.some((m) => m.status === 'blocked') && ' · Linked entries waiting'}
              <ChevronRight size={16} />
            </button>
          )}
          {conflicts.length>0 && page!=='Review' && <button type="button" className="status-bar" onClick={()=>go('Review')}>High priority · Milk sold during withdrawal · Review {conflicts.length} {conflicts.length===1?'match':'matches'}</button>}
          <PageBoundary key={page+tab}><React.Suspense fallback={<p role="status">Opening farm records…</p>}>
          {owner && ownerPages.includes(page)?<OwnerScreen ctx={ctx} key={page}/>:page === 'Overview' ? <Overview ctx={ctx} /> : page==='Crops' && tab!=='Harvests' ? <CropFarms ctx={ctx}/> : <Content ctx={ctx} key={page} />}
          </React.Suspense></PageBoundary>
        </div>
      </main>
      {!menu && <PhoneNav ctx={ctx} showMenu={() => show(true)} />}
      <PageBoundary key={modal?.kind || "empty"}><React.Suspense fallback={<p role="status">Opening…</p>}>
      {modal && <Overlay key={modal.kind + (modal.item?.id || '')} ctx={ctx} modal={modal} />}
      {owner && modal?.kind === 'plucking' && showPayouts && (
        <PayoutDialog ctx={ctx} back={() => setPayouts(false)} />
      )}
      </React.Suspense></PageBoundary>
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </div>
  )
}
function App() {
  const [state, set] = useState(null)
  const [store] = useState(() => farmStore(set))
  useEffect(() => {
    store.boot()
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  if (!state) return <div className="loading">Opening Tiltich…</div>
  return state.login ? (
    <Login account={state} store={store} />
  ) : (
    <Dashboard account={state} store={store} />
  )
}
initAppearance()
createRoot(document.getElementById('root')).render(<App />)
