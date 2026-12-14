/**
 * Host 路由的「跨站请求」守卫 —— 旧 DSH 兼容层。
 *
 * DSH 0.2.2-rc.2 起 Connection 移除了 `requestRejection`：路由准入改由
 * `webServer.register` 的 `auth` 策略决定（默认 `required`），准入后的 Peer 通过 handler
 * 的第三个参数传入。在新版本上再调 `ctx.connection.requestRejection(req)` 会直接抛
 * `TypeError: ... is not a function`，而且发生在 handler 里 —— 每条路由都变成错误响应。
 *
 * 本插件的 `engines.dsh` 仍接受旧版本（`>=0.2.0-0`），旧版本没有 auth 策略、必须靠这道
 * 手工检查。所以策略是：**存在就照旧调用，不存在就当作已由 Host 准入**。
 *
 * @param ctx - 注入过 `connection` 的上下文（新 DSH 里 connection 还在，只是没有这个方法）。
 * @param req - 进来的 HTTP 请求。
 * @returns 拒绝时的 HTTP 状态码；`undefined` 表示放行。
 */
export function requestRejection(ctx, req) {
  const connection = ctx?.connection
  if (connection === undefined || connection === null) return undefined
  const check = connection.requestRejection
  if (typeof check !== 'function') return undefined
  return check.call(connection, req)
}
