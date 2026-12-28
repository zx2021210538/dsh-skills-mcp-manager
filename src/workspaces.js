/**
 * DSH 0.4 workspace registry -> panel directory scopes.
 *
 * DSH 0.4 的 `Workspace` 不再自己记一个目录，而是通过 `defaultEnvironmentId` 指向一个
 * 环境，目录在该环境的 `resources` 里（主目录由 `environments.mainDirectory` 给出，其余
 * 目录按 `resources` 顺序列出）。面板里的“项目”始终是**一个目录**：MCP 作用域按目录
 * 前缀匹配，技能写进该目录下的两个 roots。因此这里把一个工作区的每个目录展开成一条
 * scope，而不是继续假设一个工作区只有一条 `path`。
 *
 * 这是唯一知道 DSH 工作区记录形状的模块。调用方只拿到插件自己的
 * `{ id, title, workspaceTitle, path, primary }`，不再直接读 `workspace.path` 或
 * `environment.resources`。
 */
import { basename } from 'node:path'

/** 主目录用工作区标题；其余目录加上目录名，避免同一工作区的多个按钮重名。 */
function scopeTitle(base, path, primary) {
  if (primary) return base
  const leaf = basename(path)
  return leaf === '' ? base : `${base} · ${leaf}`
}

/**
 * Read every directory scope of every registered workspace.
 *
 * @param registry - the Host's `workspaceRegistry` (DSH 0.4 shape), or undefined.
 * @returns ordered directory scopes; a workspace whose environment cannot be read is skipped
 *   without hiding the remaining workspaces.
 */
export function readWorkspaceScopes(registry) {
  if (registry === null || registry === undefined || typeof registry.list !== 'function') return []
  const environments = registry.environments
  if (environments === null || environments === undefined
    || typeof environments.require !== 'function' || typeof environments.mainDirectory !== 'function') return []
  let workspaces
  try {
    workspaces = registry.list()
  } catch (error) {
    if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] workspace registry list failed', error)
    return []
  }
  if (!Array.isArray(workspaces)) return []
  const scopes = []
  for (const workspace of workspaces) {
    if (workspace === null || workspace === undefined || typeof workspace !== 'object') continue
    const id = String(workspace.id ?? '')
    const title = String(workspace.title ?? '')
    const environmentId = workspace.defaultEnvironmentId
    let main = ''
    let resources = []
    try {
      main = String(environments.mainDirectory(environmentId) ?? '')
      const environment = environments.require(environmentId)
      resources = Array.isArray(environment?.resources) ? environment.resources : []
    } catch (error) {
      // 一个坏环境只丢掉它自己的工作区，不能连累其余工作区一起消失。
      if (process.env.SMP_DEBUG) console.error('[dsh-skills-mcp-manager] workspace environment unavailable', error)
      continue
    }
    if (main === '') continue
    const workspaceLabel = title !== '' ? title : (basename(main) || main)
    const paths = [main]
    const seen = new Set(paths)
    for (const resource of resources) {
      if (resource === null || typeof resource !== 'object' || resource.kind !== 'dir') continue
      const path = typeof resource.path === 'string' ? resource.path : ''
      if (path === '' || seen.has(path)) continue
      seen.add(path)
      paths.push(path)
    }
    for (const path of paths) {
      const primary = path === main
      scopes.push({
        id,
        title: scopeTitle(workspaceLabel, path, primary),
        workspaceTitle: title,
        path,
        primary,
      })
    }
  }
  return scopes
}
