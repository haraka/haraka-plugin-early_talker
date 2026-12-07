import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import { DENY } from '@haraka/constants'
import { makeConnection, makePlugin } from '@haraka/test-fixtures'

let plugin, connection

const PAUSE_MS = 50

const logged = []

const setUp = () => {
  plugin = makePlugin('early_talker', { register: false })
  plugin.cfg = { main: { reject: true } }
  plugin.pause = PAUSE_MS
  plugin.whitelist = []
  plugin.logerror = (msg) => logged.push(msg)
  logged.length = 0

  connection = makeConnection({ ip: '192.0.2.1' })
}

const call = (hook) =>
  new Promise((resolve) => {
    const before = Date.now()
    plugin[hook](
      (rc, msg) => resolve({ rc, msg, ms: Date.now() - before }),
      connection,
    )
  })

describe('register', () => {
  it('hooks connect and data, once each', () => {
    const p = makePlugin('early_talker', { register: true })
    assert.deepEqual(p.hooks, {
      connect: ['pause_connect'],
      data: ['pause_data'],
    })
    // Haraka also registers every hook_ method
    assert.deepEqual(
      Object.keys(p).filter((k) => k.startsWith('hook_')),
      [],
    )
  })
})

describe('early_talker', () => {
  beforeEach(setUp)

  it('does nothing without a pause', async () => {
    plugin.pause = 0
    connection.early_talker = true
    const { rc, ms } = await call('pause_data')
    assert.equal(rc, undefined)
    assert.ok(ms < PAUSE_MS)
  })

  for (const hook of ['pause_connect', 'pause_data']) {
    it(`${hook} waits, then passes a polite client`, async () => {
      connection.start_time = Date.now()
      const { rc, ms } = await call(hook)
      assert.equal(rc, undefined)
      assert.ok(ms >= PAUSE_MS - 5, `waited ${ms}ms`)
      assert.ok(connection.results.has('early_talker', 'pass', 'early'))
    })

    it(`${hook} refuses a client that talks during the pause`, async () => {
      connection.start_time = Date.now()
      setTimeout(() => (connection.early_talker = true), PAUSE_MS / 5)
      const { rc, msg } = await call(hook)
      assert.equal(rc, DENY)
      assert.equal(msg, 'You talk too soon')
    })
  }

  it('pause_connect refuses a client that talked before the hook', async () => {
    connection.early_talker = true
    const { rc } = await call('pause_connect')
    assert.equal(rc, DENY)
  })

  it('pause_data passes a client that talked early only before DATA', async () => {
    connection.early_talker = true
    const { rc } = await call('pause_data')
    assert.equal(rc, undefined)
    assert.ok(connection.results.has('early_talker', 'pass', 'early'))
  })

  it('reject=false records an early talker and lets it go', async () => {
    plugin.cfg.main.reject = false
    connection.early_talker = true
    const { rc } = await call('pause_connect')
    assert.equal(rc, undefined)
    assert.ok(connection.results.has('early_talker', 'fail', 'early'))
  })

  it('at connect, the time already spent counts toward the pause', async () => {
    connection.start_time = Date.now() - PAUSE_MS
    const { ms } = await call('pause_connect')
    assert.ok(ms < PAUSE_MS / 2, `waited ${ms}ms`)
  })

  for (const [why, setup, skip] of [
    ['relaying', () => (connection.relaying = true), 'relay'],
    ['authed', () => (connection.notes.auth_user = 'u'), 'authed'],
    [
      'good karma',
      () => connection.results.add('karma', { good: 10 }),
      '+karma',
    ],
    [
      'a whitelisted ip',
      () => (plugin.whitelist = plugin.load_ip_list(['192.0.2.1'])),
      'whitelist',
    ],
    [
      'a whitelisted subnet',
      () => (plugin.whitelist = plugin.load_ip_list(['192.0.2.0/24'])),
      'whitelist',
    ],
  ]) {
    it(`skips ${why}`, async () => {
      setup()
      connection.early_talker = true
      const { rc, ms } = await call('pause_connect')
      assert.equal(rc, undefined)
      assert.ok(ms < PAUSE_MS)
      assert.ok(connection.results.has('early_talker', 'skip', skip))
    })
  }
})

describe('ip_in_list', () => {
  beforeEach(setUp)

  it('matches IPv4 and IPv6 entries and ranges', () => {
    plugin.whitelist = plugin.load_ip_list([
      '192.0.2.1',
      '198.51.100.0/24',
      '2001:db8::/32',
    ])
    assert.ok(plugin.ip_in_list('192.0.2.1'))
    assert.ok(plugin.ip_in_list('198.51.100.77'))
    assert.ok(plugin.ip_in_list('2001:db8::25'))
    assert.ok(!plugin.ip_in_list('192.0.2.2'))
    assert.ok(!plugin.ip_in_list('2001:db9::1'))
  })

  it('an IPv4-mapped entry matches its IPv4 client', () => {
    plugin.whitelist = plugin.load_ip_list([
      '::ffff:203.0.113.5',
      '::ffff:198.51.100.0/120',
    ])
    assert.ok(plugin.ip_in_list('203.0.113.5'))
    assert.ok(plugin.ip_in_list('198.51.100.7'))
    assert.ok(!plugin.ip_in_list('198.51.101.7'))
  })

  it('an IPv4-mapped IPv6 client matches an IPv4 entry', () => {
    plugin.whitelist = plugin.load_ip_list(['192.0.2.0/24'])
    assert.ok(plugin.ip_in_list('::ffff:192.0.2.9'))
  })

  it('an address that does not parse is not listed', () => {
    plugin.whitelist = plugin.load_ip_list(['192.0.2.0/24'])
    for (const ip of [undefined, null, '', 'unix socket']) {
      assert.equal(plugin.ip_in_list(ip), false)
    }
  })
})

describe('load_ip_list', () => {
  beforeEach(setUp)

  it('gives a single address a full-length prefix', () => {
    const list = plugin.load_ip_list(['192.0.2.1', '::1', '127.0.0.0/16'])
    assert.deepEqual(
      list.map(([, bits]) => bits),
      [32, 128, 16],
    )
  })

  it('logs an entry that is not an address or range', () => {
    const list = plugin.load_ip_list([
      '192.0.2.1',
      'mail.example.com',
      '10.0.0.0/33',
    ])
    assert.equal(list.length, 1)
    assert.equal(logged.length, 2)
    assert.match(logged[0], /^ip_whitelist mail\.example\.com: /)
  })
})

describe('load_pause', () => {
  beforeEach(setUp)

  it('turns seconds into milliseconds', () => {
    plugin.timeout = 30
    assert.equal(plugin.load_pause('5'), 5000)
    assert.equal(plugin.load_pause(0.5), 500)
    assert.equal(plugin.load_pause(undefined), 0)
    assert.equal(plugin.load_pause('0'), 0)
    assert.deepEqual(logged, [])
  })

  for (const bad of ['5s', '-1']) {
    it(`logs pause=${bad} and turns the pause off`, () => {
      assert.equal(plugin.load_pause(bad), 0)
      assert.match(logged[0], /is not a number of seconds/)
    })
  }

  it('logs a pause the plugin timeout would cut off, and shortens it', () => {
    plugin.timeout = 10
    assert.equal(plugin.load_pause('30'), 9000)
    assert.match(logged[0], /not under the plugin timeout of 10s/)
  })

  it('without a plugin timeout, any pause is allowed', () => {
    plugin.timeout = 0
    assert.equal(plugin.load_pause('60'), 60000)
    assert.deepEqual(logged, [])
  })
})

describe('load_config', () => {
  beforeEach(setUp)

  it('reads the shipped config', () => {
    const p = makePlugin('early_talker', { register: false })
    p.load_config()
    assert.equal(p.pause, 5000)
    assert.equal(p.cfg.main.reject, true)
    assert.ok(p.ip_in_list('127.0.0.1'))
    assert.ok(p.ip_in_list('::1'))
  })

  it('a missing [ip_whitelist] section is an empty list', () => {
    plugin.config.get = () => ({ main: { pause: 5 } })
    plugin.load_config()
    assert.deepEqual(plugin.whitelist, [])
  })

  it('a reload without main.pause turns the delay off', () => {
    plugin.config.get = () => ({ main: { pause: 5 }, ip_whitelist: {} })
    plugin.load_config()
    assert.equal(plugin.pause, 5000)

    plugin.config.get = () => ({ main: {}, ip_whitelist: {} })
    plugin.load_config()
    assert.equal(plugin.pause, 0)
  })
})
