# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/).

### Unreleased

### [2.0.0] - 2026-12-06

- change: ESM, requires Node 24; .d.ts from JSDoc
- change: pause at connect, not connect_init
- change: register the hooks in register(); the methods are pause_connect and pause_data
- fix: refuse an early talker before the banner, then answer 503 until QUIT (RFC 5321 §3.1)
- fix: refuse an early talker's DATA without disconnecting (RFC 5321 §3.8)
- fix: at DATA, only talking during the pause counts
- fix: the connect pause counts time already spent
- fix: an IPv4-mapped ip_whitelist entry matches its IPv4 client
- fix: a client IP that doesn't parse can't throw
- fix: log an invalid ip_whitelist entry
- fix: log a pause that isn't a number, or that outlasts the plugin timeout
- doc(README): when it pauses, skips, and refuses
- ci: add the release workflow
- dep: @haraka/constants 2, ipaddr.js 2.5
- dep: @haraka/test-fixtures 2

### [1.0.3] - 2026-05-29

- fix: assign `ip_whitelist` to `{}` so a missing section doesn't throw
- fix: reset `pause` on hot-reload when `main.pause` is removed
- test: refactored against test-fixtures 1.7.0 #3
- test: convert callbacks to async/await Promise wrappers (#2)

### [1.0.2] - 2025-02-02

- style: prettier

### [1.0.1] - 2025-01-09

- repackaged from haraka/Haraka

[1.0.1]: https://github.com/haraka/haraka-plugin-early_talker/releases/tag/v1.0.1
[1.0.2]: https://github.com/haraka/haraka-plugin-early_talker/releases/tag/v1.0.2
[1.0.3]: https://github.com/haraka/haraka-plugin-early_talker/releases/tag/v1.0.3
[2.0.0]: https://github.com/haraka/haraka-plugin-early_talker/releases/tag/v2.0.0
