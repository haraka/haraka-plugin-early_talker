import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)

describe('package entry', () => {
  it('import() exposes the plugin', async () => {
    const plugin = await import('haraka-plugin-early_talker')
    assert.equal(typeof plugin.register, 'function')
    assert.equal(typeof plugin.pause_data, 'function')
  })

  it('require() returns the same module, as plugin loaders do', async () => {
    const plugin = require('haraka-plugin-early_talker')
    const esm = await import('haraka-plugin-early_talker')
    assert.equal(plugin.pause_data, esm.pause_data)
  })

  it('rejects deep imports', async () => {
    await assert.rejects(
      import('haraka-plugin-early_talker/config/early_talker.ini'),
      {
        code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      },
    )
  })
})
