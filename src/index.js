/**
 * Host half of the Skills & MCP panel.
 *
 * Two file-first sources of truth, one in-memory read model:
 *
 *   · skills → `<root>/<name>/SKILL.md`, written by the `POST /skills` route. There is no
 *     `config.skills[]` and no reconcile loop; the disk scan is the list.
 *   · MCP    → the profile patch's `mcp-client` rows. The `POST /rows` route writes them
 *     directly (lock + atomic write + backup), and `/runtime` reads the same file back.
 *
 * Commands (row CRUD, skill writes/read, reconnect, import) are HTTP request/response;
 * nothing transient is persisted. The only settings field left is `toolFilters`, a real
 * user preference. The read model (`/runtime`) is recomputed per request: rows from the
 * file, `phase` from the Loader, tools from the live registry, status from probe caches,
 * skills from the periodic scan.
 *
 * @module dsh-skills-mcp-manager
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { commandEnv, formatArgs, parseEnv, resolveCommand, setHomeResolver, spawnEnv, splitArgs } from './runtime/env.js'
import * as mcpClient from '@deepseek-ai/dsh-mcp-client'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { applyRowOp, migratePanelConfig, setPatchIO } from './patch/apply.js'
import { scanImportSource } from './import/scan.js'
import { registerImportRoute } from './import/route.js'
import { beat } from './diagnostics/heartbeat.js'
import { agentsHome, projectRootOf } from './skills/reconcile.js'
import { distinctProjectRoots, singleListedRoot } from './skills/roots.js'
import { bodyOf, discoverSkills } from './skills/discover.js'
import { createSkill, deleteSkill, renameSkill, updateSkill, writableRoots } from './skills/write.js'
import { registerSkillRoute } from './skills/route.js'
import { registerSkillReadRoute } from './skills/read.js'
import { governedSkills } from './skills/governance.js'
import { modelViewOf } from './skills/modelView.js'
import { isScopedContext } from './context-root.js'
import { readWorkspaceScopes } from './workspaces.js'
import { createGovernanceRegistrar, registerGovernanceProvider } from './skills/provider.js'
import { registerGovernanceRoute } from './skills/governance-route.js'
import { assignCategory, createCategory, deleteCategory, managerStatePath, readManagerState, renameCategory, setCategoryEnabled, setSkillEnabled, setSourceEnabled, writeManagerState } from './skills/state.js'
import { dropTrashRecord, moveSkillToTrash, purgeFromTrash, restoreFromTrash } from './skills/trash.js'
import { dropRepositoryCache, scanAndCacheRepository } from './skills/repositories.js'
import { dropInstall, installSkill, installSkillEntry, previewInstall, rollbackInstalled, updateInstalled } from './skills/repository-install.js'
import { importFolder, importMarkdown, importZip } from './skills/import.js'
import { registerSkillImportRoute } from './skills/import-route.js'
import { installCatalogSkill, listClawHub, searchClawHub, searchSkillsSh } from './skills/catalog.js'
import { registerSkillCatalogRoute } from './skills/catalog-route.js'
import { checkForUpdate } from './update.js'
import { serverMountConfig, setMountClient, singleWorkspaceForCwds, workingDirectoryOf } from './project/mount.js'
import { GLOBAL_SCOPE, projectServersFor, serverRows, serverSetKey } from './mcp/serverRows.js'
import { readMcpRowsFromPatch } from './patch/readRows.js'
import { connectionDraftOf } from './mcp/connection.js'
import { toolsByServer } from './mcp/tools.js'
import { mergeKnownTools } from './mcp/tools.js'
import { registerRuntimeRoute } from './mcp/runtime.js'
import { registerLocaleRoute } from './locale/route.js'
import { errorFields, errorResponse } from './errors/codes.js'
import { registerRowRoute } from './mcp/rows.js'
import { registerReconnectRoute } from './mcp/reconnect.js'
import { registerToolsSyncRoute } from './mcp/toolsSync.js'
import { installShadow, isMcpName, judge, liveToolNames, matchServer } from './mcp/filter.js'
import { PROBE_STATE, createConnectionProbe } from './mcp/probe.js'
import { authDetailText } from './mcp/auth.js'
import { createAuthProbe } from './mcp/authprobe.js'
import { openExternalUrl } from './mcp/oauth/browser.js'
import { SERVER_STATUS, deriveStatus, reconnectBudgetMs, remainingSeconds } from './mcp/status.js'
import { createOAuthStore } from './mcp/oauth/store.js'
import { createOAuthProvider, tokenStatus } from './mcp/oauth/provider.js'
import { loadSdk, oauthSdkReasonText } from './mcp/oauth/sdk.js'
import { installTransportPatch, makeAuthProvider, patchReasonText } from './mcp/oauth/patch.js'
import { createOAuthFlow, flowReasonText } from './mcp/oauth/flow.js'
import { CALLBACK_PATH, registerOAuthCallback } from './mcp/oauth/callback.js'
import { OAUTH_PATH, registerOAuthRoute } from './mcp/oauth/route.js'

setMountClient(mcpClient)

setPatchIO({ withFileLock, writeFileAtomic })
import { isMap, isSeq, parseDocument } from 'yaml'

import { NAME as name } from './identity.js'
export { name }

/** The Loader is core, so requiring it costs nothing and never blocks startup. */
export const inject = ['loader']

/** One queued change against a row the profile itself configures. */
const RowOp = z.object({
  op: z.union(['add', 'delete', 'update', 'toggle']),
  /** delete/update: the row to touch; add: the id for the new row (blank = derive). */
  entryId: z.string().default(''),
  serverName: z.string().default(''),
  transport: z.string().default('streamable-http'),
  url: z.string().default(''),
  command: z.string().default(''),
  /** stdio arguments, space separated (the panel's form shape). */
  args: z.string().default(''),
  /** extra child environment, one KEY=VALUE per line. */
  env: z.string().default(''),
  /** HTTP headers, one KEY=VALUE per line. */
  headers: z.string().default(''),
  /**
   * stdio 用哪个 npm 家族：`system`（默认）或 `auto`（跟随 Harness 自带的 node + pnpx）。
   *
   * 这个字段**原先根本不存在**，于是面板上那个「运行时」下拉是个纯装饰：选择写进 draft、
   * 却既不进 RowOp 也不落盘，Host 一律按默认分支走。用户的直觉是对的 —— 选什么都不生效，
   * 那就是 bug。
   *
   * `system` 是默认值，因为 `auto` 走 pnpx 时解析到的 pnpm store 里依赖没有链接进去：
   * `server-memory` / `server-filesystem` 会 `Cannot find package 'zod'` 直接退出。
   * 只有系统找不到 npx 时才回落到 pnpx（见 src/project/mount.js）。
   */
  runtime: z.string().default('system'),
  /** Connection policy written into the row's config (see src/mcp/connection.js). */
  failOnStartupError: z.boolean().default(false),
  reconnectInitialDelayMs: z.string().default(''),
  reconnectMaxDelayMs: z.string().default(''),
  reconnectMaxAttempts: z.string().default(''),
  /** Per-call tool timeout for this server ('' = the client's own default). */
  toolCallTimeoutMs: z.string().default(''),
  /**
   * 这台服务器的 token 端点允许**明文 http**（非回环地址）。
   *
   * 默认关闭，且**这是唯一能开启它的地方**：每台服务器自己的字段，不存在全局开关。
   * 开启后 OAuth 的 token 交换（含 refresh）会把 `access_token` / `refresh_token` 以
   * 明文发到内网 —— 同网段任何能嗅探的设备都能读到。SDK 的 `assertSecureTokenEndpoint`
   * 无条件拒绝这种端点（这是对的），所以本插件用 `src/mcp/oauth/insecure.js` 自己完成那一步，
   * 每次明文请求都记一条 warning。
   *
   * 存在的理由：内网部署的授权服务器（如 MCPHub）常常没有 TLS，而它既不是回环地址、
   * 也不会升级 https。没有这个例外，那类服务器在 OAuth 上完全不可用。
   */
  allowInsecureTokenEndpoint: z.boolean().default(false),
  /**
   * update: whether the user actually edited the connection fields.
   *
   * Defaults to false on purpose: a form whose fields were not prefilled (an older
   * Host does not project them) must not wipe a configured value on an unrelated
   * edit, and a missing flag is the recoverable direction.
   */
  connectionChanged: z.boolean().default(false),
  /** toggle: the desired enabled state of the row. */
  enabled: z.boolean().default(true),
  /**
   * add/update: the row's tier. `global` (or empty) leaves the key off, which is what a
   * row without a `scope` already means — so existing rows stay valid untouched.
   */
  scope: z.string().default(''),
  /** update: whether the user actually changed the tier (blank = leave it alone). */
  scopeChanged: z.boolean().default(false),
})

setHomeResolver(resolveDshHome)

/**
 * One skill write request, validated by the `POST /<name>/skills` route.
 *
 * Plain schema (no `.volatile()`): a volatile schemastery schema returns `{}` when called,
 * which would strip `scope`/`id` and make every write answer 「未知的写入区域」. The same
 * distinction once cost this repository a full debugging round.
 */
const SkillRequest = z.object({
  op: z.string().default(''),
  scope: z.string().default(''),
  id: z.string().default(''),
  project: z.string().default(''),
  /**
   * The `SKILL.md` path for `op: 'read'` — the editor and the preview send only this.
   *
   * It was in the inline schema this definition replaced, and dropping it silently broke
   * 「编辑」: the panel sent the read request, validation stripped `path`, and the Host answered
   * 「该技能不在当前扫描结果里」. Creating still worked (it goes over HTTP now and never sends
   * `path`), which is exactly why the loss was easy to miss.
   */
  path: z.string().default(''),
  name: z.string().default(''),
  prevName: z.string().default(''),
  description: z.string().default(''),
  body: z.string().default(''),
  nonce: z.string().default(''),
})

/**
 * One OAuth command, as the panel sends it to `POST /<name>/oauth`.
 *
 * Kept as a **plain schema** (no `.volatile()`) for exactly the reason documented on
 * `SkillRequest` above: a `.volatile()` schema returns `{}` when called, so the route's
 * `schema(payload)` would hand `run` an empty object and every command would answer
 * 「未知的 OAuth 操作」. This distinction has already cost this repository one full round of
 * debugging (skill edit/delete), so it is stated here rather than rediscovered.
 *
 * The action set is closed: `authorize`, `status`, `logout`. Finishing an authorization is
 * **not** a command — it arrives as the authorization server's browser redirect, which is
 * why it lives in `src/mcp/oauth/callback.js`.
 */
const OAuthCommand = z.object({
  action: z.union(['authorize', 'status', 'logout']),
  serverName: z.string().default(''),
})

/** One reconnect command (`POST /<name>/reconnect`). Plain schema: it is a validator. */
const ReconnectRequest = z.object({
  tier: z.string().default(''),
  serverName: z.string().default(''),
  scope: z.string().default(''),
})

/** One import scan request (`POST /<name>/import`). Plain schema: it is a validator. */
const ImportRequest = z.object({
  source: z.string().default(''),
  scope: z.string().default('project'),
  project: z.string().default(''),
})

export const Config = z.object({
  /**
   * 每个服务器的工具过滤规则：`{ [serverName]: { mode, tools } }`。
   *
   * 这是本插件**唯一**持久化的用户配置。技能与 MCP 行都不再经过 settings：
   *   · 技能 = 磁盘上的 `SKILL.md`；
   *   · MCP = profile patch 里的 Loader 行（面板通过 HTTP 路由直接改该文件）；
   *   · 列表 / 工具 / 连接状态 / 授权状态 = `/runtime` 现算，不落盘。
   *
   * `mode`：`off`（不过滤，默认）/ `allow`（只保留 tools 里的）/ `deny`（只挡 tools 里的）。
   * 面板写入，Host 在注册那一刻据此决定要不要放行。见 `src/mcp/filter.js` 的取舍说明：
   * mcp-client 自身没有白名单字段，`ctx.tools.restrict()` 又要求 scoped 上下文，
   * 所以唯一的接缝是劫持工具服务实例的 `register`。
   */
  toolFilters: z.dict(z.object({
    mode: z.string().default('off'),
    tools: z.array(z.string()).default([]),
  })).default({}).volatile(),
})
/** The shipped mcp-client plugin, re-mounted per server inside this scope. */
const mcpPlugin = {
  name: mcpClient.name,
  apply: mcpClient.apply,
  inject: mcpClient.inject,
  Config: mcpClient.Config,
}

/**
 * cordis fiber 状态 → 官方 phase 文案。
 *
 * 顺序就是 `FiberState` 的枚举顺序（PENDING/LOADING/ACTIVE/FAILED/DISPOSED/UNLOADING），
 * 与 `@deepseek-ai/dsh-host-plugin-inventory` 的 FIBER_PHASE 一致。`null` 表示没有对应
 * 文案（DISPOSED）。
 */
const FIBER_PHASE = ['pending', 'loading', 'active', 'failed', null, 'unloading']

/**
 * 读一行的 fiber 状态。
 *
 * 修掉一个死字段：原先读的是 `entry.fiberPhase`，但那是
 * `dsh-host-plugin-inventory` **另外算出来**的派生字段，原始 Loader entry 上只有
 * `entry.fiber`（Fiber 对象），于是 `phase` 永远是空串 —— 面板因此无法区分
 * 「连上了但没有工具」和「压根没加载起来」。两种形态都认，优先用官方已算好的。
 */
const phaseOf = (entry) => {
  const direct = entry?.fiberPhase
  if (typeof direct === 'string' && direct !== '') return direct
  return fiberPhaseOf(entry?.fiber)
}

/** 同一个映射，但直接吃一个 fiber 对象 —— 本插件自己挂载的那些项目级服务器用这个。 */
const fiberPhaseOf = (fiber) => {
  const state = fiber?.state
  const mapped = Number.isInteger(state) ? FIBER_PHASE[state] : undefined
  return typeof mapped === 'string' ? mapped : ''
}

/** Stable identity of the global servers that should be mounted. */




























/** Keep the last rewrites so a bad edit is always recoverable. */

/**
 * Every directory of every registered workspace, as panel project scopes.
 *
 * DSH 0.4 的工作区拥有一个环境，目录在环境的 `resources` 里，一个工作区可以有多个目录。
 * 面板的 MCP 作用域按目录前缀匹配，技能也写进具体目录，所以这里用目录作用域而不是
 * 继续假设每个工作区只有一条 `path`。读取收口在 `workspaces.js`。
 */
function workspaceScopes(ctx) {
  try {
    return readWorkspaceScopes(ctx.get?.('workspaceRegistry'))
  } catch (error) {
    // Distinguish "no workspaces" from "the registry blew up".
    if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] workspace registry unavailable', error)
    return []
  }
}

/** The Loader service, reached without depending on injection timing. */
function loaderOf(ctx) {
  try {
    const direct = ctx.get?.('loader')
    if (direct !== undefined && direct !== null) return direct
  } catch {
    // fall through to the injected property
  }
  try {
    return ctx.loader ?? null
  } catch {
    // Expected: a bare access throws in cordis before the service is injected.
    return null
  }
}

/** The active profile's `cordis.patch.yml`, or '' when the profile is not injected yet. */
function patchFileOf(ctx) {
  try {
    const profile = ctx.get?.('profileContext') ?? ctx.profileContext
    if (profile === null || typeof profile !== 'object') return ''
    if (typeof profile.dir !== 'string' || profile.dir === '') return ''
    return join(profile.dir, 'cordis.patch.yml')
  } catch {
    return ''
  }
}

/** Awaitable patch-row refresh (mtime cache; the promise is shared while a read is in flight). */
let patchRowsCache = { file: '', mtimeMs: -1, entries: null }
let patchRowsInFlight = null
/** 由 `apply()` 绑定：文件里出现了新行时立刻刷新运行态。 */
let onPatchRowsRefreshed = () => {}

/** Read the patch file once and cache the entries together with its mtime. */
async function refreshPatchRows(file, { force = false } = {}) {
  if (patchRowsInFlight !== null) {
    if (!force) return patchRowsInFlight
    // A write just happened: a read that started before it would cache the OLD mtime and
    // hand the caller a list without the new row (the client then keeps its optimistic
    // card next to the real one). Wait for that read, then read the file again.
    await patchRowsInFlight
  }
  patchRowsInFlight = readMcpRowsFromPatch(file)
    .then((result) => {
      if (result.ok === true) {
        patchRowsCache = { file, mtimeMs: result.mtimeMs, entries: result.entries }
        try { onPatchRowsRefreshed() } catch { /* 下一次 refresh 会再试 */ }
      }
      return result
    })
    .catch(() => errorResponse('patch-read-failed'))
    .finally(() => { patchRowsInFlight = null })
  return patchRowsInFlight
}

/**
 * Every configured `mcp-client` entry: the file is the config fact, the Loader adds runtime.
 *
 * **文件优先，Loader 补运行态。** The file already contains the row we just wrote, while the
 * Loader may need seconds to reload it; reading the Loader first is what made a saved edit
 * appear only after "a while". `phase` still comes from the Loader, because only it knows
 * the fiber state. When it has not caught up, `phase` is empty and the card says 「连接中」,
 * which is the truth.
 */
function configuredEntries(ctx) {
  const loader = loaderOf(ctx)
  const liveEntries = loader !== null && typeof loader.entries === 'function' ? [...(loader.entries() ?? [])] : null
  let entries = liveEntries
  const file = patchFileOf(ctx)
  if (file !== '') {
    let mtimeMs = -1
    try { mtimeMs = statSync(file).mtimeMs } catch { mtimeMs = -1 }
    if (mtimeMs >= 0) {
      if (patchRowsCache.file !== file || patchRowsCache.mtimeMs !== mtimeMs) {
        // 文件变了（或第一次看）：先发起读取，这一轮仍用 Loader 的视图。
        refreshPatchRows(file)
      } else if (patchRowsCache.entries !== null) {
        const live = new Map((liveEntries ?? []).map((entry) => [String(entry?.id ?? ''), entry]))
        entries = patchRowsCache.entries.map((entry) => {
          const running = live.get(String(entry.id))
          // 只借运行态字段，行的配置一律以文件为准。
          return running === undefined ? entry : { ...entry, fiber: running.fiber, disabled: entry.disabled ?? running.disabled }
        })
      }
    }
  }
  return { loaderFound: entries !== null, entries }
}

/** The mount path's view (real server fields) — same source as the panel list. */
function configuredServers(ctx) {
  const { entries } = configuredEntries(ctx)
  if (entries === null) return []
  return serverRows(entries)
}

/**
 * The panel's view of every configured server, in the form its forms need.
 *
 * Built on {@link serverRows} so there is exactly one projection from rows to servers —
 * the panel used to receive a differently-shaped object than the mount path did, from a
 * different source (rows for global, `config.servers` for project), which is how the two
 * tiers drifted apart in the first place.
 *
 * `args`/`env`/`headersText` are the *form* shapes (one string, one `KEY=VALUE` per line);
 * `scope` travels with the row so the panel can split one list into its two tabs instead of
 * merging two arrays.
 */
function configuredMcpRows(ctx) {
  const { loaderFound, entries } = configuredEntries(ctx)
  if (entries === null) return { loaderFound: false, rows: [] }
  try {
    const rows = serverRows(entries).map((server) => ({
      entryId: server.entryId,
      serverName: server.serverName,
      scope: server.scope,
      transport: server.transport,
      target: server.target,
      command: server.command,
      args: formatArgs(server.args),
      env: Object.entries(server.env).map(([key, value]) => `${key}=${String(value)}`).join('\n'),
      headersText: Object.entries(server.headers).map(([key, value]) => `${key}=${String(value)}`).join('\n'),
      // Connection policy travels with the row so 编辑 can show what is set.
      ...connectionDraftOf(server),
      // 面板要能读回当前值，否则「编辑」永远显示默认，用户改过的看不出效果。
      runtime: server.runtime,
      enabled: server.enabled,
      phase: server.phase,
    }))
    return { loaderFound, rows }
  } catch (error) {
    return { loaderFound, rows: [], error: String(error?.message ?? error) }
  }
}

/**
 * Every MCP server name this panel can speak for.
 *
 * A filter may only judge names whose server the panel can actually see configured;
 * anything else is left alone, because the panel has no standing to drop a tool
 * belonging to a server it does not manage. The union covers both tiers: the
 * profile's own rows (Loader entries) and the panel's in-memory entries (global and
 * per-project).
 */
function configuredServerNames(ctx, memoryServers = []) {
  const names = new Set()
  const { rows } = configuredMcpRows(ctx)
  for (const row of rows) {
    if (typeof row.serverName === 'string' && row.serverName !== '') names.add(row.serverName)
  }
  for (const server of Array.isArray(memoryServers) ? memoryServers : []) {
    if (typeof server?.serverName === 'string' && server.serverName !== '') names.add(server.serverName)
  }
  return [...names]
}

/**
 * Reconcile continuously.
 *
 * The settings page writes `.volatile()` fields straight into the running
 * config; that update never re-runs `apply`. So this half reads the live values
 * on a slow tick and re-applies only what actually changed — a save in the panel
 * takes effect within a couple of seconds, and the work stays idempotent.
 *
 * Global servers mount in the root scope (where a configured row lives, so every
 * agent sees their tools). Project servers mount in a matching agent's own scope
 * at `agent/created`, which is how the shipped client scopes tools per agent.
 */
export function apply(ctx, config) {
  /**
   * Every configured MCP server, from the profile patch's `mcp-client` rows.
   *
   * Both tiers come from here now. This used to read `config.servers`, a field this plugin
   * owned, while the global tier lived in rows — the same feature stored two ways, with the
   * panel merging two arrays to render one list and a scope-less registry read unable to
   * see project tools at all. Rows are the single source of truth; `scope` is the only
   * difference between the tiers (see `src/mcp/serverRows.js`).
   */
  // `entries()` is a **generator**, not an array: passing it straight to `serverRows`
  // (which requires an array) silently produced an empty list — every server looked
  // unconfigured, while the projection right next to it, which spreads first, saw all of
  // them. Spread here too, and never assume `Array.isArray` on a loader return value.
  const readServers = () => serverRows([...(loaderOf(ctx)?.entries?.() ?? [])])
  const readFilters = () => config?.toolFilters?.get?.() ?? config?.toolFilters ?? {}

  /**
   * The tool filter, installed before anything else in this plugin runs.
   *
   * Ordering is the whole ballgame: `dsh-mcp-client` registers a server's first
   * tool generation while it starts, and a plugin cannot unregister another
   * plugin's tools. This panel is a **bundle-layer** plugin while the MCP rows live
   * in the profile's own patch, and the profile composes bundle patches first — so
   * installing here, synchronously during `apply`, is what makes the shadow land
   * ahead of every MCP client.
   *
   * The rules are read through a getter on every registration rather than captured
   * once, so a panel edit takes effect without a restart (the settings document
   * writes these volatile fields straight into the live config).
   */
  const filterState = { installed: false, reason: '', dropped: [], preExisting: [] }
  const droppedNames = []
  /**
   * 每个服务器**报过**的全部工具（叶子名 → 描述），包括被过滤器挡下的那些。
   *
   * ## 为什么必须有这本账
   *
   * allow 模式唯一能让工具「不被模型看到」的手段，就是**不让它进注册表**。于是注册表里
   * 永远缺少用户没勾的工具 —— 而面板的工具勾选框如果从注册表读，重启后就只剩勾上的那几个：
   * 没勾的那个从未注册成功，清单里没有它，用户**再也无法把它勾回来**（真机丢过一次工具）。
   *
   * 所以清单要来自「服务器报了什么」：在过滤器挡下之前把名字记下来。只存内存不落盘 ——
   * 每次连接服务器都会重新上报全量工具，重启后这本账自然重建，也不会留下已经不存在的旧名字。
   */
  const seenToolLeaves = new Map()
  /**
   * 当前**真正注册在工具注册表里**的 MCP 工具（serverName → leaf → 仍在注册的副本数）。
   *
   * 只靠工具注册表读数算不出项目级服务器在 PTC 预设下的工具数：PTC 根的
   * `getAll(agent)` 只暴露程序入口，不列出注册的 MCP 工具。注册时观察账本不受所选
   * 根影响；同一工具可能被多个 agent 作用域各注册一次，所以按副本数记，释放一次减一。
   */
  const admittedToolLeaves = new Map()
  /**
   * Server names the filter may speak for, cached.
   *
   * The judge runs once per tool registration, and reading the Loader's entries on
   * every one of them would walk the whole entry list for each tool of every
   * server. The set changes only when a row is added or removed, so it is refreshed
   * on the same slow tick that publishes the projection instead.
   */
  /**
   * The one-time server migration's outcome, published on the heartbeat.
   *
   * It has silently done nothing twice now — once because the field it reads looked empty,
   * once because the timer never ran — and both times the only symptom was "nothing
   * changed", which is indistinguishable from "nothing to do". So the outcome is a visible
   * field, the same technique that made the route installation and the entry rename
   * diagnosable.
   */
  const serverMigrationState = { status: 'pending', reason: '', migrated: 0, source: 0 }

  let filterServerNames = []
  const refreshFilterServers = (memoryServers) => {
    filterServerNames = configuredServerNames(ctx, memoryServers)
    /**
     * 顺手清掉已经消失的服务器记账。
     *
     * `seenToolLeaves` 只增不减的话，删掉一台服务器（或改名）之后它报过的工具名会一直留在
     * 内存里，而且会继续出现在面板的勾选清单里 —— 那些行永远勾不动、也永远消失不了。
     * 每次服务器名单刷新时按名单修剪是这里唯一可靠的时机（工具集的缩小无法从注册侧观察）。
     */
    if (seenToolLeaves.size > 0) {
      const alive = new Set(filterServerNames)
      for (const serverName of [...seenToolLeaves.keys()]) {
        if (!alive.has(serverName)) seenToolLeaves.delete(serverName)
      }
    }
    if (admittedToolLeaves.size > 0) {
      const alive = new Set(filterServerNames)
      for (const serverName of [...admittedToolLeaves.keys()]) {
        if (!alive.has(serverName)) admittedToolLeaves.delete(serverName)
      }
    }
  }
  refreshFilterServers(readServers())
  /** 记下放行成功的注册与它的释放，供状态徽标数“当前可用工具”而不依赖 agent 的根类型。 */
  const trackRegistration = (definition, registered) => {
    if (definition === null || definition === undefined) return
    const match = matchServer(String(definition.name ?? ''), filterServerNames)
    if (match === undefined) return
    if (registered === true) {
      let bucket = admittedToolLeaves.get(match.serverName)
      if (bucket === undefined) {
        bucket = new Map()
        admittedToolLeaves.set(match.serverName, bucket)
      }
      bucket.set(match.leaf, (bucket.get(match.leaf) ?? 0) + 1)
      return
    }
    const bucket = admittedToolLeaves.get(match.serverName)
    if (bucket === undefined) return
    const left = (bucket.get(match.leaf) ?? 0) - 1
    if (left > 0) bucket.set(match.leaf, left)
    else bucket.delete(match.leaf)
    if (bucket.size === 0) admittedToolLeaves.delete(match.serverName)
  }
  const shadow = installShadow(
    ctx,
    (name) => {
      const verdict = judge(name, readFilters(), filterServerNames)
      if (!verdict.admit && typeof name === 'string' && droppedNames.length < 512 && !droppedNames.includes(name)) {
        droppedNames.push(name)
        filterState.dropped = [...droppedNames]
      }
      return verdict
    },
    { warn: (message) => ctx.logger.warn(message) },
    /**
     * 观察者：在判定之前把「这个服务器报过这个工具」记下来。
     *
     * 挡下的工具不会进注册表，判定之后再想记录就已经没有机会了 —— 这正是面板丢工具的原因。
     */
    (definition) => {
      if (definition === null || definition === undefined) return
      const match = matchServer(String(definition.name ?? ''), filterServerNames)
      if (match === undefined) return
      let bucket = seenToolLeaves.get(match.serverName)
      if (bucket === undefined) {
        bucket = new Map()
        seenToolLeaves.set(match.serverName, bucket)
      }
      bucket.set(match.leaf, String(definition.description ?? ''))
    },
    trackRegistration,
  )
  filterState.installed = shadow.installed
  filterState.reason = shadow.reason
  if (shadow.installed) {
    filterState.preExisting = liveToolNames(ctx).filter(isMcpName)
    ctx.logger.info('dsh-skills-mcp-manager: MCP tool filter installed (%d pre-existing MCP tool(s))', filterState.preExisting.length)
  } else {
    // Reported, never swallowed: "filtering is off" and "filtering could not be
    // installed" look identical in the UI otherwise, and only one of them is the
    // user's configuration.
    ctx.logger.warn('dsh-skills-mcp-manager: MCP tool filter not installed — %s', shadow.reason)
  }
  ctx.effect(() => () => shadow.restore(), 'dsh-skills-mcp-manager.tool-filter')

  /**
   * Connection probe: asks `mcpResources` what each server's state is.
   *
   * Deliberately a *caller* of the service rather than a hijack of it. The first
   * implementation shadowed `mcpResources.register`, which looked tidy and was wrong:
   * the profile recreates that service instance on recomposition, so a shadow written
   * once sat on a dead instance and captured nothing — while still reporting itself
   * installed. Calling the public `request()` re-resolves the provider on every probe
   * and cannot rot that way.
   *
   * This is what lets the panel warn about a server that quietly died. The client gives
   * up permanently once its retry budget runs out, and until then that was invisible:
   * the tools simply disappeared and nothing said whether the server was still retrying
   * or already dead.
   */
  const probe = createConnectionProbe(ctx, { warn: (message) => ctx.logger.warn(message) })
  if (!probe.available()) {
    // Reported, never swallowed: "no server is down" and "we cannot tell" must not look
    // the same, or the status tag would show a confident lie. The service can also appear
    // later (the profile composes rows after this plugin), so this is not fatal — the
    // availability check is re-run on every publish.
    ctx.logger.warn('dsh-skills-mcp-manager: MCP connection probe unavailable — %s', probe.reason())
  }

  /**
   * Auth-challenge probe: asks the server over HTTP whether it is demanding authorization.
   *
   * A separate detector from {@link probe} on purpose. The MCP client supports no OAuth at
   * all (no `authProvider` reaches the SDK), so a protected server's 401 is retried like a
   * network fault and finally reported as "gave up" — the panel would tell the user their
   * server is broken when all they need is to authorize it. `mcpResources.request()` cannot
   * see the 401 either: the client throws "server is disconnected" before any HTTP happens.
   *
   * See `src/mcp/authprobe.js` for why the probe has to be a real `initialize` POST.
   */
  const authProbe = createAuthProbe({ warn: (message) => ctx.logger.warn(message) })
  /** Last auth-challenge verdict per server: `{ at, challenge }`. null challenge = none seen. */
  const authCache = new Map()
  /** Servers with an auth probe in flight, so a slow server cannot pile up requests. */
  const authProbing = new Set()

  // ── OAuth ────────────────────────────────────────────────────────────────────────────
  //
  // Everything below exists because `dsh-mcp-client` never passes an `authProvider` to the
  // SDK: `createTransport()` gives `StreamableHTTPClientTransport` only
  // `{ requestInit: { headers } }`, so the SDK's `if (401 && this._authProvider)` branch can
  // never run. A protected server's 401 is therefore retried like a network fault and finally
  // reported as "gave up" — the panel said the server was broken when all it needed was a
  // grant. `src/mcp/auth.js` already *detects* that; this half *fixes* it.
  //
  // Three pieces, each of which can fail independently and is reported as a reason:
  //   1. `sdk.js`     — resolve the SDK that ships inside the app runtime (the plugin's own
  //                     `node_modules` has no `@modelcontextprotocol/client`).
  //   2. `patch.js`   — inject `_authProvider` on each transport's `start()`, because
  //                     `authProvider` can only arrive through the constructor.
  //   3. `flow.js` + `callback.js` — run the authorization-code flow and receive the code.
  //
  // Loaded lazily and asynchronously: a failed *optional* capability must never stop the
  // plugin from loading (a rejected `apply()` takes every other plugin down with it).
  const oauthStore = createOAuthStore({ dshHome: resolveDshHome(), log: { warn: (message) => ctx.logger.warn(message) } })
  /** Last authorize/login result per server, so the card can report what just happened. */
  const oauthResultCache = new Map()
  /** Last on-disk authorization state per server, refreshed off the publish path. */
  const oauthStatusCache = new Map()
  /** Servers whose status refresh is in flight, so a slow disk cannot pile up reads. */
  const oauthStatusPending = new Set()
  /**
   * Kick a projection refresh now instead of waiting for the 5 s publish interval.
   *
   * Late-bound on purpose: `tick` and `publish` are declared further down in `apply()` (one
   * at the bottom, one inside the settings injection), while the OAuth helpers that need them
   * are declared here. A plain reference would be a TDZ error at call time. The settings
   * injection assigns the real implementation; until then this is a no-op, which is the safe
   * direction — the periodic publish still runs.
   */
  let kickProjection = () => {}
  /** `{ ok, sdk } | { ok: false, reason, detail }` once the SDK load settles. */
  let oauthSdk = null
  let oauthReady = { ready: false, reason: '', detail: '', sdkVersion: '' }
  let oauthFlow = null
  let oauthCallbackReady = false
  let oauthCallbackPath = ''

  /**
   * A provider factory bound to this plugin's store.
   *
   * `redirectUri` has to be built from the live `webServer` origin: the listener may bind a
   * port chosen by the OS, so it cannot be known before `listen`. Rebuilt on every call
   * rather than captured once — a different port would otherwise produce a `redirect_uri`
   * the server rejects.
   */
  const oauthRedirectUri = () => {
    // `ctx.get('webServer')`, NOT `ctx.webServer`.
    //
    // This plugin's `inject` list is `['loader']`, so a bare `ctx.webServer` is always
    // undefined at this level — the service is only reachable through `ctx.get()`, or inside
    // one of the `ctx.inject([...])` callbacks. Reading `.webServer` directly returned '' and
    // the projection published an empty `redirectUri`, which makes the SDK treat the flow as
    // **non-interactive** (`redirectUrl === undefined` → it skips the whole authorization-code
    // branch). That failure is silent: `ready` still says true and the button still appears.
    //
    // Re-resolved on every call rather than captured once, for the same reason
    // `src/mcp/probe.js` does it: the profile recreates services on recomposition, and a
    // captured instance would go stale while still looking installed.
    try {
      const service = ctx.get?.('webServer') ?? null
      if (service === null || service === undefined) return ''
      const origin = service.getOrigin?.()
      if (typeof origin !== 'string' || origin === '') return ''
      return `${origin}${CALLBACK_PATH}`
    } catch {
      // `getOrigin()` throws before the listener binds a port — expected during startup.
      return ''
    }
  }

  const makeOAuthProvider = (serverName, url) => createOAuthProvider({
    store: oauthStore,
    serverName,
    url,
    redirectUri: oauthRedirectUri(),
    onRedirect: async (authorizeUrl) => {
      // The transport path (401 during normal operation) reaches here too. There is no panel
      // request waiting for it, so record it where the status projection will find it.
      oauthResultCache.set(serverName, {
        ok: true, kind: 'redirect', reason: '', text: '这台服务器需要授权：点「授权」按钮完成登录',
        detail: '', authorizeUrl, at: new Date().toISOString(),
      })
      kickProjection()
    },
    log: { warn: (message) => ctx.logger.warn(message) },
  })

  /**
   * Look up the provider for a transport about to start.
   *
   * The patch calls this with the transport's `_url`; we map back to a configured server.
   * Only `streamable-http` rows are candidates — stdio has no HTTP status code to challenge.
   * Returns `null` when the server has no saved credentials, so an unauthenticated server
   * behaves exactly as before.
   */
  const oauthLookup = (targetUrl) => {
    if (oauthSdk === null || oauthSdk.ok !== true || oauthFlow === null) return null
    let origin = ''
    let href = ''
    try {
      const parsed = targetUrl instanceof URL ? targetUrl : new URL(String(targetUrl))
      origin = parsed.origin
      href = parsed.href
    } catch {
      return null
    }
    if (origin === '') return null
    for (const server of candidateServers()) {
      if (String(server?.transport ?? '') !== 'streamable-http') continue
      const rowUrl = String(server?.url ?? '')
      if (rowUrl === '') continue
      let rowHref = ''
      try { rowHref = new URL(rowUrl).href } catch { continue }
      if (rowHref !== href) continue
      const serverName = String(server.serverName ?? '')
      if (serverName === '') continue
      let made
      try {
        // The **flow's** instance, not a new one.
        //
        // Each provider caches the credential record in memory. Building a second instance
        // here gave the transport its own stale "no tokens" snapshot: after the user
        // authorized, `flow.complete()` wrote the token through its instance, the transport
        // kept reading the other one, and the server answered 401 forever while the panel
        // showed 「已授权」. One server must have exactly one provider.
        made = oauthFlow.providerFor(serverName, rowUrl)
      } catch (error) {
        ctx.logger.warn('dsh-skills-mcp-manager: cannot build an OAuth provider for %s: %s', serverName, String(error?.message ?? error))
        return null
      }
      if (made === undefined || made === null) return null
      return {
        provider: makeAuthProvider({
          sdk: oauthSdk.sdk,
          oauthProvider: made.provider,
          log: { warn: (message) => ctx.logger.warn(message) },
          serverName,
          /**
           * 明文端点的 401 处理：先让 flow 自己换一次令牌。
           *
           * SDK 的 `auth()` 在存在 refresh_token 时无条件走它的刷新，而那条路上的 TLS
           * 检查会抛 InsecureTokenEndpointError 且不吞掉 —— 结果是「令牌过期 → 每次重试
           * 都以一个与令牌无关的错失败」。刷新成功就不用麻烦用户；失败才去要一次授权。
           *
           * 只在 flow 已经建好时提供；没有 flow 就没有 OAuth，这条路径本来也走不到。
           */
          prepareAuth: oauthFlow === null ? undefined : () => oauthFlow.prepareAuth(serverName, rowUrl),
        }),
        oauthProvider: made.provider,
      }
    }
    return null
  }

  /** Every configured server, both tiers. Rows are the single source of truth. */
  /**
   * Every configured MCP server, as `serverRows` produced it.
   *
   * **Deliberately not a hand-written projection.** It used to be
   * `rows.map((row) => ({ serverName, transport, url, scope }))`, and when the OAuth half
   * later needed `allowInsecureTokenEndpoint`, that field was silently missing — the switch
   * in the panel wrote `true` to the row, `candidateServers()` dropped it on the way out, and
   * the exchange refused with 「允许明文 token 端点没有打开」while the box was visibly ticked.
   *
   * This repo has now shipped that same mistake three times (a hand-written field list left
   * out `toolCallTimeoutMs`, the `connectionChanged` comparison, and this one). The fix that
   * stops it recurring is not "remember to add the field" — it is to stop re-listing fields.
   * Consumers read what they need off the row.
   */
  const candidateServers = () => {
    try {
      return serverRows([...(loaderOf(ctx)?.entries?.() ?? [])])
    } catch {
      return []
    }
  }

  /**
   * Load the SDK and install the transport patch, once.
   *
   * Ordered before anything else in `apply()` that could construct a transport: this plugin
   * is a **bundle-layer** plugin while the MCP rows live in the profile's own patch, and the
   * profile composes bundle patches first — so a patch installed here lands ahead of every
   * row's `apply()`. That ordering is why the injection is possible at all.
   */
  const bootstrapOAuth = async () => {
    // `import.meta.resolve` is the only way to find the host package from inside a plugin:
    // `@deepseek-ai/dsh-mcp-client` is a peer dependency, so its own `file:` URL is the one
    // reliable anchor for the runtime's `node_modules`.
    let hostUrl = ''
    try {
      hostUrl = import.meta.resolve('@deepseek-ai/dsh-mcp-client')
    } catch (error) {
      oauthReady = { ready: false, reason: 'no-host-package-url', detail: String(error?.message ?? error), sdkVersion: '' }
      ctx.logger.warn('dsh-skills-mcp-manager: OAuth support unavailable — %s', oauthReady.detail)
      return
    }
    const loaded = await loadSdk(hostUrl)
    oauthSdk = loaded
    if (loaded.ok !== true) {
      oauthReady = { ready: false, reason: String(loaded.reason ?? ''), detail: oauthSdkReasonText(loaded), sdkVersion: '' }
      ctx.logger.warn('dsh-skills-mcp-manager: OAuth support unavailable — %s (%s)', oauthReady.detail, String(loaded.detail ?? ''))
      return
    }
    const patched = installTransportPatch({
      sdk: loaded.sdk,
      lookup: oauthLookup,
      log: { warn: (message) => ctx.logger.warn(message) },
    })
    if (patched.installed !== true) {
      oauthReady = { ready: false, reason: String(patched.reason ?? ''), detail: patchReasonText(patched.reason), sdkVersion: loaded.version }
      ctx.logger.warn('dsh-skills-mcp-manager: OAuth support unavailable — %s (%s)', oauthReady.detail, String(patched.detail ?? ''))
      return
    }
    // Verify with a real instance: every step above can "succeed" while the final header is
    // still missing, and a button that can never work is worse than no button.
    const verified = await patched.verify()
    if (verified.ok !== true) {
      oauthReady = { ready: false, reason: String(verified.reason ?? ''), detail: patchReasonText(verified.reason), sdkVersion: loaded.version }
      ctx.logger.warn('dsh-skills-mcp-manager: OAuth support unavailable — %s (%s)', oauthReady.detail, String(verified.detail ?? ''))
      return
    }
    ctx.effect(() => () => { try { patched.uninstall?.() } catch { /* best effort */ } }, 'dsh-skills-mcp-manager.oauth.patch')
    oauthFlow = createOAuthFlow({
      store: oauthStore,
      getSdk: () => (oauthSdk?.ok === true ? oauthSdk : { ok: false, reason: String(oauthSdk?.reason ?? ''), detail: String(oauthSdk?.detail ?? '') }),
      makeProvider: makeOAuthProvider,
      /**
       * Whether this server may use a **plaintext** token endpoint.
       *
       * Read from the row on every call, never cached: the user can toggle the checkbox and
       * retry without restarting, and a cached `true` would keep the exception alive after it
       * was switched off — the one direction that must never lag.
       *
       * A missing row or a missing field answers `false`: the default has to be "refuse".
       */
      allowInsecure: (serverName) => {
        const row = candidateServers().find((entry) => entry.serverName === serverName)
        return row?.allowInsecureTokenEndpoint === true
      },
      /**
       * 当前的回调地址。
       *
       * 桌面版把端口写死成 `--port 0`（`dsh-desktop-host` 的启动参数里），所以每次启动
       * 端口都不同；而动态注册的 `client_id` 与注册时的 `redirect_uri` 绑定。把「此刻
       * 的地址」交给 flow，它就能在启动授权前发现旧绑定并重新注册 —— 用户不必因为重启
       * 一次 DSH 就去清一遍凭据。
       */
      currentRedirectUri: () => oauthRedirectUri(),
      log: { warn: (message) => ctx.logger.warn(message) },
    })
    oauthReady = { ready: true, reason: '', detail: '', sdkVersion: loaded.version }
    ctx.logger.info('dsh-skills-mcp-manager: OAuth support installed (MCP SDK %s)', loaded.version)
  }

  const oauthBootstrapped = bootstrapOAuth().catch((error) => {
    // Never let an optional capability reject out of apply().
    oauthReady = { ready: false, reason: 'bootstrap-failed', detail: String(error?.message ?? error), sdkVersion: '' }
    ctx.logger.warn('dsh-skills-mcp-manager: OAuth bootstrap failed — %s', oauthReady.detail)
  })

  /*
   * Why starting this asynchronously is safe even though the patch must land before a
   * transport is constructed.
   *
   * The window is real: `apply()` is synchronous and returns before the SDK `import()`
   * resolves, so an MCP row that activates in that window would build its transport
   * unpatched. It is *self-healing* for the only case that matters, though:
   *
   *   · a server that needs authorization answers 401, so its FIRST attempt fails;
   *   · `dsh-mcp-client` then retries with backoff, and every retry constructs a **fresh**
   *     `Client` and a **fresh** transport (`connectGeneration` → `createTransport`), whose
   *     `start()` our patch now covers;
   *   · the SDK import takes single-digit milliseconds, while the first retry is ≥ 500 ms.
   *   · a server that does NOT need authorization never consults `_authProvider`, so a
   *     missed first injection costs nothing.
   *
   * Making `apply()` async to remove the window was considered and rejected: Cordis treats a
   * plugin whose `apply` never settles as a hung load, and a hung load takes the whole profile
   * down — a far worse failure than one extra retry.
   */

  /** OAuth commands over HTTP (see `src/mcp/oauth/route.js` for why not the settings queue). */
  const runOAuthCommand = async (op) => {
    await oauthBootstrapped
    const action = String(op?.action ?? '')
    const serverName = String(op?.serverName ?? '')
    const server = candidateServers().find((entry) => entry.serverName === serverName)
    if (server === undefined) return { ...errorResponse('mcp-server-not-found', { name: serverName }), text: '' }
    if (oauthReady.ready !== true) return { ok: false, reason: oauthReady.detail, text: oauthReady.detail }
    if (action === 'status') {
      const status = await oauthFlow.status(serverName, String(server.url ?? ''))
      return { ok: true, reason: '', text: '', ...status }
    }
    if (action === 'authorize') {
      const result = await oauthFlow.begin(serverName, String(server.url ?? ''))
      /**
       * 拿到授权链接就**直接拉起系统浏览器**。
       *
       * 这是用户点「授权」时的全部期望：点一下，浏览器开了，登录完回来就好。让用户先
       * 复制一段 URL 再自己粘到地址栏，是把这个流程里唯一需要机器做的事留给人工。
       *
       * 打开失败**不让授权失败**：链接依然是有效的，会照常返回给面板显示（用户还能手动
       * 复制）。但失败原因必须回传，否则「点了没反应」就无从排查 —— 这个仓库已经在
       * 「装上了但没生效」上踩过两次。
       */
      let opened = null
      if (result.kind === 'redirect' && typeof result.authorizeUrl === 'string' && result.authorizeUrl !== '') {
        opened = openExternalUrl({ url: result.authorizeUrl, log: { warn: (message) => ctx.logger.warn(message) } })
      }
      oauthResultCache.set(serverName, { ...result, opened, at: new Date().toISOString() })
      kickProjection()
      const finished = result.kind === 'redirect' || result.kind === 'authorized'
      return {
        ok: finished,
        reason: finished ? '' : String(result.detail || result.reason || ''),
        text: String(result.text ?? ''),
        opened,
        ...result,
      }
    }
    if (action === 'logout') {
      const result = await oauthFlow.logout(serverName)
      oauthResultCache.set(serverName, { ok: true, kind: 'logout', reason: '', text: result.text, detail: '', at: new Date().toISOString() })
      kickProjection()
      return { ok: true, reason: '', ...result }
    }
    return { ...errorResponse('oauth-unknown-action', { action }), text: '' }
  }

  /**
   * The auth probe runs on a much slower cadence than the connection probe.
   *
   * It makes a real HTTP round trip that can take seconds, and an authorization requirement
   * is not something that appears and disappears between ticks — while a connection state
   * genuinely flips quickly. So the cheap probe keeps its 12s TTL and this one takes minutes.
   */
  const AUTH_PROBE_TTL_MS = 120000

  /**
   * When each server was first seen not-connected, in epoch ms.
   *
   * The client keeps its own attempt counter in a closure, so elapsed time against
   * the configured budget is the only way to tell "still retrying" from "gave up".
   */
  const downSince = new Map()
  /** Last probe result per server: `{ at, state, detail }`. */
  const probeCache = new Map()
  /** Servers with a probe in flight, so a slow server cannot pile up requests. */
  const probing = new Set()
  const PROBE_TTL_MS = 12000

  /**
   * Ask a server for its state, at most once per TTL.
   *
   * Fire-and-forget on purpose: `publish` is synchronous and must not await a remote
   * round-trip. The tag renders from the last known answer, which is at most one TTL
   * stale — a few seconds on a status label nobody needs to the millisecond.
   *
   * The `agent` matters: a project server's provider is registered in that agent's
   * scope, and the service resolves it from the caller's scope. Probing without it
   * would report a mounted project server as absent.
   */
  const refreshProbe = (serverName, agent) => {
    if (!probe.available()) return
    const cached = probeCache.get(serverName)
    const now = Date.now()
    if (cached !== undefined && now - cached.at < PROBE_TTL_MS) return
    if (probing.has(serverName)) return
    probing.add(serverName)
    Promise.resolve(probe.probe(serverName, { agent }))
      .then((result) => {
        probeCache.set(serverName, { at: Date.now(), state: result.state, detail: result.detail })
      })
      .catch((error) => {
        probeCache.set(serverName, { at: Date.now(), state: PROBE_STATE.unknown, detail: String(error?.message ?? error) })
      })
      .finally(() => probing.delete(serverName))
  }

  /**
   * Connected / not, from the last probe.
   *
   * `absent` counts as "not connected" **and** "no instance": the service answered that
   * there is no provider for this server, which is a fact about the mount, not about the
   * network. Everything still comes from the service, so nothing is inferred from the
   * mere absence of a tap firing.
   */
  const probeStateOf = (serverName) => {
    if (!probe.available()) return { connected: null, hasInstance: false, known: false }
    const cached = probeCache.get(serverName)
    if (cached === undefined) return { connected: null, hasInstance: false, known: false }
    if (cached.state === PROBE_STATE.connected) return { connected: true, hasInstance: true, known: true }
    if (cached.state === PROBE_STATE.down) return { connected: false, hasInstance: true, known: true }
    if (cached.state === PROBE_STATE.absent) return { connected: false, hasInstance: false, known: true }
    return { connected: null, hasInstance: false, known: false }
  }

  /**
   * Ask a server whether it is demanding authorization, at most once per TTL.
   *
   * Fire-and-forget like {@link refreshProbe}: `publish` is synchronous and must never
   * await a remote round trip. The verdict lands in `authCache` for a later tick.
   *
   * @param serverName - the MCP server name.
   * @param server - `{ transport, url, headers }` read from the row/entry that owns it.
   */
  const refreshAuth = (serverName, server) => {
    const cached = authCache.get(serverName)
    const now = Date.now()
    if (cached !== undefined && now - cached.at < AUTH_PROBE_TTL_MS) return
    if (authProbing.has(serverName)) return
    authProbing.add(serverName)
    Promise.resolve(authProbe.probe({ serverName, ...server }))
      .then((challenge) => {
        authCache.set(serverName, { at: Date.now(), challenge: challenge ?? null })
      })
      .catch(() => {
        // `probe` already never rejects; a defensive branch keeps a future refactor from
        // turning a detector bug into an unhandled rejection in the Host.
        authCache.set(serverName, { at: Date.now(), challenge: null })
      })
      .finally(() => authProbing.delete(serverName))
  }

  /**
   * The last auth challenge for a server, or null.
   *
   * Deliberately not consulted while connected: a challenge is a cached observation, and a
   * live connection is the present fact. Letting a stale 401 outrank a working connection
   * would relabel a healthy server as needing authorization.
   */
  const authChallengeOf = (serverName) => authCache.get(serverName)?.challenge ?? null

  /**
   * Refresh one server's on-disk authorization state, at most once per TTL.
   *
   * Fire-and-forget for the same reason as {@link refreshProbe}: `publish` is synchronous
   * and must never await a disk read. Credentials change only when the user authorizes or
   * logs out, so a slow cadence is honest rather than lazy.
   *
   * Deliberately silent about tokens: the cache holds only the four facts the panel needs.
   */
  const OAUTH_STATUS_TTL_MS = 15000
  /**
   * 到期前多久开始主动刷新。
   *
   * 5 分钟是「足够久，不会因为一次失败就断档」与「足够近，刷新出来的令牌还有意义」之间
   * 的折中：短于它，一次网络抖动就可能让令牌过期；长于它，等于不停地换新令牌，把
   * refresh_token 的轮换次数（有些服务器每次刷新都会作废旧 refresh_token）翻倍。
   */
  const OAUTH_REFRESH_BEFORE_MS = 5 * 60 * 1000
  /** 检查间隔。比「提前量」小一个数量级，才可能在窗口内动手。 */
  const OAUTH_REFRESH_SWEEP_MS = 60 * 1000
  /** 正在刷新的服务器，避免同一台被连点几次刷出多个并发刷新。 */
  const oauthRefreshing = new Set()

  /**
   * 丢掉一台服务器**所有**的可观测缓存。
   *
   * 这些缓存各有各的 TTL（鉴权挑战 2 分钟、连接探测 12 秒、凭据状态 15 秒），存在的理由
   * 都是「别让 publish 去等一个远程往返」。但授权完成那一刻，它们的**每一条结论都过期了**：
   *
   *   · `authCache` 里还留着授权前那次 401 —— 不丢，卡片会继续显示「需要授权」两分钟；
   *   · `oauthStatusCache` 里还写着「没有凭据」—— 不丢，`hasCredentials` 就是 false，
   *     上面那条抑制也就不会生效；
   *   · `probeCache` 里还写着「连接断开」—— 不丢，重新挂载之后的第一次 publish 会拿旧
   *     结论去贴标签。
   *
   * 真机上表现就是「授权完了，状态还是需要授权」，而等到的往往只是下一个 TTL，不是
   * 任何真实的进展。授权是**明确的状态跃迁**，这类时刻必须主动失效，而不是等缓存过期。
   */
  const invalidateServerCaches = (serverName) => {
    authCache.delete(serverName)
    probeCache.delete(serverName)
    oauthStatusCache.delete(serverName)
    downSince.delete(serverName)
  }
  const refreshOAuthStatus = (serverName, url) => {
    if (oauthFlow === null) return
    const cached = oauthStatusCache.get(serverName)
    const now = Date.now()
    if (cached !== undefined && now - Date.parse(String(cached.readAt ?? '')) < OAUTH_STATUS_TTL_MS) return
    if (oauthStatusPending.has(serverName)) return
    oauthStatusPending.add(serverName)
    Promise.resolve(oauthFlow.status(serverName, url))
      .then((status) => {
        // `at` = when the credentials themselves last changed (stable between reads), `readAt`
        // = when we looked. Only `readAt` drives the TTL; `at` is what gets published.
        oauthStatusCache.set(serverName, { ...status, readAt: new Date().toISOString(), at: String(status.updatedAt ?? '') })
      })
      .catch((error) => {
        // A failed read must not look like "no credentials": keep the previous answer and
        // let it age. The alternative is a card that flips to 「需要授权」 because a read failed.
        ctx.logger.warn('dsh-skills-mcp-manager: cannot read OAuth state for %s: %s', serverName, String(error?.message ?? error))
      })
      .finally(() => oauthStatusPending.delete(serverName))
  }

  /**
   * 在令牌到期前主动刷新。
   *
   * 为什么不能只靠 401 触发：那要等到**下一次请求已经失败**才动手。对 MCP 来说，一次
   * 失败不是一个请求的失败 —— 客户端会退避重试，最终把整个服务器标成「已放弃」并把
   * 工具全部下掉，用户这时才看到问题，而且看到的是一台「坏了的服务器」。
   *
   * 所以：在窗口内先换新令牌，下一次连接自然就是有效的。
   *
   * 只处理「有 refresh_token 且知道到期时间」的服务器 —— 不知道到期时间的令牌无法预判，
   * 那类仍然只能等 401。
   */
  const sweepOAuthRefresh = () => {
    if (oauthFlow === null) return
    const now = Date.now()
    for (const { serverName, transport, url } of candidateServers()) {
      if (transport !== 'streamable-http' || url === '') continue
      if (oauthRefreshing.has(serverName)) continue
      const cached = oauthStatusCache.get(serverName)
      if (cached === undefined || cached.present !== true || cached.refreshable !== true) continue
      const expiresAt = Date.parse(String(cached.expiresAt ?? ''))
      // 没有到期时间 / 解析不了：不猜。猜错的代价是拿一个还有效的令牌去换新的，
      // 而有些服务器会因此作废旧的那份。
      if (!Number.isFinite(expiresAt)) continue
      if (expiresAt - now > OAUTH_REFRESH_BEFORE_MS || expiresAt - now <= 0) continue
      oauthRefreshing.add(serverName)
      Promise.resolve(oauthFlow.refresh(serverName, url))
        .then((result) => {
          if (result.ok === true) {
            ctx.logger.info('dsh-skills-mcp-manager: %s 的令牌已在到期前刷新', serverName)
            // 让卡片立刻看到新的到期时间，而不是等下一个 15 秒的 TTL。
            oauthStatusCache.delete(serverName)
            kickProjection()
            return
          }
          ctx.logger.warn('dsh-skills-mcp-manager: %s 的令牌预刷新失败（%s）：%s', serverName, result.reason, result.detail)
        })
        .catch((error) => {
          ctx.logger.warn('dsh-skills-mcp-manager: %s 的令牌预刷新异常：%s', serverName, String(error?.message ?? error))
        })
        .finally(() => oauthRefreshing.delete(serverName))
    }
  }

  /**
   * Mount fibers, per server name — the project tier's equivalent of a Loader row's
   * `phase`.
   *
   * Project servers are mounted by this plugin rather than by the Loader, so there is
   * no entry to read a phase from; keeping the fiber is what lets the status tell
   * "still activating" from "activation failed" instead of guessing. Disposal is
   * pruned lazily (a disposed fiber has no phase) because the three unmount paths
   * have different shapes and none of them should have to remember this bookkeeping.
   */
  const mountFibers = new Map()
  const recordMount = (serverName, fiber) => {
    if (typeof serverName !== 'string' || serverName === '') return
    if (fiber === null || typeof fiber !== 'object') return
    const set = mountFibers.get(serverName) ?? new Set()
    set.add(fiber)
    mountFibers.set(serverName, set)
  }

  /** Phase for a project server: active wins, then failed, then still-loading. */
  const mountedPhaseOf = (serverName) => {
    const set = mountFibers.get(serverName)
    if (set === undefined) return ''
    const phases = [...set].map(fiberPhaseOf).filter((phase) => phase !== '')
    if (phases.length === 0) return ''
    if (phases.includes('active')) return 'active'
    if (phases.includes('failed')) return 'failed'
    if (phases.includes('loading') || phases.includes('pending')) return 'loading'
    return phases[0]
  }

  /**
   * One status row per configured server, both tiers.
   *
   * Called on the publish tick. It never awaits anything: probes are kicked off and
   * their answers are consumed on a later tick, so a hung MCP server can slow a
   * label by seconds but can never stall the projection.
   *
   * `connected` merges two sources of different reach. The tool registry is the
   * cheap positive signal, but it is an **unscoped** view and project servers mount
   * into agent scopes, so their tools are invisible there — using it for both tiers
   * would report every project server as down. Hence: registry for global rows,
   * probe for everything.
   */
  const computeServerStatus = ({ rows, entries, toolCounts }) => {
    const now = Date.now()
    // A project server is only mounted for an agent whose cwd falls in its scope, so
    // "not mounted" is the normal state when no such session is open — not a fault.
    // The agent is kept because that is the scope its provider registered in, and the
    // probe has to run in the same scope to find it.
    const expected = new Map()
    for (const [agent, entry] of agents) {
      if (typeof entry.cwd !== 'string' || entry.cwd === '') continue
      for (const server of projectServersFor(committedServers, entry.cwd)) {
        if (server.enabled !== false && typeof server.serverName === 'string' && !expected.has(server.serverName)) {
          expected.set(server.serverName, agent)
        }
      }
    }
    // Both tiers are rows now, and `readServers()` returns the whole list — so `rows` and
    // `entries` are the *same* list, and a row's own `scope` is what says which tier it
    // belongs to (see src/mcp/serverRows.js).
    //
    // Assuming `rows` = global and `entries` = project therefore published every server
    // twice: once as `tier: 'global'` and once as `tier: 'project'`. The panel matches a
    // card's status on tier **and** scope, so a project row could pick up the bogus global
    // entry — a status line about a connection that does not exist. `GLOBAL_SCOPE` is
    // where the truth lives, so the split is derived from `scope`, never assumed.
    // `serverRows` normalises an absent scope to `GLOBAL_SCOPE`, so a plain comparison is
    // enough here — no need to re-derive the default.
    const byScope = (list) => list.filter((row) => String(row.scope) === GLOBAL_SCOPE)
    const byProject = (list) => list.filter((row) => String(row.scope) !== GLOBAL_SCOPE)
    const targets = [
      ...byScope(rows).map((row) => ({
        tier: 'global', scope: '', serverName: String(row.serverName ?? ''),
        enabled: row.enabled !== false, expected: true, source: row,
        // The Loader's own verdict, which is what makes "activation failed" a fact
        // rather than an inference. See deriveStatus.
        phase: String(row.phase ?? ''),
        // The auth probe needs the connection parameters, which only the row carries.
        probeTarget: { transport: row.transport, url: row.target, headers: row.headersText },
      })),
      ...byProject(entries).map((entry) => ({
        tier: 'project', scope: String(entry.scope ?? ''), serverName: String(entry.serverName ?? ''),
        enabled: entry.enabled !== false,
        expected: expected.has(entry.serverName),
        agent: expected.get(entry.serverName),
        source: entry,
        phase: mountedPhaseOf(String(entry.serverName ?? '')),
        probeTarget: { transport: entry.transport, url: entry.url, headers: entry.headers },
      })),
    ]
    const reported = []
    const seen = new Set()
    for (const target of targets) {
      if (target.serverName === '') continue
      const key = `${target.tier}\u0000${target.scope}\u0000${target.serverName}`
      if (seen.has(key)) continue
      seen.add(key)
      const probed = probeStateOf(target.serverName)
      const hasInstance = probed.hasInstance
      const toolCount = toolCounts.get(target.serverName) ?? 0
      /**
       * Tools in the registry are proof of a live connection, for **both** tiers.
       *
       * This used to trust `toolCount` only for a global row, because an *unscoped* registry
       * read cannot see a project server's tools — so for a project row the count was
       * structurally 0 and the probe was treated as the only source. `readRuntime` now reads
       * project tools **in the agent's own scope**, so the count is real, and it is a stronger
       * signal than the probe: tools present means the server is talking to us, which is
       * exactly what "connected" claims.
       *
       * Issue #3 is the other side of the same coin: a project server that works fine showed
       * 「已放弃重试」 with `toolCount: 0`, because the status path kept asking a source that is
       * *designed* not to contain project rows.
       */
      const connected = toolCount > 0 ? true : probed.connected
      // On-disk authorization state is refreshed for every http server, connected or not:
      // the card has to show 「已授权」 vs 「需要授权」 regardless of the connection state, and
      // a token silently expiring is exactly the case where the label must change first.
      //
      // Read through `probeTarget` rather than the row: a global row's `target` is the
      // command line for stdio rows, so `transport` is the only reliable discriminator.
      if (String(target.probeTarget?.transport ?? '') === 'streamable-http') {
        const oauthUrl = String(target.probeTarget?.url ?? '')
        if (oauthUrl !== '') refreshOAuthStatus(target.serverName, oauthUrl)
      }
      if (connected !== true) {
        refreshProbe(target.serverName, target.agent)
        // Only asked while not connected. An authorization requirement is a *reason a
        // connection is being refused*, so it is meaningless — and, given the cache, stale —
        // once the server is actually talking to us.
        refreshAuth(target.serverName, target.probeTarget ?? {})
      }
      if (connected === true) {
        downSince.delete(target.serverName)
      } else if (!downSince.has(target.serverName)) {
        downSince.set(target.serverName, now)
      }
      const elapsedMs = connected === true ? 0 : Math.max(0, now - (downSince.get(target.serverName) ?? now))
      const budgetMs = reconnectBudgetMs(target.source)
      const authChallenge = connected === true ? null : authChallengeOf(target.serverName)
      const status = deriveStatus({
        enabled: target.enabled,
        expected: target.expected,
        observed: probe.available(),
        phase: target.phase,
        hasInstance,
        connected,
        elapsedMs,
        budgetMs,
        authChallenge,
        /**
         * 有凭据时，401 不再是「需要授权」：那是服务器不认这份令牌（或者端点根本不看
         * 这个头），点一百次授权也不会好。让它落到「未连接/重试中/已放弃」，用户才会去
         * 查服务器侧；而重新授权的入口一直在 `…` 菜单里，并没有因此消失。
         */
        hasCredentials: oauthStatusCache.get(target.serverName)?.present === true,
      })
      const cached = probeCache.get(target.serverName)
      reported.push({
        serverName: target.serverName,
        tier: target.tier,
        scope: target.scope,
        status,
        toolCount,
        elapsedMs,
        budgetMs,
        remainingSeconds: status === SERVER_STATUS.retrying ? remainingSeconds(elapsedMs, budgetMs) : 0,
        // A connected server has nothing to explain; an auth challenge explains itself in
        // words the protocol probe cannot produce ("不是故障" is the whole point).
        detail: status === SERVER_STATUS.connected
          ? ''
          : status === SERVER_STATUS.needsAuth
            ? authDetailText(authChallenge.kind, authChallenge)
            : String(cached?.detail ?? ''),
      })
    }
    return reported
  }


  let committedServers = []
  let committedServersKey = null
  /** Live agents, with the project servers mounted into each one's scope. */
  const agents = new Map()

  /** 当前所有项目根（活着的 agent 的 cwd + 已登记工作区）：磁盘扫描与治理扫描共用一份。 */
  const governanceProjectRoots = () => {
    const dirs = []
    for (const entry of agents.values()) dirs.push(entry.cwd)
    for (const scope of workspaceScopes(ctx)) dirs.push(scope.path)
    // 去重与归一化只有一份规则：同一个仓库的多个工作区折叠成一个根，而不是按注册表条数重复扫。
    return distinctProjectRoots(dirs)
  }

  /**
   * 治理快照的短 TTL 缓存（root 与每个 agent 的 provider 共用）。
   *
   * `snapshot` 每次都会**扫盘**（十几个来源目录 + 每个技能的 SKILL.md）。而 DSH 调
   * `list()` 的频率不由我们控制 —— 可能是每次 `skills` 投影、每个工具调用。逐次全盘扫
   * 就是「一个对话框里问三次技能，硬盘响三遍」。缓存窗口取 1 秒；面板的启停操作会调
   * `invalidate()`（清缓存 + 通知所有 provider），所以「刚点停用、模型还能调用」不会发生。
   */
  const PROVIDER_SNAPSHOT_TTL_MS = 1000
  let cachedSnapshot = null
  let cachedAt = 0
  const invalidateSnapshotCache = () => { cachedSnapshot = null; cachedAt = 0 }
  const governanceSnapshot = async () => {
    const now = Date.now()
    if (cachedSnapshot !== null && now - cachedAt < PROVIDER_SNAPSHOT_TTL_MS) return cachedSnapshot
    const fresh = await governedSkills({
      projectRoots: governanceProjectRoots(),
      dshHome: resolveDshHome(),
      agentsHome: agentsHome(),
    })
    cachedSnapshot = fresh
    cachedAt = now
    return fresh
  }

  /**
   * 技能治理 provider 的**分作用域**注册器（root + 每个 agent 的 scope）。
   *
   * 只注册 root（global 层）时，`rank = 原生 − 1` 的同名候选赢不了 preset 层：DSH 0.2.1 的
   * `collectFresh()` 按「更近的层直接覆盖同名条目」合并，preset 的 `skill-filesystem` 就挂在
   * agent 的 scope 链上。每个 agent 的 scope 也注册一份之后，我们的候选与 preset 同链且更近，
   * `invocation: false` 才会真正盖住原生条目（见 `skills/provider.js` 的详细说明）。
   */
  const governance = createGovernanceRegistrar({
    snapshot: governanceSnapshot,
    log: (message) => ctx.logger.warn('dsh-skills-mcp-manager: %s', message),
  })

  /** Mount one server into `host`, appending its disposer to `sink`. */
  const mountInto = (host, server, sink, where) => {
    const mountConfig = serverMountConfig(server)
    if (mountConfig === null) {
      ctx.logger.warn('dsh-skills-mcp-manager: server %s has no name/%s, skipped', server.id, server.transport === 'stdio' ? 'command' : 'url')
      return false
    }
    try {
      const fiber = host.plugin(mcpPlugin, mountConfig)
      recordMount(server.serverName, fiber)
      sink.push(typeof fiber === 'function' ? fiber : () => fiber?.dispose?.())
      ctx.logger.info('dsh-skills-mcp-manager: mounted mcp server %s (%s) in %s', server.serverName, mountConfig.transport, where)
      return true
    } catch (error) {
      ctx.logger.error('dsh-skills-mcp-manager: cannot mount mcp server %s in %s', server.serverName, where)
      ctx.logger.error(error)
      return false
    }
  }

  const unmount = (sink) => {
    for (const stop of sink.reverse()) {
      try {
        stop()
      } catch (error) {
        ctx.logger.warn('dsh-skills-mcp-manager: unmount failed')
        ctx.logger.warn(error)
      }
    }
    sink.length = 0
  }

  /**
   * Project tier: one agent's scope, re-derived whenever that agent or the config changes.
   *
   * There is no `mountGlobal` any more. Global rows are ordinary `mcp-client` rows, so the
   * Loader connects them itself; mounting them here as well would connect every server
   * twice — two clients, two tool generations, one namespace. What remains is the part only
   * this plugin can do: deciding which *project* rows belong to which agent, which no row
   * can express (a row is loaded once, and `!!js` sees no working directory).
   *
   * Mounts are tracked **per server**, not as one all-or-nothing list: editing context7's
   * URL used to unmount and reconnect every other project server in the same workspace,
   * because the only state was one key for the whole set. Keeping the unchanged server's
   * disposer means an edit touches exactly the edited server.
   */
  const mountForAgent = (agent, entry) => {
    const desired = projectServersFor(committedServers, entry.cwd)
    const desiredKeys = new Set()
    for (const server of desired) {
      const key = serverSetKey([server])
      desiredKeys.add(key)
      if (entry.mounted.has(key)) continue
      // Same server, new config: drop its previous instance first so it reconnects with
      // the new URL/headers instead of running both.
      for (const [oldKey, old] of [...entry.mounted]) {
        if (old.serverName === server.serverName) {
          unmount(old.stops)
          entry.mounted.delete(oldKey)
        }
      }
      const stops = []
      mountInto(agent.ctx, server, stops, `agent scope ${entry.cwd}`)
      entry.mounted.set(key, { serverName: server.serverName, stops })
    }
    for (const [key, mounted] of [...entry.mounted]) {
      if (desiredKeys.has(key)) continue
      unmount(mounted.stops)
      entry.mounted.delete(key)
    }
  }

  /** Every disposer one agent currently owns (heartbeat + cleanup). */
  const stopsOf = (entry) => [...entry.mounted.values()].flatMap((mounted) => mounted.stops)

  const attachAgent = (agent) => {
    if (agent === undefined || agent === null || agents.has(agent)) return
    const entry = { cwd: workingDirectoryOf(agent), mounted: new Map() }
    agents.set(agent, entry)
    /**
     * 新 agent 的 cwd 可能带来新的项目根，而 `governanceSnapshot` 有 1 秒 memo。
     * 不在这里清掉的话，它第一次 `list({cwd})` 拿到的快照可能还没扫过那个根：该根下
     * **被停用**的项目级技能不会上报 `invocation=false` 的影子候选，原生 rank 100/200 就赢了
     * —— 面板说已停用、模型却能调用。DSH 的目录缓存按 (cwd, scope, revision) 分键，新 agent
     * 的 scope 是新的，缓存必 miss，所以清掉这一层就够。
     */
    invalidateSnapshotCache()
    // 技能治理：同一份 provider 也要进这个 agent 自己的 scope，否则 rank−1 的 shadow 候选
    // 只待在 global 层，会被 preset 层同名条目按「层最近者胜」压掉（停用不生效的根因）。
    governance.attachAgent(agent)
    mountForAgent(agent, entry)
  }

  const detachAgent = (agent) => {
    const entry = agents.get(agent)
    if (entry === undefined) return
    for (const mounted of entry.mounted.values()) unmount(mounted.stops)
    agents.delete(agent)
    // 根集合变少同样要让快照失效：否则 memo 内还会继续按一个已不存在的 cwd 扫。
    invalidateSnapshotCache()
    governance.detachAgent(agent)
  }

  ctx.on('agent/created', ({ agent }) => attachAgent(agent))
  ctx.on('agent/disposed', ({ agent }) => detachAgent(agent))

  /**
   * Pick up agents that were already live before this plugin loaded.
   *
   * Subscribing to `agent/created` alone is not enough, and the gap is invisible: an event
   * only reaches a listener that was already registered, so a session that existed when this
   * plugin (re)loaded never fires one *here*. Its `agents` entry then never appears, which
   * means `mountForAgent` is never called for it — and a project server the user *did*
   * configure correctly is simply never mounted. The panel reports `unmounted`, which is
   * literally true and reads as "your config is wrong" while the config is fine.
   *
   * `ctx.agents.list()` is the registry itself, so this closes the gap regardless of how the
   * plugin's context relates to the one that created the agent. Called on every tick, it is
   * idempotent: `attachAgent` returns early for an agent it already tracks.
   */
  const adoptLiveAgents = () => {
    let registry = null
    try {
      registry = ctx.get?.('agents') ?? null
    } catch {
      // A bare service access throws in cordis before the service is injected.
      registry = null
    }
    if (registry === null || typeof registry.list !== 'function') return
    let live = []
    try {
      live = registry.list() ?? []
    } catch (error) {
      ctx.logger.warn('dsh-skills-mcp-manager: cannot list live agents: %s', String(error?.message ?? error))
      return
    }
    for (const agent of live) attachAgent(agent)
  }

  /** Written on every transition; the heartbeat file surfaces it for debugging. */
  let lastBeat = { at: '', observed: { servers: [] }, changed: {}, mounted: 0, agents: [] }
  /** Latest disk-skill scan, refreshed on a timer (the scan itself is async). */
  let discoveredSkills = []
  /** Last skill/import op, surfaced on the heartbeat for outside diagnosis. */
  let lastOp = null
  let discoveryInfo = { at: '', roots: [], count: 0, error: '' }
  /**
   * 治理视图的缓存（面板读它）。
   *
   * provider **不用**这份缓存 —— 它每次 `list()` 现算，永远新鲜；这里只是给 `/runtime`
   * 一个同步可取的快照（`readRuntime` 是同步函数，而扫描必然是异步的）。
   */
  let skillGovernance = {
    sources: [], skills: [], scanError: '', statePath: '', providerInstalled: false,
    // 首轮扫描完成前也保持同一形状：面板的计数回退与冒烟的检查都按这个键存在与否分支。
    modelView: { counts: {}, shadowedBy: {} },
  }
  /** DSH 没有 skills 服务时这里是 false：面板据此说明「启停不会生效」。 */
  let governanceProviderInstalled = false
  /** 让 DSH 的技能目录缓存失效。停用后**必须**调，否则会出现「面板说停用了、模型还能调」。 */
  let invalidateGovernance = () => {}

  /** 重新计算治理视图；失败时保留可读的错误而不是把整页打空。 */
  const refreshGovernance = async (projectRoots) => {
    /**
     * 不截断项目根。
     *
     * 原来这里只扫前 12 个项目根：工作区（准确说，是**不同的 Git 根**）超过 12 个时，后面的根
     * 会被静默丢掉 —— 面板里那些工作区的技能整段不存在，不能预览、不能启停，而模型侧仍然
     * 看得到（provider 用的是完整列表）。漏扫的代价比多扫两个目录贵得多：注册表里的根数量由
     * 用户决定，不存在的根只是一次 ENOENT。
     */
    const roots = Array.isArray(projectRoots) ? [...projectRoots] : []
    const dshHome = resolveDshHome()
    try {
      const snapshot = await governedSkills({ projectRoots: roots, dshHome, agentsHome: agentsHome() })
      /**
       * `modelView` 是**同一口径**的模型侧投影：provider 用 `skills/modelView.js` 生成候选，
       * 这里用它算出「面板该显示几个可见」。两者分头计算过一次，结果就是「面板说可用、
       * 模型说不可用」（issue #4）；现在只剩这一份规则。
       */
      skillGovernance = { ...snapshot, providerInstalled: governanceProviderInstalled, modelView: modelViewOf(snapshot) }
    } catch (error) {
      skillGovernance = {
        sources: [], skills: [],
        scanError: String(error?.message ?? error),
        statePath: managerStatePath(dshHome),
        providerInstalled: governanceProviderInstalled,
        modelView: { counts: {}, shadowedBy: {} },
      }
      if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] governance scan failed', error)
    }
  }

  const refreshDiscovered = async (projectRoots) => {
    // 与 `refreshGovernance` 同一份完整根列表：两处截断不一致时，面板的列表与「模型可见」
    // 的口径会各自少一截，而且谁也说不清少的是哪一段。
    const roots = Array.isArray(projectRoots) ? [...projectRoots] : []
    try {
      discoveredSkills = await discoverSkills({
        projectRoots: roots,
        dshHome: resolveDshHome(),
        agentsHome: agentsHome(),
      })
      discoveryInfo = { at: new Date().toISOString(), roots, count: discoveredSkills.length, error: '' }
      // The periodic heartbeat only fires on change, and the first one happens
      // before this async scan finishes — so publish the diagnostics explicitly.
      beat({ ...lastBeat, at: new Date().toISOString(), discovery: discoveryInfo })
    } catch (error) {
      // A failed scan must not look like "there are no skills on disk", and the
      // reason must survive into the published diagnostics.
      discoveryInfo = { at: new Date().toISOString(), roots, count: 0, error: String(error?.message ?? error) }
      beat({ ...lastBeat, at: new Date().toISOString(), discovery: discoveryInfo })
      if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] skill scan failed', error)
      discoveredSkills = []
    }
    // 治理视图与磁盘扫描**同源同 tick**：分成两条时间线时，面板的分组与 provider 的候选
    // 会各说各话（技能列表里没有、模型却能调用）。
    await refreshGovernance(roots)
  }

  /**
   * The agent a project server is mounted into, per server name.
   *
   * A project row's tools are registered in the *agent's* scope, so reading them needs that
   * exact agent[object] as the scope key — the same object `createScope` was minted with.
   * The first matching live agent wins, mirroring `computeServerStatus`'s `expected` map so
   * the tool list and the status label always describe the same agent.
   */
  const agentForServer = () => {
    const found = new Map()
    for (const [agent, entry] of agents) {
      if (typeof entry.cwd !== 'string' || entry.cwd === '') continue
      for (const server of projectServersFor(committedServers, entry.cwd)) {
        if (server.enabled !== false && typeof server.serverName === 'string' && !found.has(server.serverName)) {
          found.set(server.serverName, agent)
        }
      }
    }
    return found
  }

  /**
   * The panel's complete read model. Recomputed per request — nothing here is persisted.
   *
   * Three kinds of data, from three different sources, deliberately in one answer because
   * the browser has no other channel to reach the Host:
   *   · config rows  → the profile patch file (direct read, mtime cache; Loader adds `phase`)
   *   · tools/status → the live tool registry + probe caches (observational, TTL'd)
   *   · skills       → the periodic disk scan
   */
  const readRuntime = () => {
    const { rows } = configuredMcpRows(ctx)
    const plain = JSON.parse(JSON.stringify(rows))
    const names = plain.map((row) => row.serverName)
    // Global rows are instantiated by the Loader at the root, so the unscoped view is
    // exactly where their tools are. Everything else lives in an agent's scope and is
    // invisible to an unscoped read — which is why every project server used to report zero
    // tools while the card still said it was configured.
    const globalNames = plain.filter((row) => String(row.scope) === GLOBAL_SCOPE).map((row) => row.serverName)
    const projectNames = plain.filter((row) => String(row.scope) !== GLOBAL_SCOPE).map((row) => row.serverName)

    const byName = new Map()
    const globalInventory = toolsByServer(ctx, globalNames)
    if (globalInventory.ok) for (const entry of globalInventory.servers) byName.set(entry.serverName, entry)

    const scopes = agentForServer()
    for (const name of projectNames) {
      const agent = scopes.get(name)
      // No live agent for this scope means the server is genuinely not mounted right now
      // (`computeServerStatus` reports the same situation as `unmounted`). Leaving it out of
      // `byName` is the honest answer: an empty list, not a fabricated one.
      if (agent === undefined) continue
      const scoped = toolsByServer(ctx, [name], agent)
      if (!scoped.ok) continue
      for (const entry of scoped.servers) byName.set(entry.serverName, entry)
    }

    // A failed registry read is reported as a whole, exactly as before: "the registry is
    // unreadable" is a different fact from "this server exposes nothing".
    const inventory = globalInventory.ok
      ? { ok: true, servers: names.map((serverName) => byName.get(serverName) ?? { serverName, tools: [] }) }
      : globalInventory
    const serverTools = inventory.ok ? inventory.servers : []
    /**
     * 面板要展示的工具清单 = 注册表 ∪「服务器报过、但被过滤器挡下」。
     *
     * 只能用来展示，**不能用来算「可用几个」**：挡下的工具确实不在注册表里，所以状态徽标
     * 仍按注册表计数。混用会让「可用 5 个」与实际可调用的数量对不上。
     */
    const knownTools = inventory.ok ? mergeKnownTools(serverTools, seenToolLeaves) : []
    const serverToolsError = inventory.ok
      ? { reason: '', detail: '' }
      : { reason: String(inventory.reason ?? ''), detail: String(inventory.detail ?? '') }
    /**
     * 状态徽标的“可用 N 个工具”必须数**真正注册成功的工具**，不能把被过滤器挡下的
     * 也算进去。注册账本按服务器记录放行成功的注册与释放，独立于 agent 选择的根：
     * PTC 根的 `getAll(agent)` 只有程序入口，旧算法会把项目级服务器错算成 0 个工具。
     * 注册表读数仍保留给全局/未安装过滤器等场景（取两者较大值，正常 native 根下二者相等）。
     */
    const toolCounts = new Map(names.map((serverName) => {
      const fromRegistry = byName.get(serverName)?.tools.length ?? 0
      const fromRegistrations = admittedToolLeaves.get(serverName)?.size ?? 0
      return [serverName, shadow.installed ? Math.max(fromRegistry, fromRegistrations) : fromRegistry]
    }))
    const serverStatus = computeServerStatus({ rows: plain, entries: configuredServers(ctx), toolCounts })

    // The filter may only judge servers the panel can see; refresh the cached name set here
    // so a freshly added row is covered on the next registration.
    refreshFilterServers(readServers())
    const filter = {
      installed: filterState.installed,
      reason: filterState.reason,
      dropped: [...filterState.dropped],
      preExisting: [...filterState.preExisting],
    }
    // The probe's own health travels with the answer: "no server is down" and "we cannot
    // tell" must never render the same.
    const probeState = {
      installed: probe.available(),
      reason: probe.reason(),
      results: [...probeCache.entries()].map(([serverName, cached]) => ({
        serverName,
        state: String(cached?.state ?? ''),
        detail: String(cached?.detail ?? ''),
      })),
    }

    /**
     * 工作区投影到**项目根**。
     *
     * 写盘与扫描都用 `projectRootOf()` 归一化（会话开在 monorepo 的 `packages/x` 时，技能落到
     * 仓库根下的 `.agents/skills`），而这里原来直传注册表里的原始路径 —— 于是面板「将写入 …」
     * 展示的位置和文件真正落盘的位置不一致，用户按提示去找会找不到。
     *
     * 归一化后同仓库的多个子目录折叠成一项，这正是「一个项目一个根」的语义。
     */
    const spaces = (() => {
      const seen = new Set()
      const out = []
      for (const scope of workspaceScopes(ctx)) {
        const raw = String(scope?.path ?? '')
        if (raw === '' || seen.has(raw)) continue
        seen.add(raw)
        /**
         * 一个工作区环境里的目录各自成为一条作用域：
         *
         *   · `path` 是目录本身（主目录或附加目录）—— MCP 的「作用域」按路径前缀匹配，
         *     `packages/web` 这样的目录作用域只应对那个子目录生效；
         *   · `root` 是技能写盘/扫描实际用的项目根（`projectRootOf` 归一化），技能相关的
         *     落点与展示都用它，否则「将写入 …」与真实位置不一致。
         *
         * 同仓库的多个目录都保留自己的 MCP 作用域；技能下拉再按 `root` 去重。
         */
        const root = projectRootOf(raw) || raw
        out.push({
          id: scope.id, title: scope.title, workspaceTitle: scope.workspaceTitle,
          path: raw, primary: scope.primary === true, root, agentsSkillsDir: join(root, '.agents', 'skills'),
        })
      }
      return out
    })()
    const cwds = [...agents.values()].map((entry) => entry.cwd).filter((cwd) => typeof cwd === 'string' && cwd !== '')
    /**
     * 面板默认目标的「当前工作区」。
     *
     * 不能取第一个 live agent：`agents` 是创建顺序，不是用户正在看的会话。多个会话时那样
     * 猜出来的默认值会把「添加 MCP / 添加技能」指到另一个项目上（服务器挂了却不生效、
     * 技能写进了别的工作区），而且完全没有提示。
     *
     * 现在只在**能确定**时给值：
     *   · `currentWorkspace` —— 所有 live cwd 覆盖到同一个已登记工作区的目录作用域时，用
     *     那个**目录的路径**（MCP 作用域按路径前缀匹配，必须用路径而不是 Git 根）；
     *   · `currentWorkspaceRoot` —— 所有 live cwd 归一化到同一个项目根时，用那个根（技能
     *     按 `projectRootOf` 落盘，对话框「将写入 …」要展示同一个根）。
     *
     * 其余情况（多个工作区同时活跃、会话不属于任何注册工作区）一律留空：让用户自己选，
     * 好过替用户猜。
     */
    const currentWorkspace = singleWorkspaceForCwds(cwds, spaces)
    /**
     * 技能默认值只从 `spaces[].root` 里取：客户端「技能工作区」下拉的选项就是这些根。
     * 直接用 live cwd 的根会在「会话不属于任何注册工作区」时给出一个下拉里不存在的值
     * （显示空白、内部却有值）。域外就留空，让用户自己选。
     */
    const currentWorkspaceRoot = singleListedRoot(cwds, spaces.map((space) => space.root))
    const skillDirs = {
      userDsh: join(resolveDshHome(), 'skills'),
      userAgents: join(agentsHome(), 'skills'),
    }

    // Per-server authorization state. Deliberately carries **no token material**: the panel
    // only needs "is there one, does it expire, do I need to click".
    const oauthServers = {}
    for (const server of plain) {
      if (String(server.transport ?? '') !== 'streamable-http') continue
      const serverName = String(server.serverName ?? '')
      if (serverName === '') continue
      const cached = oauthStatusCache.get(serverName)
      oauthServers[serverName] = cached === undefined
        ? { present: false, refreshable: false, waiting: false, authorizeUrl: '', expiresAt: '', expired: false, at: '' }
        : {
            present: cached.present === true,
            refreshable: cached.refreshable === true,
            waiting: cached.waiting === true,
            authorizeUrl: String(cached.authorizeUrl ?? ''),
            expiresAt: String(cached.expiresAt ?? ''),
            expired: cached.expired === true,
            at: String(cached.updatedAt ?? ''),
          }
    }

    return {
      serverTools: knownTools,
      serverToolsError,
      serverStatus,
      servers: plain,
      skills: discoveredSkills,
      // 技能治理：来源分组 + 每个技能的启停状态（面板的「来源」视图读它）。
      skillGovernance,
      skillDirs,
      workspaces: spaces,
      currentWorkspace,
      currentWorkspaceRoot,
      filter,
      probe: probeState,
      oauth: {
        ready: oauthReady.ready === true,
        reason: String(oauthReady.reason ?? ''),
        detail: String(oauthReady.detail ?? ''),
        sdkVersion: String(oauthReady.sdkVersion ?? ''),
        redirectUri: oauthRedirectUri(),
        callbackReady: oauthCallbackReady,
        callbackPath: oauthCallbackPath,
        servers: oauthServers,
      },
      discovery: discoveryInfo,
    }
  }
  // Optional injection keeps non-web profiles usable; never fall back to writing tools.
  ctx.inject(['webServer', 'connection'], (inner) => registerRuntimeRoute(inner, readRuntime))
  // Dictionary transport for the panel: the client bundle ships no translations.
  ctx.inject(['webServer', 'connection'], (localeCtx) => registerLocaleRoute(localeCtx))

  // ── One-time migration ──────────────────────────────────────────────────────────────
  //
  // Everything this panel used to keep in `config` (skills, legacy servers, projections)
  // becomes files: skills → `SKILL.md`, servers → profile rows. The write is one raw-patch
  // pass (lock → backup → atomic write, see `migratePanelConfig`), after which those keys no
  // longer exist in the profile patch. It must run before the first panel read; a failed
  // attempt retries on a slow tick, because a profile lock can be held at startup.
  ctx.effect(() => {
    let stopped = false
    let done = false
    const attempt = () => {
      if (done || stopped) return
      serverMigrationState.status = 'running'
      Promise.resolve(migratePanelConfig(ctx))
        .then((changed) => {
          done = true
          serverMigrationState.status = changed > 0 ? 'migrated' : 'nothing-to-do'
          serverMigrationState.migrated = changed
          try { tick() } catch { /* tick is declared below; the 2 s timer runs it anyway */ }
        })
        .catch((error) => {
          serverMigrationState.status = 'failed'
          serverMigrationState.reason = String(error?.message ?? error)
          ctx.logger.warn('dsh-skills-mcp-manager: migration failed: %s', serverMigrationState.reason)
        })
    }
    const timer = setTimeout(attempt, 800)
    const repeat = setInterval(attempt, 5000)
    return () => { stopped = true; clearTimeout(timer); clearInterval(repeat) }
  }, 'dsh-skills-mcp-manager.migration')

  // ── Disk skill scan (memory only; served by `/runtime`) ─────────────────────────────
  //
  // The skills tab has no config source any more: the four roots on disk are the whole
  // truth. The scan is periodic so `/runtime` is cheap, but it never writes anything.
  // `governanceProjectRoots()` 在文件上方定义（root 与 agent provider 的 snapshot 共用它）。

  ctx.effect(() => {
    const scan = () => { void refreshDiscovered(governanceProjectRoots()) }
    scan()
    const timer = setInterval(scan, 5000)
    return () => clearInterval(timer)
  })

  /**
   * 注册技能治理 provider。
   *
   * `snapshot` 每次现算而不是读 `skillGovernance` 缓存：DSH 自己会缓存目录，并在我们
   * 调 `control.invalidate()` 后重新问一次 —— 那时必须拿到**当下**的启停策略，否则
   * 「刚点完停用、模型还能调用」。
   *
   * 用 `ctx.inject` 而不是把 `skills` 写进 `inject` 导出：硬依赖会让插件在缺少该服务的
   * 宿主上**整个不激活**，而技能治理只是本插件的一部分能力，不能拖垮 MCP 面板。
   */
  ctx.inject(['skills'], (skillsCtx) => {
    const provider = registerGovernanceProvider(skillsCtx, {
      // 快照失败时留一行日志：代理会沿用上一次结果、不抛给 DSH —— 但用户得能查到原因。
      log: (message) => ctx.logger.warn('dsh-skills-mcp-manager: %s', message),
      snapshot: governanceSnapshot,
    })
    governance.trackRoot(provider)
    governanceProviderInstalled = provider.installed
    invalidateGovernance = () => {
      invalidateSnapshotCache()
      // root + 每个 agent 的 provider 都要失效：只清 root 的话，agent 那层仍返回停用前的
      // invocation，模型照样能调用（这正是本次修复要消灭的「面板说停了、模型还能用」）。
      governance.invalidate()
    }
    if (provider.installed) ctx.logger.info('dsh-skills-mcp-manager: skills governance provider registered')
    void refreshGovernance(governanceProjectRoots())
  })


  /**
   * patch 文件读完 —— 刷新运行态，让 /runtime 下一次就带上新行。
   *
   * 这里没有 settings 写入，也没有投影：行列表由 `/runtime` 现算；`phase` 由 Loader 合并。
   */
  onPatchRowsRefreshed = () => {
    try { tick() } catch { /* 下一次 tick 会再试 */ }
  }

  /** One command chain for every write route: no interleaved read-modify-write on the patch. */
  let commandChain = Promise.resolve()
  const serialized = (run) => {
    const next = commandChain.then(run, run)
    commandChain = next.catch(() => {})
    return next
  }

  // ── Row commands over HTTP ──────────────────────────────────────────────────────────
  //
  // The panel owns the profile patch's mcp-client rows. There is no queue any more: a
  // command either applies and answers with the resulting row list, or fails with a reason.
  ctx.inject(['webServer', 'connection'], (routeCtx) => registerRowRoute(routeCtx, {
    schema: (payload) => RowOp(payload),
    apply: async (op) => serialized(async () => {
      // Capture the server name(s) this command may affect **before** the write: a rename
      // has two, a delete only the old one. Their probe/auth caches must be invalidated or
      // the card keeps showing the old connection for up to the 12 s probe TTL.
      const bareId = (value) => String(value ?? '').replace(/^include:/, '')
      const targetId = bareId(op?.entryId)
      const findRow = (rows) => rows.find((row) => bareId(row.entryId) === targetId)
      const before = findRow(configuredMcpRows(routeCtx).rows)
      await applyRowOp(routeCtx, op)
      // Read the file back before answering: the client applies this list directly, so it
      // must not be the Loader view from before the write.
      const file = patchFileOf(routeCtx)
      if (file !== '') await refreshPatchRows(file, { force: true })
      const { rows } = configuredMcpRows(routeCtx)
      const after = findRow(rows)
      const affected = new Set([before?.serverName, after?.serverName].filter((name) => typeof name === 'string' && name !== ''))
      for (const serverName of affected) invalidateServerCaches(serverName)
      try {
        // The file is the stable source after our own write, so commit immediately instead
        // of waiting for two 2 s Loader observations. mountForAgent keeps unchanged project
        // servers mounted, so only the edited one reconnects.
        tick({ force: true })
      } catch (error) {
        routeCtx.logger.warn('dsh-skills-mcp-manager: post-command refresh failed: %s', String(error?.message ?? error))
      }
      return { ok: true, reason: '', servers: JSON.parse(JSON.stringify(configuredMcpRows(routeCtx).rows)) }
    }),
  }))

  // ── Reconnect ───────────────────────────────────────────────────────────────────────
  //
  // Why the instance has to be recreated instead of "nudged": the retry state lives inside
  // the client's closure (`failedAttempts`, `reconnectTimer`) and there is no API to reset
  // it. Worse, `dispose()` clears the pending reconnect timer, so once a server has given up
  // only a **new plugin instance** gets a fresh budget. Global rows are rebuilt by the
  // Loader (disable → wait for it to unload → enable); project rows are remounted by us.
  //
  // This is a command, not state: it is an HTTP request that answers when it is done. It is
  // never written into the profile patch, so a restart cannot replay it.
  const RECONNECT_STEP_TIMEOUT_MS = 25000
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const remountProject = (serverName) => {
    let touched = 0
    for (const [agent, entry] of agents) {
      const desired = projectServersFor(committedServers, entry.cwd)
      const wanted = desired.some((server) => server.serverName === serverName)
      let had = false
      // Only this server's instance is dropped; the rest of the agent's project servers
      // keep their connections (see mountForAgent's per-server bookkeeping).
      for (const [key, mounted] of [...entry.mounted]) {
        if (mounted.serverName !== serverName) continue
        unmount(mounted.stops)
        entry.mounted.delete(key)
        had = true
      }
      if (!wanted && !had) continue
      mountForAgent(agent, entry)
      touched += 1
    }
    return touched
  }

  /** The Loader's own view (for "did the disable actually take effect?"). */
  const loaderRows = () => serverRows([...(loaderOf(ctx)?.entries?.() ?? [])])

  // Deliberately **not** part of the row-command chain: a global reconnect legitimately
  // waits seconds for the Loader to unload the row, and blocking unrelated row edits for
  // that long would be worse than letting the two writes interleave (applyRowOp takes the
  // same file lock either way).
  const reconnectServer = async (request) => {
    const serverName = String(request?.serverName ?? '')
    const tier = String(request?.tier ?? '')
    if (serverName === '') return errorResponse('mcp-server-name-missing')
    try {
      if (tier === 'project') {
        const touched = remountProject(serverName)
        // 「连接断开」这条探测结论在重新挂载后也过期了。
        invalidateServerCaches(serverName)
        try { tick() } catch { /* 下一次 tick 会再试 */ }
        return touched === 0
          ? errorResponse('mcp-no-session-for-project-server', { name: serverName })
          : { ok: true, reason: '' }
      }
      const row = configuredMcpRows(ctx).rows.find((item) => item.serverName === serverName)
      if (row === undefined || row.entryId === '') {
        return errorResponse('mcp-profile-row-missing', { name: serverName })
      }
      if (row.enabled === false) {
        return errorResponse('mcp-server-disabled', { name: serverName })
      }
      const entryId = row.entryId
      await applyRowOp(ctx, { op: 'toggle', entryId, enabled: false })
      const deadline = Date.now() + RECONNECT_STEP_TIMEOUT_MS
      let stopped = false
      try {
        while (Date.now() < deadline) {
          const live = loaderRows().find((item) => item.entryId === entryId)
          if (live === undefined || live.enabled === false) { stopped = true; break }
          await sleep(200)
        }
      } finally {
        /**
         * 「重新启用」必须在 finally 里。
         *
         * 它原来只写在等待循环之后：一旦等待期间抛错（读 Loader 失败、心跳抛），或进程
         * 正好在这个窗口里退出，那一行就会**持久停在 `disabled: true`** —— 用户看到的是
         * 「这台服务器再也连不上了」，而根因只是一次失败的重连。
         */
        await applyRowOp(ctx, { op: 'toggle', entryId, enabled: true })
      }
      try { tick() } catch { /* 下一次 tick 会再试 */ }
      return stopped
        ? { ok: true, reason: '' }
        : errorResponse('mcp-reload-timeout')
    } catch (error) {
      ctx.logger.warn('dsh-skills-mcp-manager: reconnect failed: %s', String(error?.message ?? error))
      return { ok: false, reason: String(error?.message ?? error) }
    }
  }

  /**
   * 补注册：把"现在应该放行、但注册表里还没有"的工具按保存下来的定义注册回去。
   *
   * 用户的直观预期是"改完规则立刻生效"，而过滤器的工作方式决定了被挡下的工具从未注册过；
   * 这条路由就是那个缺口（细节见 `src/mcp/toolsSync.js` 的文件头）。
   */
  ctx.inject(['webServer', 'connection'], (syncCtx) => registerToolsSyncRoute(syncCtx, {
    /**
     * 规则改完让注册表**与规则一致**：重连受影响的服务器。
     *
     * 「停用 → 等 Loader 摘掉 fiber → 启用」会重建 MCP 客户端、重新上报**全量**工具，过滤器
     * 在新一代注册时重新判定 —— "加"和"减"两个方向都立刻生效。
     *
     * ## 为什么这里**只**重连，不再"补注册"
     *
     * 0.5.40 曾经在这后面加了一步「把保存下来的旧 definition 补注册回去」。那是个错误：
     *
     *   · 重连是异步的（Loader 重载约 4 秒），补注册会**抢在新一代之前**用旧定义占住同名工具；
     *     `dsh-mcp-client` 注册冲突时**整代回滚为零工具**，而旧 handler 的闭包指向已 dispose 的
     *     client —— 结果是保存一次规则，那台服务器的工具**全部调用失败**；
     *   · `live` 读的是全局作用域注册表，项目级工具永远不在其中 —— 于是每次保存都会把项目级
     *     工具补注册到**全局**，等于把它们泄露给所有 agent，且拿到的 disposer 被丢弃、无法注销。
     *
     * 重连本身就够了；补注册收益为负，删掉。
     */
    sync: async (servers) => {
      const wanted = Array.isArray(servers) ? servers : []
      let restarted = 0
      let failedRestart = 0
      for (const serverName of wanted) {
        const row = configuredMcpRows(ctx).rows.find((item) => item.serverName === serverName)
        const tier = row?.scope !== undefined && row.scope !== '' && row.scope !== 'global' ? 'project' : 'global'
        try {
          const outcome = await reconnectServer({ serverName, tier })
          if (outcome?.ok === true) restarted += 1
          else failedRestart += 1
        } catch {
          failedRestart += 1
        }
      }
      try { tick() } catch { /* 下一次心跳会再试 */ }
      return { restarted, failedRestart }
    },
  }))
  ctx.inject(['webServer', 'connection'], (reconnectCtx) => registerReconnectRoute(reconnectCtx, {
    schema: (payload) => ReconnectRequest(payload),
    run: reconnectServer,
  }))

  /** Token pre-refresh. Runs without a panel; it only touches the credential files. */
  ctx.effect(() => {
    const timer = setInterval(sweepOAuthRefresh, OAUTH_REFRESH_SWEEP_MS)
    return () => clearInterval(timer)
  }, 'dsh-skills-mcp-manager.oauth-sweep')

  // ── Skill writes over HTTP ──────────────────────────────────────────────────────────
  //
  // A skill is a directory on disk and nothing else. The four roots are the whole model:
  // create/update/rename/delete go straight to `SKILL.md`, and the list is the disk scan.
  /**
   * 写盘用的项目根。
   *
   * 客户端传来的 `project` 是**原样**用它当写盘根的：工作区本身在一个 git 仓库的子目录里时，
   * 技能会被装进 `sub/.agents/skills`，而扫描用 `projectRootOf()` 归到仓库根 —— 面板和模型
   * 都永远看不到它；反过来它也能往任意可写目录里建 `.agents/skills`。
   *
   * 归一化到项目根并校验存在，让"写到哪里"与"从哪里扫"用同一套规矩。
   */
  const writableProjectRoot = (project) => {
    const raw = String(project ?? '')
    if (raw === '') return ''
    const root = projectRootOf(raw)
    if (root === '') throw new Error(`目标工作区路径无效：${raw}`)
    if (!existsSync(root)) throw new Error(`目标工作区不存在：${root}`)
    return root
  }

  const applySkillWrite = async (skillReq) => {
    const at = () => new Date().toISOString()
    const fail = (reason) => ({ ok: false, reason, name: '', body: '', nonce: String(skillReq?.nonce ?? ''), at: at() })
    const op = String(skillReq?.op ?? '')
    const roots = writableRoots({
      dshHome: resolveDshHome(),
      agentsHome: agentsHome(),
      /**
       * 与安装/导入同一条规矩：归一化到项目根**并校验存在**。
       *
       * 只做 `projectRootOf` 的话，`C:/` 这样的值会让我们在根上建 `.dsh/skills/<name>`；
       * 校验存在性之后，陈旧的已删工作区路径会得到一个可读的错误，而不是静默写到别处。
       */
      projectRoot: writableProjectRoot(skillReq?.project),
    })
    const target = roots.find((entry) => entry.scope === skillReq?.scope && entry.id === skillReq?.id)
    let result
    if (String(skillReq?.scope ?? '') === 'project' && String(skillReq?.project ?? '') === '') {
      // Never guess: an empty project used to fall back to the cwd and wrote
      // the skill into the wrong workspace.
      result = fail('未选择项目，无法写入项目级技能')
    } else if (target === undefined) {
      result = fail('未知的写入区域')
    } else {
      const payload = {
        dir: target.dir, name: String(skillReq?.name ?? ''),
        description: String(skillReq?.description ?? ''), body: String(skillReq?.body ?? ''),
      }
      // A disk op that throws (a failing copy, a permission error) must
      // still produce an answer: without a receipt the panel's card kept
      // spinning on 「删除中…」 forever.
      let done
      try {
        done = op === 'create' ? await createSkill(payload)
          : op === 'rename' ? await renameSkill({ ...payload, from: String(skillReq?.prevName ?? ''), to: String(skillReq?.name ?? '') })
            : op === 'delete' ? await deleteSkill(payload)
              : await updateSkill(payload)
      } catch (error) {
        done = { ok: false, reason: String(error?.message ?? error) }
      }
      result = { ok: done.ok === true, reason: String(done.reason ?? ''), name: String(done.name ?? ''), body: '', nonce: String(skillReq?.nonce ?? ''), at: at() }
    }
    if (result.ok === true) {
      /**
       * 写盘后必须让**两处**缓存都失效，而不是只重扫磁盘：
       *
       *   · `refreshDiscovered` 更新 `/runtime` 的列表；
       *   · `invalidateGovernance` 清掉 provider 的目录与快照缓存 —— 否则删掉/改名的技能在
       *     缓存 TTL（或 DSH 自己的目录缓存）内仍会被 `skills.list()` 返回，而 `get` 随后
       *     去读一个已经不存在的文件，模型看到一个打不开的技能。
       */
      try { invalidateGovernance() } catch { /* 没有 provider 时无事可做 */ }
      try {
        const projectScopes = [...new Set(discoveredSkills
          .map((entry) => entry.scope)
          .filter((scope) => typeof scope === 'string' && scope !== '' && scope !== 'global'))]
        await refreshDiscovered([...new Set([
          ...roots.map((entry) => projectRootOf(entry.dir)),
          ...projectScopes,
        ])].filter((root) => typeof root === 'string' && root !== ''))
      } catch (error) {
        if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] post-write rescan failed', error)
      }
    }
    return result
  }

  /** Record what just happened (diagnostics); `/runtime` refreshes on its own. */
  const finishSkillOp = (op, skillReq, result) => {
    lastOp = {
      op: String(op ?? ''), name: String(skillReq?.name ?? ''),
      nonce: String(result?.nonce ?? ''), ok: result?.ok === true,
      at: new Date().toISOString(),
    }
    try { tick() } catch (error) { console.error('[dsh-skills-mcp-manager] post-skill refresh failed:', error) }
  }

  ctx.inject(['webServer', 'connection'], (skillRouteCtx) => registerSkillRoute(skillRouteCtx, {
    schema: (payload) => SkillRequest(payload),
    apply: async (request) => {
      const op = String(request?.op ?? '')
      // The route is writes-only; a read has its own GET endpoint.
      if (op === 'read') return { ...errorResponse('skill-read-not-this-route'), name: '', body: '', nonce: String(request?.nonce ?? ''), at: new Date().toISOString() }
      const result = await applySkillWrite(request)
      finishSkillOp(op, request, result)
      return result
    },
  }))

  /**
   * Resolve one skill body for the editor/preview.
   *
   * Only files the scanner actually found are readable — the path is a client-supplied
   * string, so it must be proved to be one of *our* skill roots before reading it. A stale
   * list (a skill created a moment ago) is handled by one rescan, never by widening the
   * check.
   */
  const resolveSkillBody = async (wanted) => {
    const path = String(wanted ?? '')
    if (path === '') return errorResponse('skill-path-missing')
    /**
     * 「这个路径是不是我们自己的技能」要看**两份投影**，不能只看磁盘扫描。
     *
     * 磁盘扫描（`discoveredSkills`）按 `scope + name` 去重，全局只保留先扫到的那个根：
     * `~/.dsh/skills` 与 `~/.agents/skills` 里有同名技能时，后者的路径根本不在扫描结果里。
     * 而治理快照（`skillGovernance`）按来源列出**每个根**的实际路径，所以它才知道
     * `~/.agents/skills/x/SKILL.md` 也是我们自己扫出来的。
     *
     * 只认扫描结果，就会出现「面板上看得到、点开详情却说不在扫描结果里」——真机上正是这个。
     * 两个投影都是 Host 自己发布的，任一命中即可读；仍然拒绝任意路径。
     */
    const isKnown = () => {
      if (Array.isArray(discoveredSkills) && discoveredSkills.some((entry) => entry.path === path)) return true
      const governed = Array.isArray(skillGovernance?.skills) ? skillGovernance.skills : []
      return governed.some((skill) => skill.path === path)
    }
    if (!isKnown()) {
      try {
        const extra = []
        for (const agent of agents.values()) extra.push(projectRootOf(agent.cwd))
        for (const scope of workspaceScopes(ctx)) extra.push(projectRootOf(String(scope?.path ?? '')))
        const scopes = discoveredSkills.map((entry) => entry.scope).filter((scope) => typeof scope === 'string' && scope !== '' && scope !== 'global')
        const nextRoots = [...new Set([...scopes, ...extra])].filter((root) => typeof root === 'string' && root !== '')
        // `refreshDiscovered` 末尾会顺带刷新治理快照，所以一次重扫同时补上两份投影。
        await refreshDiscovered(nextRoots)
      } catch (error) {
        if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] read rescan failed', error)
      }
    }
    if (!isKnown()) return errorResponse('skill-not-in-scan')
    try {
      const text = await readFile(path, 'utf8')
      return { ok: true, reason: '', name: '', body: bodyOf(text), at: new Date().toISOString() }
    } catch (error) {
      return { ok: false, reason: String(error?.message ?? error) }
    }
  }

  /**
   * 技能治理写路由：启停只改**策略**（本插件自己的 `state.json`），不碰用户文件。
   *
   * 技能用文件路径定位（唯一，且文件被改名/删除后旧记录自然失效），来源用 key 定位。
   * 写完立刻让 provider 缓存失效并发一次新快照 —— 两件事都不能省：前者决定模型还能不能
   * 调用它，后者决定面板下一次刷新看到的是什么。
   */
  ctx.inject(['webServer', 'connection'], (governanceCtx) => registerGovernanceRoute(governanceCtx, {
    apply: async (request) => {
      const dshHome = resolveDshHome()
      const op = String(request?.op ?? '')
      const state = await readManagerState(dshHome)
      /**
       * 本次操作要额外告诉用户的一句话（目前只有"卸载时目录已经不在了"用得上）。
       * 放在这里而不是各分支里直接 return：状态写盘与治理刷新在末尾统一做，
       * 提前 return 会让"摘掉记录"这类改动根本没落盘。
       */
      let note = ''

      /**
       * 路径是客户端给的，必须证明它确实是**当前扫出来的**某个技能才能改它的策略。
       * 每次现算而不是用缓存：缓存可能是几秒前的，而技能刚被删/改名时旧路径不该还能写。
       */
      const skillAt = async (path) => {
        if (path === '') return null
        const current = await governedSkills({
          projectRoots: governanceProjectRoots(), dshHome, agentsHome: agentsHome(),
        })
        return current.skills.find((skill) => skill.path === path) ?? null
      }

      if (op === 'source-enable' || op === 'source-disable') {
        if (request.source === '') return errorResponse('category-source-missing')
        setSourceEnabled(state, request.source, op === 'source-enable')
      } else if (op === 'skill-enable' || op === 'skill-disable') {
        const entry = await skillAt(request.path)
        if (entry === null) return errorResponse('skill-not-in-scan-stale')
        setSkillEnabled(state, entry, op === 'skill-enable')
      } else if (op === 'category-create') {
        if (!createCategory(state, request.name)) return errorResponse('category-create-invalid')
      } else if (op === 'category-rename') {
        if (!renameCategory(state, request.from, request.to)) {
          return errorResponse('category-rename-failed')
        }
      } else if (op === 'category-delete') {
        if (!deleteCategory(state, request.name)) return errorResponse('category-not-found')
      } else if (op === 'category-enable' || op === 'category-disable') {
        if (!setCategoryEnabled(state, request.name, op === 'category-enable')) return errorResponse('category-not-found')
      } else if (op === 'category-assign') {
        const entry = await skillAt(request.path)
        if (entry === null) return errorResponse('skill-not-in-scan-stale')
        if (!assignCategory(state, entry, request.category)) return errorResponse('category-not-found')
      } else if (op === 'trash-skill') {
        /**
         * 删除 = 移进回收站，不是 `unlink`。
         *
         * 技能目录里可能有用户手写的内容，一次误点就没了是最差的失败方式；而撤销比确认更
         * 可靠。`moveSkillToTrash` 自己会校验「来源可写 + 路径落在来源根内」。
         */
        const entry = await skillAt(request.path)
        if (entry === null) return errorResponse('skill-not-in-scan-stale')
        const moved = await moveSkillToTrash({
          dshHome,
          entry,
          allowedRoots: writableRoots({
            dshHome,
            agentsHome: agentsHome(),
            projectRoot: String(entry?.scope ?? '') === 'global' ? '' : String(entry?.scope ?? ''),
          }).map((root) => root.dir),
        })
        if (moved.ok !== true) return moved
        state.trash = [...(Array.isArray(state.trash) ? state.trash : []), moved.record]
        /**
         * 顺手丢掉对应的「已安装」记录。
         *
         * 不丢的话后果是**再也装不回来**：面板用 `state.installs` 判定"已安装"，只显示
         * 「已安装」而不渲染安装按钮 —— 而目录已经被删进回收站了。用户只能先跑到「已安装」
         * 区块点卸载，才能重新安装，而且中间那一步完全看不出为什么。
         *
         * 匹配用名字 + 作用域：安装记录里的落点就是这条技能所在的那一层，名字在这一层内唯一。
         */
        for (const install of Array.isArray(state.installs) ? [...state.installs] : []) {
          const sameName = String(install?.skill ?? '') === String(entry.name ?? '')
          /**
           * 作用域比较要用**同一个语义**：安装记录里的 `scope` 是层级名（`'project'`），
           * 真正的工作区在 `project`；而条目里的 `scope` 是工作区路径。
           *
           * 原来直接比这两个字段，项目级安装永远不相等 → 记录残留 → 面板只显示「已安装」且
           * 不渲染安装按钮，而卸载又因目录不在而失败，那个技能就再也装不回来了。
           */
          const installScope = String(install?.scope ?? 'global') === 'global'
            ? 'global'
            : String(install?.project ?? '')
          const sameScope = installScope === String(entry.scope ?? 'global')
          if (sameName && sameScope) dropInstall(state, String(install?.id ?? ''))
        }
      } else if (op === 'trash-restore' || op === 'trash-purge') {
        const record = (Array.isArray(state.trash) ? state.trash : [])
          .find((item) => String(item?.id ?? '') === request.id)
        if (record === undefined) return errorResponse('trash-record-not-found')
        const done = op === 'trash-restore'
          ? await restoreFromTrash({
            record,
            allowedRoots: writableRoots({
              dshHome,
              agentsHome: agentsHome(),
              projectRoot: String(record?.scope ?? '') === 'global' ? '' : String(record?.scope ?? ''),
            }).map((root) => root.dir),
          })
          : await purgeFromTrash({ dshHome, record })
        if (done.ok !== true) return done
        dropTrashRecord(state, request.id)
      } else if (op === 'repo-add' || op === 'repo-refresh') {
        /**
         * 添加与刷新是同一条路径：都是「下载一份 zip → 扫描 → 落缓存 → 更新记录」。
         * 区别只在于刷新的对象已经存在，所以保留它的 `addedAt`。
         */
        if (op === 'repo-refresh' && request.id === '') return errorResponse('repo-id-missing')
        const existing = (Array.isArray(state.repositories) ? state.repositories : [])
          .find((item) => String(item?.id ?? '') === request.id)
        if (op === 'repo-refresh' && existing === undefined) return errorResponse('repo-not-in-state')
        const target = op === 'repo-refresh' ? String(existing.url) : request.url
        const scanned = await scanAndCacheRepository({ dshHome, input: target })
        if (scanned.ok !== true) return scanned
        const record = {
          ...scanned.record,
          addedAt: existing?.addedAt ?? scanned.record.scannedAt,
        }
        state.repositories = [
          ...(Array.isArray(state.repositories) ? state.repositories : [])
            .filter((item) => String(item?.id ?? '') !== record.id),
          record,
        ].sort((left, right) => String(left.id).localeCompare(String(right.id)))
      } else if (op === 'repo-remove') {
        if (request.id === '') return errorResponse('repo-id-missing')
        const before = Array.isArray(state.repositories) ? state.repositories.length : 0
        state.repositories = (Array.isArray(state.repositories) ? state.repositories : [])
          .filter((item) => String(item?.id ?? '') !== request.id)
        if (state.repositories.length === before) return errorResponse('repo-not-in-state')
        // 缓存里的压缩包一并删掉（记录没了，缓存就是垃圾）
        await dropRepositoryCache(dshHome, request.id)
      } else if (op === 'repo-install') {
        const repo = (Array.isArray(state.repositories) ? state.repositories : [])
          .find((item) => String(item?.id ?? '') === request.id)
        if (repo === undefined) return errorResponse('repo-not-in-state')
        const skill = (Array.isArray(repo.skills) ? repo.skills : [])
          .find((item) => String(item?.name ?? '') === request.skill)
        if (skill === undefined) return errorResponse('repo-skill-not-in-repo')
        const done = await installSkill({
          dshHome, agentsHome: agentsHome(), repo, skill,
          destination: { scope: request.scope, destId: request.destId, project: writableProjectRoot(request.project) },
        })
        if (done.ok !== true) return done
        state.installs = [
          ...(Array.isArray(state.installs) ? state.installs : []).filter((item) => String(item?.id ?? '') !== done.install.id),
          done.install,
        ]
      } else if (op === 'repo-uninstall' || op === 'repo-preview' || op === 'repo-update' || op === 'repo-rollback') {
        const install = (Array.isArray(state.installs) ? state.installs : [])
          .find((item) => String(item?.id ?? '') === request.id)
        if (install === undefined) return errorResponse('repo-install-record-missing')
        const repo = (Array.isArray(state.repositories) ? state.repositories : [])
          .find((item) => String(item?.id ?? '') === install.repoId)
        const skill = (Array.isArray(repo?.skills) ? repo.skills : [])
          .find((item) => String(item?.name ?? '') === install.skill)

        if (op === 'repo-preview') {
          // 只读：不回写状态，也不触发 governance 刷新（预览不该产生任何副作用）。
          const preview = await previewInstall({ dshHome, install, repo, skill })
          return { ok: true, reason: '', preview }
        }
        if (op === 'repo-uninstall') {
          // 卸载 = 移进回收站（复用 trash.js），并摘掉安装记录；repo 绑定随记录一起消失。
          const moved = await moveSkillToTrash({
            dshHome,
            entry: installSkillEntry(install),
            allowedRoots: writableRoots({
              dshHome,
              agentsHome: agentsHome(),
              projectRoot: String(install?.project ?? ''),
            }).map((root) => root.dir),
          })
          if (moved.ok !== true) {
            /**
             * 目录已经不在（手删了 / 改名了 / 工作区被移除过）时，**摘记录仍然是正确动作**。
             *
             * 以前这里一律返回失败，于是那条记录永远留在 state.json 里：面板据此认为"已安装"
             * 不给安装按钮，技能页又找不到对应卡片（没有「…」），更新 / 回滚 / 卸载全无从下手 ——
             * 用户只能手改状态文件。记录指向的东西都不存在了，它就该被摘掉。
             *
             * 只对"不存在"放行：路径不在允许的写盘根内属于安全拒绝，不能因为卸载失败就
             * 悄悄丢弃记录（真出问题时那条记录是唯一线索）。
             */
            if (!String(moved.reason ?? '').includes('已不在磁盘上')) {
              return moved
            }
            note = '目录已不存在，已摘掉这条安装记录（回收站里没有可恢复的内容）'
          } else {
            state.trash = [...(Array.isArray(state.trash) ? state.trash : []), moved.record]
          }
          dropInstall(state, install.id)
        } else if (op === 'repo-update') {
          const done = await updateInstalled({ dshHome, agentsHome: agentsHome(), install, skill })
          if (done.ok !== true) return done
          install.installedSignature = done.installedSignature
          install.updatedAt = String(done.updatedAt ?? new Date().toISOString())
        } else {
          const done = await rollbackInstalled({ dshHome, agentsHome: agentsHome(), install })
          if (done.ok !== true) return done
          install.installedSignature = done.installedSignature
          install.updatedAt = new Date().toISOString()
        }
      } else {
        return errorResponse('skills-unknown-operation', { op })
      }
      await writeManagerState(dshHome, state)
      try { invalidateGovernance() } catch { /* 没有 provider 时无事可做 */ }
      await refreshGovernance(governanceProjectRoots())
      try { tick() } catch { /* 下一次 tick 会再试 */ }
      return { ok: true, reason: note }
    },
  }))

  ctx.inject(['webServer', 'connection'], (readCtx) => registerSkillReadRoute(readCtx, { resolve: resolveSkillBody }))

  /**
   * 在线市场：搜索、榜单、安装。单独一条路由（慢操作不该堵住毫秒级的启停）。
   */
  ctx.inject(['webServer', 'connection'], (catalogCtx) => registerSkillCatalogRoute(catalogCtx, {
    apply: async (request) => {
      const op = String(request.op ?? '')

      /**
       * 自更新检查：只回答「有没有新版」。
       *
       * 插件不自己替换文件 —— 宿主进程已经加载了这一代模块，换掉磁盘文件后跑的还是旧代码，
       * 界面上却会以为升级成功。升级交给 DSH 的插件管理器（或用户重装一次）。
       */
      if (op === 'update-check') {
        let version = ''
        try {
          const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
          version = String(manifest.version ?? '')
        } catch {
          return errorResponse('update-current-version-unreadable')
        }
        const result = await checkForUpdate({ currentVersion: version })
        return result.ok === true
          ? {
            ok: true,
            reason: '',
            current: result.current,
            latest: result.latest,
            updateAvailable: result.updateAvailable,
            url: result.url,
            source: result.source,
          }
          : result
      }
      if (op === 'catalog-search') {
        const result = request.catalog === 'clawhub'
          ? await searchClawHub(request.q, { limit: request.limit || 20 })
          : await searchSkillsSh(request.q)
        return result.ok === true ? { ok: true, reason: '', items: result.items } : result
      }
      if (op === 'catalog-list') {
        const result = await listClawHub({ cursor: request.cursor, limit: request.limit || 10 })
        return result.ok === true
          ? { ok: true, reason: '', items: result.items, nextCursor: result.nextCursor }
          : result
      }
      if (op === 'catalog-install') {        const done = await installCatalogSkill({
          dshHome: resolveDshHome(),
          agentsHome: agentsHome(),
          identity: {
            catalog: request.catalog, source: request.source, skillId: request.skillId,
            owner: request.owner, slug: request.slug,
          },
          destination: { scope: request.scope, destId: request.destId, project: writableProjectRoot(request.project) },
        })
        if (done.ok !== true) return done
        // 写盘后必须让 provider 的目录缓存失效：否则技能在面板里可见，模型侧却要等到
        // 下一次 invalidate 或重启才能调用（"装完立刻让模型用"是最常见的动作）。
        try { invalidateGovernance() } catch { /* 没有 provider 时无事可做 */ }
        try { invalidateGovernance() } catch { /* 没有 provider 时无事可做 */ }
      await refreshDiscovered(governanceProjectRoots())
        try { tick() } catch { /* 下一次 tick 会再试 */ }
        return { ok: true, reason: '', skill: { name: done.name, dir: done.dir, scope: done.scope, destId: done.destId } }
      }
      return errorResponse('market-unknown-operation', { op })
    },
  }))

  /**
   * 技能导入：zip / 单个 SKILL.md / 磁盘目录。
   *
   * 与治理命令一样走 HTTP 而不是 settings 文档；区别是它可以带一个更大的请求体
   * （base64 的压缩包），所以单独一条路由、单独一个上限。
   */
  ctx.inject(['webServer', 'connection'], (importCtx) => registerSkillImportRoute(importCtx, {
    apply: async (request) => {
      const dshHome = resolveDshHome()
      const common = {
        dshHome,
        agentsHome: agentsHome(),
        destination: { scope: request.scope, destId: request.destId, project: writableProjectRoot(request.project) },
        name: request.name,
      }
      const op = String(request.op ?? '')
      let result
      if (op === 'import-zip') result = await importZip({ ...common, base64: request.base64 })
      else if (op === 'import-markdown') result = await importMarkdown({ ...common, markdown: request.markdown })
      else if (op === 'import-folder') result = await importFolder({ ...common, path: request.path })
      else return errorResponse('import-unknown-type', { op })
      if (result.ok !== true) return result
      // 导入写的是 DSH 的技能根：磁盘扫描与治理视图都要立刻跟上
      try { invalidateGovernance() } catch { /* 没有 provider 时无事可做 */ }
      await refreshDiscovered(governanceProjectRoots())
      try { tick() } catch { /* 下一次 tick 会再试 */ }
      return {
        ok: true,
        reason: '',
        skill: { name: result.name, dir: result.dir, scope: result.scope, destId: result.destId },
      }
    },
  }))  // ── OAuth: command route + browser callback ─────────────────────────────────────────
  //
  // Registered on the same `webServer` service the row/skill routes use. The callback is
  // the only route in this plugin that **cannot** carry `connection.requestRejection`:
  // the browser arrives from the authorization server's 302, which has no DSH session
  // cookie, so that check would 401 every callback and authorization could never finish.
  // Its security boundary is the one-time `state` instead (see `src/mcp/oauth/state.js`).
  ctx.inject(['webServer', 'connection'], (oauthRouteCtx) => {
    registerOAuthRoute(oauthRouteCtx, {
      // Only the action and the target are accepted; everything else is ours to decide.
      schema: (payload) => OAuthCommand(payload),
      run: runOAuthCommand,
    })
    const registered = registerOAuthCallback(oauthRouteCtx, {
      servers: () => candidateServers(),
      flow: {
        checkCallback: async (...args) => {
          await oauthBootstrapped
          if (oauthFlow === null) return { ok: false, reason: 'no-authorization-in-progress' }
          return oauthFlow.checkCallback(...args)
        },
        complete: async (serverName, url, code) => {
          await oauthBootstrapped
          if (oauthFlow === null) return { ok: false, reason: 'oauth-sdk-unavailable', detail: '', ...errorFields('oauth-not-installed', {}, 'text') }
          const done = await oauthFlow.complete(serverName, url, code)
          // The client's own retry loop has already given up by the time a user authorizes
          // (10 attempts with backoff). A fresh instance is the only way back.
          try { oauthStatusCache.delete(serverName) } catch { /* cache miss is harmless */ }
          return done
        },
      },
      onAuthorized: async (serverName) => {
        // 授权一完成就自己重连，不等用户回面板再点一次。重连是命令，直接走任务函数。
        ctx.logger.info('dsh-skills-mcp-manager: %s finished OAuth authorization, reconnecting', serverName)
        invalidateServerCaches(serverName)
        const target = candidateServers().find((entry) => entry.serverName === serverName)
        const tier = target !== undefined && String(target.scope ?? '') === 'global' ? 'global' : 'project'
        void reconnectServer({ tier, serverName }).catch((error) => {
          ctx.logger.warn('dsh-skills-mcp-manager: reconnect after OAuth failed: %s', String(error?.message ?? error))
        })
      },
      snapshot: () => oauthResultCache,
      log: { warn: (message) => ctx.logger.warn(message) },
    })
    oauthCallbackReady = registered.installed === true
    oauthCallbackPath = registered.installed === true ? CALLBACK_PATH : `unavailable: ${registered.reason}`
    if (registered.installed !== true) {
      ctx.logger.warn('dsh-skills-mcp-manager: OAuth callback route unavailable — %s', registered.reason)
    }
  })

  // ── MCP import: scan on request, answer with the preview ───────────────────────────
  //
  // A scan is a read of other tools' config files. It used to travel through settings
  // (request field → 600 ms poll → answer field); now it is one request/response.
  ctx.inject(['webServer', 'connection'], (importCtx) => registerImportRoute(importCtx, {
    schema: (payload) => ImportRequest(payload),
    scan: (request) => {
      const source = String(request?.source ?? '')
      const scope = request?.scope === 'global' ? 'global' : 'project'
      const project = String(request?.project ?? '')
      try {
        return { ok: true, source, scope, project, at: new Date().toISOString(), ...scanImportSource(scope, project, source) }
      } catch (error) {
        return { ok: false, source, scope, project, at: new Date().toISOString(), files: [], servers: [], error: String(error?.message ?? error) }
      }
    },
  }))

  let pendingServersKey = null
  let firstTick = true

  /**
   * Reconcile project mounts with the configured rows.
   *
   * Reads the **file-first** view, not the Loader's: after a panel write the file is already
   * current while the Loader may lag seconds behind, and waiting for it was why a saved edit
   * sat on the old connection.
   *
   * `force` is set by the row command that just wrote the patch: the config is stable and
   * known, so skip the "observe twice" debounce that exists only to survive transient
   * Loader recompositions. Unchanged servers are kept mounted by {@link mountForAgent}.
   */
  const tick = ({ force = false } = {}) => {
    // Before anything is decided: make sure every live agent is tracked. An agent that
    // predates this plugin's subscription never fires `agent/created` here, and an untracked
    // agent is an unmounted project server (see `adoptLiveAgents`).
    adoptLiveAgents()
    const servers = configuredServers(ctx)

    // Act only on a state observed twice in a row. A Loader recomposition can
    // mount this row with a transient empty config; acting on that would
    // unmount live servers that are still configured.
    //
    // The key deliberately ignores `phase`: the Loader updates it on its own schedule, and
    // a phase change is not a reason to tear down a working connection and rebuild it.
    const observedServersKey = serverSetKey(servers)
    let serversChanged = false
    if (force) {
      committedServers = servers
      committedServersKey = observedServersKey
      pendingServersKey = null
      serversChanged = true
      for (const [agent, entry] of agents) mountForAgent(agent, entry)
    } else if (observedServersKey === committedServersKey) {
      pendingServersKey = null
    } else if (observedServersKey === pendingServersKey) {
      committedServers = servers
      committedServersKey = observedServersKey
      pendingServersKey = null
      serversChanged = true
      for (const [agent, entry] of agents) mountForAgent(agent, entry)
    } else {
      pendingServersKey = observedServersKey
    }

    if (firstTick || serversChanged) {
      firstTick = false
      const mountedCount = [...agents.values()].reduce((total, entry) => total + stopsOf(entry).length, 0)
      lastBeat = {
        at: new Date().toISOString(),
        observed: { servers: servers.map((s) => s.serverName) },
        changed: { servers: serversChanged },
        // Only the project tier is mounted by this plugin now: global rows are connected by
        // the Loader, so counting them here would double-count what the Loader already owns.
        mounted: mountedCount,
        // Cordis 4：根上下文是 ctx[Context.root]（见 context-root.js）；绝不能读 ctx.root。
        rootScope: isScopedContext(ctx),
        agents: [...agents.values()].map((entry) => ({ cwd: entry.cwd, mounted: stopsOf(entry).length })),
        migration: { ...serverMigrationState },
        discovery: discoveryInfo,
        lastOp,
      }
      // The heartbeat file is a diagnostic side channel: it is not the profile patch and is
      // safe to write from the Host.
      beat(lastBeat)
    }
  }

  ctx.effect(() => {
    tick()
    const timer = setInterval(tick, 2000)
    return () => {
      clearInterval(timer)
      for (const entry of agents.values()) {
        for (const mounted of entry.mounted.values()) unmount(mounted.stops)
      }
      agents.clear()
      // 每个 agent 的 skills provider 都建在**该 agent 的 ctx** 下（不是本插件的 fiber），
      // 不显式释放的话，热重载会留下旧注册：新实例再注册同名 provider 时宿主会报重名，
      // 且旧 provider 的候选继续影响模型侧目录。
      governance.disposeAll()
    }
  })
}
