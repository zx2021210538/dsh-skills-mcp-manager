/**
 * 「这个上下文是不是根上下文」—— 心跳里的诊断字段 `rootScope`。
 *
 * Cordis 4（DSH 0.2.2-rc.2 起）用 `ctx[Context.root]` 取代了 `ctx.root`：
 * `Context.root === Symbol.for('cordis.root')`。在插件 fiber 里读旧的 `ctx.root` 会直接抛
 * `cannot get property "root" without inject`，而心跳的首次 tick 发生在
 * `ctx.effect(() => tick())` 的同步首跳 —— apply 阶段异常 → 整条 fiber failed，路由、技能
 * provider、项目级挂载全部回滚（issue #5）。
 *
 * 旧 Cordis（没有这个 symbol）读到的就是 undefined → 字段是 false。它只进心跳文件，不是
 * 任何功能依赖，所以不为旧属性写 try/catch 兜底，也不去碰旧 `ctx.root`。
 */
export const CORDIS_ROOT = Symbol.for('cordis.root')

/** @returns 插件上下文不是根上下文时为 true（与旧 `Boolean(ctx.root && ctx.root !== ctx)` 同义）。 */
export function isScopedContext(ctx) {
  const root = ctx?.[CORDIS_ROOT]
  return Boolean(root && root !== ctx)
}
