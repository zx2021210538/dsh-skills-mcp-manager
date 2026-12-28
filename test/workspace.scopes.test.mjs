/**
 * DSH 0.4 工作区环境 → 插件目录作用域。
 *
 * 一个工作区可以拥有多个目录，而面板里的 MCP 作用域、技能写盘目标都是目录维度。
 * 这里钉住展开规则：主目录在前并沿用工作区标题，附加目录带目录名区分；坏环境只影响
 * 自己，不拖垮其他工作区。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readWorkspaceScopes } from '../src/workspaces.js'

const timestamp = '2026-01-01T00:00:00.000Z'

/** 一个只实现新读取路径会碰到的成员的最小 registry。 */
function registryOf(workspaces, environments) {
  return { list: () => workspaces, environments }
}

const workspace = (id, title, defaultEnvironmentId) => ({
  id, title, defaultEnvironmentId, sessionIds: [], createdAt: timestamp, updatedAt: timestamp,
})

test('单目录工作区：主目录成为带工作区标题的 primary 作用域', () => {
  const environment = { id: 'env-1', resources: [{ kind: 'dir', path: '/repo/a' }], createdAt: timestamp, updatedAt: timestamp }
  const scopes = readWorkspaceScopes(registryOf(
    [workspace('w1', '项目甲', 'env-1')],
    { mainDirectory: () => '/repo/a', require: () => environment },
  ))
  assert.deepEqual(scopes, [
    { id: 'w1', title: '项目甲', workspaceTitle: '项目甲', path: '/repo/a', primary: true },
  ])
})

test('多目录工作区：主目录在前，附加目录各自成为作用域并用目录名区分', () => {
  const resources = [
    { kind: 'dir', path: '/repo/main' },
    { kind: 'dir', path: '/repo/docs' },
    { kind: 'dir', path: '/repo/design' },
    { kind: 'file', path: '/repo/README.md' },
  ]
  const scopes = readWorkspaceScopes(registryOf(
    [workspace('w1', '项目甲', 'env-1')],
    {
      mainDirectory: () => '/repo/main',
      require: () => ({ id: 'env-1', resources, createdAt: timestamp, updatedAt: timestamp }),
    },
  ))
  assert.deepEqual(scopes.map(({ path, title, primary }) => ({ path, title, primary })), [
    { path: '/repo/main', title: '项目甲', primary: true },
    { path: '/repo/docs', title: '项目甲 · docs', primary: false },
    { path: '/repo/design', title: '项目甲 · design', primary: false },
  ])
})

test('工作区标题为空时用主目录名作标签，附加目录仍能区分', () => {
  const scopes = readWorkspaceScopes(registryOf(
    [workspace('w1', '', 'env-1')],
    {
      mainDirectory: () => '/repo/main',
      require: () => ({
        id: 'env-1',
        resources: [{ kind: 'dir', path: '/repo/main' }, { kind: 'dir', path: '/repo/docs' }],
        createdAt: timestamp, updatedAt: timestamp,
      }),
    },
  ))
  assert.deepEqual(scopes.map((scope) => scope.title), ['main', 'main · docs'])
})

test('重复目录（主目录再次出现在 resources）只产生一条作用域', () => {
  const scopes = readWorkspaceScopes(registryOf(
    [workspace('w1', '项目', 'env-1')],
    {
      mainDirectory: () => '/repo/main',
      require: () => ({
        id: 'env-1',
        resources: [
          { kind: 'dir', path: '/repo/main' },
          { kind: 'dir', path: '/repo/main' },
          { kind: 'dir', path: '/repo/docs' },
          { kind: 'dir', path: '/repo/docs' },
        ],
        createdAt: timestamp, updatedAt: timestamp,
      }),
    },
  ))
  assert.deepEqual(scopes.map((scope) => scope.path), ['/repo/main', '/repo/docs'])
})

test('一个工作区的环境损坏只跳过它自己，其余工作区照常列出', () => {
  const calls = []
  const scopes = readWorkspaceScopes(registryOf(
    [workspace('bad', '坏的', 'env-bad'), workspace('good', '好的', 'env-good')],
    {
      mainDirectory: (id) => {
        calls.push(['mainDirectory', id])
        if (id === 'env-bad') throw new Error('environment missing')
        return '/repo/good'
      },
      require: (id) => {
        calls.push(['require', id])
        return { id, resources: [{ kind: 'dir', path: '/repo/good' }], createdAt: timestamp, updatedAt: timestamp }
      },
    },
  ))
  assert.deepEqual(scopes.map((scope) => scope.id), ['good'])
  assert.deepEqual(calls.filter(([method]) => method === 'require'), [['require', 'env-good']],
    '坏工作区在 mainDirectory 失败后不应再进入 require')
})

test('没有 DSH 0.4 的 environments 时返回空，不偷读旧 Workspace.path', () => {
  const legacy = {
    list: () => [{ id: 'w1', title: '旧工作区', path: '/repo/old' }],
  }
  assert.deepEqual(readWorkspaceScopes(legacy), [])
  assert.deepEqual(readWorkspaceScopes(undefined), [])
  assert.deepEqual(readWorkspaceScopes(null), [])
})

test('registry.list 抛错或返回非数组时返回空', () => {
  const environments = { mainDirectory: () => '/repo/a', require: () => ({ resources: [] }) }
  assert.deepEqual(readWorkspaceScopes({ list: () => { throw new Error('boom') }, environments }), [])
  assert.deepEqual(readWorkspaceScopes({ list: () => null, environments }), [])
})
