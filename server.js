import express from 'express'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { MongoClient } from 'mongodb'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { rooms, day, now, open, close, pad } from './src/catalog.js'

let local
if (!process.env.MONGODB_URI) {
  const { MongoMemoryServer } = await import('mongodb-memory-server-core')
  mkdirSync(process.env.WORKFORM_DATA || 'workform-data', { recursive: true })
  local = await MongoMemoryServer.create({
    binary: { version: '7.0.24' },
    instance: {
      storageEngine: 'wiredTiger',
      dbPath: resolve(process.env.WORKFORM_DATA || 'workform-data'),
      ip: '127.0.0.1',
      args: process.platform === 'win32' ? [] : ['--nounixsocket'],
    },
  })
}
const client = await new MongoClient(
  process.env.MONGODB_URI || local.getUri(),
).connect()
const store = client.db(process.env.DB_NAME || 'workform3').collection('office')
const uid = () => randomBytes(6).toString('hex').toUpperCase()
function check(x, message = 'Invalid input', status = 400) {
  if (!x) throw Object.assign(Error(message), { status })
}
function str(s, n = 80) {
  check(
    typeof s === 'string' && s.trim().length && s.length <= n,
    'Please check all required fields.',
  )
  return s.trim()
}
function email(s) {
  const v = str(s, 160).toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email.')
  return v
}
function user(name, address, password, role) {
  const salt = uid()
  check(str(password, 128).length >= 8, 'Use at least 8 characters.')
  return {
    id: uid(),
    name: str(name),
    email: email(address),
    role,
    salt,
    hash: scryptSync(password, salt, 32).toString('hex'),
    active: true,
    plan: 'Standard',
  }
}
const seed = () => ({
  _id: 'main',
  rev: 0,
  users: ['customer', 'reception', 'admin'].map((r, i) =>
    user(
      ['Samira Ahmed', 'Nadia Karim', 'Arif Hasan'][i],
      r + '@workform.test',
      'Workform3!',
      r,
    ),
  ),
  bookings: [],
  visitors: [],
  requests: [],
  spaces: Object.entries(rooms).flatMap(([kind, r]) =>
    (r.units || []).map((id) => ({
      kind,
      id,
      name: r.name,
      active: true,
      capacity: r.capacity,
    })),
  ),
  rates: Object.fromEntries(
    Object.entries(rooms)
      .filter(([, r]) => r.units)
      .map(([k, r]) => [k, r.rates || { hour: r.hourly }]),
  ),
  discount: 10,
})
const read = () => store.findOne({ _id: 'main' })
if (!(await read())) await store.insertOne(seed())
const app = express(),
  server = createServer(app),
  io = new Server(server),
  sessions = new Map()
const token = (req) =>
  req.headers.cookie?.match(/(?:^|; *)wf3=([a-f0-9]+)/)?.[1]
const who = (req, s) => {
  const session = sessions.get(token(req))
  return s.users.find(
    (u) => u.active && u.id === session?.id && session.exp > Date.now(),
  )
}
const safe = ({ hash, salt, ...u }) => u
const current = () => now().slice(0, 16)
function view(req, s) {
  const u = who(req, s),
    staff = u && u.role !== 'customer'
  return {
    rev: s.rev,
    me: u ? safe(u) : null,
    spaces: s.spaces,
    rates: s.rates,
    discount: s.discount,
    calendar: s.bookings
      .filter((b) => !['Cancelled', 'Completed'].includes(b.status))
      .map(({ unit, start, end }) => ({ unit, start, end })),
    bookings: s.bookings
      .filter((b) => staff || (b.owner === u?.id && u))
      .reverse(),
    requests: s.requests
      .filter((r) => staff || (u && r.owner === u.id))
      .reverse(),
    users: staff
      ? s.users
          .filter((x) => u.role === 'admin' || x.role === 'customer')
          .map(safe)
      : [],
    visitors: staff ? s.visitors.slice().reverse() : [],
  }
}
function act(s, u, a, d) {
  const role = u?.role,
    admin = role === 'admin',
    staff = admin || role === 'reception',
    stamp = current(),
    today = stamp.slice(0, 10)
  const allow = (x) => check(x, 'Access denied', 403)
  if (a === 'register' || a === 'addUser') {
    if (a === 'addUser') allow(admin)
    const r = admin && a === 'addUser' ? d.role : 'customer'
    check(['customer', 'reception', 'admin'].includes(r))
    const n = user(d.name, d.email, d.password, r)
    check(
      !s.users.some((x) => x.email === n.email),
      'Email already registered.',
    )
    s.users.push(n)
    return n.id
  }
  allow(u)
  if (a === 'book') {
    const sp = s.spaces.find((x) => x.id === d.unit)
    check(sp?.active, 'Space is closed.')
    const { kind, capacity } = sp,
      r = rooms[kind],
      { date, duration, guests } = d
    const hour = r.hourly ? d.hour : open
    check(
      typeof date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        day(date) === date &&
        date >= today &&
        date <= day(today, 365),
      'Choose a valid date within the next year.',
    )
    check(
      Number.isInteger(duration) &&
        (r.hourly
          ? duration > 0 &&
            Number.isInteger(hour) &&
            hour >= open &&
            hour + duration <= close
          : [1, 3, 7, 30].includes(duration)),
      'Invalid time or duration.',
    )
    check(
      Number.isInteger(guests) && guests > 0 && guests <= capacity,
      'Check group size.',
    )
    const start = date + 'T' + pad(hour) + ':00',
      end = r.hourly
        ? date + 'T' + pad(hour + duration) + ':00'
        : day(date, duration - 1) + 'T20:00'
    check(
      end > stamp &&
        (!r.hourly ||
          start >= stamp ||
          (staff && start.slice(0, 13) === stamp.slice(0, 13))),
      'That time has passed.',
    )
    check(
      !s.bookings.some(
        (b) =>
          b.unit === d.unit &&
          !['Cancelled', 'Completed'].includes(b.status) &&
          b.start < end &&
          b.end > start,
      ),
      'Already reserved for this period.',
      409,
    )
    const address = staff ? email(d.email) : u.email
    const member = staff
      ? s.users.find((x) => x.email === address && x.role === 'customer')
      : u
    check(!member || member.active, 'Customer suspended.')
    const rate = s.rates[kind],
      amount = r.hourly ? rate.hour * duration : rate[duration]
    const total = Math.round(
      (amount * (member?.plan === 'Member' ? 100 - s.discount : 100)) / 100,
    )
    check(
      total === d.total,
      'The price changed. Review your total and try again.',
      409,
    )
    const id = 'WF-' + uid()
    s.bookings.push({
      id,
      unit: d.unit,
      kind,
      date,
      duration,
      hour,
      guests,
      start,
      end,
      total,
      name: member?.name || str(d.name),
      email: address,
      owner: member?.id || null,
      walkIn: staff,
      status: 'Reserved',
      paid: false,
      created: stamp,
    })
    return id
  }
  if (
    ['pay', 'cancel', 'checkin', 'checkout', 'assist', 'arrive'].includes(a)
  ) {
    const b = s.bookings.find((x) => x.id === d.id)
    allow(b && (staff || u.id === b.owner))
    if (a === 'cancel') {
      check(
        !b.paid && b.status === 'Reserved' && b.end > stamp,
        'Only upcoming unpaid reservations can be cancelled.',
      )
      b.status = 'Cancelled'
    } else if (a === 'arrive') {
      check(
        b.status === 'Reserved' && b.start <= stamp && stamp < b.end,
        'Check-in opens during your reservation.',
      )
      check(
        !s.requests.some((x) => x.booking === b.id && !x.closed),
        'Already sent to reception.',
      )
      s.requests.push({
        id: uid(),
        owner: u.id,
        name: u.name,
        booking: b.id,
        message: 'Check in · ' + b.unit,
        time: stamp,
      })
    } else {
      allow(staff)
      if (a === 'pay') {
        check(
          !b.paid &&
            b.status !== 'Cancelled' &&
            ['Cash', 'Card', 'bKash', 'Nagad'].includes(d.method),
          'Invalid payment.',
        )
        Object.assign(b, {
          paid: true,
          method: d.method,
          paidAt: stamp,
          collector: u.name,
        })
      } else if (a === 'checkin') {
        check(
          b.status === 'Reserved' && b.start <= stamp && stamp < b.end,
          'Outside the reservation period.',
        )
        b.status = 'Checked in'
        b.inAt = stamp
        for (const r of s.requests) if (r.booking === b.id) r.closed = true
      } else if (a === 'checkout') {
        check(b.status === 'Checked in', 'Check in first.')
        b.status = b.end.slice(0, 10) > today ? 'Reserved' : 'Completed'
        b.outAt = stamp
      } else check(false)
    }
    return
  }
  if (a === 'request') {
    s.requests.push({
      id: uid(),
      name: u.name,
      owner: u.id,
      message: str(d.message, 250),
      time: stamp,
    })
    return
  }
  allow(staff)
  if (a === 'resolve') {
    const r = s.requests.find((x) => x.id === d.id)
    check(r)
    r.closed = true
    return
  }
  if (a === 'visit') {
    s.visitors.push({
      id: uid(),
      name: str(d.name),
      host: str(d.host),
      inAt: stamp,
    })
    return s.visitors.at(-1).id
  }
  if (a === 'leave') {
    const v = s.visitors.find((x) => x.id === d.id)
    check(v && !v.outAt)
    v.outAt = stamp
    return
  }
  allow(admin)
  if (a === 'account') {
    const x = s.users.find((x) => x.id === d.id)
    check(x && x.id !== u.id, 'Cannot modify your own admin account.')
    check(
      ['Member', 'Standard'].includes(d.plan) && typeof d.active === 'boolean',
    )
    Object.assign(x, { active: d.active, plan: d.plan, name: str(d.name) })
    return
  }
  if (a === 'space') {
    const sp = s.spaces.find((x) => x.id === d.id)
    check(sp && typeof d.active === 'boolean')
    Object.assign(sp, { active: d.active, name: str(d.name, 40) })
    return
  }
  if (a === 'rates') {
    for (const [k, rate] of Object.entries(s.rates))
      for (const n of Object.keys(rate)) {
        const price = d.rates?.[k]?.[n]
        check(
          Number.isInteger(price) && price > 0 && price <= 1000000,
          'Invalid price.',
        )
        rate[n] = price
      }
    check(Number.isInteger(d.discount) && d.discount >= 0 && d.discount <= 100)
    s.discount = d.discount
    return
  }
  check(false)
}
app.use(express.json({ limit: '16kb' }))
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (
    req.method === 'POST' &&
    (!req.is('application/json') ||
      req.headers['sec-fetch-site'] === 'cross-site')
  )
    return res.sendStatus(403)
  next()
})
app.get('/api/state', async (req, res) => res.json(view(req, await read())))
function login(req, res, id) {
  const t = randomBytes(32).toString('hex')
  sessions.delete(token(req))
  sessions.set(t, { id, exp: Date.now() + 43200000 })
  res.cookie('wf3', t, { httpOnly: true, sameSite: 'strict', maxAge: 43200000 })
}
app.post('/api/:action', async (req, res) => {
  const a = req.params.action,
    d = req.body || {}
  if (a === 'logout') {
    sessions.delete(token(req))
    res.clearCookie('wf3')
    return res.json({})
  }
  for (let n = 0; n < 12; n++) {
    const s = await read(),
      u = who(req, s)
    if (a === 'login') {
      const x = s.users.find((x) => x.email === email(d.email))
      check(
        x?.active &&
          typeof d.password === 'string' &&
          timingSafeEqual(
            Buffer.from(x.hash, 'hex'),
            scryptSync(d.password, x.salt, 32),
          ),
        'Check your email and password.',
        401,
      )
      login(req, res, x.id)
      return res.json({})
    }
    const id = act(s, u, a, d),
      rev = s.rev++
    // Compare-and-swap commits availability and booking together on standalone MongoDB.
    if ((await store.replaceOne({ _id: 'main', rev }, s)).matchedCount) {
      if (a === 'register') login(req, res, id)
      io.emit('changed', s.rev)
      return res.json({ id })
    }
  }
  check(false, 'Please retry.', 409)
})
app.use(express.static('dist'))
app.use((e, req, res, next) => {
  if (!e.status) console.error(e)
  res
    .status(e.status || 500)
    .json({ error: e.status ? e.message : 'Server error' })
})
const port = Number(
  process.argv.includes('--port')
    ? process.argv[process.argv.indexOf('--port') + 1]
    : process.env.PORT || 4173,
)
server.listen(port, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port
  console.log('Workform V3 ready at ' + url)
  if (process.platform === 'win32' && process.argv.includes('--open'))
    spawn('cmd.exe', ['/d', '/c', 'start', '', url], {
      stdio: 'ignore',
      detached: true,
    }).unref()
})
async function stop() {
  io.close()
  await client.close()
  await local?.stop()
  process.exit()
}
if (process.send)
  process.on('message', (m) => {
    if (m === 'stop') stop()
  })
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
