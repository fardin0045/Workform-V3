import React, { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { create } from 'zustand'
import { io } from 'socket.io-client'
import {
  X,
  Box,
  Map,
  CalendarDays,
  MapPin,
  Clock,
  LogOut,
  UserRound,
  ConciergeBell,
  Check,
  Printer,
} from 'lucide-react'
import { Button as B } from './button'
import { day, now, time, money, rooms, when, pad, dateLabel } from './catalog'
import Floor from './scene'
import './style.css'

const today = () => now().slice(0, 10),
  next = () => Math.max(8, Number(now().slice(11, 13)) + 1)
const store = create(() => ({
  s: null,
  page: 'Floor',
  modal: '',
  selected: null,
  error: '',
  pending: false,
  date: day(today(), next() >= 20 ? 1 : 0),
  days: 1,
  hour: next() >= 20 ? 8 : next(),
  hours: 1,
  plan: false,
  guests: 1,
}))
const set = store.setState,
  get = store.getState
let seq = 0
async function sync() {
  const id = ++seq
  try {
    const r = await fetch('/api/state')
    if (!r.ok) throw Error()
    const s = await r.json()
    if (id === seq) set({ s, ...(!s.me ? { page: 'Floor' } : {}) })
  } catch {
    set({ error: 'Connection lost. Check the local server.' })
  }
}
async function run(a, d = {}, done = () => {}) {
  if (get().pending) return
  set({ pending: true, error: '' })
  try {
    const r = await fetch('/api/' + a, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(d),
    })
    const result = await r.json()
    if (!r.ok) throw Error(result.error)
    await sync()
    done(result)
  } catch (e) {
    set({ error: e.message })
    sync()
  } finally {
    set({ pending: false })
  }
}
io().on('connect', sync).on('changed', sync)
sync()
window.addEventListener('focus', sync)
function modal(name) {
  set({ modal: name, error: '' })
}
function go(page) {
  set({ page, modal: '', selected: null, error: '' })
}
function select(id) {
  set({ selected: id, modal: '', guests: 1, error: '' })
}
const form = (fn) => (e) => {
  e.preventDefault()
  fn(Object.fromEntries(new FormData(e.currentTarget)), e.currentTarget)
}
const list = (n, start = 1) => Array.from({ length: n }, (_, i) => start + i)
const field = (label, name, type = 'text', value = '') => (
  <label>
    {label}
    <input
      required
      maxLength={type === 'email' ? 160 : 80}
      type={type}
      name={name}
      defaultValue={value}
    />
  </label>
)
const active = (b) => !['Cancelled', 'Completed'].includes(b.status)
const staff = (u) => u && u.role !== 'customer'
function quote(id, address) {
  const { s, date, hour, hours, days, guests } = get()
  const sp = s.spaces.find((p) => p.id === id)
  if (!sp) return { title: id, sub: 'Included with your pass' }
  const { kind } = sp,
    hr = !!rooms[kind].hourly,
    duration = hr ? hours : days
  const start = date + 'T' + pad(hr ? hour : 8) + ':00',
    end = hr
      ? date + 'T' + pad(hour + hours) + ':00'
      : day(date, days - 1) + 'T20:00'
  const stamp = now().slice(0, 16)
  const past =
    end <= stamp ||
    date < today() ||
    (hr &&
      (hour + hours > 20 ||
        (start < stamp &&
          (!staff(s.me) || start.slice(0, 13) !== stamp.slice(0, 13)))))
  const conflict = s.calendar.some(
    (b) => b.unit === id && b.start < end && b.end > start,
  )
  const reason = !sp.active
    ? 'Closed'
    : past
      ? 'Choose a later time'
      : conflict
        ? 'Booked'
        : ''
  const rates = s.rates[kind],
    base = hr ? rates.hour * duration : rates[days]
  const member = staff(s.me)
    ? s.users.find((x) => x.email === address?.trim().toLowerCase())
    : s.me
  const total = Math.round(
    (base * (member?.plan === 'Member' ? 100 - s.discount : 100)) / 100,
  )
  return {
    sp,
    title:
      (kind === 'desk' && sp.name === 'Shared desk' ? 'Desk' : sp.name) +
      ' ' +
      id,
    sub:
      reason ||
      money(total) +
        ' · ' +
        (duration + (hr ? ' hr' : ' day') + (duration === 1 ? '' : 's')),
    busy: !!reason,
    reason,
    bookable: true,
    hr,
    base,
    booking: { date, hour, guests, duration, total, unit: id, kind },
  }
}
function DateInput() {
  const { date } = store()
  return (
    <label>
      Start date
      <input
        aria-label="Start date"
        type="date"
        min={today()}
        max={day(today(), 365)}
        value={date}
        onChange={(e) => {
          if (e.target.value && e.target.validity.valid)
            set({
              date: e.target.value,
              hour:
                e.target.value === today()
                  ? Math.min(19, next() - (staff(get().s.me) ? 1 : 0))
                  : 8,
              hours: 1,
            })
        }}
      />
    </label>
  )
}
function Reservation() {
  const { selected: id, s, guests, hour, hours, days, pending } = store()
  const [address, setAddress] = useState('')
  const { sp, title, hr, reason, booking, base } = quote(id, address)
  if (!sp) return <Facility id={id} />
  return (
    <form
      onSubmit={form((d) => {
        if (!s.me) return modal('Sign in')
        run('book', { ...booking, ...d }, (r) =>
          set({ selected: null, modal: 'receipt:' + r.id }),
        )
      })}
    >
      <h2>{title}</h2>
      <p>{rooms[sp.kind].description}</p>
      <div className="between mt-3">
        <b className={'badge ' + (reason ? 'warn' : '')}>
          {reason || 'Available'}
        </b>
        <small>
          Up to {sp.capacity} {sp.capacity === 1 ? 'guest' : 'guests'}
        </small>
      </div>
      <DateInput />
      {hr ? (
        <div className="pair">
          <label>
            Start time
            <select
              value={hour}
              onChange={(e) => set({ hour: +e.target.value, hours: 1 })}
            >
              {list(12, 8).map((h) => (
                <option key={h} value={h}>
                  {time(h)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Duration
            <select
              value={hours}
              onChange={(e) => set({ hours: +e.target.value })}
            >
              {list(20 - hour).map((n) => (
                <option key={n} value={n}>
                  {n} hr
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <>
          <label>Pass length</label>
          <div className="grid grid-cols-4 gap-1">
            {[1, 3, 7, 30].map((n) => (
              <B
                type="button"
                variant={n === days ? 'default' : 'outline'}
                key={n}
                className="px-1 text-xs"
                onClick={() => set({ days: n })}
              >
                {n} day{n > 1 ? 's' : ''}
              </B>
            ))}
          </div>
        </>
      )}
      {sp.capacity > 1 && (
        <label>
          Group size
          <select
            value={guests}
            onChange={(e) => set({ guests: +e.target.value })}
          >
            {list(sp.capacity).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {staff(s.me) && (
        <>
          {field('Walk-in guest', 'name')}
          <label>
            Email
            <input
              type="email"
              required
              name="email"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
        </>
      )}
      <p className="mt-3">
        {when(booking)}
        {!hr && ' · 8 AM – 8 PM'}
      </p>
      {base !== booking.total && <p>Member discount · {s.discount}%</p>}
      <div className="between border-t border-gray-200 mt-4 py-4">
        Total <h2>{money(booking.total)}</h2>
      </div>
      <B className="w-full" disabled={!!reason || pending}>
        {!s.me
          ? 'Sign in to book'
          : staff(s.me)
            ? 'Confirm walk-in'
            : 'Book ' + id}
      </B>
      <small className="block text-center mt-3">
        Pay at reception · No online charge
      </small>
    </form>
  )
}
function Facility({ id }) {
  const { s } = store()
  return (
    <>
      <h2>{id}</h2>
      <p>
        {{
          Reception:
            'Ask for help or request check-in for a current reservation.',
          Lockers: 'Ask reception for a locker key during your visit.',
        }[id] || rooms[id.toLowerCase()]?.description}
      </p>
      {id === 'Reception' &&
        (staff(s.me) ? (
          <B onClick={() => go('Bookings')}>Open front desk</B>
        ) : s.me ? (
          <>
            <Records compact />
            <form
              onSubmit={form((d, f) =>
                run('request', d, () => {
                  f.reset()
                  modal('Assistance')
                }),
              )}
            >
              {field('How can we help?', 'message')}
              <B className="mt-3">Send to reception</B>
            </form>
            <B variant="ghost" onClick={() => modal('Assistance')}>
              My requests
            </B>
          </>
        ) : (
          <B className="mt-4" onClick={() => modal('Sign in')}>
            Sign in for assistance
          </B>
        ))}
    </>
  )
}
function FloorPage() {
  const { selected, s, plan, days } = store()
  return (
    <main className="floor">
      <Floor plan={plan} selected={selected} onSelect={select} info={quote} />
      {selected ? (
        <aside
          className={
            [
              'D05',
              'D06',
              'D11',
              'D12',
              'O01',
              'P02',
              'Café',
              'Lockers',
            ].includes(selected)
              ? 'west'
              : ''
          }
        >
          <Close fn={() => select(null)} />
          <Reservation key={selected} />
        </aside>
      ) : (
        <>
          <div className="legend">
            <b>
              {staff(s.me) ? 'Pick a walk-in space' : 'Pick a desk or room'}
            </b>
            <small>
              <i /> Available <i /> Booked
            </small>
          </div>
          <div className="dock">
            <CalendarDays size={20} />
            <DateInput />
            <Clock size={20} />
            <label>
              Desk pass
              <select
                value={days}
                onChange={(e) => set({ days: +e.target.value })}
              >
                {[1, 3, 7, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} day{n > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </label>
            <B onClick={() => modal('All spaces')}>All spaces</B>
          </div>
        </>
      )}
    </main>
  )
}
function Close({ fn }) {
  return (
    <button className="close" type="button" aria-label="Close" onClick={fn}>
      <X size={18} />
    </button>
  )
}
function Auth({ register }) {
  const [role, setRole] = useState('customer')
  const done = () => {
    const u = get().s.me
    if (staff(u)) go(u.role === 'admin' ? 'Overview' : 'Bookings')
    else modal('')
  }
  return (
    <form
      key={role}
      onSubmit={form((d) => run(register ? 'register' : 'login', d, done))}
    >
      {register ? (
        field('Name', 'name')
      ) : (
        <>
          <p>Local demo accounts</p>
          <div className="flex gap-1 mt-3">
            {['customer', 'reception', 'admin'].map((r) => (
              <B
                type="button"
                className="capitalize px-3"
                variant={role === r ? 'default' : 'outline'}
                key={r}
                onClick={() => setRole(r)}
              >
                {r}
              </B>
            ))}
          </div>
        </>
      )}
      {field(
        'Email',
        'email',
        'email',
        register ? '' : role + '@workform.test',
      )}
      {field('Password', 'password', 'password', register ? '' : 'Workform3!')}
      <B className="w-full mt-5">
        {register ? 'Create customer account' : 'Sign in'}
      </B>
      <B
        type="button"
        variant="ghost"
        className="w-full mt-2"
        onClick={() => modal(register ? 'Sign in' : 'Register')}
      >
        {register ? 'Already registered? Sign in' : 'Register as a customer'}
      </B>
    </form>
  )
}
function Records({ compact = false }) {
  const { s } = store(),
    [q, search] = useState(''),
    [filter, change] = useState('')
  const rows = s.bookings.filter(
    (b) =>
      (!compact || (active(b) && b.end > now())) &&
      (!filter ||
        filter === b.status ||
        (filter === 'Unpaid' && !b.paid && b.status !== 'Cancelled')) &&
      [b.name, b.email, b.unit, b.id, b.date]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  return (
    <>
      {!compact && (
        <div className="between mb-4">
          <input
            placeholder="Find guest, unit, date or reference"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className="max-w-40"
            value={filter}
            onChange={(e) => change(e.target.value)}
          >
            <option value="">All bookings</option>
            {['Reserved', 'Checked in', 'Completed', 'Cancelled', 'Unpaid'].map(
              (n) => (
                <option key={n}>{n}</option>
              ),
            )}
          </select>
        </div>
      )}
      {!rows.length && <p>No matching reservations.</p>}
      {rows.map((b) => (
        <div className="record" key={b.id}>
          <div>
            <strong>
              {b.unit} · {b.name}
            </strong>
            <p>
              {when(b)} · {money(b.total)}
            </p>
            <small>
              {b.id} ·{' '}
              {b.status === 'Reserved' && b.end <= now() ? 'Expired' : b.status}{' '}
              {b.status !== 'Cancelled' && (b.paid ? '· Paid' : '· Unpaid')}
            </small>
          </div>
          <div className="actions">
            {b.status === 'Reserved' && b.start <= now() && now() < b.end && (
              <B
                onClick={() =>
                  staff(s.me)
                    ? run('checkin', { id: b.id })
                    : run('arrive', { id: b.id }, () => modal('Assistance'))
                }
              >
                {staff(s.me) ? 'Check in' : 'Request check-in'}
              </B>
            )}
            {staff(s.me) && b.status === 'Checked in' && (
              <B onClick={() => run('checkout', { id: b.id })}>Check out</B>
            )}
            {staff(s.me) && !b.paid && b.status !== 'Cancelled' && (
              <B onClick={() => modal('pay:' + b.id)}>
                Collect {money(b.total)}
              </B>
            )}
            {!compact && (
              <B variant="outline" onClick={() => modal('receipt:' + b.id)}>
                Details
              </B>
            )}
            {b.status === 'Reserved' && !b.paid && b.end > now() && (
              <B variant="danger" onClick={() => modal('cancel:' + b.id)}>
                Cancel
              </B>
            )}
          </div>
        </div>
      ))}
    </>
  )
}
function Requests() {
  const { s } = store()
  return (
    <>
      {!s.requests.length && <p>No requests yet.</p>}
      {s.requests.map((r) => (
        <div className="record" key={r.id}>
          <div>
            <b>
              {r.name} · {r.message}
            </b>
            <p>
              {r.time.replace('T', ' ')} {r.booking}
            </p>
          </div>
          {r.closed ? (
            'Resolved'
          ) : staff(s.me) ? (
            <div className="actions">
              {r.booking && (
                <B onClick={() => run('checkin', { id: r.booking })}>
                  Check in
                </B>
              )}
              <B variant="outline" onClick={() => run('resolve', { id: r.id })}>
                Resolve
              </B>
            </div>
          ) : (
            'Sent to reception'
          )}
        </div>
      ))}
    </>
  )
}
function Visitors() {
  const { s } = store()
  return (
    <>
      <form
        className="record"
        onSubmit={form((d, f) => run('visit', d, () => f.reset()))}
      >
        {field('Visitor name', 'name')}
        {field('Host or purpose', 'host')}
        <B className="mt-5">Sign in visitor</B>
      </form>
      {s.visitors.map((v) => (
        <div className="record" key={v.id}>
          <div>
            <b>
              {v.name} · {v.host}
            </b>
            <p>In {v.inAt.replace('T', ' ')}</p>
          </div>
          {v.outAt ? (
            'Out ' + v.outAt.replace('T', ' ')
          ) : (
            <B variant="outline" onClick={() => run('leave', { id: v.id })}>
              Sign out visitor
            </B>
          )}
        </div>
      ))}
    </>
  )
}
function Accounts() {
  const { s } = store()
  return (
    <>
      <B onClick={() => modal('Add account')}>Add account</B>
      {s.users.map((u) => (
        <div className="record" key={u.id}>
          <div>
            <b>
              {u.name} · {u.role}
            </b>
            <p>
              {u.email} · {u.plan} · {u.active ? 'Active' : 'Suspended'}
            </p>
          </div>
          {u.id !== s.me.id && (
            <B variant="outline" onClick={() => modal('account:' + u.id)}>
              Manage
            </B>
          )}
        </div>
      ))}
    </>
  )
}
function Rates({ edit = false }) {
  const { s } = store()
  return (
    <form
      onSubmit={form((d) => {
        const rates = structuredClone(s.rates)
        for (const [k, r] of Object.entries(rates))
          for (const n of Object.keys(r)) r[n] = Number(d[k + n])
        run('rates', { rates, discount: +d.discount }, () =>
          modal('Rates saved'),
        )
      })}
    >
      <p>
        BDT per unit · Daily passes cover consecutive days. Open 8 AM to 8 PM in
        Dhaka.
        {!edit && <span className="block mt-2">Amenities include guest washrooms outside the main workspace.</span>}
      </p>
      {Object.entries(s.rates).map(([k, r]) => (
        <section className="my-4" key={k}>
          <b>{rooms[k].name}</b>
          <div className="grid grid-cols-4 gap-2">
            {Object.entries(r).map(([n, v]) => (
              <label key={n}>
                {n === 'hour' ? 'Hourly' : n + ' day' + (n === '1' ? '' : 's')}
                {edit ? (
                  <input
                    required
                    min="1"
                    type="number"
                    name={k + n}
                    defaultValue={v}
                  />
                ) : (
                  <p>{money(v)}</p>
                )}
              </label>
            ))}
          </div>
        </section>
      ))}
      {edit ? (
        <>
          {field('Member discount (%)', 'discount', 'number', s.discount)}
          <B className="mt-3">Save rates</B>
        </>
      ) : (
        <p>
          Members receive {s.discount}% off. Contact reception to request
          membership.
        </p>
      )}
    </form>
  )
}
function Overview() {
  const { s } = store(),
    [from, start] = useState(today().slice(0, 7) + '-01'),
    [to, end] = useState(today())
  const paid = s.bookings.filter(
    (b) =>
      b.paid && b.paidAt.slice(0, 10) >= from && b.paidAt.slice(0, 10) <= to,
  )
  const total = (list) => money(list.reduce((n, b) => n + b.total, 0))
  return (
    <>
      <div className="stats">
        {[
          [
            'Occupied now',
            s.bookings.filter((b) => b.status === 'Checked in' && b.end > now())
              .length,
          ],
          ['Open units', s.spaces.filter((x) => x.active).length],
          ['Visitors inside', s.visitors.filter((v) => !v.outAt).length],
          ['Revenue', total(paid)],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <div className="pair my-4">
        <label>
          Payments from
          <input
            type="date"
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          Through
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
      </div>
      <h3>Collected by space</h3>
      {Object.keys(s.rates).map((k) => (
        <div className="between my-2" key={k}>
          {rooms[k].name}
          <b>{total(paid.filter((b) => b.kind === k))}</b>
        </div>
      ))}
      <h3 className="mt-6">Live occupancy</h3>
      <div className="grid grid-cols-4 gap-2 my-4">
        {s.spaces.map((sp) => {
          const b = s.bookings.find(
            (b) =>
              b.unit === sp.id &&
              active(b) &&
              b.start <= now() &&
              b.end > now(),
          )
          return (
            <div key={sp.id} className={'tile ' + (b ? 'occupied' : '')}>
              <b>{sp.id}</b>
              <p>{b?.status || (!sp.active ? 'Closed' : 'Free')}</p>
            </div>
          )
        })}
      </div>
      <h3>Payment history</h3>
      {!paid.length && <p>No payments in this period.</p>}
      {paid.map((b) => (
        <div key={b.id} className="record">
          {b.paidAt.replace('T', ' ')} · {b.id} · {b.method}
          <b>{money(b.total)}</b>
        </div>
      ))}
    </>
  )
}
function Portal() {
  const { page, s } = store()
  return (
    <div className="portal">
      <div className="between mb-5">
        <h1>{page}</h1>
        {page === 'Bookings' && <B onClick={() => go('Floor')}>New walk-in</B>}
      </div>
      {page === 'Overview' ? (
        <Overview />
      ) : page === 'Bookings' || page === 'My bookings' ? (
        <Records />
      ) : page === 'Visitors' ? (
        <Visitors />
      ) : page === 'Requests' ? (
        <Requests />
      ) : page === 'People' ? (
        <Accounts />
      ) : page === 'Pricing' ? (
        <Rates edit />
      ) : (
        s.spaces.map((x) => (
          <div className="record" key={x.id}>
            <div>
              <b>
                {x.name} · {x.id}
              </b>
              <p>
                {x.active ? 'Open' : 'Closed'} · {x.capacity} guests
              </p>
            </div>
            <B variant="outline" onClick={() => modal('space:' + x.id)}>
              Manage
            </B>
          </div>
        ))
      )}
    </div>
  )
}
function Dialog() {
  const { s, modal: m } = store(),
    [op, id] = m.split(':')
  const b = s.bookings.find((v) => v.id === id),
    u = s.users.find((x) => x.id === id),
    sp = s.spaces.find((x) => x.id === id)
  const close = () => modal('')
  const title =
    {
      receipt: b?.paid ? 'Payment receipt' : 'Reservation details',
      pay: 'Record payment',
      cancel: 'Cancel booking?',
      account: 'Manage account',
      space: 'Manage unit',
    }[op] || m
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className="dialog"
        role="dialog"
        aria-label={title}
        aria-modal="true"
      >
        <Close fn={close} />
        <h2 className="mb-4">{title}</h2>
        {op === 'Sign in' || op === 'Register' ? (
          <Auth register={op === 'Register'} />
        ) : op === 'Plans & rates' ? (
          <Rates />
        ) : op === 'Assistance' ? (
          <Requests />
        ) : op === 'All spaces' ? (
          <>
            <p>Select a unit to view dates and rates.</p>
            {s.spaces.map((x) => (
              <button
                className="record w-full"
                key={x.id}
                onClick={() => select(x.id)}
              >
                <b>
                  {x.name} · {x.id}
                </b>
                <small>{quote(x.id).sub}</small>
              </button>
            ))}
          </>
        ) : b ? (
          <>
            <h3>
              {b.unit} · {b.name}
            </h3>
            <p>{when(b)}</p>
            <p>
              {b.guests} guest(s) · {b.status}
            </p>
            <small>{b.id} · Banani, Dhaka</small>
            <div className="record">
              <b>
                {b.paid
                  ? 'Paid by ' + b.method
                  : b.status === 'Cancelled'
                    ? 'Cancelled'
                    : 'Pay at reception'}
              </b>
              <h2>{money(b.total)}</h2>
            </div>
            {b.paid && (
              <p>
                Received by {b.collector} · {b.paidAt.replace('T', ' ')}
              </p>
            )}
            {op === 'pay' ? (
              <form
                onSubmit={form((d) =>
                  run('pay', { id, ...d }, () => modal('receipt:' + id)),
                )}
              >
                <p>
                  Record funds already received. This action does not charge the
                  guest.
                </p>
                <label>
                  Method
                  <select name="method">
                    {['Cash', 'Card', 'bKash', 'Nagad'].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <B className="mt-4">Confirm payment received</B>
              </form>
            ) : op === 'cancel' ? (
              <B variant="danger" onClick={() => run('cancel', { id }, close)}>
                Release this reservation
              </B>
            ) : (
              <B
                variant="outline"
                className="mt-3 print:hidden"
                onClick={() => window.print()}
              >
                <Printer size={17} />
                Print or save PDF
              </B>
            )}
          </>
        ) : op === 'Add account' ? (
          <form onSubmit={form((d) => run('addUser', d, close))}>
            {field('Name', 'name')}
            {field('Email', 'email', 'email')}
            {field('Password', 'password', 'password')}
            <label>
              Role
              <select name="role">
                <option>customer</option>
                <option>reception</option>
                <option>admin</option>
              </select>
            </label>
            <B className="mt-4">Create account</B>
          </form>
        ) : u || sp ? (
          <form
            onSubmit={form((d) =>
              run(op, { ...d, id, active: !!d.active }, close),
            )}
          >
            {field('Display name', 'name', 'text', (u || sp).name)}
            {u && (
              <label>
                Membership
                <select name="plan" defaultValue={u.plan}>
                  <option>Standard</option>
                  <option>Member</option>
                </select>
              </label>
            )}
            <label>
              <input
                className="mr-2"
                type="checkbox"
                name="active"
                defaultChecked={(u || sp).active}
              />
              {u ? 'Account enabled' : 'Accept new bookings'}
            </label>
            <B className="mt-4">Save changes</B>
          </form>
        ) : op === 'Rates saved' ? (
          <p>New rates apply to future bookings.</p>
        ) : op === 'Profile' ? (
          <>
            <p>
              {s.me.name} · {s.me.email}
            </p>
            <p>
              {s.me.role} · {s.me.plan}
            </p>
            <B
              className="mt-4"
              onClick={() => run('logout', {}, () => go('Floor'))}
            >
              <LogOut size={16} />
              Sign out
            </B>
          </>
        ) : null}
      </section>
    </div>
  )
}
function App() {
  const { s, page, selected, plan, modal: m, error } = store()
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        if (get().modal) modal('')
        else select(null)
      }
    }
    window.addEventListener('keydown', key)
    const t = setInterval(() => {
      if (!document.hidden) sync()
    }, 60000)
    return () => {
      clearInterval(t)
      window.removeEventListener('keydown', key)
    }
  }, [])
  if (!s) return <p className="p-8">{error || 'Opening Workform…'}</p>
  const u = s.me
  const tabs = staff(u)
    ? [
        'Floor',
        ...(u.role === 'admin' ? ['Overview'] : []),
        'Bookings',
        'Visitors',
        'Requests',
        ...(u.role === 'admin' ? ['Spaces', 'Pricing', 'People'] : []),
      ]
    : []
  return (
    <>
      <header>
        <button className="brand" onClick={() => go('Floor')}>
          <img src="/mark.svg" />
          Workform
        </button>
        <span className="loc">
          <MapPin size={16} />
          Banani, Dhaka
        </span>
        {page === 'Floor' && (
          <div className="toggle">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                className={plan === v ? 'on' : ''}
                onClick={() => set({ plan: v })}
              >
                {v ? <Map size={17} /> : <Box size={17} />}
                {v ? 'Floor plan' : '3D view'}
              </button>
            ))}
          </div>
        )}
        <nav>
          {!staff(u) && (
            <>
              <button onClick={() => modal('Plans & rates')}>
                Plans & rates
              </button>
              {u && (
                <button onClick={() => go('My bookings')}>My bookings</button>
              )}
            </>
          )}
          <B variant="outline" onClick={() => modal(u ? 'Profile' : 'Sign in')}>
            <UserRound size={16} />
            {u
              ? u.role === 'customer'
                ? u.name.split(' ')[0]
                : u.role
              : 'Sign in'}
          </B>
        </nav>
      </header>
      {staff(u) && (
        <div className="tabs">
          {tabs.map((k) => (
            <button
              className={k === page ? 'on' : ''}
              key={k}
              onClick={() => go(k)}
            >
              {k}
              {k === 'Requests'
                ? ' (' + s.requests.filter((r) => !r.closed).length + ')'
                : ''}
            </button>
          ))}
        </div>
      )}
      {page === 'Floor' ? <FloorPage /> : <Portal />}
      {m && <Dialog key={m} />}
      {error && (
        <button className="toast" onClick={() => set({ error: '' })}>
          {error} ×
        </button>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
