/**
 * `requestRejection` 兼容层 —— issue #5 的第二层。
 *
 * DSH 0.2.2-rc.2 起 Connection 移除了 `requestRejection`，路由准入交给 `webServer` 的
 * `auth` 策略（默认 required）。旧 DSH 还需要手工检查。helper 的契约是：
 *   旧版（有这个方法）→ 照旧把它的返回值透传出去；
 *   新版（没有）→ 返回 undefined（视为已由 Host 准入），不抛。
 * 而路由在新版形状下（ctx.connection 无 requestRejection）必须照常工作，而不是每条 500。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestRejection } from '../src/web/requestRejection.js'
import { registerRuntimeRoute, RUNTIME_PATH } from '../src/mcp/runtime.js'
import { guardWrite } from '../src/skills/http.js'

test('requestRejection：旧 DSH 照旧返回拒绝码', () => {
  const ctx = { connection: { requestRejection: () => 403 } }
  assert.equal(requestRejection(ctx, {}), 403)
  const ok = { connection: { requestRejection: () => undefined } }
  assert.equal(requestRejection(ok, {}), undefined)
})

test('requestRejection：新 DSH 没有这个方法 → 放行（undefined），不抛', () => {
  assert.equal(requestRejection({ connection: {} }, {}), undefined)
  assert.equal(requestRejection({ connection: { requestRejection: undefined } }, {}), undefined)
  assert.equal(requestRejection({}, {}), undefined)
})

test('新 DSH 形状下 runtime 路由照常返回 200（原先 TypeError → 400）', async () => {
  let route
  registerRuntimeRoute({
    effect: (fn) => fn(),
    webServer: { register: (value) => { route = value; return () => {} } },
    // 0.3.0 的真实 connection：没有 requestRejection
    connection: {},
    logger: { warn() {} },
  }, () => ({ ok: true }))
  const headers = {}
  let body = ''
  const res = { statusCode: 0, setHeader: (k, v) => { headers[k] = v }, end: (value = '') => { body = value } }
  await route.handler({ method: 'GET' }, res)
  assert.equal(res.statusCode, 200)
  assert.equal(body, JSON.stringify({ ok: true }))
  assert.equal(headers['cache-control'], 'no-store')
})

test('新 DSH 形状下写路由守卫照常检查 POST / JSON（不再卡在 requestRejection）', () => {
  const headers = {}
  const res = { statusCode: 0, setHeader: (k, v) => { headers[k] = v }, end: () => {} }
  // GET 应被 405 拒绝（而不是 TypeError）
  assert.equal(guardWrite({ connection: {} }, { method: 'GET', headers: {} }, res), false)
  assert.equal(res.statusCode, 405)
  // 非 JSON 应被 415 拒绝
  assert.equal(guardWrite({ connection: {} }, { method: 'POST', headers: { 'content-type': 'text/plain' } }, res), false)
  assert.equal(res.statusCode, 415)
  // POST + JSON 放行
  assert.equal(guardWrite({ connection: {} }, { method: 'POST', headers: { 'content-type': 'application/json' } }, res), true)
})
