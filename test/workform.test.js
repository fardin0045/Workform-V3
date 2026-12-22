import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Box3, Vector3 } from 'three'

test('Three.js desk locations match the booking pins', async () => {
  const { scene } = await new GLTFLoader().parseAsync(
    readFileSync('public/workform.glb').buffer,
    '',
  )
  for (let i = 0; i < 12; i++) {
    const m = scene.getObjectByName('zone_' + (i + 1))
    assert.ok(m.geometry.attributes.color)
    const p = new Box3().setFromObject(m).getCenter(new Vector3())
    assert.ok(
      Math.abs(
        p.x - ((Math.floor((i % 6) / 2) - 1) * 4.08 + ((i % 2) - 0.5) * 1.61),
      ) < 0.65 && Math.abs(p.z - (i < 6 ? 1.6 : 3.34)) < 0.8,
      JSON.stringify([i, p]),
    )
  }
})
test('Portal workflows and MongoDB persistence', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'workform-'))
  const clock = join(folder, 'fixture.mjs')
  writeFileSync(
    clock,
    "const real=Date.now();Date.now=()=>Date.parse('2026-12-22T04:00:00Z')+(new Date().getTime()-real)",
  )
  let proc, url
  async function start() {
    proc = fork('server.js', [], {
      silent: true,
      execArgv: ['--import', pathToFileURL(clock).href],
      env: {
        ...process.env,
        MONGODB_URI: '',
        WORKFORM_DATA: folder,
        PORT: '0',
      },
    })
    proc.stderr.pipe(process.stderr)
    await new Promise((ok, fail) => {
      proc.once('exit', () => fail(Error('Startup failed')))
      proc.stdout.on('data', (buf) => {
        const m = String(buf).match(/ready at (http:.*)/)
        if (m) {
          url = m[1]
          ok()
        }
      })
    })
  }
  async function stop() {
    if (proc?.connected) {
      const done = once(proc, 'exit')
      proc.send('stop')
      await done
    }
  }
  t.after(async () => {
    await stop()
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  })
  await start()
  async function session(role) {
    let cookie = ''
    async function call(action = 'state', data, status = 200) {
      const res = await fetch(url + '/api/' + action, {
        headers: { cookie, 'Content-Type': 'application/json' },
        method: data ? 'POST' : 'GET',
        body: JSON.stringify(data),
      })
      if (res.headers.has('set-cookie'))
        cookie = res.headers.get('set-cookie').split(';')[0]
      const r = await res.json()
      if (status)
        assert.equal(res.status, status, action + ' ' + JSON.stringify(r))
      return r
    }
    if (role)
      await call('login', {
        email: role + '@workform.test',
        password: 'Workform3!',
      })
    return call
  }
  const customer = await session('customer'),
    staff = await session('reception'),
    admin = await session('admin'),
    guest = await session()
  const desk = {
    unit: 'D09',
    date: '2026-12-22',
    duration: 3,
    total: 1800,
    guests: 1,
  }
  await guest('book', desk, 403)
  const concurrent = await Promise.all(
    [1, 2].map(() => customer('book', desk, 0)),
  )
  assert.equal(concurrent.filter((r) => r.id).length, 1)
  await customer('book', { ...desk, date: '2026-12-24' }, 409)
  assert.equal((await guest()).bookings.length, 0)
  await customer(
    'cancel',
    concurrent.find((r) => r.id),
  )
  const b = await customer('book', { ...desk, duration: 1, total: 650 })
  await customer('arrive', b)
  assert.equal((await staff()).requests.length, 1)
  await customer('checkin', b, 403)
  await staff('checkin', b)
  await staff('pay', { ...b, method: 'Cash' })
  await staff('checkout', b)
  const rec = (await admin()).bookings[0]
  assert.equal(rec.status, 'Completed')
  assert.equal(rec.paid, true)
  assert.equal(rec.total, 650)
  await staff('book', {
    ...desk,
    name: 'Guest',
    email: 'guest@example.com',
    unit: 'P01',
    hour: 12,
    duration: 2,
    total: 600,
  })
  const visitor = await staff('visit', { name: 'Guest', host: 'Samira' })
  await staff('leave', visitor)
  const s = await admin()
  await staff('rates', { rates: s.rates, discount: 15 }, 403)
  await admin('rates', { rates: s.rates, discount: 15 })
  await admin('account', { ...(await customer()).me, plan: 'Member' })
  await admin('space', { ...s.spaces[0], active: false })
  await stop()
  await start()
  const saved = await (await session('admin'))()
  assert.equal(saved.bookings.length, 3)
  assert.equal(saved.discount, 15)
  assert.equal(saved.spaces[0].active, false)
  assert.ok(saved.visitors[0].outAt)
})
