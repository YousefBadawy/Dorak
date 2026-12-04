# Dorak security and launch-readiness review

**Review date:** 2026-12-04

**Reviewed revision:** `53ccabe`

**Scope:** Repository review, npm dependency audit, automated checks, production/demo web builds, and bounded localhost-only HTTP/WebSocket checks. No live deployment was tested.

## Summary

- The source-level defensive review found no confirmed application-code vulnerability in the reviewed paths.
- The initial dependency audit reported 13 vulnerable dependency records: 3 critical, 7 high, and 3 moderate. These findings are historical; see the resolution update below.
- The checks below passed, but they do not prove the app is vulnerability-free or production-ready.

## Resolution update (2026-12-04)

Commits `f4c4265` and `da1ceaa` upgraded the affected live-socket and development-tool dependencies. A subsequent full `npm audit --json` completed with **0 vulnerabilities** across the dependency tree. The 13 entries below describe the initial audit state at `53ccabe`; they are not open findings for the checkout containing those remediation commits.

The remediation commits report that typecheck, all 139 tests, and both production and demo builds pass. A separate `npm audit --omit=dev` rerun during this update could not reach the npm advisory endpoint; the successful full audit includes production dependencies. The Capacitor `tar` override still needs validation with `npm run mobile:sync` or the phone-app CI build.

## Dependency advisories

Historical locked versions and severities from the original audit. Development/build/test tooling findings affected developer or CI environments; production dependency findings affected packages included in the runtime dependency tree. An advisory does not by itself prove a remotely exploitable path in this application.

| Severity | Package (locked version) | Lockfile entry | Audit concern |
|---|---|---|---|
| Critical | `cross-spawn` 7.0.6 | `node_modules/cross-spawn` | Windows command injection when spawning batch files; development tooling. |
| Critical | `tinypool` 1.1.1 | `node_modules/tinypool` | Prototype-pollution gadget in worker options can lead to code execution; test tooling. |
| Critical | `vitest` 2.1.9 | `node_modules/vitest` | Includes mock/worker advisories that can expose files or execute code in test tooling. |
| High | `engine.io` 6.6.11 | `node_modules/engine.io` | Engine.IO upgrade-error denial of service; production dependency tree. |
| High | `engine.io-client` 6.6.8 | `node_modules/engine.io-client` | Vulnerable WebSocket dependency chain; production dependency tree. |
| High | `socket.io-adapter` 2.5.8 | `node_modules/socket.io-adapter` | Vulnerable WebSocket dependency chain; production dependency tree. |
| High | `socket.io-client` 4.8.4 | `node_modules/socket.io-client` | Vulnerable Engine.IO/WebSocket dependency chain; production dependency tree. |
| High | `tar` 7.5.23 | `node_modules/tar` | Multiple archive extraction path/symlink and resource-exhaustion advisories; development tooling. |
| High | `vite` 5.4.21 | `node_modules/vite` | Multiple development-server/build-tool advisories; development tooling. |
| High | `ws` 8.21.3 | `node_modules/ws` | WebSocket pong handling can exhaust memory; production dependency tree. |
| Moderate | `@vitest/mocker` 2.1.9 | `node_modules/@vitest/mocker` | Mock redirect path traversal/file access and code-injection advisories; test tooling. |
| Moderate | `esbuild` 0.21.5 | `node_modules/vite/node_modules/esbuild` | Development-server cross-origin request/file-read advisory; development tooling. |
| Moderate | `vite-node` 2.1.9 | `node_modules/vite-node` | Test-runner dependency advisory; development tooling. |

## Verification performed

- `npm run typecheck` — passed.
- `npm test` — passed: 61 core tests and 78 API tests (139 total).
- `npm run build` — passed. Vite warns that the main and MapLibre JavaScript chunks exceed 500 kB minified.
- `npm run build:demo` — passed.
- Local API health and clinic-list checks — HTTP 200 in the initial smoke/concurrency checks.
- Local read-only load check — 1,000 `GET /api/health` requests at concurrency 20: 300 HTTP 200, 700 HTTP 429, zero connection failures. The 429 responses match the configured 300-requests/minute per-IP limit; this burst confirms the limiter triggers, not sustained capacity.
- Local live-queue check — 20 WebSocket clients subscribed successfully.
- Prior local clinic-list sample on PGlite: p95 latency rose to about 1.37 seconds at concurrency 25. This is a development-database observation, not a production benchmark.
- The built web server returned uncompressed JavaScript and CSS with `cache-control: public, max-age=0` during the local check. Configure compression and suitable immutable caching for fingerprinted assets before launch.

## Launch blockers and limits

- Establish capacity only with a staging setup representative of production PostgreSQL, hosting CPU/memory, traffic mix, clinic count, and concurrent WebSocket users. No maximum doctor/user count can be inferred from this local PGlite test.
- The app currently documents that multiple API instances need a Socket.IO Redis adapter for cross-instance live updates.
- The release checklist still requires production secrets/providers, approved legal text and store declarations, backups with a tested restore, monitoring/alerts, and real-device Android/iPhone tests.
- No signed store build was verified: native API configuration, Android signing properties, and Firebase config were absent in this workspace; iOS release signing/build requires macOS and Apple credentials.

This report is an engineering check, not a formal penetration test, medical-safety certification, legal opinion, or guarantee of launch readiness.
