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
  reminders,
  alerts,
  visible,
  isReview,
  period,
  workerKinds,
  day,
} from '../domain.mjs'
import { farmStore } from './store'
import { useHerdPhotos } from './herd-photos'
import { Brand, Hills, Valley, TeaShoot, Bee } from './art'
import { Modal, Panel, Empty, More, Records, Filter, order, titles, fmt } from './common'
import { Form, Detail, Quick } from './forms'
import { Content } from './pages'
import { CropFarms } from './crop-farms'
import { Overview, Calendar } from './dashboard'
import { CloudSignIn } from './signin'
import { accountErrors, EntryForm, Field } from './fields'
import './style.css'
import './workspace.css'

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
      {menu && <button className="shade" onClick={hide} aria-label="Close menu" />}
      <aside ref={drawer} className={menu ? 'show' : ''} aria-label="Farm navigation">
        <div className="brandbar">
          <Brand />
          <button className="icon mobile" aria-label="Close navigation" onClick={hide}>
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
                  <button
                    key={key}
                    aria-current={ctx.page === key ? 'page' : undefined}
                    onClick={() => ctx.go(key)}
                  >
                    <Icon size={19} />
                    {names[key] || key}
                    {key === 'Review' && ctx.pending.length > 0 && (
                      <span className="count">{ctx.pending.length}</span>
                    )}
                  </button>
                ))}
            </nav>
          ))}
        </div>
        <Hills />
        <button className="settings" aria-current={ctx.page === 'Settings' ? 'page' : undefined} onClick={() => ctx.go('Settings')}>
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
      <button className="icon mobile" aria-label="Menu" onClick={showMenu}>
        <Menu />
      </button>
      <span className="location">
        <MapPin size={17} />
        Olenguruone, Kenya
      </span>
      <b className="mobile">Tiltich</b>
      <span className="today-label">{fmt(today(), {weekday:'long', day:'numeric', month:'long'})}</span>
      <div className="right">
        <button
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
        <button
          className="icon"
          title="Search records"
          aria-label="Search records"
          onClick={() => open('search')}
        >
          <Search />
        </button>
        <button className="icon bell" aria-label="Notifications" onClick={() => open('alerts')}>
          <Bell />
          {ctx.alerts.length +
            ctx.pending.length +
            ctx.reminders.filter((r) => r.date <= day(today(), 14)).length >
            0 && <i />}
        </button>
        <button className="profile" onClick={() => open('profile')}>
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
        <button key={key} className={key === 'quick' ? 'log-button' : ''}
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
          <button className="secondary" onClick={() => ctx.go('Settings')}>
            <Settings />
            Settings
          </button>
          <button className="primary" onClick={ctx.logout}>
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
          {fmt(item.date)} · {item.enterprise} · {item.detail}
        </p>
        <p>Suggested from farm records. Verify the date before planning field work.</p>
        <footer>
          <button className="secondary" onClick={() => ctx.go(item.enterprise,item.plot ? "farm-"+item.plot : undefined)}>
            View records
          </button>
          <button className="primary" onClick={() => open('task', item)}>
            Plan task
          </button>
        </footer>
      </Modal>
    )
  if (kind === 'alerts')
    return (
      <Modal title="Notifications" close={close}>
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
        {ctx.queue.map((m) => (
          <p key={m.id}>
            {m.data?.kind || m.op} · {m.data?.name || m.data?.date || m.target}
            {m.problem && (
              <>
                <br />
                {m.problem}
                <br />
                {m.op === 'add' && (
                  <button className="link" onClick={() => open(m.data.kind, { ...m.data, retry: m })}>
                    Correct entry
                  </button>
                )}
                {'  '}
                <button
                  className="link danger"
                  onClick={() => {
                    if (confirm('Permanently discard this unsynced entry?')) ctx.store.discard(m.id)
                  }}
                >
                  Discard this entry
                </button>
              </>
            )}
          </p>
        ))}
        <footer>
          <button className="primary" onClick={ctx.store.sync}>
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
  const rows = visible(account.rows),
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
  const timer = useRef()
  const notify = (text) => {
    say(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => say(''), 3500)
  }
  const close = () => set(null),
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
    try {
      await store.submit(payload)
      close()
      notify('Saved.')
    } catch (e) {
      alert(e.message)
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
    alerts: alerts(rows),
  }
  return (
    <div className="app">
      <Sidebar ctx={ctx} menu={menu} hide={() => show(false)} />
      <main inert={menu}>
        <Header ctx={ctx} showMenu={() => show(true)} />
        <div className="body">
          {!account.cloud && (
            <a className="archive-banner" href="https://tiltich-smart-farm.nosh-6705.chatgpt.site/">
              Local copy · Open the shared farm for new entries
            </a>
          )}
          {account.cloud && !account.ready && (
            <button className="status-bar" onClick={() => open('sync')}>
              Preparing offline access. Keep this page open.
            </button>
          )}
          {(account.error || account.offline || account.queue.length > 0) && (
            <button className="status-bar" onClick={() => open('sync')}>
              {account.error ||
                (account.offline ? 'Offline · ' : '') +
                  account.queue.length +
                  ' entries waiting to sync'}
              <ChevronRight size={16} />
            </button>
          )}
          {page === 'Overview' ? <Overview ctx={ctx} /> : page==='Crops' && tab!=='Harvests' ? <CropFarms ctx={ctx}/> : <Content ctx={ctx} key={page} />}
        </div>
      </main>
      {!menu && <PhoneNav ctx={ctx} showMenu={() => show(true)} />}
      {modal && <Overlay key={modal.kind + (modal.item?.id || '')} ctx={ctx} modal={modal} />}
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
createRoot(document.getElementById('root')).render(<App />)
