import * as early_talker from 'haraka-plugin-early_talker'

const hooks: Array<(...args: any[]) => unknown> = [
  early_talker.register,
  early_talker.pause_connect,
  early_talker.pause_data,
]

const listed: boolean = early_talker.ip_in_list.call(
  { whitelist: [] },
  '192.0.2.1',
)

// @ts-expect-error the whitelist is a list of strings
early_talker.load_ip_list.call({ logerror() {} }, '192.0.2.1')

export { hooks, listed }
