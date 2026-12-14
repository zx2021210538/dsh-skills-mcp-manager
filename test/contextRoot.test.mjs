/**
 * 心跳的 `rootScope` 判定 —— issue #5 的第一层。
 *
 * Cordis 4 的上下文是 Proxy：在插件 fiber 里读任何没注入的字符串属性都会抛
 * `cannot get property "x" without inject`。插件以前在心跳里读 `ctx.root`，而心跳的首次
 * tick 就在 `ctx.effect(() => tick())` 的同步首跳 —— apply 阶段抛错 → fiber failed → 路由、
 * 技能 provider、项目级挂载全被回滚。根上下文改为 ctx[Context.root]（symbol）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CORDIS_ROOT, isScopedContext } from '../src/context-root.js'

test('CORDIS_ROOT 就是 Cordis 的 Symbol.for("cordis.root")', () => {
  assert.equal(CORDIS_ROOT, Symbol.for('cordis.root'))
})

test('isScopedContext：读 symbol，不读会抛错的 ctx.root', () => {
  const root = { name: 'root' }
  // 模拟 Cordis 4 的 Proxy：读未知字符串属性抛错，读 symbol 正常返回。
  const child = new Proxy({ [CORDIS_ROOT]: root }, {
    get(target, prop) {
      if (prop === 'root') throw new Error('cannot get property "root" without inject')
      return target[prop]
    },
  })
  assert.equal(isScopedContext(child), true)
  assert.doesNotThrow(() => isScopedContext(child))
})

test('isScopedContext：根上下文（symbol 指向自身）→ false', () => {
  const root = {}
  root[CORDIS_ROOT] = root
  assert.equal(isScopedContext(root), false)
  assert.equal(isScopedContext({ [CORDIS_ROOT]: undefined }), false)
  assert.equal(isScopedContext(null), false)
})

test('isScopedContext：旧 Cordis 没有这个 symbol → false，不抛', () => {
  const old = { root: { name: 'old-root' } }
  assert.doesNotThrow(() => isScopedContext(old))
  assert.equal(isScopedContext(old), false)
})
