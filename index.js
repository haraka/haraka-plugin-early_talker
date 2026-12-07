import { DENY } from '@haraka/constants'
import ipaddr from 'ipaddr.js'

/**
 * @typedef {[ipaddr.IPv4 | ipaddr.IPv6, number]} Cidr
 */

export function register() {
  this.load_config()
  // connect, not connect_init: connect_init ignores a deny
  this.register_hook('connect', 'pause_connect')
  this.register_hook('data', 'pause_data')
}

export function load_config() {
  this.cfg = this.config.get(
    'early_talker.ini',
    { booleans: ['+main.reject'] },
    () => this.load_config(),
  )

  this.whitelist = this.load_ip_list(Object.keys(this.cfg.ip_whitelist ?? {}))
  this.pause = this.load_pause(this.cfg.main?.pause)
}

/**
 * @param {unknown} seconds main.pause
 * @returns {number} milliseconds, 0 for no pause
 */
export function load_pause(seconds) {
  if (seconds === undefined || seconds === '') return 0

  const pause = Number(seconds) * 1000
  if (!Number.isFinite(pause) || pause < 0) {
    this.logerror(`pause=${seconds} is not a number of seconds`)
    return 0
  }

  // Haraka answers a hook that outlives its timeout with a 421
  const limit = (this.timeout ?? 0) * 1000 - 1000
  if (this.timeout && pause > limit) {
    this.logerror(
      `pause=${seconds} is not under the plugin timeout of ${this.timeout}s`,
    )
    return Math.max(limit, 0)
  }
  return pause
}

/**
 * @param {(code?: number, msg?: string) => void} next
 * @param {any} connection
 */
export function pause_connect(next, connection) {
  const elapsed = Date.now() - connection.start_time
  this.wait(next, connection, this.pause - elapsed, false)
}

/**
 * @param {(code?: number, msg?: string) => void} next
 * @param {any} connection
 */
export function pause_data(next, connection) {
  // core never clears early_talker: only talk during this pause counts
  this.wait(next, connection, this.pause, !!connection.early_talker)
}

/**
 * @param {(code?: number, msg?: string) => void} next
 * @param {any} connection
 * @param {number} pause milliseconds
 * @param {boolean} talked_before whether the client was flagged before the pause
 */
export function wait(next, connection, pause, talked_before) {
  if (!this.pause || !this.should_check(connection)) return next()

  setTimeout(
    () => this.check(next, connection, talked_before),
    Math.max(pause, 0),
  )
}

/**
 * @param {(code?: number, msg?: string) => void} next
 * @param {any} connection
 * @param {boolean} talked_before
 */
export function check(next, connection, talked_before) {
  if (talked_before || !connection.early_talker) {
    connection.results.add(this, { pass: 'early' })
    return next()
  }
  connection.results.add(this, { fail: 'early' })
  if (!this.cfg.main.reject) return next()
  next(DENY, 'You talk too soon')
}

/**
 * @param {string | null | undefined} ip
 * @returns {boolean}
 */
export function ip_in_list(ip) {
  if (!this.whitelist?.length || !ipaddr.isValid(ip)) return false

  const addr = ipaddr.process(ip)
  return this.whitelist.some(
    (/** @type {Cidr} */ cidr) =>
      addr.kind() === cidr[0].kind() && addr.match(cidr),
  )
}

/**
 * @param {string[]} list IP addresses and CIDR ranges
 * @returns {Cidr[]}
 */
export function load_ip_list(list) {
  /** @type {Cidr[]} */
  const whitelist = []
  for (const entry of list) {
    try {
      whitelist.push(toCidr(entry))
    } catch (err) {
      this.logerror(`ip_whitelist ${entry}: ${err.message}`)
    }
  }
  return whitelist
}

/**
 * Haraka gives an IPv4 client as IPv4, so an IPv4-mapped entry becomes IPv4.
 * @param {string} entry
 * @returns {Cidr}
 */
function toCidr(entry) {
  if (!entry.includes('/')) {
    const addr = ipaddr.process(entry)
    return [addr, addr.kind() === 'ipv6' ? 128 : 32]
  }
  const [addr, bits] = ipaddr.parseCIDR(entry)
  if (addr instanceof ipaddr.IPv6 && addr.isIPv4MappedAddress() && bits >= 96) {
    return [addr.toIPv4Address(), bits - 96]
  }
  return [addr, bits]
}

/**
 * @param {any} connection
 * @returns {boolean} false for clients the delay is skipped for
 */
export function should_check(connection) {
  if (connection.notes.auth_user) {
    connection.results.add(this, { skip: 'authed' })
    return false
  }

  if (connection.relaying) {
    connection.results.add(this, { skip: 'relay' })
    return false
  }

  if (this.ip_in_list(connection.remote.ip)) {
    connection.results.add(this, { skip: 'whitelist' })
    return false
  }

  const karma = connection.results.get('karma')
  if (karma && karma.good > 0) {
    connection.results.add(this, { skip: '+karma' })
    return false
  }

  if (connection.remote.is_local) {
    connection.results.add(this, { skip: 'local_ip' })
    return false
  }

  if (connection.remote.is_private) {
    connection.results.add(this, { skip: 'private_ip' })
    return false
  }

  return true
}
