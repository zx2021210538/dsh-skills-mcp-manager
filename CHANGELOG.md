# Changelog

## 0.7.0 — 只支持 DSH 0.4：工作区改用环境目录模型，PTC 工具数改用注册账本

> 破坏性变更：`engines.dsh` 从 `>=0.2.0-0` 收紧为 `^0.4.0-rc.1`，不再支持 DSH 0.2 / 0.3。升级后需重启 DSH 让新 Host 生效。

### 改动

- **工作区按环境里的目录展开。** DSH 0.4 的 `Workspace` 不再有 `path`，目录属于 `defaultEnvironmentId` 指向的环境。新增 `src/workspaces.js` 作为唯一读取 `workspaceRegistry` 的边界：对每个工作区读取 `environments.mainDirectory` 与环境的 `resources`，把每个目录展开成一条项目作用域；主目录沿用工作区标题，附加目录显示为 `标题 · 目录名`。`/runtime.workspaces`、技能扫描/写盘根、治理快照都使用这份目录作用域，因此一个工作区有多个目录时每个目录都能作为 MCP 作用域与技能落点。坏环境只跳过自己，不拖垮整张列表。
- 删除了旧的 `Workspace.path` 读取与 `configuredWorkspaces()`，不再保留旧 DSH 兼容分支。
- **PTC 预设下项目级 MCP 服务器的工具数不再读错。** 状态徽标的工具数改由工具注册账本维护：过滤器放行一个注册时加一笔，原始 disposer 释放时减一笔（同一工具在多个 agent 作用域注册按副本计数）。不再依赖 `ctx.tools.getAll(agent)` 的根视图——PTC 根只暴露程序入口，会把已连接的服务器错算成 0 个工具。工具清单本身继续来自“服务器报过什么”的账本 ∪ 注册表视图。
- 冒烟夹具与 `scripts/host-smoke.mjs` 的假 `workspaceRegistry` 改为 0.4 的 `defaultEnvironmentId + environments` 形状，并新增目录作用域断言；`test/workspace.scopes.test.mjs` 覆盖单目录、多目录、空标题、重复目录、坏环境与非数组/抛错的 registry。

### 验证

- `npm test`：**795 项（790 通过 / 5 项按平台跳过 / 0 失败）**。
- `npm run smoke`（DSH 0.4.0-rc.1 解包运行时，`DSH_APP_NODE_MODULES` 指向实际 0.4.0-rc.1 包）：Host 冒烟通过，包含工作区目录作用域、`currentWorkspace` / `currentWorkspaceRoot`、工具过滤与 7 条路由。
- `npm run build`、`npm run check`、`npm run check:names` 通过。

## 0.6.12 — Skills 范围条：单个按钮宽度上限收紧到 8rem

> 0.6.11 把范围条里单个工作区按钮的 `max-width` 设为 `18rem`（288px）。在真实 DSH Web 里看还是偏宽：长路径按钮能占掉 960px 内容列的三成，把短按钮挤到后面几行。先后试了 `10rem`（160px）与 `8rem`（128px），最终定 **8rem**：同一组 13 个工作区从 3 行收到 2 行；长标签更早省略，完整路径仍通过 `title` 悬停可见。纯 CSS 改动，不动选择逻辑。

### 改动

- `.smp-segmented > button.smp-segment`：`max-width: min(100%, 18rem)` → `min(100%, 8rem)`；其余（`display: block; width: auto; min-width: 0; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis`、原有 `white-space: nowrap`、`title`）不变。
- 同步更新样式回归测试断言。

### 验证

- `npm test`：**785 项（780 通过 / 5 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names`、`npm run gate` 通过。
- 真实 DSH Web（0.3.0-rc.2，临时 `DSH_HOME` / profile，13 个假工作区）：Skills 页 14 个范围按钮（全局 + 13 个工作区）在 1370×900 下排成 **2 行**，单按钮最大宽度 **128px**，13 个长标签被省略，横向溢出 0；标题 / 总账 / 范围条左边界同为 345px，范围条宽 960px。

## 0.6.11 — Skills 范围条：工作区多时换行、长标签省略（issue #6）

> Skills 页「模型可见」总账条下面的范围选择条，登记的工作区一多就被排成一条单行、一路顶出 960px 内容列，右侧按钮被窗口边缘裁掉；单个按钮也没有宽度上限，长路径让按钮更宽。纯样式改动，不动任何选择逻辑。

### 改动

- `.smp-segmented` 增加 `flex-wrap: wrap; min-width: 0; max-width: min(100%, 960px); box-sizing: border-box` —— 与渲染代码注释里「工作区多时允许换行」的设计意图对齐。
- 新增 `.smp-segmented > button.smp-segment` 规则：`display: block; width: auto; min-width: 0; max-width: min(100%, 18rem); box-sizing: border-box; overflow: hidden; text-overflow: ellipsis`；原有 `white-space: nowrap` 与按钮的 `title={path}` 保留，长名称/路径被省略时悬停仍可看全。
- **不动通用的 `.smp-segment`**：MCP 导入卡片用同名 class 做容器（`.smp-segment > button` 是它的按钮组），新规则只作用于范围条里的按钮（带 `.smp-segmented` 父级限定）。
- 不改工作区选择逻辑（嵌套目录导致显示完整路径的问题按 issue 里的建议另行处理）。

### 验证

- 新增样式回归测试（`test/styles.panel.test.mjs`）：钉住换行 / 宽度约束 / 单行省略，并确认 MCP 导入卡片的 `.smp-segment` 容器与 `.smp-segment>button` 未被波及。
- 无头 Chrome 用面板同一份 CSS + 13 个按钮（含长中文、长路径）实测：1370×487 下排成 2 行、范围条宽 960、无横向溢出、3 个长标签省略、单按钮最宽 288px；360px 窗口下 4 行、仍无横向溢出。
- `npm test`：**785 项（780 通过 / 5 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names`、`npm run gate` 通过。

## 0.6.10 — 适配 DSH 0.3.0-rc.1 / rc.2：Host 启动失败、路由 400、工具清单读不到（issue #5）

> DSH Desktop `0.3.0-rc.1` 起，插件 0.6.9 能安装、显示启用，但 Host 初始化失败
> （`fiberPhase: failed`，`cannot get property "root" without inject`）。这是三层叠加的不兼容：
> (1) Cordis 4 的上下文 API；(2) Connection 的准入 API；(3) `dsh-tools` 的注册表接口。
> 只修第一层，fiber 能活、路由还是全 400；再修第二层，MCP 卡片的工具区仍读不到。
> 本版三层一起修，并**保留对旧 DSH（0.2.x）的兼容**。升级后需重启 DSH 让新 Host 生效。

### 1. 不再读 `ctx.root`（fiber 启动失败）

- Cordis 4（DSH 0.2.2-rc.2 起）用 `ctx[Context.root]`（`Symbol.for('cordis.root')`）取代
  `ctx.root`；在插件 fiber 里读旧属性会抛 `cannot get property "root" without inject`。
- 插件的 `rootScope` 心跳字段原先在 `apply` 末尾 `ctx.effect(() => tick())` 的同步首跳里求值，
  于是异常发生在 apply 阶段 → 整条 fiber failed → 路由、技能 provider、项目级挂载全部回滚，
  表现是「面板整页没有数据」。
- 现在 `src/context-root.js` 的 `isScopedContext(ctx)` 只读 symbol；旧 Cordis 没有这个 symbol
  就是 `false`（它只进心跳文件，不影响功能）。不再触碰旧 `ctx.root`。

### 2. 路由准入：不再调用被移除的 `connection.requestRejection`

- DSH 0.2.2-rc.2 起 Connection 移除了 `requestRejection`，准入改由 `webServer.register` 的
  `auth` 策略（默认 `required`）决定。插件把它当所有 Host 路由的第一道守卫，0.3.0 上每条
  路由都在 handler 里抛 `TypeError: ctx.connection.requestRejection is not a function`，
  面板读到错误响应（表现为 HTTP 400、状态未知、Skills 全 0）。
- 新增 `src/web/requestRejection.js` 兼容层：`requestRejection` 存在就照旧调用（旧 DSH 的
  跨站检查不变），不存在就返回 `undefined`（新 DSH 已由 Host 准入）。9 处调用全部改走它。
- OAuth 回调路由显式声明 `auth: 'anonymous'`（授权服务器跳转过来没有面板会话；旧 DSH 忽略
  该字段）。其余路由保持默认的 `required`。

### 3. 工具清单：`schemas(scope)` → `getAll(scope)`

- 0.3.0 的 `dsh-tools` 重构移除了 `ctx.tools.schemas(scope)`，等价读取是 `getAll(scope)`
  （返回 `ToolDefinition[]`，同样带 `name` / `description`）。
- `toolsByServer()` 与 `liveToolNames()` 现在「`getAll` 优先、`schemas` 其次」，两者都没有才
  报 `api-missing`。下游的分组/排序/最长前缀归属逻辑不变。

### 4. 冒烟与测试补强：让这类问题下次能在本地冒烟里现形

- 假 ctx 改成模拟 Cordis 4 的 Context Proxy：读未知字符串属性抛同款
  `cannot get property "x" without inject`（普通对象字面量只会返回 undefined，所以 `ctx.root`
  曾一路活到用户机器上才炸）。新增真实 Cordis 4 探测：确认旧 `ctx.root` 会抛、
  `isScopedContext` 用 symbol 不抛。
- 冒烟的 connection 桩改为 0.3.0 的真实形状（没有 `requestRejection`），并断言 OAuth 回调
  路由的 `auth === 'anonymous'`、其余路由没有误声明匿名。
- 新增 `test/contextRoot.test.mjs`、`test/web.requestRejection.test.mjs`；`tools.inventory`
  与 `mcp.filter` 测试补了只有 `getAll()` 的注册表路径。

### 验证

- `npm test`：**783 项（778 通过 / 5 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names`、`npm run gate` 通过。
- Host 冒烟对两个运行时都通过：旧 `0.2.2-rc.3` 与当前 `0.3.0-rc.2`（真 Cordis 4 探测生效）。
- 用解包出来的 0.3.0-rc.2 运行时起了一个临时 profile 的真实 `dsh web`（全新 `DSH_HOME`，装上本版）：
  心跳文件是完整形状（含 `rootScope: true` / `migration` / `lastOp`，证明 tick 在跑、fiber
  active）；带 token 换 cookie 后 `GET /dsh-skills-mcp-manager/runtime` 返回 200，`serverToolsError`
  为空（`getAll()` 读取成功），技能治理快照正常；未认证访问返回 401。

## 0.6.9 — 条目级软链 / Junction 的技能也进面板

> 0.6.8 修好了「同一份技能经根级别名出现在两个来源」；但**条目本身**是软链时（例如
> `~/.claude/skills/foo` 指向仓库里的技能目录），扫描会把它当"不是目录"跳过：模型那边由 DSH
> 原生 provider 跟进去照样能调用，面板里却没有这一行——不能启停、也不计数。这一版补上。
> 升级后需重启 DSH 让新 Host 生效。

### 1. 扫描跟随条目级软链（与 DSH 原生 provider 一致）

- `readdir` 对软链报 `isSymbolicLink`（既不是目录也不是文件），原来这种条目被直接跳过。现在
  会 `stat` 跟随链接，按目标类型当作技能目录或平铺 `.md` 处理。
- **断链**（目标不存在）跳过，不影响同目录里其它技能；一次扫描不会因为一个坏链失败。
- 条目是软链时用它自己的真实路径参与去重：两个目录软链到同一份技能，仍然合并成一个技能
  （启停取并集，与 0.6.8 的根级别名同一套规则）。
- 成本：只有软链条目多一次 `stat`；普通条目仍是零额外调用（不是逐文件 `realpath`）。

### 2. 面板与模型的技能列表重新对齐

- 面板的磁盘列表（`/runtime.skills`）与模型侧的候选现在都能看到软链技能，不再出现
  「模型能用、面板里找不到、也关不掉」。
- README 的「已知边界」里删掉了这条限制；`customSkillDirs`（rank 300）与 runtime 技能（250）
  仍是已知边界（无法可靠接管，原因见 `src/skills/modelView.js`）。

### 验证

- `npm test`：**771 项（766 通过 / 5 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names`、`npm run gate` 通过。
- Host 冒烟（真实 DSH 运行时）新增条目级 Junction 夹具：面板磁盘列表与 provider 候选都能看到该技能。
- 新增 `test/skills.discoverLinks.test.mjs`（软链目录 / 断链 / 平铺 md / 两个来源同一目标）与
  `test/skills.modelView.test.mjs` 里的「条目级软链合并」用例。

## 0.6.8 — 目录别名与同名覆盖：修掉「面板说启用、模型说不可用」（issue #4）

> 起因是 issue #4：`~/.agents/skills` 是指向 `~/.claude/skills` 的 Windows Junction，停用
> Claude Code 来源后，Shared Agent 分组里同一份技能显示启用，模型却回
> `is not available for model invocation`。根因不在别名本身，而在「影子候选」的范围没收敛。
> 升级后需重启 DSH 让新 Host 生效。

### 1. 同一真实文件只算一个技能（Junction / symlink / 路径别名）

- 扫描时记录每条技能的 `realPath`；`src/skills/modelView.js` 按它分组，同一真实文件的多个来源
  折成**一条**候选，启停取并集 —— 任一来源启用就可用。面板仍按来源分行展示（两个根要能分别管）。
- 之前的行为：两个来源各上报一条同名候选，宿主按 rank 去重（`compareIndexedCandidates`：rank
  升序 → 上报顺序 → 按名字去重，**不看 invocation**），停用那侧（`claude` rank 450）赢过启用
  那侧（`user-agents` rank 499），技能被静默屏蔽。
- 反向同样修好：停用 Shared Agent、启用 Claude Code 时，那份技能仍然可调用。

### 2. 影子候选只为盖住 DSH 原生 provider

- 影子候选（同名 + `invocation:false` + rank−1）的职责只有一个：让原生 provider 在
  100/200/400/500 报出的同名条目也变成不可调用。**外部目录只有本插件列**，停用时上报影子
  完全是副作用 —— 它会按名字压掉别的来源里同名（但文件不同）的技能。
- 现在外部来源停用直接不发候选；原生根停用照旧发影子。两个原生根指向同一文件、只停用其中一个
  时，也按并集继续可用（`399` 的候选同时盖住原生 400 与 500）。
- 仍有一个固有取舍：原生根的停用**必然**压过同名的外部技能（要盖住 400/500，rank 就必须比
  450 小）。这种情况不再静默 —— 卡片会标注「被「X」覆盖」，见下一条。

### 3. 面板计数与模型同一口径（`/runtime.skillGovernance.modelView`）

- Host 现算并按作用域发布 `counts`（`all` / `global` / 各项目根）与 `shadowedBy`（哪条被谁覆盖）：
  口径与 provider 候选**同一份规则**，`visible` 就是模型实际能调用的技能数，四种数自洽
  （`visible + shadowed + disabledSelf + disabledSource === total`）。
- **分桶顺序**：先看自己是否停用（技能停用 / 来源停用），再看名字被谁拿走（同名覆盖）。停用的
  行不该标成「被 X 覆盖」—— 它的问题是停用，而且 X 的优先级往往比它低（重新打开那个来源就赢
  回去），提示方向会反。`shadowedBy` 只标「启用却输掉」的行。
- **每个范围的数据集与 provider 相同**（`global ∪ 该范围`），`total` 只算「在该范围里至少有一
  行」的真实技能。否则项目把全局技能目录用 Junction 引进来时，会算出「面板可见 0、模型能调用」。
- 面板直接读这份数（旧 Host 回退到本地估算）；卡片上的「被「X」覆盖」也改用宿主算出的胜者。
- 「共 M 个」按**真实技能数**计：同一文件经两个来源出现只算一个，避免把别名算成两个技能、再
  从「可见」里无理由地扣掉一个。
- 顺带修掉一个统计错误：本地估算只按「启用的行」挑胜者，算不出「停用的影子压掉启用候选」，
  于是出现面板「可见 1」而模型可用 0 —— 正是 issue #4 里那个误导人的数字。

### 4. 实现细节与体积

- `realPath` 按**来源根**解析一次（不是每个文件一次同步 `realpathSync`）：100 个技能时省掉
  每次扫描约 20ms 的事件循环阻塞；条目级软链本来就被扫描过滤掉，所以对能扫到的行等价。
- 普通行不携带 `realPath`；`/runtime.skills`（面板的磁盘列表）不再带这个字段，客户端也不需要。
- 已知边界（写进 README）：官方 `customSkillDirs`（rank 300）与 runtime 技能（250）没有建模，
  把外部目录配进官方 provider 会绕开面板的启停；条目级软链技能面板看不到。

### 验证

- `npm test`：**766 项（762 通过 / 4 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names`、`npm run gate` 通过。
- Host 冒烟（真实 DSH 运行时）新增：目录别名夹具（`claude` 停用 + `user-agents` 指向同一真实目录）
  仍然只上报一条候选且可调用、rank 取 499；`modelView` 存在、可见数与 provider 候选一致、计数自洽。
- 新增 `test/skills.modelView.test.mjs`（分组/并集/影子/计数/真实 Junction 端到端）与
  `test/client.modelCounts.test.mjs`（面板读宿主口径、标注覆盖关系）。

## 0.6.7 — 收尾 0.6.6 的两处边界：默认根必须在下拉选项域内、agent 增删后快照立刻失效

> 0.6.6 发布后复查发现的两个边界问题；不改变 0.6.6 的三项主体修复。升级后需重启 DSH。

### 1. 技能默认工作区不再给出「下拉里不存在」的值

- `currentWorkspaceRoot` 原来直接取 live cwd 的项目根。如果会话的 cwd 不属于任何**已注册**工作区
  （例如带自定义 cwd 的会话，或工作区从注册表删除后重开），这个根不在「技能工作区」下拉的选项里：
  浏览器把下拉显示成空选中，对话框内部却已经有值，「将写入 …」也照样显示那个路径 —— 用户以为
  没选，点创建却写过去了。
- 现在 `currentWorkspaceRoot` 只在根同时出现在 `runtime.workspaces[].root` 里时才发布（`singleListedRoot`），
  域外一律留空，让用户在下拉里选或手填「自定义路径…」。

### 2. agent 创建/移除时立刻清掉技能快照的 1 秒 memo

- `governanceSnapshot` 有 1 秒缓存，而它扫哪些根取决于当前 live agent 的 cwd。新 agent 的 cwd 如果
  带来一个新的项目根，它第一次 `provider.list({cwd})` 可能还拿到没扫过该根的旧快照：那个根下
  **被停用**的技能不会上报 `invocation=false` 的影子候选，原生 rank 100/200 的候选就赢了 ——
  面板说已停用、模型却能调用。
- 在 `attachAgent` / `detachAgent` 里清掉快照 memo。DSH 的目录缓存按 `(cwd, scope, revision)` 分键，
  新 agent 的 scope 是新的、缓存必 miss，清这一层就足以让它第一次读取看到正确的根。

### 3. 文档与测试的准确性

- 更正 provider 失败回退的语义说明：清空后返回空列表对「停用」是 **fail-open**（原生候选会赢），
  选它是因为下一次成功读取能自愈，而不是「fail-closed」。
- `skills.providerScopes` 的 mock 快照补上 `scope` 并带 `cwd` 调用，测的是生产形状而不是 legacy 分支。
- 新增 `singleListedRoot`、`singleWorkspaceForCwds` 的用例；`host.workspaceDefaults` 增加
  「agent 增删要清快照 memo」的接线断言。

### 验证

- `npm test`：**747 项（743 通过 / 4 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names`、`npm run gate` 通过。
- Host 冒烟（真实 DSH 运行时）仍通过，含项目级技能按 cwd 过滤与 `currentWorkspace` / `currentWorkspaceRoot` 断言。

## 0.6.6 — 技能作用域与默认工作区：跨工作区泄漏、猜错项目、静默漏扫

> 三条都是「面板与模型看到的世界不一致」的问题：项目级技能泄漏到别的项目、多会话时默认目标
> 指错项目、工作区多了以后一截工作区从面板消失。升级后需重启 DSH 让新 Host 生效。

### 1. 项目级技能在模型侧按会话 cwd 过滤（不再跨工作区泄漏）

- 背景：治理 provider 挂在 global 层，快照又是跨工作区的（面板要管理所有工作区）。DSH 会把
  global 层的候选并进**每个** agent 的目录，于是 A 工作区的项目级技能也出现在 B 工作区会话的
  模型目录里 —— 模型可能照着别的项目的指令行事。
- 现在 `provider.list()` 用 DSH 传进来的 `cwd` 解析项目根（与 `dsh-skill-filesystem` 的
  `findProjectRoot()` 同一规则：最近的包含 `.git` 的祖先，没有则 cwd），只列本项目根下的项目级
  技能；用户级（`~/.dsh`、`~/.agents`）与外部 Agent 目录仍然对所有会话可见。
- 没有 `cwd` 时不列项目级技能 —— 与 DSH 原生 provider 在没有 cwd 时不读项目根的行为一致。
- 停用语义不变：被停用的项目级技能仍在自己项目里以 `invocation: false` 列出（面板要显示
  「已停用」），只是不再出现在别的工作区。
- 快照失败回退改为持有**未过滤**快照、按调用方 cwd 再过滤：同一个 provider 实例要服务多个
  agent，缓存过滤后的结果会把上一个工作区的技能端给另一个工作区。

### 2. 默认工作区不再「取第一个会话」

- `/runtime` 新增 `currentWorkspaceRoot`；`currentWorkspace` 不再是「第一个 live agent 的 cwd
  归一化」：所有 live 会话覆盖到同一个已注册工作区时给它的**注册表路径**，所有 live 会话归一化
  到同一个项目根时把该根给技能默认值。多个工作区同时活跃时两个字段都留空。
- 默认目标留空后：MCP 添加对话框回到「全局」，技能对话框回到「请选择工作区」，由用户自己选 ——
  比替用户猜一个项目更安全（猜错的后果是服务器挂到了别人 scope、技能写进了别的工作区）。
- MCP 的默认作用域改用注册表路径（按路径前缀匹配），不再误用 Git 根把作用域放大到整个仓库；
  技能的默认目标用项目根（与写盘时的 `projectRootOf` 归一化一致）。

### 3. 扫描不再静默截断 12 个项目根

- 原来 `refreshGovernance` / `refreshDiscovered` 只扫前 12 个项目根（按 agent 顺序、再按注册表
  顺序）。超过 12 个根以后，那些工作区的技能**从面板整段消失**：不能预览、不能改名、不能启停，
  也没有任何提示；而模型侧的 provider 用的仍是完整列表 —— 面板与模型各说各话。
- 现在两处都接收完整的项目根列表（去重与归一化收敛到 `src/skills/roots.js`）。代价只是每个
  不存在的根一次 ENOENT；注册表里的根数量由用户决定，漏扫的代价比多扫两个目录贵得多。

### 验证

- `npm test`：**745 项（741 通过 / 4 项按平台跳过 / 0 失败）**；`npm run build`、`npm run check:names` 通过。
- Host 冒烟（真实 DSH 运行时）新增：项目级技能只在自己的 cwd 下对模型可见、别的项目看不到、
  没有 cwd 时不列；`/runtime` 的 `currentWorkspace` 是注册表路径、`currentWorkspaceRoot` 是项目根。
- 新增回归测试：`skills.roots.test.mjs`、`skills.providerCwdScope.test.mjs`、
  `project.workspaceForCwd.test.mjs`、`client.workspaceDefaults.test.mjs`、
  `host.workspaceDefaults.test.mjs`。

## 0.6.5 — Host 错误码化：六种语言的错误/结果消息

> 0.6.4 的 i18n 只覆盖客户端静态文案；Host 生成的错误/结果仍是中文。这一版把 Host 响应面
> 全部改成「稳定错误码 + 参数」，客户端按当前语言映射。升级后需重启 DSH 让新 Host 生效。

### 1. Host 协议：code + params，中文 reason 兜底

- 新增 `src/errors/codes.js`：110 个错误码 → 中文模板；模板同时是 i18n 键。
- Host 失败响应统一为 `{ ok:false, code, params, reason }`；`params` 只放名字/路径/HTTP 状态
  等技术值，`reason` 继续生成中文，兼容旧客户端。
- 覆盖 130 处响应面：自更新检查、导入扫描、技能写盘/导入/回收站、GitHub 仓库安装/更新/回滚、
  MCP 行/重连、分类、OAuth、patch 读写等；`docs/ERROR-CODES.md` 有完整清单与迁移规则。

### 2. 客户端按 locale 渲染 Host 消息

- 新增 `lib/src/host-error.js` 的 `hostErrorMessage()`：优先用 code 查模板 + params，未知 code
  回退 `reason`/`detail`；所有面板展示点（重连、删除、启停、导入、仓库、市场、更新检查、
  OAuth 失败文案）都切到它。
- HTTP 失败响应也会解析 Host 的 JSON 错误体（`failureFromResponse`），不再只显示 `HTTP n`。

### 3. 六语词典：+108 条错误模板

- `lib/locale/{en,ru,zh-TW,ja,ko}.json` 各 453 个键（原 345 + 新增 108 个唯一模板；
  「当前环境没有 fetch」等既有键不重复添加）。
- 新增 `test/locale.coverage.test.mjs`：每个错误模板必须在六种语言里都有译文且占位符一致；
  六种词典键集合必须完全一致。
- 新代码/新错误消息必须同时补六种词典，CI 会挡住漏翻。

### 验证

- `npm test`：**723 项（719 通过 / 4 项按平台跳过）**；`npm run build`、`npm run check:names`
  全绿。
- 错误码表、词典覆盖率、客户端 `hostErrorMessage` 均有单测；Host 侧转换不改变旧 `reason`
  字符串，回归测试全绿。

## 0.6.4 — 面板六语 i18n：按需词典 + Intl 复数 + 三种新语言

> 客户端与 Host 都有改动：客户端新增语言加载器，Host 新增 `/locale` 路由。升级后需重启
> DSH 让新 Host 生效；面板语言跟随 DSH 全局语言（设置 → 通用设置 → 语言）。

### 1. 新增 zh-TW / ja / ko，覆盖六种语言

- 面板文案支持简体中文（源语言）、English、Русский、繁體中文（台灣）、日本語、한국어。
- `zh`/`en` 是 DSH 内置语言；其余四种由插件用 `ctx.locale.addLanguage()` 注册为 language
  pack，只在插件启用时出现在语言列表里。中文回退链是 `zh-TW → zh → en`，缺译先回中文。
- 翻译词典已完整覆盖客户端 345 条词条；Host 侧错误消息（OAuth/导入/更新）仍为中文，
  留给后续把 locale 传进 Host。

### 2. 词典改成按需加载，不再进客户端 bundle

- 唯一数据源是 `lib/locale/<id>.json`；Host 新增 `GET /<NS>/locale?lang=<id>`（白名单 +
  连接守卫 + 只读），客户端只取「当前语言 + en 回退」，注册后由 locale revision 驱动重渲染。
- 客户端 bundle 从 385 KB 降到 **272 KB**；以后加语言不再线性增大 bundle。
- 中文不再需要词典文件：en 到达后用它的键生成 identity 词典（key === value），保证内置
  zh 的 `zh → en` 回退不会把中文界面翻成英文。

### 3. 复数规则改用 Intl.PluralRules

- 手写的「英文 2 形态 / 俄语 3 形态」换成 `Intl.PluralRules(locale)`，按整数计数实际出现的
  `one/few/many/other` 类别选形态；日/韩/繁中为单形态。加语言时只要按类别顺序写 `|` 分隔
  的形态，测试会校验形态数与类别数一致。
- 处理了俄语 `other`（只用于小数）与整数词典三形态的差异；小数落在整数类别之外时退回最后
  一个形态，不抛错。

### 4. 翻译质量与贡献流程

- 修正历史遗留：en/ko 词典里两个含换行的示例值此前是字面 `\n`（界面显示反斜杠+n），改为
  真换行；`其中的` 这一小段硬编码中文改走 `t()`。
- 新增 [`CONTRIBUTING-i18n.md`](CONTRIBUTING-i18n.md)：词典格式、复数形态顺序、新增语言要
  改哪几个文件、母语者 review 要求。README 增加「界面语言」一节。
- 测试从 700 增加到 **712 项（708 通过 / 4 按平台跳过）**：词典键集合/占位符/复数形态、
  语言加载与切换、Host `/locale` 路由（含未知语言 404、非 GET 405、连接守卫）。

## 0.6.3 — 更新检查与市场安装源对齐（npm 优先）

> 运行时改动只在 Host 半（`src/update.js`）；客户端 UI 不变（只改版本号）。升级后需重启 DSH
> 让新 Host 生效。

### 1. 更新检查改读 npm registry latest

- 顺序固定为：**npm registry 的 latest** → GitHub Release `releases/latest` 的 tag →
  `main` 分支的 `package.json`。
- 原因：插件市场的安装/升级走的就是 npm 上的这个包，所以「检查到的新版本」永远是可安装的版本；
  npm registry 读接口不需要认证，也没有 GitHub 匿名 API 的每小时限流。GitHub 在不稳定的网络下
  不可达时，旧实现会直接显示「检查更新失败」——现在 npm 可达（用户装插件的前提）就能给出结论。
- 结果里仍带 `url`：正常指向 GitHub Releases 页面/该版 Release，UI 的「发布页」链接不变。
- 回退链保证「GitHub 能读、npm 暂时读不到」时也不会误报失败；三条都失败时把各自原因一并显示。

### 2. 市场条目改为 npm-only（不再 pin tarball）

- 条目移除 `tarball` 字段：版本、安装命令都由市场从 npm 自动取。这样以后每次发版不需要再改
  条目/提 PR；`tarball` 也就不存在「版本 0.6.3、下载链接还停在 0.6.2」的错位。

### 验证

- `npm test`：700 项（696 通过 / 4 项按平台跳过）；`npm run check:names`、`npm run build` 全绿。

## 0.6.2 — 归因与市场条目：点名 fork 来源，声明与上游不能同装

> 纯文档 / 元数据版本（运行时代码只改了显示的版本号）。

### 1. 市场条目修正（awesome-dsh-plugin PR #9248 review）

- 维护者指出条目描述没有点名 fork 来源。现在描述开头明确写出：本插件 fork 自
  **`j62268781-alt/dsh-skills-mcp-manager`**（MIT，基线 `d185e88` = 其 `0.5.6` 发布版），
  并说明两者注册**同一个插件 id**，**不能同时安装**（后装的那份会替换另一份）。
- 描述同时改为逐项列出相对基线新增的能力（无损 `!!js` 写回、保存闸门式工具过滤、跨 10 个外部
  Agent 目录的技能治理与真正的模型侧启停、分类/回收站、仓库安装更新回滚、导入、在线市场、
  工作区视图、侧栏面板、双主题修复、自有 Releases 更新检查），避免被当成上游条目的简单重复。
- 条目 tarball 指向本版 `v0.6.2` 的 Release 资产。

### 2. 仓库内的归因与测试口径

- `FORK.md` / `README.md` 写明上游仓库链接、基线版本与「不能同装」；`LICENSE` 保持 MIT
  （上游同样 MIT，版权与许可声明原文保留）。
- `test/pluginIdentity.test.mjs` 的口径从「全仓不得出现上游标识」调整为「上游标识只允许出现在
  归因文件 `FORK.md` / `README.md` / `docs/market-entry.yml`，代码、`package.json`、
  `cordis.patch.yml` 等一律清零」——既有自有身份约束不变，同时满足市场条目的署名要求。

### 验证

- `npm test`：700 项（696 通过 / 4 项按平台跳过）；`npm run check:names`、`npm run build` 全绿。
- 发版后由 `publish.yml` 用 OIDC Trusted Publishing 自动发 npm（带 provenance），
  Release 资产上传 tgz。

## 0.6.1 — npm 发布 + Trusted Publishing；README 截图；市场条目就绪

> 运行时代码只改了显示的版本号，主要是发布链路与文档。

### 1. npm 包与自动发布

- 包已发布到 npm：<https://www.npmjs.com/package/dsh-skills-mcp-manager>。
  `0.6.0` 是首个手动版本（npm 要求包先存在才能配可信发布），从本版起由 CI 自动发布。
- `.github/workflows/publish.yml` 改用 **npm Trusted Publishing（GitHub OIDC）**：
  `id-token: write` + `npm publish --provenance --access public`，仓库里**不存任何 npm token**；
  npm 页面会显示 “Built and signed on GitHub Actions”。
- npm 包的 Publishing access 已设为最严格档：**禁止 bypass-2FA token 发布**。
- 发布流程仍然是「发一个 GitHub Release」：校验 tag 与版本一致 → build/门禁 → 打包并上传
  Release 资产 → OIDC 发 npm；同一 workflow 对「该版本已在 npm 上」幂等，重跑不会红灯。

### 2. README 截图

- 新增三张离线渲染截图（`docs/images/`）：MCP 面板、工具过滤、技能面板，README 直接展示。
- 修复 `scripts/screenshots.mjs` 两个从没跑通过的问题：只捕获 `settings.section`（原来被侧栏
  注册覆盖成没有 `inject()` 的条目，整页空白）、离线页补上 `/runtime` 样例数据与治理夹具；
  技能页会展开来源分组后再截图。

### 3. 插件市场

- `docs/market-entry.yml` 补全为可直接提交的条目（`category: ui`、`tarball` 指向 Release 资产、
  中英双语描述）；`screenshots.json` 登记三张截图，供市场条目展示。

## 0.6.0 — 自有身份 + 发布到自有 GitHub 仓库；插件更新接自有 Releases

> **重启 DSH**（Host 半改了）+ 刷新页面（Client 半改了）。装过旧包的，先把旧包名从 profile
> 的 `dsh.profile.bundles` 与 `dependencies` 里摘掉，再按新版 tarball 安装。

### 1. 自有身份与发布仓库

- `package.json`：`name` → **`dsh-skills-mcp-manager`**（无 scope），`version` → **`0.6.0`**；
  `author` 不再声明上游作者；`repository` / `homepage` / `bugs` 指向
  <https://github.com/zx2021210538/dsh-skills-mcp-manager>；`publishConfig` 保留。
- 同步：`cordis.patch.yml` 的 bundle `name`、客户端 `__ModuleLoader__.load({ id })`、
  `src/update.js` 的 `PACKAGE_NAME` / `REPOSITORY`、部署/打包脚本里的 profile 路径、
  `verify-served.mjs` 的匹配串、README / FORK / docs / 测试里的全部命令与链接。
- Host 行 id（`dsh-skills-mcp-manager`）、settings 命名空间、HTTP 路由前缀都没变——
  变的只是**包名这一层**，所以 profile 里的旧数据不需要迁移。
- 安装走 **GitHub Release 里的 `.tgz`**（桌面端在「设置 → 插件 → 安装本地包」选中即可；
  命令行用 `dsh plugin --profile <name> add <release tgz URL>`）。首个 Release 为 `v0.6.0`。

### 2. 「检查插件更新」重新启用，更新源 = 自有仓库

- `src/update.js` 改为读 **GitHub Releases**：`GET /repos/zx2021210538/dsh-skills-mcp-manager/releases/latest`
  的 tag 与本机版本比较；仓库还没有 Release 时退回读 `main` 分支 `package.json` 的 `version`。
  只回答「有没有新版」，不替换自己的文件（升级交给插件管理器/用户重装）。
- 面板侧 `UPDATE_SOURCE_READY = true`：按钮回来，点击发 `update-check`，显示
  「已是最新（0.6.0）」/「有新版本 x（本机 y）」，并给出这版 Release 的「发布页」链接；
  失败原因（网络 / HTTP / tag 缺失 / 版本号无法比较）写在区块里，不再静默。
- `publish.yml` 改为 GitHub Releases 工作流：发布 Release → 校验 tag 与版本一致 → build + 门禁 →
  `npm pack` → 把 tgz 上传到该 Release；npm 发布变成「有 `NPM_TOKEN` 才执行」的可选通道。

### 3. 暗色 / 亮色双主题对比度修复

- 用户实拍指出暗色下「选择 .zip 或 SKILL.md」文件选择框几乎融进背景。追查后确认根因不是单个样式：
  部分规则引用了主题里**并不存在**的 token（`--dsw-alias-separator` / `--dsw-alias-bg-elevated` /
  `--dsw-alias-bg-hover`），暗色下 fallback 落到 `transparent` 或过暗的 rgba。
- 因此做的是**全量审计**而不是补一处：把两套主题 token 抽出来核对引用，逐元素算文字/边界的对比度
  （WCAG AA 目标：文字 4.5:1、控件 3:1），再按主题里真实存在的表面/边框/文字 token 统一修正；
  覆盖按钮、输入框、下拉、文件选择框、状态点、chip/tag、分段控件、菜单、弹窗、空状态。
  只改样式，行为与亮色观感（参考图）不变。

### 4. 技能「停用」在模型侧真正生效

- 原实现只在 **global 层**注册 skills provider，靠 `rank = 原生 − 1` 的同名候选盖住原生条目。
  DSH 0.2.1 把原生 `skill-filesystem` 从宿主层挪进了每个 **agent preset 的 scope**，而宿主合并规则是
  「更近的 scope 层同名条目直接胜出，rank 只在同层决胜」——于是我们的候选在“层”上就输了：
  面板显示来源/技能已停用，模型端却仍能列出并调用。
- 现在同一份 provider 会**同时注册进 root 与每个 agent 自己的 scope**（apply 时覆盖已存在的 agent，
  `agent/created` / `agent/disposed` 处理增删，面板改策略时两层缓存一起失效，插件卸载时全部释放）。
  停用后 `skill` 工具加载该技能会失败，重新启用即恢复。

### 验证

- `npm test`：见本轮 commit 的 CI 结果（`test/*.test.mjs` 全量）；`npm run check:names`、`npm run build`、
  Host 冒烟全绿。
- 新增 `test/pluginIdentity.test.mjs`（包名/版本/挂载 id/bundle patch/`PACKAGE_NAME`/仓库字段 +
  全仓自有文件里不再出现上游标识）、`test/client.pluginUpdate.test.mjs`（按钮在、点击发
  `update-check`、结论/失败原因/发布页链接）与改写后的 `test/update.test.mjs`
  （GitHub Release → 版本比较；没有 Release 时退回 `package.json`；网络/HTTP/缺 tag 的原因）。
- 本地发版冒烟：`node -e "import('./src/update.js').then(m=>m.checkForUpdate({currentVersion:'0.6.0'})).then(console.log)"`
  应输出 `{ ok: true, latest: '0.6.0', updateAvailable: false, source: 'release', … }`。

## 0.5.52 — 【设计重构】右侧开关换成状态色标；技能页移除分类区块

> 纯客户端改动，**刷新页面即可**。

### 1. 一个技能只留一个操作控件

技能卡片原来左右各一个控件、干同一件事：左侧勾选框（多选，配合批量条启停）+ 右侧启停开关。
用户会问"我左边勾了到底生效没"。

现在：**左侧勾选框保持原样**（勾一个=单独启停，勾多个=批量启停），**右侧开关改成状态色标**：

| 颜色 | 含义 |
|---|---|
| 绿 | 启用中（已提供给模型） |
| 灰 | 未启用（不提供给模型） |
| 黄 | 被更高优先级的同名副本覆盖（这一份不生效） |

色标只表达状态，不再可点——动作在勾选框+批量条上。

### 2. 技能页移除分类区块

分类在方案 A 之后只剩"手工归类 + 筛选"，收益依赖逐个指派，而它最省力的用法（整类停用）已被移除。
区块从技能页摘除；**Host 的分类数据与指派关系原样保留**（不迁移、不清理），随时可加回。

### 验证

- `npm test` 658 项（654 通过 / 4 平台跳过 / 0 失败）——删掉 5 条测"已移除开关"的用例，
  新增 2 条测状态色标（绿/灰/黄、被覆盖为黄、卡片上只剩来源一个开关）
- `check:names`、`build`、Host 冒烟全绿

## 0.5.51 — 【设计重构 ③-2b】安装回执带「在技能页查看」

> 纯客户端改动，**刷新页面即可**。

装完技能后回执是「已安装 X → <路径>」，但路径是给人看的，不是给人点的。现在回执旁边有
**「在技能页查看」**：一键切到技能页、并把范围切到刚落点（全局或那个工作区）——否则装到工作区后
回技能页（默认看全局）还是找不到。

### ③ 还剩：让技能卡片成为一个技能的唯一入口

- 删掉「获取技能 → 已安装」区块（它与技能卡片重复）
- 把 更新 / 回滚 / 卸载 收进技能卡片的 `…` 菜单

这一项要重排「获取技能」页结构、并把仓库安装记录与磁盘上的技能对应起来，单独一版做。

### 验证

- `npm test` 662 项（658 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.50 — 修复：停用的来源不该"覆盖"别人；总账按范围分开报

> 纯客户端改动，**刷新页面即可**。

### 1. 停用的来源被误判为"覆盖者"（我的逻辑错误）

现象：`~/.agents/skills` 里的技能被标成「被「Claude Code」覆盖」，而 Claude Code 来源**根本没启用**
（开关关着、0/12、只读），模型实际用的就是 Shared Agent 那份。

原因：覆盖判定只按 rank 取最小者，**没看那份是不是生效的**。被停用的来源在 rank 上仍"赢"，于是
它被当成了覆盖者。

修法：**只有生效的（来源 ∧ 技能都开）副本才是候选**；被覆盖方也必须自己是生效的——自身停用时
不该说"被别人覆盖"。

### 2. 总账按范围分别报数

原来只有一句「模型可见 N / 共 M」。现在：

```
全局：共 8 个 · 生效 6 个｜「工作区 A」：共 5 个 · 生效 4 个｜合计：模型可见 10 / 共 19（被挡下 9：技能停用 2 · 来源停用 7）
```

用户要的是"我这个范围里到底什么情况"，一个笼统总数回答不了。

### 3. 明确不做折叠

按名字折叠会拆掉"按来源分组"——而按来源浏览（Claude Code 里有哪些、哪些没生效）本身就是用户
需要的能力。保留分组结构，同名副本继续用**标注**表达。

### 验证

- `npm test` 662 项（658 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.49 — 【设计重构 ③-2a】安装回执带完整落点

> 纯客户端改动，**刷新页面即可**。

设计评审第 6 条：市场里点安装只提示「已安装 xxx」，不给路径；而安装目标可能是某个工作区，
回到技能页（默认看全局）就会找不到 —— 用户只能怀疑安装失败。

现在回执写成 `已安装 <名字> → <完整路径>`（Host 返回 `path` 时）。旧 Host 不返回该字段也
不影响，只是没有箭头那半句。

### ③ 剩下的部分

- **删掉「已安装」重复区块**，把 更新 / 回滚 / 卸载 收进技能卡片的 `…` 菜单，让技能卡片成为
  唯一入口
- 回执上的「查看」跳转（切到技能页并把范围设为刚落点）

这两项都改「获取技能」页的结构，等用户看过本批观感后再做。

### 验证

- `npm test` 662 项（658 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build` 全绿

## 0.5.48 — 【设计重构 ③-1】动词统一：技能卡片上的「删除」改为「移入回收站」

> 纯客户端改动，**刷新页面即可**。

设计评审第 5 条：同一件事用了两个词 —— 「删除」和「卸载」**都是移进回收站**，而回收站里那个
不可恢复的动作叫「彻底删除」。三个词描述两个动作，用户分不清哪个能撤销。

第一小步：技能卡片上的按钮从「删除」改成 **「移入回收站」**，与它实际做的事一致（悬停提示原本
就写着"可以恢复"）。「彻底删除」保持不变，它确实是另一个动作。

### 还差（③ 的其余部分）

- 「已安装」区块与技能卡片重复，应删掉，更新/回滚/卸载统一收进技能卡片的 `…` 菜单
- 安装回执目前只给名字，应带完整落点并提供「查看」跳转

这两项会改动「获取技能」页的结构，适合单独一版做并单独确认观感。

### 验证

- `npm test` 662 项（658 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build` 全绿

## 0.5.47 — 【设计重构 ②-3】同名副本标注"被谁覆盖"

> 纯客户端改动，**刷新页面即可**。

同一技能可能在多个来源各有一份（`~/.dsh/skills/x` 与 `~/.claude/skills/x`）。DSH 按 rank 决胜
（**数值小 = 优先级高**），只有一份真正提供给模型；另一份的启停开关点了也不起作用 —— 但面板
把它们平铺成两行，用户以为自己控制了两份。

现在：

- 被更高优先级覆盖的那份，卡片上标注 **`被「用户 · DSH」覆盖`**（title 里说明原因）
- 该副本的启停开关**置灰**（不可点，因为它本来就不生效）
- 生效的那份保持可操作

### 关于"折叠"

评审建议把同名技能折叠成一行 `my-skill · 3 份（生效：用户 · DSH）`。这一版先做**标注**：
它解决了"点了没用却看不出来"这个实际困惑，且不动列表结构（折叠会改变分组语义与既有测试的
断言基础，适合单独一版做）。折叠已在待办里。

### 验证

- `npm test` 662 项（658 通过 / 4 平台跳过 / 0 失败）
- 新增契约测试：低优先级副本必须标注、且其开关为 disabled

## 0.5.46 — 【设计重构 ②-2】多选 + 批量启停（补回"整组操作"）

> 纯客户端改动，**刷新页面即可**。

方案 A 去掉分类开关后，"整组处理"不能再用「停用整个分类」实现，这一版把等价能力补回来：

- 每个技能卡片标题左侧多一个**选择框**（它只表示"选中"，不改任何状态，与右侧的启用开关是两件事）
- 选中任意数量后，总账行下方出现动作条：`已选 N 个技能` + 「批量停用」/「批量启用」/「清除选择」
- 批量操作**串行**发送每条技能策略（一条失败不影响其余），完成后清空选择

### 为什么是"多选"而不是"按分类整组"

分类已经降级为纯标签。用多选表达"这批技能一起处理"，比让分类承担策略语义更直白——用户看得见
自己选了哪几个，而不是"我关掉的这个分类下到底有谁"。

### 验证

- `npm test` 661 项（657 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.45 — 【设计重构 ②-1】分类降级为纯标签 + 「模型可见 N / 共 M」总账

> Host + 客户端都有改动，**需要重启一次**。

### 分类不再是一个开关（方案 A，用户拍板）

三层 opt-out（来源 ∧ 分类 ∧ 技能）叠加，用户算不出"到底生效没生效"——这是设计评审第 2 条。
分类本质是"给技能分组浏览"的辅助视图，不该成为第三个降级维度。

- 分类区的启停开关**移除**，分类只保留「给技能归类 + 按分类筛选」
- Host 的 `effectiveEnabled` 去掉分类项：**启用 = 来源 ∧ 技能**
- 状态文件里历史的 `categories[].enabled` 保留不删（回滚不丢数据），但不再参与判断
- 原来那条「停用分类 = 停用整组技能」的用例改成钉住新契约：停用分类**不影响**任何技能

### 总账：一眼看到模型实际能看到什么

技能页「按来源启停」顶部新增一行：

```
模型可见 42 / 共 58 · 16 个被挡下（技能停用 10 · 来源停用 6）
```

去掉分类开关后只剩两层，所以"被挡下"只有两种原因，一句话能说清 —— 用户不必再在脑子里做与运算。

### 下一步（②-2）

「多选 + 批量启停」补回整组操作，以及同名技能按名字折叠、标注哪一份生效。

### 验证

- `npm test` 659 项（655 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.44 — 修：页签计数其实没生效（0.5.43 的注释吞掉了赋值）

> 纯客户端改动，**刷新页面即可**。

0.5.43 把页签计数改成从治理快照取，但那行替换把 `skills: governanceSkillTotal` 写进了上一行
**单行注释的末尾** —— 赋值被注释掉了，页签仍然数的是旧投影（所以仍是 0）。

现在改成在页签处**直接读 `runtime.skillGovernance.sources`** 求和：具名变量 `governanceSources`
在后面才声明（TDZ），而页签需要更早拿到同一个数字；计算规则与后面的 `governanceSkillTotal`
完全一致，注释里写明了这一点。

### 顺带补两条「设计契约」测试

设计重构的每一项都要能被测试钉住，否则下一次改动很容易又退回旧行为：

1. **页签 = 摘要 = 治理快照总数**（含外部 Agent 来源），并断言「列表在默认范围下少几项」是
   *筛选器可解释的差异*，不是同一份事实的第二个数字；
2. **空状态不撒谎**：筛选把列表筛空时必须说「另有 N 个被范围/分类/搜索挡住」并提供
   「清除筛选」，清除后恢复到当前范围的全部技能。

### 验证

- `npm test` 659 项（655 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.43 — 【设计重构 ①】技能页单一数据源 + 诚实的空状态

> 纯客户端改动，**刷新页面即可**。

### 问题（用户视角）

同一屏给出三个互相矛盾的数字：页签 `Skills（0）`、摘要「共 0 个」，下面却列着 12 张卡 ——
「我从 Claude Code 带过来的技能全在。」

原因：页签与摘要用 `runtime.skills`（只扫 DSH 的 4 个原生根、按名字去重），而列表用治理快照
（4 个原生根 + 10 个外部 Agent 目录、按来源不去重）。**同一份事实被投影了两次。**

### 改法

页签计数、摘要、列表现在都从**同一个来源**（治理快照）取：

- 页签：`governanceSkillTotal` = 治理快照里全部技能（含外部来源）
- 摘要：`共 N 个（其中 M 个来自外部 Agent 目录）` —— 迁移过来的人一眼能对上账
- 列表：不变（本来就用治理快照）

### 空状态不再撒谎

原来空列表无条件写「还没有发现任何技能」。但范围默认是「全局」，技能都在项目里时这句话是错的。
现在区分两种空：

- **真没有**：提示去哪获取（仓库 / 市场 / 本地文件），并提示"从别的编辑器迁过来的话切范围看看"
- **被筛选挡住**：`当前筛选条件下没有技能；另有 N 个被范围/分类/搜索挡住。` + 一个「清除筛选」按钮

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.42 — 拆掉 0.5.40 引入的「补注册」兜底（两条 P1）

> Host 改动，**需要重启一次**。

第七轮复查证明 0.5.40 里那个"补注册兜底"收益为负，已整段删除。

### 它为什么会造成故障

1. **抢注旧一代定义**：重连是异步的（Loader 重载约 4 秒），补注册会赶在新一代注册之前用
   **旧 definition** 占住同名工具。`dsh-mcp-client` 的 `syncTools` 遇到注册冲突会**整代回滚为
   零工具**，而旧 handler 的闭包指向已 dispose 的 client —— 保存一次工具规则后，那台服务器的
   工具**全部调用失败**，直到重启或下一次工具列表变更。
2. **项目级工具泄漏到全局**：补注册用的 `live` 是**全局作用域**注册表，而项目级工具永远不在
   其中，于是每次保存都会把项目级工具注册进全局作用域 —— 等于泄露给所有 agent，且拿到的
   disposer 被丢弃、无法注销。

现在 `POST /<name>/tools-sync` **只做重连**（停用 → 等 Loader 摘掉 → 启用）：这会重建 MCP
客户端、重新上报全量工具，过滤器在新一代注册时重新判定，"加"和"减"两个方向都正确生效。

### 顺带修掉

- 重连的「重新启用」移进 `finally`：原来若等待期间抛错或进程在该窗口退出，那一行会**持久停在
  `disabled: true`**（用户看到"这台服务器再也连不上"），而根因只是一次失败的重连
- 客户端 `tools-sync` 请求加 40 秒超时：Host 是串行重连（单台最坏约 25 秒），不设上限会让这个
  fire-and-forget 请求挂很久且无反馈

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.41 — 技能落点展示用归一化项目根（第六轮复查最后一条 P1）

> 纯客户端改动，**刷新页面即可**。

`projectChoices` 保留注册表原值（MCP 的「作用域」要能选到仓库子目录），但技能写盘与扫描都用
`projectRootOf` 归一化到仓库根。两处混用会让人在 monorepo 子目录下看到：

- 对话框「将写入 `<子目录>/.dsh/skills/…`」，而文件实际落在 `<仓库根>/.dsh/skills/…`；
- 乐观写入的 scope 与投影的 scope 对不上，汇总计数多 1、或留下幽灵条目。

新增 `skillProjectChoices`（归一化 + 按根去重），技能对话框与安装目标改用它；MCP 表单继续用
原始 `path`。至此第六轮复查的 3 条 P1 全部关闭。

验证：`npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build` 全绿。

## 0.5.40 — 保存工具规则后**重连受影响的服务器**（计数两个方向都实时）

> Host 改动，**需要重启一次**；之后保存规则就不用再重启了。

### 0.5.39 的错在哪

我上一版只做了"把该放行但还没注册的工具**补注册**"。方向是单向的：插件能调用
`tools.register()`，但**无法注销**别的插件已经注册的工具。于是：

- 从「全部保留」切成「只保留勾选」时，被取消勾选的工具**仍在注册表里** → 徽标还是 5；
- 只有重启（客户端重连、重新上报全量、过滤器在新一代重新判定）才变成 4。

用户指出得对：这不是"应该重启"，是设计没走通。

### 正确做法：让注册表与规则一致 —— 主路径是**重连**

插件本来就有这条能力：「重连」= 把该 profile 行停用 → 等 Loader 摘掉它的 fiber → 再启用。
这会**重建 MCP 客户端并重新上报全量工具**，过滤器在新一代注册时重新判定 —— 于是"加"和"减"
两个方向都立刻生效。这正是用户说的"MCP 注册系统重新注册"。

现在 `POST /<name>/tools-sync` 接收本次保存涉及的服务器名：

1. 对每台受影响的服务器执行重连（`reconnectServer`，项目级走 `remountProject`）；
2. 再跑一遍补注册兜底（覆盖"重连做不到"的情况，例如该会话已无项目级挂载）；
3. 客户端「保存修改」成功后调用它，然后刷新 —— 徽标随之更新。

### 取舍

- 重连期间那台服务器的工具**短暂不可用**（通常 1–3 秒），这是"立即生效"的代价；
- 只重连**本次规则确实改过**的服务器，不惊动整机；
- 界面说明改成如实描述（重连 + 几秒不可用），不再提"重启 DSH"。

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.39 — 工具过滤规则改完**立即生效**（不再需要重启 DSH）

> Host 新增一条路由 + 客户端改动，**需要重启一次**让它生效；之后改规则就不用再重启了。

### 这是设计缺陷，不是"应该重启"

过滤器是在 `tools.register()` **那一刻**决定挡不挡的：被挡下的工具从未进入注册表。而用户改
规则（例如把一台服务器切成「全部保留」）只改变**后续**判定，不会让 DSH 的 MCP 客户端重新上报
它的工具。于是徽标一直停在旧的「可用 4 个工具」，模型也真的调不到第 5 个 —— 只有重启
（客户端重连、重新注册全量工具）才刷新。

之前我把这写进了界面说明（"重启 DSH 即可"），那是**用说明掩盖了缺陷**。

### 修法

1. `installShadow` 的观察者本来就能在挡下**之前**拿到完整工具定义 —— 现在把它按名字存起来
   （上限 2000 条，防止失控）。
2. 新增 `POST /<name>/tools-sync`（`src/mcp/toolsSync.js`）：读当前规则与注册表现状，
   把"现在应该放行、但注册表里没有"的定义**补注册**进去。返回 `{registered, blocked, failed}`。
3. 客户端「保存修改」成功后调用它，然后刷新 —— 徽标当场变成「可用 5 个工具」。
4. 界面说明改成如实描述；「停用再启用」保留为个别工具仍未出现时的强制重报手段。

### 边界

- 只处理**曾经上报过**的工具（没见过定义不凭空造）。
- 以注册表现状为准，已在表里就跳过，避免重复注册。
- 补注册失败只记数不抛错：它是尽力而为，失败时用户可以「停用再启用」那张卡片。

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

## 0.5.38 — 补：`/skills` 写盘的项目根校验（0.5.37 漏了这处）

> Host 改动，**需要重启一次 DSH**。

0.5.37 说「`/skills` 写盘改用 `writableProjectRoot()`」，但那次替换没真正落到代码里（我按
消息判定成功，装包后核对 dist 才发现只有三个安装/导入调用点有它）。现在补上，并把该 helper
移到 `applySkillWrite` **之前**定义 —— 不再依赖"调用晚于初始化"的隐式时序。

效果：`project` 传 `C:/` 这类值不会再于根上建 `.dsh/skills/<name>`；陈旧的已删工作区路径会
得到一个可读的错误，而不是静默写到别处。

验证：`npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build` 全绿。

## 0.5.37 — 第五轮复查：zip 闸门改 fail-closed + 修我自己改出来的两处

> Host 与客户端都有改动，**需要重启一次 DSH**。

### P1（外部输入可触发）

`zipLimit` 在**找不到 EOCD** 时返回 0（放行），而 `fflate` 的解压是"从尾部回溯签名"、对
尾随字节很宽容：一个末尾多 1 字节的包算不出总量、却照样被正常解开（实测 2 MB 条目通过闸门）。
现在算不出来一律按超限拒绝，中央目录对不上也拒绝。

### 两个我自己引入的缺陷

| 问题 | 后果 | 修法 |
|---|---|---|
| 「正文未读到禁止保存」的守卫被插进了 `confirmDeleteSkill`（错位），且留了一段未闭合注释 | 删除路径被静默拒绝并报无关错误；注释吞掉三行代码 | 移除错位守卫与残片（真正的守卫本来就在保存处，那处保留） |
| `toggleGovernance` 没有返回成败（上一次替换没落地） | 「添加仓库」失败后输入框仍被清空（注释写着"成功才清空"但没实现） | 成功/失败都 `return`，调用方按结果清空 |

### P2

- `restoreFromTrash` 补 `allowedRoots` 校验（与移动/彻底删除对齐）：`state.json` 的
  `record.path` 被手改后点「恢复」= 任意路径建父目录 + 移动文件
- `/skills` 写盘改用 `writableProjectRoot()`（0.5.34 只修了安装/导入三处，漏了这里）
- 市场安装 / 导入写盘后补 `invalidateGovernance()`：否则面板可见、模型侧要等下次失效才可调用
- `skillFilesFromArchive` 也走体积闸门（缓存 zip 只在扫描时校验过一次）
- 工作区投影改为「`path` 保留原值 + 新增 `root` 归一化值」：上一版把 `path` 也换成根并去重，
  导致 MCP 作用域下拉选不到仓库子目录、同仓库两个工作区被合并。客户端新增
  `skillWorkspaceRoots`（技能落点用），MCP 表单继续用 `path`

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 回收站用例补上 `allowedRoots`（fail-closed 是有意的行为变更）

## 0.5.36 — 补：`runtime` 改动的显式门控（0.5.35 漏了 Host 半边）

> Host 改动，**需要重启一次 DSH**。

0.5.35 里我把客户端的 `runtimeChanged` 加上了，但 Host 侧仍写着 `if ('runtime' in op)` ——
而 `RowOp` 的 `runtime` 在 schema 里带默认值 `system`，这个判据**恒为真**，保护等于没加。

现在两边对齐：客户端只在值真的变了时发 `runtimeChanged: true`，Host 只在它是 `true` 时才写
`runtime`。结果是——旧页面（不发这个字段）编辑任意其它字段，不会再把你选过的 `auto`
悄悄删回 `system`（那正是"选了跟随 Harness、却仍用系统 npx"的原始 bug）。

验证：`npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿。

## 0.5.35 — 第四轮复查的 P1/P2 修复

> Host 改动为主，**需要重启一次 DSH**。

### P1

| 问题 | 后果 | 修法 |
|---|---|---|
| `updateInstalled` / `rollbackInstalled` 的允许根只从 `install.agentsHome` 取，而安装记录里**没有**这个字段 | 「安装位置 = Shared Agent」的全局安装，**更新/回滚 100% 被拒**（还报「路径不在允许的根内」） | 改为由调用方传 `agentsHome`（`index.js` 用 `agentsHome()`），记录里的旧字段只作回落 |
| `/runtime` 的 `workspaces[].path` 与 `currentWorkspace` 未归一化 | 会话开在 monorepo 子目录时，对话框「将写入 …」展示的路径与真正落盘路径不一致（Host 用 `projectRootOf` 归一化），用户按提示找不到文件 | 都归一化到项目根并去重（同仓库多个子目录折叠成一项） |

### P2

- `zipLimit` 的 EOCD 回溯补上 `at + 22 + 注释长度 === 文件长度` 校验：注释里恰好含 `PK\x05\x06`
  的包会命中假 EOCD、`total` 算成 0 → **体积闸门整闸放行**（实测可复现，威胁模型正是网络下载的包）
- `provider` 的 `lastGood` 在 `invalidate()` 后清空：否则「刚点停用 → 下一次快照读失败」会返回
  停用前的策略，模型照样能调用（fail-open，与治理目标相反）
- `'runtime' in op` 恒为真（RowOp 的 `runtime` 带默认值 `system`）→ 改用显式 `runtimeChanged`：
  旧页面编辑任意字段不再把用户选过的 `auto` 悄悄删回 `system`
- `moveSkillToTrash` 补上根校验（`trash.js` 的注释一直声称有、实际没有）：`state.json` 里的
  `install.dir` 被手改后点「卸载」会把任意目录移进回收站；现在没有允许根时**拒绝移动**

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 回收站相关用例补上新的 `allowedRoots` 参数（行为变更是有意的：fail-closed）

## 0.5.34 — 第三轮复查的 P1/P2 修复

> Host 改动，**需要重启一次 DSH**。

### P1

| 问题 | 后果 | 修法 |
|---|---|---|
| `zipLimit` 遇 ZIP64 时 `declared = 0` | 体积闸门**整闸放行**，炸弹原样进 `unzipSync` | 中央目录出现 `0xFFFFFFFF` 占位符（或条目计数 0xFFFF）即判超限并拒绝 —— 归档本身有 8MB 上限，ZIP64 技能包不可能是合法输入 |
| `registerGovernanceProvider` 丢了 `log` | 快照失败时零日志，用户查不到原因 | `createGovernanceProvider({ snapshot, log })` 透传 |
| 技能写盘直接用客户端 `project` | 工作区在 git 仓库子目录时技能装到 `sub/.agents/skills`，面板与模型都看不到；也可往任意可写目录建 `.agents/skills` | 新增 `writableProjectRoot()`：`projectRootOf` 归一化 + 存在性校验，写盘与扫描用同一套规矩 |

### P2

- `add` 的重试收敛分支不再 `delete('disabled')`（与 update 同一坑：手写停用的行被重新连上）
- `repository-install` 更新前 `rm -rf` 增加根校验（`install.dir` 来自可手改的 `state.json`）
- `createSkill` 写失败时删掉刚建的空目录（否则同名创建永远"已存在"）

### 验证

- `npm test` 657 项（653 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 新增回归：ZIP64 占位符必须判超限、provider 快照失败沿用上次结果并落日志

## 0.5.33 — 第二轮独立复查的 P1 全部修复

> Host 改动，**需要重启一次 DSH**。

### P1-1（本轮修复引入的回归）：编辑一次就把手动停用清掉

上一版我给 update 加了「scope 变化 → 同步 entry 级 `disabled`」，但客户端**每次保存都会
带 `scopeChanged: true`**（它无从知道文件里的旧值）。结果：一台被手动停用的全局服务器，
只要打开编辑点保存（哪怕什么都没改），`disabled: true` 就被删掉 —— 它悄悄重新连上，还触发
Loader 重载。

修法：先读改前的层级（`scopeBefore = rowScopeOf(...)`），**只有真的跨层**时才动 `disabled`。

### P1-2：Windows 上项目级服务器永不挂载

作用域匹配按字面比较前缀，而配置里可能写 `D:/Work/x`、agent 的 cwd 来自注册表是 `D:\Work\x`。
于是项目**子目录**里的会话永远匹配不到项目级服务器：面板显示「未挂载」，配好了却从不连接。

修法：`scopeCovers` 归一化分隔符，并在 win32 上忽略大小写；`projectServersFor` 改用它，
注册表侧与挂载侧**同一份判据**。

### P1-3：`state.json` 瞬时读失败会让整个 skills 目录抛异常

`provider.list()` 没有兜底，`readManagerState` 现在（正确地）会对非 ENOENT 抛错 —— 于是
一次 EBUSY 就能让全局 `skills.list()` 失败，连不归本插件管的技能都读不出来。
修法：provider 捕获快照异常、**沿用上一次成功结果**并记一行日志；面板自己的路由照常显示真实错误。

### P2

- **zip 膨胀防护**：`repositories.js` / `import.js` 解压前先读 zip 中央目录声明的未压缩总量，
  超过 256 MB 直接拒绝 —— 这两处输入都来自网络，而 `unzipSync` 会把全部条目一次性解到内存
- 新增 `src/skills/zipLimit.js` 与 3 条单元测试（真实 zip 读出总量、非 zip 返回 0、超限抛错）

### 验证

- `npm test` 656 项（652 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 新增回归：Windows 分隔符/大小写下的 `scopeCovers`（含"前缀不能跨目录边界"）、zip 体积闸门

## 0.5.32 — 独立复查的 P0/P1/P2 全部清零

> Host 改动为主，**需要重启一次 DSH**。

### P0

| 问题 | 后果 | 修法 |
|---|---|---|
| `apply.js` 同名 add 整段替换既有行 config | 用户想**新增**一个同名服务器时，既有行的 url / headers / env（含 `!!js`）被静默冲掉 | 内容与文件里已有的一致才当重试（收敛），否则**抛错**并提示去用「编辑」；`toJS(document)` 修掉 yaml 需要 document 的参数问题 |
| 客户端表单提交即关闭 | 写失败（重名/校验不过）时表单连同输入一起消失 | 改为**等回执**关闭：`commandRowOp` 返回 Promise（内部 `.then` 也把 `result` 返回），成功才 `setEditing(null)`，失败保留表单 |
| 改 scope 不同步 entry 级 `disabled` | global→project 变成 Loader + 插件**双连**；project→global 残留 `disabled:true` **永不连接** | `scopeChanged` 时同步写/删 `disabled` |

### P1

| 问题 | 修法 |
|---|---|
| 项目来源 key 固定 → 关一个工作区等于**全关** | 新增 `policyKey = project-dsh@<工作区>`（结构 key 不动，避免牵连写盘/回收站判定）；`sourceEnabled` 找不到时回退到结构 key，旧状态文件的"停用"继续生效 |
| `readManagerState` 把任何读错误当空状态 → 下次写入**覆盖掉回收站/安装记录** | 只有 `ENOENT` 是空状态；其它读错误**抛出**。解析失败时先把坏文件复制成 `state.json.corrupt-<ts>` 再退回空状态 |
| `serverSetKey` 不含 `runtime` → 项目级行改"运行时"后不重挂 | key 里加入 `runtime` |
| `discover` 正文 4KB 截断可能被保存回去 | 客户端保存闸门（正文未读到禁止保存）+ `updateSkill` **覆盖前备份**（备份失败则放弃写入），双击防护 |

### P2

- `toolsByServer` 归属改用**最长前缀**（复用 `matchServer`），`a` 不再把 `a__b` 的工具算进来
- `seenToolLeaves` 在服务器名单刷新时修剪，删掉已消失的服务器
- `allow` 空勾选仍放行全部：**保留行为**（翻了开关还没选就挡掉全部工具是误伤），改为让 UI 文案如实说明
- `add` 不再写空 `config.env: {}`
- 「添加仓库」失败不再清空输入（`toggleGovernance` 返回成败）
- OAuth 临时文件名加随机段（并发写不再互相覆盖）
- `/skills` 写盘后补 `invalidateGovernance()`，删掉/改名的技能不会在缓存窗口内被 `list()` 返回
- 删除死代码：`reconcileSkills`（从未调用、却会对状态文件里任意 dirname 递归删除）、`mountedKeyOf`

### 验证

- `npm test` 652 项（648 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 测试数 656 → 652：删掉随实现一起消失的 4 条用例（`mountedKeyOf` 1 条、`reconcileSkills` 3 条），新增 2 条（多工作区策略键、旧 key 回退）
- 新增/改写回归：同名 add 被拒且既有行原样保留、重试收敛不写第二行


## 0.5.30 — 审计清单收尾：静默丢数据的路径 + 死代码清理

> 纯客户端 + 少量 Host，**刷新页面即可**（0.5.29 的 Host 改动仍需一次重启）。

### 修掉的（都是"操作看起来成功，用户的东西没了"这一类）

| 问题 | 后果 | 修法 |
|---|---|---|
| `saveFilters` 成功后 `setFilterDraft({})` | 写入要几百毫秒，期间新勾的工具**被一起清空** | 只清"提交时是什么样、现在还是什么样"的项；变过的留着继续脏 |
| MCP 表单在回执前就 `setEditing(null)` | 写入失败（重名/校验不过）时**表单和输入一起消失** | 提交后等这一行出现在运行态列表（成功）或错误出现（失败则**保留表单**），600ms 兜底 |
| 编辑行时「作用域」选择器不生效 | 选了没用，纯装饰 | update 的 op 带上 `scope` + `scopeChanged` |
| `trash-skill` 不动 `state.installs` | 仓库装来的技能删进回收站后**永远显示"已安装"**，装不回来 | 移入回收站时按名字+作用域丢掉对应安装记录 |
| 范围下拉的 value 可能不在选项里 | 工作区被移除后，显示"全局"但过滤仍按旧路径 → 列表空着看不出原因 | 无效值收敛为 `global`（显示与过滤一致） |
| 状态回退忽略 scope | 同名服务器分布在全局与项目时**串状态** | 回退只在"同名同 tier 只有一条"时进行 |

### 死代码清理

- `client.js`：删掉 3 个死 import（`emptySkillText` / `skillFieldDefs` / `listOf`）、4 个只声明不读的状态（`confirming` / `customProject` / `skillSentAtRef` / `diskPathOfSkill`）
- `components`：删掉 9 个无调用方导出（`form.js` 5 个、`filters.js` 2 个、`emptySearchText`、`entryDetailPairs`），对应用例一并删除
- `panel.css`：删掉 4 条匹配不到任何标记的规则（`.smp-toolbar` / `.smp-groupToggle` / `.smp-reconnect` / `.smp-formSection`），补上缺失的 `.smp-deleteMeta`
- 可访问性：搜索框补 `aria-label`，工具模式按钮补 `aria-pressed`

### 仍未清理（需要独立一轮验证）

旧的平铺技能列表整条链还在 `client.js` 里但**不再被渲染**：`skillCard`、`diskSkillMenuItems`、`confirmDeleteSkill`、`finishSkillDelete`、`deleteTargetRef`、`removedKeys` 及 `applyOptimisticSkillWrite` 的 delete 分支，连带 `crud/skills.js` 的三个 import。
删它们要同时动乐观更新的回执路径，不适合和本轮修复混在一起 —— 已标注在代码注释里。

### 验证

- `npm test` 656 项（652 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 测试数 661 → 656：删掉 9 个死导出用例，新增 3 条（搜索框可访问名称、模式按钮 `aria-pressed`、`.smp-deleteMeta` 与死规则已删）


## 0.5.29 — 修复：被过滤掉的工具重启后消失；并按审计结果修掉一批隐藏 bug

> Host 与客户端都有改动，**需要重启一次 DSH**。

### 1. 严重：勾掉一个工具 → 重启 → 那个工具彻底消失

**现象**：Tavily 有 5 个工具，勾 4 个保存、一切正常；重启 DSH 后卡片里只剩 4 个，被勾掉的
那个连勾选框都没有了 —— 永远无法勾回来。

**根因**：`allow` 模式唯一能让工具「不被模型看到」的手段，就是**不让它进注册表**（`filter.js`
劫持 `register`）。而面板的工具清单是从注册表读的（`toolsByServer`）—— 于是被挡下的工具在
清单里彻底不存在。这不是显示问题，是**用户没有任何手段恢复**的丢失。

**修法**：清单改为「注册表 ∪ 服务器报过的全部工具」。

- `installShadow` 新增 `observe(definition)` 钩子，在**判定之前**调用 —— 挡下之后再观察就晚了
- `index.js` 用它维护 `Map<serverName, Map<leaf, description>>`（只存内存：每次连上服务器都会
  重新上报全量工具，重启后自然重建，也不会留下已不存在的旧名字）
- `tools.js` 新增 `mergeKnownTools(servers, seenByServer)` 做并集（注册表那侧的描述优先）
- **状态徽标的计数仍按注册表算**：「可用 4 个」是实际能调用的数量，勾选框列表则有 5 行

### 2. 严重：技能正文串写（会静默写坏磁盘上的 SKILL.md）

打开编辑 A（正文还没回来）→ 取消 → 打开 B，A 的回包晚到，会把 **A 的正文写进 B 的草稿**；
一点保存，B 的文件就变成了 A 的内容。`previewNonce` 早就在，但只 set 不比较。

修法：每次请求领一个令牌（`editBodyReqRef` / `previewBodyReqRef`），回调先比令牌、过期整包
丢弃（连错误提示一起丢，免得在无关对话框上冒出别人的失败原因）；关闭对话框时令牌作废。

### 3. 回收站「彻底删除」没有二次确认

一点就把回收站里的副本抹掉，与 MCP 卡的删除（有确认）不一致。改为复用同一个确认对话框，
并在确认前不发出 `trash-purge`。

### 4. Skills 页搜索框完全没接上列表

输入关键字后列表纹丝不动，只有页签上的数字变化 —— 因为 `query` 只作用在旧的平铺列表上，
而 Skills 页渲染的是治理视图。现在搜索词在治理视图的过滤链里生效（范围 → 分类 → 搜索词）。

### 5. 技能开关「点了没反应」

开关绑的是 **有效值**（来源 ∧ 分类 ∧ 自身），但点击只改**自身**那一个值。来源或分类停用时，
勾选框显示关，点一下把自身置开、有效值仍是关，界面毫无变化。

修法：Host 的治理快照新增 `ownEnabled`（自身开关），界面绑它；有效值为假而自身为真时，
卡片上标注「来源或分类已停用」。

### 6. 其他

- **加载更多**改为追加（原来覆盖整个结果列表），翻页失败不再清空已有结果
- **插件更新**的失败原因写进「插件更新」区块（原来写进只在线市场渲染的 `catalogNote`，永远看不见）
- 技能启停成功后清掉上一次的错误横幅（原来一次失败后，后续成功操作都顶着红字）
- 授权链接「已复制」1.5 秒后自动回退（原来永不回退）
- `file.error` 判空由 `!== null` 改为 `!= null`（`undefined` 会被印成 `· undefined`）
- **治理 provider 快照加 1 秒 TTL**：原来每次 `skills.list()` 都全盘扫一遍来源目录 + 每个
  SKILL.md；策略写入时显式清缓存，所以「刚停用、模型还能调用」不会发生

### 验证

- 新增 7 项回归：`mergeKnownTools` 并集与排序、观察者在判定前被调用、观察者抛错不影响判定、
  `ownEnabled` 与 `enabled` 分离、Skills 页搜索真的过滤、彻底删除先弹确认
- `npm test` 661 项（657 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿

### 已知但本轮未修（审计清单，按优先级）

1. 工具勾选保存期间继续勾选会被静默清空（`saveFilters` 成功后清整个草稿）
2. MCP 表单在回执前就关闭，失败即丢用户输入
3. 编辑已有 MCP 行时「作用域」选择器不生效（update 未带 scope）
4. 审计发现约 40 处死代码/死路径（旧平铺列表整条链、若干死 import、4 条对不上标记的 CSS 规则）


## 0.5.28 — MCP 页两处：工具勾选提示条收窄对齐 + 卡片可以同时展开多张

> 纯客户端改动，**刷新页面即可**。

### 1. 「工具勾选有 N 台服务器未保存」提示条过宽、没对齐

它原来是通栏（`.smp-page > *` 强制 `width:100%`），文案在左、两个按钮被推到最右，中间一大段
空白；而且内边距是 10px，与下方卡片内容的 14px 对不齐。

改成**贴合内容宽度**的一条：`width:auto` + `align-self:flex-start` + `inline-flex`，内边距拉到
14px 与卡片内容对齐。按钮紧跟在文案右侧，不再横跨整页。

### 2. MCP 卡片只能同时展开一张

展开状态原来存成一个**字符串**（`expanded`），点新卡片就把它覆盖成新 key，于是上一张自动收起。
折叠列表没有「同一时间只能看一张」的理由，而想对照两条服务器的 env / 工具清单时非常难受。

现在存成**集合**（`expandedCards: string[]`）：每张卡片独立展开/收起，互不影响；页签切换时
一起清空，重挂载后整组恢复（`PANEL_UI` 也跟着从字符串改成数组）。

### 验证

- `client.mcpList.test.mjs`：「卡片自己说明作用域」那条改为断言 **点开第二张后两张都是展开的**
  （旧断言反向描述的是「点第一张会收起它」，正是这次要改掉的行为）
- `npm test` 654 项（650 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.27 — 「获取技能」页重排：把三层视觉关系做出来

> 纯客户端改动，**刷新页面即可**。

### 问题

上一版的页面读不出「区块 → 字段 → 控件」：

- 字段标签（`安装 / 导入目标`）用的是**和区块标题一样的 14px/500**，而且装在带边框的盒子里
  —— 既像标题又像输入框；
- 输入框、下拉、按钮全都塞进 `smp-skillCategoryRow` 那种**为列表行设计的盒子**（34px + 边框 +
  底纹），于是每一行看起来都是一个巨型表单字段；
- 区块之间和区块内部行距一样，分组感消失；
- 「插件版本」挤在「在线市场」里，读起来像市场的一部分。

### 改法

新增 `smp-formRow` 一族，把三层定死：

| 层 | 规格 |
|---|---|
| 区块标题 | 14px / 主色（不变） |
| 字段标签 | **12px / 二级色**，固定 92px 宽，靠左对齐成一列 |
| 控件 | **32px** 高，统一走 `.smp-input` / `.smp-select`（原生文件选择框也压到这一档） |

- 「技能仓库」「导入技能」「在线市场」「插件更新」四块都改成「标签 + 控件 + 动作」的表单行；
- 「安装 / 导入目标」从带边框的盒子变成一行独立标签 + 三个下拉，不再冒充区块标题；
- 「插件版本」独立成「插件更新」区块（它是插件本身的状态，与装什么技能无关），挪到页面末尾；
- 列表行（已添加的仓库、仓库里的技能、市场结果）保持原来的带边框行样式 —— **控件行与列表行
  从此用不同的类**，不会再混读。

### 验证

- `client.repoPanel.test.mjs` 增至 7 项：新增「获取技能页控件走表单行」——断言五个标签都在、
  表单行数量 ≥5，并从 `panel.css` 读出规则确认**标签 12px/二级色**、**控件 32px**
- `npm test` 654 项（650 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.26 — 来源标题显示「已启用/总数」

> 纯客户端改动，**刷新页面即可**（0.5.25 的 Host 改动仍需重启）。

来源行原来只写 `12 个`，看不出到底有多少在生效：来源开关关着时 12 个技能一个都没提供给模型，
标题上却仍写着 12 个，读起来像「都在用」。现在显示 `10/12` 这种形式。

统计用的是 `skill.enabled`（已把**来源开关与分类**一起算进去的有效状态），所以：

- 来源关掉 → `0/12`（和模型实际看到的完全一致）
- 分类停用 → 该分类下的技能不计入分子
- 悬停标题给出 `已启用 10 个，共 12 个` 的文字说明

### 验证

- `components.skillSources.test.mjs` 增至 10 项：新增「来源标题显示已启用/总数」——
  夹具里 alpha 启用、beta 停用，断言是 `1/2`；全部停用时断言 `0/2`
- `npm test` 653 项（649 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.25 — 修复：面板上能看到的技能，点「查看详情」却说不在扫描结果里

> Host 侧改动，**需要重启一次 DSH**。

### 现象

来源分组里列出的技能（截图里是「用户 · Shared Agent」下的 `canvas-design` 等），点「查看详情」
后对话框显示「该技能不在当前扫描结果里」。

### 根因：读取校验只认了**一份**投影

Host 有两份技能投影，它们**不是同一份数据**：

| 投影 | 内容 | 特性 |
|---|---|---|
| `discoveredSkills`（磁盘扫描） | 4 个原生 DSH 根 | 按 `scope + name` **去重**，全局只保留先扫到的那个根 |
| `skillGovernance`（治理快照） | 所有来源（含外部 Agent 目录） | 按来源列出**每个根**的实际路径 |

用户的 `~/.dsh/skills` 与 `~/.agents/skills` 里是**同一批技能名**（截图里两边都是 12 个）。
于是磁盘扫描只留了 `~/.dsh/skills/...` 的路径，而面板（读治理快照）显示的是
`~/.agents/skills/...` 的那一份；读正文的路由只拿磁盘扫描结果做校验 → 判定「不在扫描结果里」。

### 修法

`resolveSkillBody` 的校验改为**两份投影任一命中即可**：两者都是 Host 自己发布过的路径，
都是我们扫出来的，读它们没有放行任何「客户端随便给的路径」——任意路径仍然被拒绝。

重扫一次时 `refreshDiscovered` 末尾本来就会刷新治理快照，所以两份投影会同时补上。

### 验证

- 新增根因回归（`test/skills.governance.test.mjs` 第 15 项）：同名技能放在两个根里时，
  断言磁盘扫描只留一份、而治理快照保留两个根的真实路径 —— 这条测试就是本次 bug 的成因说明
- `npm test` 652 项（648 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.24 — 修正：范围下拉不再有「全部」；空来源/不存在来源不再显示

> 纯客户端改动，**刷新页面即可**。两处都是我上一版没按需求做对的地方。

### 1. 范围下拉只有「全局 skills」+ 各工作区

上一版我加了一个「全部 skills」选项，但那不是需求：范围就是**二选一**（要么全局，要么某个
工作区）。现在选项只有 `全局 skills` 与每个已登记工作区的 `<工作区名> skills`，默认选中
`全局 skills`，没有「全部」。

### 2. 目录不存在、或目录里没有技能的来源，直接不显示

上一版把这些来源留成了「来源目录不存在，没有可启停的技能」的空壳 —— 十几个外部 Agent 目录
都这样，一屏全是空壳。现在只在**目录存在且确实有技能**时才渲染该来源（连同它的启停开关），
否则整组隐藏。

三成过滤的顺序固定为：存在且有技能 → 按范围 → 按分类。

### 验证

- 新增 / 改写：`client.skillGovernanceUi.test.mjs` 断言「Codex、Shared Agent 这类空来源没有
  标题行、也没有空壳说明」，以及「范围选项里不含『全部 skills』」
- `client.workspaceView.test.mjs` 改为按新默认（只看全局）断言
- `npm test` 650 项（646 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.23 — 合并「文件列表」进「技能」页 + 范围/分类双过滤器

> 纯客户端改动，**刷新页面即可**。

### 1. 合并两个技能页签

来源分组视图（有启停、分类、查看详情、删除）现在接管了原先只有平铺列表才有的**编辑**，
于是「文件列表」页签被删掉：同一个东西不再有两个入口。

「编辑」只对**可写来源**显示 —— 外部 Agent 目录（Claude Code / Codex …）是只读的，
那边按了也只能失败，与其让人点一次再看到错误，不如不显示。

子页签现在是三个：**技能 / 获取技能 / 回收站**。

### 2. 两个过滤器（可组合）

| 过滤器 | 选项 |
|---|---|
| 范围 | `全部 skills` / `全局 skills` / `<工作区> skills`（每个已登记工作区一项） |
| 分类 | `全部分类` / 各已有分类 |

- **全局与某个工作区是互斥的**。此前「选工作区仍保留全局技能」，混着显示看不出某个技能
  属于哪一层 —— 现在按用户要的「要么看全局，要么看某个工作区」来做。
- 分类过滤时**藏掉空分组**（否则「按分类看」会出现一排 0 个技能的空壳）；没有分类过滤时
  保留空分组，因为用户可能正要去启用它。
- 两个过滤器叠加生效，下方会显示一行「只看全局来源 · 只看分类「写作」」的说明。

### 3. 测试的取舍（明说）

删掉了 `test/client.skillsList.test.mjs`，并把 `client.deleteFlow.test.mjs` 收缩到只剩
「写路由 404」那一条 —— 它们测的 UI（平铺卡片、`…` 菜单、确认对话框、乐观墓碑）随这次合并
一起消失了。删除动作现在走回收站，由 `skills.trash.test.mjs` 与治理路由用例覆盖。

新增 `test/client.skillGovernanceUi.test.mjs`（3 项）：编辑入口打开对话框、只读来源无编辑/删除、
双过滤器的选项与组合效果。

### 遗留

旧的平铺列表代码（`skillCard` / `diskSkillMenuItems` / `confirmDeleteSkill` / 对话框）已不再渲染，
但仍在文件里。清理它们是把一次 UI 合并做成大重构之外的独立动作，标注在 `client.js` 里。

### 验证

- `npm test` 649 项（645 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.22 — Skills 页重排：来源可折叠 + 按功能拆子页签

> 纯客户端改动，**刷新页面即可**。

### 1. 来源可折叠（默认收起）

每个来源一行标题就能收起，展开后才显示路径与技能卡片。收起时行内仍显示
**来源名 · 技能数 · 只读标记 · 启停开关** —— 那几项是「概览」信息，不该跟着技能一起消失。

来源开关是**另一个动作**，点击不会连带折叠（`stopPropagation`），否则想停用一个来源会先把它展开。

起因很直接：之前所有来源的技能平铺，来源一多就把页面拉得很长；而用户多数时候只关心某几个来源。

### 2. 按功能拆成四个子页签

Skills 页原来一屏塞了 8 个区块，现在按**使用场景**（而不是数据来源）拆开：

| 子页签 | 内容 |
|---|---|
| 技能 | 分类 + 按来源启停（日常最常来） |
| 文件列表 | 磁盘技能的卡片与 `…` 菜单（编辑/删除） |
| 获取技能 | 技能仓库、导入、在线市场、已安装 |
| 回收站 | 找回误删 |

子页签用独立的 `smp-subTab` 类，**不复用**顶层 `smp-tab`：顶层那两个（MCP / Skills）有测试按
数量钉着，混用会让「页面上到底几个页签」说不清。带数量提示（`技能（12）`、`回收站（3）`）。

### 验证

- 新增 `client.workspaceView.test.mjs` 一项：**默认收起时没有任何技能卡片、但来源标题仍在**，
  点一个来源只展开它
- 受影响的四个客户端测试文件改成「先进对应子页签 / 先展开来源」再断言
  （测试入口加辅助函数，而不是逐用例打补丁）
- `npm test` 655 项（651 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.21 — 修复：侧栏进入后主面板页无法上下滚动

> 纯客户端改动，**刷新页面即可**。

### 现象

点左侧边栏的「Skills & MCP」进入后，页面**无法上下滚动**，超出一屏的内容完全看不到。

### 根因

面板原先只有设置页一个入口，而设置面板的滚动由**宿主的内容列**负责 —— 这正是
`.smp-page` 从没有任何高度/溢出规则的原因。

0.5.19 加侧栏入口时，面板同时挂到了 `main` 槽位。`main` 的容器是**固定高度且不替我们滚动**的：
内容超过一屏就被裁掉，既看不到也滚不动。设置页能滚、主面板页不能滚，是两处宿主容器的差异，
而我们的样式规则是按设置页写的。

### 修法

只给 `main` 槽位包一层**自己的滚动容器**（`MainPanelShell` → `.smp-mainShell`）：

```css
.smp-mainShell{height:100%;min-height:0;max-height:100%;overflow-y:auto;overflow-x:hidden;
  padding:20px 24px 32px;box-sizing:border-box}
```

- `min-height:0` 是关键：flex 子项默认 `min-height:auto`，会把容器撑开而不是内部滚动。
- **设置页不加这一层**：给设置页也加 `height:100%` + `overflow` 会变成滚动条套滚动条。
- 顺带补了内边距（主面板没有设置内容列的内边距，内容会贴边）。

### 验证

- `test/client.slots.test.mjs` 增至 2 项：新增「主面板页自带滚动容器、设置页没有」——
  断言两者组件不同、外壳类名为 `smp-mainShell`、设置页根节点仍是 `smp-page`，
  并从 `panel.css` 里读出规则确认含 `overflow-y:auto` 与 `min-height:0`
- `npm test` 654 项（650 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.20 — 文档：FORK.md 重写为功能对照 + 安全边界

> 纯文档改动，无代码变更。

- `FORK.md` 重写成一份可维护的交接文档：功能对照表（上游 → 本插件）、模块地图、
  **14 条必须守住的安全边界**（按 MCP 写回 / 技能策略 / 写用户文件 / 外部网络分组）、
  开发与安装流程、已知限制。
- `README.md` 顶部加了醒目提示：这是个人 fork、能力已扩展到与 `dsh-skills-manager` 对齐、
  下游文档主要描述上游 0.5.6 的行为。
- `FORK.md` 加入 `files`，随包分发。

写这份文档的原因很实际：这个仓库现在 1.5 万行、11 个版本的自有改动，如果没有一张
「哪些能力是我们加的、边界在哪、为什么这么选」的图，下次维护时就得重新推导一遍 ——
而这正是迁移过程里最贵的那部分成本。


## 0.5.19 — 侧栏入口 / locale / 自更新检查，Phase 4 完成

> Host + 客户端改动，需要重启一次 DSH。这是迁移的最后一个功能阶段。

### 侧栏入口（主面板页）

同一个面板现在有**两个入口**：设置页（`settings.section`）与侧栏图标（`sidebar.panellist`
+ `main` 槽位）。三处 id/key 必须一致 —— `sidebar.panellist` 的 id 与 `main` 的 key 对应
（槽位说明原话：「Each list id addresses the matching main panel」），漏掉任何一个的表现是
「侧栏图标点了没反应」，界面上只是不跳转，很难发现。所以这条有专门的测试钉住。

面板本身不依赖任何「设置」专属能力（不读 `close`），所以两处共用同一个组件 —— 一份实现，
两个入口。侧栏图标是原创 SVG（跟随宿主前景色），因为客户端 bundle 拿不到包内 `icon.svg`。

### locale

新增 `locale/en.json` 与 `locale/zh.json`，提供 `meta.title` / `meta.description` 并导出
`./locale/*.json`。这是 DSH 插件管理器在**不激活插件**的前提下显示标题与说明的来源；
此前它只能回退到包名与 `description`，中英文混排。

> 说明：面板内的界面文案仍是中文。完整 UI i18n 是一次涉及数百条字符串的机械改造，
> 与功能迁移无关，单独排期。

### 自更新检查

「在线市场」分区多了一行「插件版本 + 检查插件更新」：问 npm registry 要 `dist-tags.latest`，
与本机版本比较后显示「已是最新」或「有新版本」。**只检查、不安装** —— 插件替换自己的文件是
危险的：宿主进程已加载这一代模块，换掉磁盘上的文件后进程里跑的仍是旧代码，界面却以为升级
成功。升级交给 DSH 的插件管理器。

比较逻辑只做点分数字段（`-rc.1` 这类后缀按同一段处理），无法解析时明确报「版本号无法比较」
而不是猜；本机比 npm 新时不提示「有更新」。

### 测试基建的一处修正

harness 的槽位桩原本是「最后注册的组件赢」。面板开始注册三处槽位后，这会让整页变成一个
图标。现在按槽位名挑 `settings.section` 渲染，并把所有注册记录下来供断言
（`panel.registrations`）。

### 验证

- 新增 `test/client.slots.test.mjs`（1 项）：三处槽位都在、id/key 一致、共用组件、注入 form
- 新增 `test/update.test.mjs`（5 项）：版本比较（含预发布与不可解析）、有新版本、已是最新、
  本机更新不提示、请求失败/HTTP 错误/缺 latest 的原因、registry 地址的 `%2F` 编码
- `npm test` 653 项（649 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿
- 打包内容确认含 `locale/en.json`、`locale/zh.json`、`dist/update.js`、`icon.svg`


## 0.5.18 — 工作区视图：按工作区看技能，Phase 3 完成

> 纯客户端改动，**刷新页面即可**。

### 新增能力

- **「查看工作区」选择器**：「按来源启停」分区顶部多了一个下拉，可以只看某个工作区的技能
  （`全部 / <工作区路径>`）。项目级技能散落在每个工作区的两个根里，全部列出来时同一屏会出现
  N 组「项目 · DSH / 项目 · Agent」，选一个工作区再干活才看得清。
- **过滤同时作用于两处**：来源分组与下方的技能列表，避免两处说法不一致。
- **全局技能始终保留**：选了工作区只藏**别的工作区**的技能，不藏全局的 —— 项目副本可能覆盖
  同名全局技能，只留项目那份会让人以为全局的没了；作用域标签本来就在卡片上，混着显示不会误解。

### 验证

- 新增 `test/client.workspaceView.test.mjs`（2 项）：默认显示全部、选一个工作区后只剩它和全局、
  切回全部能恢复
- `npm test` 647 项（643 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.17 — 在线市场（二）：界面接通

> 纯客户端改动，**刷新页面即可**。Phase 3-b 完成。

### 新增界面

- **在线市场分区**：选市场（skills.sh / ClawHub）→ 填关键词 → 搜索；ClawHub 另有一个
  「下载榜」入口，带游标分页的「加载更多」。
- **结果行**：名称 · 来源（`owner/repo/skillId` 或 `owner/slug`）· 摘要 · 下载/安装数 · 安装。
  安装直接用顶部那个「安装 / 导入目标」，与仓库安装、导入共用一套目标字段。
- 搜索/安装的失败原因显示在结果区上方（例如「服务返回 HTTP 502」「响应过大」），
  不会静默清空列表 —— 用户需要知道是「没有结果」还是「请求失败」。

### 一个刻意的边界

市场命令走 `/skills-catalog`（单独队列），不进治理队列。搜索会打外网、有 12 秒超时；
混进串行队列的话，一次网络卡顿会让「启停某个技能」这种毫秒级操作排在后面等十几秒。
**慢的东西慢在自己那条线上**。

### 验证

- `client.repoPanel.test.mjs` 增至 6 项：搜索发出的请求字段、结果渲染、点「安装」时
  **带上市场标识（catalog/source/skillId）与目标三字段**
- `npm test` 645 项（641 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.16 — 在线市场（一）：skills.sh 与 ClawHub 的搜索、榜单、下载、安装

> Host 侧改动，需要重启一次 DSH。迁移进度：Phase 3-b 的引擎层。市场 UI 在下一个增量。

### 新增能力

- **skills.sh 搜索**：`/api/search?q=`，条目自带 `source`（`owner/repo`）与 `skillId` ——
  也就是说「从市场装一个技能」等价于「到这个 GitHub 仓库里取这一个技能」。
  下载端点是 `/api/download/<owner>/<repo>/<skillId>`，返回 `{ files: [{ path, contents }] }`。
- **ClawHub 搜索与下载榜**：`/api/v1/search`、`/api/v1/skills?sort=downloads`（带游标分页）；
  下载端点是 `/api/v1/download?owner=&slug=`，返回一个 **zip**。
- **安装**：两边下载完都变成「文件表」，共用导入那套落盘（`installFilesToDestination`）——
  所以同名不覆盖、越界路径拒绝、目标必须是可写根，三条边界与仓库安装/导入完全一致。

### 三条安全约束（都有测试）

1. **只构造固定官方地址**：模块不接受调用方传 URL。一个能传 URL 的「下载并写入磁盘」接口
   就是 SSRF + 任意写盘的组合。
2. **每个字段都校验**：identifier 用白名单正则、文本有长度上限、文件路径不许绝对/含 `..`/
   含反斜杠；超限的响应直接取消读取，不把内存吃光。
3. **失败收敛成人话**：外部服务格式漂移是常态，解析失败返回「返回结构无效 / 不是有效 JSON /
   HTTP 500」这类原因，而不是抛异常把面板打崩。

### 一条架构上的取舍

市场路由**单独一条**（`/<name>/skills-catalog`）而不是挂在治理路由上：治理路由是串行队列，
而市场操作会打外网（12 秒超时）。混在一起的话，一次网络卡顿会让「启停某个技能」这种本该
毫秒级的操作排在后面等十几秒。慢的东西慢在自己那条线上。

### 新增/改动

- 新增 `src/skills/catalog.js`（`searchSkillsSh` / `searchClawHub` / `listClawHub` /
  `catalogIdentity` / `loadCatalogSkill` / `installCatalogSkill`）、
  `src/skills/catalog-route.js`
- `src/index.js` 注册市场路由（`catalog-search` / `catalog-list` / `catalog-install`）

### 验证

- 新增 `test/skills.catalog.test.mjs`（10 项，全部离线注入 fetch）：脏条目过滤、id 拼接、
  空查询/坏 JSON/HTTP 失败的人话原因、两种 owner 形状、榜单游标、标识校验、
  缺 `SKILL.md`、越界路径拒绝、ClawHub zip 复用导入解析、安装落盘、失败不留半成品
- `npm test` 644 项（640 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.15 — 导入技能：zip / 单个 SKILL.md / 磁盘目录

> Host + 客户端改动，需要重启一次 DSH。迁移进度：Phase 3-a。

### 新增能力

- **三种导入方式**，都落到同一个「安装 / 导入目标」（用户 DSH / Shared Agent / 指定工作区）：
  - **zip 技能包**：只接受**恰好一个** `SKILL.md`；发现多个时明确拒绝并说明「一次只能导入
    一个技能」，而不是随便挑一个装进去。
  - **单个 `SKILL.md`**：有 frontmatter 原样写入；没有就补一份最小可用的（name + 空描述）——
    否则 DSH 不认它，用户看到「导入成功」却在列表里找不到，比导入失败更难查。
  - **磁盘目录**：复制整个目录；缺 `SKILL.md` 拒绝；目标在源目录里拒绝（否则会无限递归）。
- 同名**不覆盖**，与仓库安装、添加技能保持一致的行为。

### 两个实现决定

- **zip 走 base64 JSON，不用 multipart**：本插件的写路由统一 JSON + 三道守卫（来源 / POST /
  content-type）。multipart 要引入一个解析器、要处理边界字符串与临时文件，收益只是省掉
  base64 的 33% 体积，而技能包通常只有几十 KB —— **少一个解析器，就少一类注入面**。
  代价是体积上限明确写死（解码后 8 MB），超过就拒绝，不静默截断。
- **导入单独一条路由**（`/<name>/skills-import`，16 MB 上限），不与治理命令混用：治理命令是
  几十字节的开关，把它的上限放大到 16 MB 等于让每个开关请求都能带 16 MB 进来。

### 新增/改动

- 新增 `src/skills/import.js`（`decodeBase64` / `skillFromZip` / `installFilesToDestination` /
  `importZip` / `importMarkdown` / `importFolder`）、`src/skills/import-route.js`
- `src/skills/http.js`：`readBody` 支持自定义上限，新增 `MAX_IMPORT_BODY`
- `repository-install.js` 的 `writeSkillFiles` 改为导出：三种导入共用同一份带越界校验的写文件
- 客户端新增「导入技能」分区（文件选择 / 目录路径 / 可选技能名）

### 验证

- 新增 `test/skills.import.test.mjs`（8 项）：base64 与 data URL、只认一个 SKILL.md、
  落盘与命名、同名拒绝、`../` 越界被拒且不留半成品、无 frontmatter 时补齐、空内容与非法名字、
  目录导入与递归拒绝
- `client.repoPanel.test.mjs` 增至 5 项：导入目录的请求体字段与「不写 settings 文档」
- `npm test` 634 项（630 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.14 — 技能仓库（三）：界面接通，Phase 2 完成

> 纯客户端改动，**刷新页面即可**（不需要重启）。仓库这条链路现在真的能用：
> 添加仓库 → 扫描出技能 → 逐技能安装 → 检查更新 / 更新 / 回滚 / 卸载。

### 新增界面

- **技能仓库分区**：粘贴 GitHub 地址 → 「添加仓库」；每个仓库一行（`owner/name` · 技能数 ·
  刷新 / 移除），下面列出扫出来的技能（名称 · 描述 · 文件数 · 安装）。
- **安装目标只在顶部选一次**：「用户目录 / 指定工作区」+「DSH skills / Shared Agent」。
  每个技能前面挂三个下拉会让一屏出现几十个控件，反而更容易选错；上游也是这么做的。
  选了「指定工作区」但没选工作区时，安装按钮直接禁用（而不是点了才报错）。
- **已安装（来自仓库）分区**：显示装在哪、diff 摘要与状态标签（`已是最新` / `有更新` /
  `本地已修改` / `目录缺失`），并提供 检查更新 / 更新 / 回滚 / 卸载。

### 两个刻意的取舍

- **「检查更新」是显式动作**，不进 `/runtime` 轮询：它要读盘并对每个文件算哈希，放进每 5 秒的
  轮询里会让整页变慢，而用户一天也未必点一次。
- **「更新」按钮在没检查过之前是禁用的**：更新是覆盖写，先让用户看到 diff 再点，比事后回滚便宜。

### 验证

- 新增 `test/client.repoPanel.test.mjs`（4 项）：安装请求**带上目标的三个字段**、
  项目级未选工作区时按钮禁用、`检查更新` 发 `repo-preview` 并渲染状态与 diff 摘要、
  刷新/移除各自发对命令；同时断言仓库操作**不写 settings 文档**
- `npm test` 625 项（621 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.13 — 技能仓库（二）：安装 / 预览更新 / 更新 / 回滚 / 卸载

> Host 侧改动，需要重启一次 DSH。迁移进度：Phase 2-b（仓库生命周期）。
> 仓库的 UI 在下一个增量（2-c），所以这一版仍然没有可见入口。

### 新增能力

- **安装**：把仓库里某个技能写进一个可写目标（`用户 · DSH` / `用户 · Shared Agent` /
  某个工作区的 `.dsh/skills` / `.agents/skills`），与「添加技能」共用同一套目标解析。
  **同名不覆盖**——目标已存在就直接拒绝，覆盖等于把用户可能改过的本地副本抹掉。
- **预览更新**：逐文件对比本地与仓库，返回 `additions` / `removals` / `changes` 与一个主状态：
  - `up-to-date` 远端没变
  - `update-available` 远端有新版（本地没动过）
  - `locally-modified` **本地被改过**（直接覆盖会丢东西，必须先提醒）
  - `missing` 目录被删了
- **更新**：**先备份再动磁盘**；写入失败会自动把备份放回去，不留一个半截的技能目录。
- **回滚**：把最近一次备份换回来；没有备份时明确失败，不假装成功。
- **卸载**：目录移进回收站（复用 0.5.11 的 `moveSkillToTrash`），安装记录随之摘掉。

### 为什么签名要记两份

zip 里没有 commit SHA（见 0.5.12），所以判断「本地这份是不是远端那份」全靠内容签名。安装时
把**装完那一刻**的签名记进 install 记录，之后拿它当基准：

- 盘上签名 ≠ 记录签名 → 用户改过本地副本（`locally-modified`）
- 盘上签名 = 记录签名，但 ≠ 仓库签名 → 远端有新版（`update-available`）

「远端变了」和「本地被人改过」于是是两个可区分的事实，而不是一个含糊的「有更新」。

### 新增/改动

- 新增 `src/skills/repository-install.js`：`resolveDestination` / `installSkill` /
  `previewInstall` / `updateInstalled` / `rollbackInstalled` / `backupInstalled` /
  `latestBackup` / `installedSignature` / `installSkillEntry` / `installList` / `dropInstall`
- 状态与快照新增 `installs`；治理路由新增 `repo-install` / `repo-preview` / `repo-update` /
  `repo-rollback` / `repo-uninstall`（`repo-preview` 是只读的，不回写状态）

### 验证

- 新增 `test/skills.repositoryInstall.test.mjs`（9 项）：目标解析、安装 id 稳定性、安装落盘与
  签名、同名拒绝、缓存缺失提示、三种预览状态、更新前备份、回滚与「无备份时报错」、卸载进回收站
- `npm test` 621 项（617 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.12 — 技能仓库（一）：地址解析、下载、扫描、本地缓存

> Host 侧改动，需要重启一次 DSH。迁移进度：Phase 2-a，仓库的「读」这一半。
> 安装 / 卸载 / 更新在下一增量（会写用户目录，安全边界不同，单独一层）。

### 新增能力

- **添加 / 刷新 / 移除 GitHub 技能仓库**。地址支持 `owner/repo`、`github.com/owner/repo`、
  `https://github.com/owner/repo(.git)`，以及 `/tree/<分支>` 固定分支——四种写法归一到同一个
  仓库（缓存 id 一致，不会因为粘贴形式不同而重复添加）。
- **扫描仓库里的技能**：认出任意深度的 `SKILL.md`（`<root>/<name>/SKILL.md` 与
  `<root>/skills/<name>/SKILL.md` 都算），名字取 frontmatter `name`，退回目录名；非 kebab-case
  的直接跳过（装进 DSH 也不会被接受，列出来只是让人白点一次）。
- **压缩包落本地缓存**（`$DSH_HOME/dsh-skills-mcp-manager/repos/<id>.zip`），供后续
  安装 / 更新预览使用，不必二次下载。

### 两个值得记下来的实现决定

- **不用 git clone，也不用 REST 列表接口**：前者要求用户机器有 git、要处理凭据、会在磁盘留
  工作区；后者有 60 次/小时未认证限额、翻大树要好几跳。
  `codeload.github.com/<owner>/<repo>/zip/<ref>` 一次请求拿到整棵树，解包用 fflate
  （纯 JS，无原生依赖）。
- **「有没有更新」不靠 commit SHA**：zip 里只有 `<repo>-<ref>` 目录名，拿不到 SHA。改用
  **内容签名**（路径 + 大小 + 每个文件的内容哈希，排序后取 sha256）。这反而更准——用户手工
  改过本地副本时签名能看出来，而 SHA 只反映远端变了没。

### 新增/改动

- 新增 `src/skills/repositories.js`：`parseRepositoryInput` / `downloadRepositoryArchive` /
  `readRepositorySkills` / `skillSignature` / `scanAndCacheRepository` / `readCachedArchive` /
  `dropRepositoryCache`
- 新增运行时依赖 `fflate@0.8.3`（解 zip；无原生扩展）
- 状态与快照新增 `repositories`；治理路由新增 `repo-add` / `repo-refresh` / `repo-remove`

### 验证

- 新增 `test/skills.repositories.test.mjs`（9 项）：四种地址写法归一、分支解析、非法地址拒绝、
  深层 `SKILL.md` 识别与非法名字跳过、坏压缩包给原因、签名稳定性、404/429 人话化、
  缓存落盘与移除
- `npm test` 612 项（608 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.11 — 回收站：删除可撤销，Phase 1（技能治理）完成

> Host + 客户端改动，需要重启一次 DSH。至此 Phase 1 的四项（外部来源、启停、分类、
> 回收站）全部落地。

### 新增能力

- **删除 = 移进回收站**，不是 `unlink`。技能目录里可能有用户手写的内容，撤销比确认更可靠。
- **回收站分区**：列出删除记录（名称 · 来源 · 删除时间），可「恢复」回原位置，或
  「彻底删除」真正抹掉文件；文件被手工清掉时如实标「文件已不在回收站」并禁用恢复。
- 删除按钮**只对可写来源显示**（`user-dsh` / `user-agents` / 项目两个根）；外部 Agent
  目录是只读的，那边不出现删除。

### 三条安全边界（都有测试钉住）

1. **只读来源一律拒绝**：外部 Agent 目录的文件一个字节都不碰。
2. **被删条目必须来自当前扫描结果**：客户端只发一个路径，`skillAt` 先证明它确实在扫描
   结果里，否则就等于把「删除任意文件」开成了一个 HTTP 端点。
3. **恢复绝不覆盖**：原位置已有同名技能时拒绝恢复，旧内容留在回收站；**彻底删除**只允许
   删回收站目录里面的东西 —— `state.json` 是用户可手改的文件，不能拿它当任意删除的入口。

跨设备时 `rename` 会 `EXDEV`，此时退回复制 + 删源，失败则清掉半成品。

### 新增/改动

- 新增 `src/skills/trash.js`（移动 / 恢复 / 彻底删除 / 列表 / `isInsideRoot`）
- `src/index.js` 治理路由新增 `trash-skill` / `trash-restore` / `trash-purge`
- `skillSources.jsx` 技能卡片增加「删除」（可写来源才渲染）
- 客户端新增「回收站」分区
- `/runtime` 的 `skillGovernance` 增加 `trash`

### 验证

- 新增 `test/skills.trash.test.mjs`（10 项）：目录束/平铺文件删除、只读拒绝、不存在拒绝、
  恢复原样、占用时拒绝且不覆盖、彻底删除、越界路径拒绝、排序与 `exists`
- `npm test` 603 项（599 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.10 — 技能分类：只记策略、不移动文件

> Host + 客户端改动，需要重启一次 DSH。迁移进度：Phase 1（技能治理）的分类部分。

### 新增能力

- **分类管理**：新建 / 改名 / 删除，每个分类可整体启停；技能卡片上多了一个「所属分类」
  下拉（`未分类` + 各分类），选中即归组。
- **一个技能最多属于一个分类**：再分配会自动从旧分类移走，避免「这个开关到底管谁」的歧义。
- **停用分类 = 一次停用它下面的全部技能**：判定顺序是 `来源 → 分类 → 技能`，三者逐个取与。
  于是「整组临时关掉」不必逐个点，而分类外的技能不受影响。
- **分类不移动任何文件**：它只存在于 `$DSH_HOME/dsh-skills-mcp-manager/state.json`
  （`categories.<name>.skills` 记录 `source\0scope\0name`）。挪目录会连带改坏 DSH 的原生
  发现和用户自己的 git 记录，而分类是纯管理视图。

### 实现要点

- 状态层新增 `normalizeCategoryName`（去空白、拒绝空名/超长/控制字符）、`categoryOf`、
  `categoryList`、`createCategory` / `renameCategory` / `deleteCategory` / `assignCategory` /
  `setCategoryEnabled`；`effectiveEnabled` 增加分类这一级。
- 治理路由新增 5 个 op：`category-create` / `category-rename` / `category-delete` /
  `category-enable|disable` / `category-assign`（技能仍按**当前扫描结果里的路径**校验，
  客户端给的路程不作数）。
- `/runtime` 的 `skillGovernance` 增加 `categories: [{ name, enabled, count }]`。
- 分类区刻意**不复用** `smp-card` 那套类名（列表页有结构测试按卡片计数），改用
  `smp-skillCategoryRow` / `smp-skillCategoryName` / `smp-skillCategoryActions`。

### 验证

- `test/skills.governance.test.mjs` 增至 14 项：分类名规范化、建/改名/删与成员跟随、
  单分类约束、分类停用连带、快照里的分类清单与计数
- `npm test` 593 项（589 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.9 — 技能治理：外部 Agent 来源 + 逐技能/逐来源启停

> Host 侧改动，需要重启一次 DSH。这是「把 `@michengai/dsh-skills-manager` 的能力迁进本插件」
> 的第一阶段（技能治理）。分类与回收站还没做。

### 新增能力

- **外部 Agent 目录纳入统一管理**：Codex、Claude Code、Gemini、Cursor、Copilot、Trae、
  Roo Code、Qoder、Lingma、CC Switch 的技能目录现在会被扫描并显示，与 DSH 自己的四个根
  放在同一页里。这些目录**只读**：本插件从不写它们。
- **逐技能启停 / 逐来源启停**，**不改动任何源文件**。分类、来源、路径都只存在于本插件自己的
  状态文件里：`$DSH_HOME/dsh-skills-mcp-manager/state.json`。
- **技能 tab 新增「按来源启停」分区**：每个来源一行标题（名称 · 技能数 · 只读标记 · 开关），
  下面按来源列出技能卡片（名称 · 描述 · 查看详情 · 开关）。

### 停用是怎么真正生效的（关键实现）

`skills.registerProvider` 注册一个 provider 报出候选，**同名条目由 rank 决胜，数值越小优先级越高**：

- 对 DSH 原生根，我们报出**同名**候选并带 `rank = 原生 rank - 1`（project-dsh 100→99、
  project-agents 200→199、user-dsh 400→399、user-agents 500→499），从而盖过官方 provider；
- 停用的技能**仍被列出**，但 `invocation` 置为 `{ modelInvocable: false, userInvocable: false }`
  —— 这是「技能还在磁盘上，只是不再提供给模型」的表达方式；
- 每次启停后调用 `control.invalidate()`，否则 DSH 的目录缓存会继续按旧策略回答「可调用」
  （表现为「面板停用了、模型还能用」）。

### 新增/改动的文件

- 新增 `src/skills/sources.js`（来源注册表与 rank 规则）、`src/skills/state.js`（策略状态，
  临时文件 + rename 原子写）、`src/skills/governance.js`（扫描 + 策略合成）、
  `src/skills/provider.js`（skill provider）、`src/skills/governance-route.js`
  （`POST /dsh-skills-mcp-manager/skills-governance`）、`src/skills/http.js`（写路由共用的
  三道守卫，`/skills` 与 `/skills-governance` 共用一份）
- 新增客户端组件 `lib/src/components/skillSources.jsx`（纯函数渲染，`smp-skill*` 类名）
- `src/index.js`：注册 provider（用 `ctx.inject(['skills'])`，缺少该服务时只降级不拖垮 MCP 面板）、
  注册治理路由、`/runtime` 增加 `skillGovernance`

### 验证

- 新增 `test/skills.governance.test.mjs`（9 项）：rank 方向、来源启停、单技能启停、
  重新启用不留痕、状态文件原子写与损坏回退、provider 的 invocation 与 rank、
  正文回读、非 kebab-case 名字被跳过
- 新增 `test/components.skillSources.test.mjs`（9 项，队友写）
- `npm test` 588 项（584 通过 / 4 平台跳过 / 0 失败）、`check:names`、`build`、Host 冒烟全绿


## 0.5.8 — 工具勾选改成「先攒后存」：勾几个不再刷新几次

> 纯客户端改动，刷新页面即可，不需要重启 DSH。

### 现象

给一台 MCP 服务器逐工具勾选时，**每勾一下就整页重载一次**：已展开的卡片被自动收起、
页签跳回默认。想勾三个工具，就得把卡片展开三次。

### 根因

勾选每次都直接写 settings 文档（`form.set('toolFilters', …)`），而设置壳层在这份文档
变更后会**重新挂载** section —— 组件内的 `useState` 随之清零，展开状态与页签一起丢。
不是渲染慢，是每点一下都真的重挂载了一次。

### 修法：保存闸门

勾选与模式切换现在只改**本地草稿**，不产生任何写入；点「保存修改」才把整份
`toolFilters` 一次提交。整份字段一次写入 ⇒ 无论改了几台服务器，都只有**一次**重载。

- 顶部提示条：`工具勾选有 N 台服务器未保存` + 「保存修改」「撤销」；
- 卡片内也有一个「保存修改」（勾选时视线在卡片上，提示条可能已滚出视野）；
- 改回与已保存一致时自动从草稿里移除，脏计数不会虚高；
- 保存失败时**保留**草稿并显示原因，勾的东西不会凭空消失；
- 草稿存在模块作用域：勾到一半关掉设置面板再打开，勾选还在（页面刷新才清空）。

### 顺带补强

保存那**一次**写入仍会触发重挂载。`tab` / `expanded` 现在也放在模块作用域，
所以那次重载不会把你正在看的卡片和页签收走。

### 验证

- 新增 `test/client.filterSaveGate.test.mjs`（4 项）：用 harness 记录的
  `doc.setCalls` 断言「勾选时 0 次写入、保存时 1 次且内容正确、撤销 0 次」；
- 新增 `test/client.filterUiState.test.mjs`（2 项）：模拟壳层重挂载后卡片仍展开、页签不跳回；
- harness 新增 `remount()` 与写入记录，`npm test` 570 项（566 通过 / 4 跳过 / 0 失败）。


## 0.5.7 — `!!js` 表达式不再被面板写坏

> 本版是 **bug 修复**，无破坏性变更、无迁移步骤。Host 侧改动需要重启一次 DSH。

### 1. 编辑卡片不再把 `env` / `headers` 里的 `!!js` 固化成普通字符串

**现象**：在面板里编辑一张已有卡片并保存，**哪怕只改 `serverName`**，该行 `config.env` /
`config.headers` 里的 `!!js` 表达式会被重写成普通字符串：

```yaml
env:
  TAVILY_API_KEY: !!js process.env.TAVILY_API_KEY
# 保存后（只改了名字）
  TAVILY_API_KEY: process.env.TAVILY_API_KEY     # 标签丢失 → 运行时变成字面量
```

`dsh-mcp-client` 会把这个字面量当成真实密钥发给下游：401、按退避重试、最终该 server
在界面上显示永久失效。

**两条成因**，现在都断掉了：

- **门控被兜底抵消**。`lib/src/crud/servers.js` 的 `commonFields()` 每次编辑都带上 `env`
  文本，而 `src/patch/apply.js` 里 `else if (op.env !== '')` 的兼容分支把「字段非空」当成了
  「用户改过」，`envChanged` 保护形同虚设。判据改成**字段存在与否**（`undefined`）：
  旧客户端根本不发这个键，新客户端总会发（`false` 也发）。
- **整段替换**。`setRowConfigField('env', plainObject)` 换掉的是整棵子树，节点上的 tag 自然
  消失。新增 `setRowConfigFields()` 走**键级合并**：只写真正变了的键，未改动的键原样保留
  （tag、引号、顺序都不动）。`env` 与 `headers` 共用同一条路径。

配套的两条约定：

- 用户在表达式框里改原文（`process.env.X` → `process.env.Y`）时**保持标签**——编辑一个表达式
  不是在要求一个字面量；想把普通键升级成表达式，写显式前缀 `!!js ` 即可。
- `runtime` 字段同样改为「请求带了才写」，避免不认识该字段的调用方把用户的 `auto` 改回 `system`。

### 2. 什么都没改的保存不再写盘

变更判据从「逐字段脏标记」换成**重新序列化后的全文比对**：脏标记只能说「我 set 过」，
说不出「set 进去的值和文件里原本的一样」。空写入的代价并不小——滚动 `.bak`、改 mtime、
触发 Loader 的防抖重载（实测约 4 秒），而界面上的数字一个都没变。

这个判据是精确的：`parseDocument → toString` 对 profile patch 是字节级往返无损的
（已在真实 627 行配置上逐字节验证）。

顺带修掉一类噪音：只改名字时，stdio 行不再平白多出一行 `args: []`。

### 3. `args` 里带空格的路径不再被拆开

面板把 argv 投影成**一行空格分隔的文本**，编辑后再切回数组。`D:\…\KBase MCP\server.py`
是一个目录，切完却成了两个参数——表现为「只改了个名字，kbase 就连不上了」。

现在 `formatArgs()` 与 `splitArgs()` 互为逆运算：含空格或引号的参数在投影时加上引号
（`'…'` / `"…"`），解析时认引号。反斜杠**不是**转义字符，Windows 路径原样往返。

### 验证

- `npm test`：564 项（新增 13 项表达式回归 + 1 项 argv 往返）
- 新增 `test/patch.apply.expressions.test.mjs`，覆盖：只改名字 / 增删键 / 改表达式原文 /
  显式前缀升级 / 清空 headers / toggle / 无 env 行的 args / 旧客户端路径 / 无改动保存不写盘 /
  未知行报错
- 在真实 627 行 profile 副本上逐条验收：只改 `serverName` 时 `git diff` **只有一行**，
  `!!js` 计数 16 → 16，行数 628 → 628


## 0.5.6 — 配置与文件分家：技能只剩磁盘，MCP 只剩文件 CRUD

> **破坏性变更。** 升级前后请读 [`docs/MIGRATION-0.5.6.md`](docs/MIGRATION-0.5.6.md)。

这一版删掉了插件 settings 里的**技能、命令与读模型字段**：

- **技能**：`config.skills[]` 与 2s 对账镜像删除，`SKILL.md` 是唯一真源；增删改/预览全部走
  `POST /skills` 与 `GET /skill`。
- **MCP 行**：只有 `cordis.patch.yml` 里的 Loader 行是配置；增删改走 `POST /rows`，
  响应直接带回写后的行列表。
- **命令**：`rowOps` / `skillRequest` / `reconnectRequest` / `importRequest` 全部删除，
  改成 `/rows`、`/skills`、`/reconnect`、`/import` 的请求/响应；重启不会再重放旧命令。
- **读模型**：`profileServers` / `discoveredSkills` / `probeState` / `oauthServers` /
  `workspaces` 等不再写进 settings，`/runtime` 每次现算；settings 只剩 `toolFilters`。
- **迁移**：`config.servers[]` → 带 `scope` 的 Loader 行；`config.skills[]` → `SKILL.md`
  （已存在的文件优先）；其余旧键删除。所有写入仍走文件锁 + 备份 + 原子写。

验证：`npm test` 530 项（526 通过 / 4 平台跳过 / 0 失败）、`npm run check:names`、
`npm run build`。


## 0.5.6 — MCP OAuth：点击授权与自动刷新

> **本版没有破坏性变更。** 新增能力可以在老配置上直接生效；`needs-auth` 状态与手贴
> `Authorization` 请求头的旧做法都保留。Host 侧改动需要**重启一次 DSH**，客户端改动刷新页面即可。
>
> 使用与安全说明见 [`docs/oauth.md`](docs/oauth.md)；设计取舍与逐条实测证据见
> [`docs/oauth-feasibility.md`](docs/oauth-feasibility.md)。

### 1. 受 OAuth 保护的 MCP 服务器现在能真正连上了

0.5.5 及以前，面板只能把 401 **识别**成「需要授权」并如实标注 —— 因为
`dsh-mcp-client` 构造 transport 时只传 `requestInit.headers`，从不传 `authProvider`，于是 SDK 的
`if (status === 401 && this._authProvider)` 分支永不成立，客户端把授权要求当成网络故障重试 10 次后
永久放弃。用户看到的是「已放弃重试」，而真相是「去授权一下就好」。

现在卡片上有一个**授权**按钮：点它拿到授权链接，复制到浏览器完成登录，回调落在 DSH 自己的端口上，
令牌随即落盘。之后每次请求前 SDK 都会读一次令牌，401 时自动用 refresh_token 续期 —— **不再需要手贴
header，也不会因为令牌过期而静默变砖**。

实现分三个部件，每一个都能独立地如实失败：

| 部件 | 做法 |
|---|---|
| SDK 定位 | 从宿主包 `import.meta.resolve` 的位置反推运行时 `node_modules`，取 SDK 的 **ESM** 入口 |
| 原型补丁 | 在 `StreamableHTTPClientTransport.prototype.start()` 里注入 `_authProvider` |
| 流程 | 直接用 SDK 的 `auth()` 编排（发现 → DCR → PKCE → 换令牌 → 刷新），本插件只补两段式与回调 |

**为什么打在 `start()` 上**：`Client.connect()` 必调 `start()`，而 Streamable HTTP 的 `start()`
不发 HTTP（2.2.0 里只有两行）。首个请求在 `_startOrAuth()` / `_send()` 里，都会先
`await _commonHeaders()` —— 那里读 `_authProvider`。

**为什么必须命中 ESM 那一份**：SDK 是双包，`index.mjs` 与 `index.cjs` 给出**不同的 class 对象**
（实测 `===` 为 false）。`dsh-mcp-client` 是 `"type": "module"`，走 ESM。补丁打在 CJS 那份上不报错，
只是永远不生效 —— 表现是「点了授权没反应，日志里什么都没有」。

### 2. 补丁必须能如实失败，否则就是一个假按钮

SDK 的私有字段（`_authProvider`、`_commonHeaders`、`start`）会随版本变化，所以：

- 打之前检查三者的存在性、以及原型是否可扩展；
- 打之后**用真实例验一次** `_commonHeaders()` 真的带上了 `Authorization`；
- 任何一步不成立 → `oauthState.ready = false` + 原因，面板显示原因并**不显示按钮**。

第三点是关键：这类补丁最坏的结局不是抛错，而是「装上了但没生效」。用户会看到一个永远点不成功的
按钮，并以为是自己操作错了 —— 比没有按钮更糟。

### 3. 授权状态与令牌是两件事

`oauthServers` 投影只发布「有没有令牌、能否刷新、何时过期、要不要你去点」，
**绝不包含令牌本体**。投影会写进 profile 的 patch 文件，把 `access_token` 放进去等于把它写盘，
并可能进日志。

凭据单独存放：`$DSH_HOME/dsh-skills-mcp-manager/oauth/<serverName>.json`，
目录 `0700`、文件 `0600`，**一台服务器一个文件**（一份坏 JSON 不会让全部授权一起消失）。

### 4. 回调路由是唯一不做 `requestRejection` 的路由

授权服务器把浏览器 302 到 `redirect_uri` 时**不带** DSH 的浏览器鉴权 cookie，加上那道检查的唯一
结果是每次回调都被 401，授权永远完不成。安全边界完全落在 `state` 上：

- 定长比较（`timingSafeEqual`），**按 UTF-8 字节**比长度（用字符数会让它抛错，把一次伪造回调变成 500）；
- 一次性 + 10 分钟超时；
- `state` / `code` 必须各出现一次（重复参数是绕过「取第一个」的经典手法）；
- 只接受 GET，响应带 `cache-control: no-store`。

### 5. 升级 DSH 0.2.1 解锁的两项优化

- **SDK 2.2.0 不再让静态 `Authorization` 吃掉动态令牌**。2.0.0 的实现是
  `new Headers({ ...dynamic, ...static })`（静态赢），2.2.0 改成先用静态值建 `Headers` 再
  `set('Authorization', …)` 覆盖。实测：2.0.0 下 `init[Authorization]` 会覆盖动态令牌、`init[authorization]`
  会拼成 `Bearer A, Bearer B` 的坏头；2.2.0 下两种大小写都是动态令牌获胜。**因此注入路线不需要先删除行内
  `Authorization`** —— 调研文档里那条「必须先删 header」的前提只对 2.0.0 成立。
- **`dsh-tools` 的 `mode` 收窄**（`native` / `ptc` / `both` → `native` / `ptc`）。本插件不依赖它，但
  若将来要引入 PTC，只能整体切换，不能混用。

### 6. 顺带修掉的两处门禁问题

- **`host-smoke.mjs` 的响应桩 `setHeader` 是 `noop`**：断言读 `cache-control` 永远读不到，于是
  「回调整页不可缓存」这条断言**永远不会失败**。改成真的存 header —— 一个不会失败的断言等于没有断言。
- **`oauthServers` 一度把「上次读取时刻」发布进投影**：那个值每个 TTL 就变一次，会让投影的 key
  在每次 publish 都不同，于是 Host 每 5 秒写一次 settings。这正是 0.5.3 修过的
  `discoveryInfo.at` 老毛病，被现有的「空闲扫描与连接倒计时不触发 settings 写盘」断言当场抓住。
  现在发布的是**凭据本身**的变更时间，读取时刻只用于 TTL。

### 7. 真机验证暴露并修掉的两个问题

**a) `redirectUri` 一直是空的。** 重启后 `oauthState.ready` 是 true、SDK 2.2.0 已加载、补丁验过，
但投影里 `redirectUri: ""`。根因：`oauthRedirectUri()` 读的是 `ctx.webServer`，而本插件的
`inject` 只有 `['loader']`，顶层根本拿不到那个服务（只能 `ctx.get('webServer')`）。
空 `redirect_uri` 的后果比看起来严重：SDK 的 `provider.redirectUrl` 为 `undefined` 时会把流程
判定为**非交互**，直接跳掉授权码分支 —— 而且完全静默，`ready` 仍说 true、按钮仍渲染。

**b) transport 与 flow 各持一份 provider。** `oauthLookup` 每次调用 `makeOAuthProvider` 新建
实例，而 flow 用它自己 Map 里的另一个。两份内存缓存互不可见：用户授权后 `flow.complete()` 把
令牌写进它那份，transport 仍读自己那份「没有令牌」的快照 —— 服务器永远 401，面板却显示
「已授权」。现在 `oauthLookup` 通过 `flow.providerFor()` 取**同一个实例**，并有单测钉住
「同一 (serverName, url) 必须返回同一个 provider」。

这两个都是由**真机/真协议**发现的，单元测试与冒烟都看不见：前者的冒烟桩把 `webServer` 只挂在
`ctx.inject` 上（不是宿主真实形状），后者的失败需要「授权成功之后再连接」才会出现。

### 8. 本机即可跑通 OAuth（新增两个脚本）

公网那几台当前都直接返回 200、不要求授权；内网明文 `http://` 又过不了 SDK 的 TLS 检查
（只豁免回环地址）。所以新增：

- `scripts/oauth-mock-server.mjs`（`npm run oauth:mock`）—— 一个**真的会 401** 的 mock MCP
  服务器，实现 PRM / AS 元数据 / DCR / PKCE 授权 / 令牌 / refresh，挂在 127.0.0.1。
- `scripts/oauth-e2e.mjs`（`npm run oauth:e2e`）—— 用**真 SDK + 真 HTTP** 跑完整条链路：
  401 → 发现 → DCR → PKCE → 换令牌 → 带 Bearer 连上 → 调用工具。

回环地址是协议层面允许的明文 OAuth 路径（RFC 8252 §7.3，SDK 的 `isLoopbackHost` 明确豁免），
所以这条验证不受内网 TLS 限制影响。没有 mock 在跑时**跳过并说明原因**。

### 9. 内网明文 token 端点（默认关闭的例外）

SDK 的 `assertSecureTokenEndpoint` 无条件拒绝向非 https 的 token 端点发凭据，只豁免回环
地址。内网部署的授权服务器（如没配证书的 MCPHub）正好落在这条线外，于是 OAuth 在换令牌
那一步必然失败。

新增**每服务器单独、默认关闭**的 `allowInsecureTokenEndpoint`（面板里是「允许明文 token
端点」勾选框）。开启后：

- 只有这一台服务器的 token 交换与刷新走 `src/mcp/oauth/insecure.js`（RFC 6749 §4.1.3
  的一个表单 POST）；
- **SDK 一行不改** —— 所有 HTTPS 服务器继续走 SDK 的完整编排。不 patch SDK 是刻意的：
  patch 一个没有公开扩展点的私有实现，升级就会坏，而且坏得静默；
- 每次明文请求都记一条 warning，写着端点地址 —— 那是用户日后唯一能查到自己开过什么的证据。

它不放宽 SSRF 保护、不影响发现 / DCR / 授权端点、不改变凭据落盘位置与 0600 权限。
没有这个字段的旧配置读作 `false`（拒绝），且关闭时会**删掉配置键**而不是写 `: false`。

同一问题 MCPHub 自己也用同样思路解决（`allowInsecureTokenEndpoint`，默认 `false`），
见 [MCPHub OAuth 文档](https://docs.mcphub.app/features/oauth#http-token-endpoints-in-private-networks)。

### 10. 持久化部署：`scripts/pack-deploy.mjs`

真机上踩到一次：`npm run deploy` 把 0.5.6 拷进了 profile，但 profile 的 `package.json`
依赖仍指向 **0.5.5 的 tarball**。DSH 重建 profile 时按那份依赖重装，覆盖了拷贝进去的目录 ——
跑起来的其实是 0.5.5，于是 `/oauth` 与 `/oauth/callback` 全是 404，而 `package.json` 说
0.5.5，一切看起来都正常。症状是「新功能完全不存在，也没有任何报错」。

`deploy.mjs` 只做文件拷贝，这在设计上就不够：**profile 的依赖指向才是真相**。
新增 `scripts/pack-deploy.mjs`：

1. `npm pack` 出当前版本的 tarball（会跑 `prepare` → build），写进 `~/.dsh/plugin-packages/`
2. 校验 tarball 里真的有 `dist/index.js` / `lib/client.js` / `cordis.patch.yml`
   （否则会「部署成功」但插件不可用）
3. 把 profile 依赖指向新 tarball
4. 顺带跑一次 `deploy.mjs`，让不重建 profile 的情况下也立刻生效

新版本用**新文件名**，不覆盖旧 tarball：回退就是把依赖改回旧那行再重启。

### 11. 表单里的布尔设置改成开关，两行文案不再被挤

两处都来自同一个旧样式 `.smp-inlineCheck { height: 32px }`：

- 布尔设置是 `<input type=checkbox>`，而这张表单里其它布尔控件（卡片上的启用/停用、
  技能启用）都是宿主自己的开关。同一个页面两种表达方式，读起来像两套系统拼出来的。
- **固定 `height: 32px` 是真正的 bug**。这些说明几乎都是整句话，两行 13px/18px 需要 36px，
  于是第二行被压在第一行上、看起来像被裁掉。单行文案下完全正常，所以它一直没被发现 ——
  换行是常态，不是例外。

现在两条都渲染成 `smp-switchRow`：**文字在左、开关固定贴右、两者上下居中**，
标题与后果说明分成上下两行。开关贴右是刻意的 —— 整张表单的布尔设置都应该读成
「这一项叫什么 → 它是哪一档」，位置不再随文字长短左右浮动。删掉了固定高度
（`min-height` 代替），字段内间距 4px → 6px，标签行高 18px → 19px。

两个开关分属不同概念（连接策略 / OAuth 安全），中间加了一条 `.smp-divider` 横线：
没有它时两块文字挨在一起，读起来像一个开关组里的两行，而不是两项各自独立的设置。
横线用 `1px` 而不是卡片边框那种 `.5px` —— 一条在非 retina 屏上会消失的分隔线，
比略重一点更糟，何况它是这里唯一区分两组的东西。

同一个问题还暴露出**展开详情**的对比度问题：`.smp-detailsKey` 和 `.smp-detailsValue`
两级灰（tertiary / secondary），于是「行 id」和它右边那串 id 糊成一片低对比文字，
分不清哪个是标签、哪个是内容。值是**数据**，键只是说明 —— 值改成主色（正文黑），
键保留三级灰。

顺手把开关的渲染收编成一处 `switchControl`：它原本在三个地方各写了一遍（MCP 卡片、
技能卡片、表单），只是标签和回调略有不同。第十三处副本出现时「这是哪个开关」就会变成
每个调用点各自的问题，而且回退分支只有被碰到的那一处会被测到。

还修掉一个被这次改动放大的错标：「连接与重连（留空 = 用 DSH 默认值）」那个字段里现在
只有一个开关，**没有可留空的东西**，而三个重连数字早已预填真实默认值、不再靠留空表达
默认。一条让用户去找输入框的提示、旁边却没有输入框，比不写还糟 —— 改成「连接失败处理」。

测试加了 `test/styles.panel.test.mjs`：钉住「开关行不能有固定高度」「文字列必须
`min-width: 0` 否则长句子撑破对话框」「旧勾选框样式必须删掉（死样式会被人照抄）」。
这些是布局契约，渲染一张截图证明不了换行以后还对 —— 上一版在单行下完全正常，正是这种
假阳性让它活到了用户看见为止。

### 12. 卡片详情去掉重复信息

两处都是「同一件事说了两遍」，而两遍必然漂移：

**删掉「状态」行。** 卡片右侧的开关就是启停状态的唯一真源。再写一行
「已启用 / 已停用」等于同一件事有两个出处 —— 而且它们确实会不一致：开关是**乐观更新**的
（点了立刻变），文字来自投影（下一轮才到），中间那段时间两处说的不是一回事。
MCP 卡片、项目条目、受管技能三处一起去掉（没开关的磁盘技能本来就没有这一行）。
连接状态那块早就遵守这条了（`client.js` 里的注释：「「已停用」本身就由右边的开关表达」）。

**「作用域」不再重复「工作区」三个字。** 键已经写了「作用域」，值再带
`工作区：` 前缀，这一列就读成 `作用域 | 工作区：/p/tcl` —— 同一个词说了两遍，
还把真正要看的路径推向右边。现在全局档只写「全局」，项目档直接给路径。

注意只改**值**：导入卡片的「选工作区」、表单里的「作用域（哪个工作区可用）」
都是**解释性**文案，那里说清「工作区」是必要的，删掉反而更难懂。

### 13. 项目级行的启用开关写错了层级（「点了没反应」）

真机上点了开关没反应，查出来是**两个「启用」概念混在了一起**：

| 层级 | 谁在用 | 项目级行 | 全局行 |
|---|---|---|---|
| entry 的 `disabled` | Loader 是否自己连接 | **必须永远 true** | 就是用户开关 |
| `config.enabled` | 用户界面上那个开关 | 就是用户开关 | 不用 |

项目级行必须永久 `disabled: true`，因为插件自己把它挂进匹配的 agent —— Loader 一旦
也连它，同一个服务器就有两个客户端、两套工具、一个命名空间。所以用户开关只能存在
`config.enabled`。

但 `toggle` 对所有行都写 entry 级 `disabled`，于是：

- **关掉**时写 `true` 覆盖本来就是 `true` 的值 → 没有变化 → 落到「row not found」，
  开关看起来是死的；
- **打开**时清掉 `disabled` → Loader 直接连接了插件也在挂载的行 → 重复连接。

现在按行的 `config.scope` 分层：项目级写 `config.enabled`（关掉写 `false`，打开**删键**，
与从未动过的配置逐字一致），全局行仍写 entry 级 `disabled`。测试两档都钉住，并反向验证
过把分支去掉后断言会失败。

### 14. 授权变成一次点击：菜单入口 → 自动开浏览器 → 自动重连 → 到期前刷新

原来点「授权」只是**拿到一个链接**，剩下的全是人工：复制、切浏览器、粘贴、登录、回面板、
点重连。整个流程里机器能做的部分都留给了人。现在：

| 环节 | 之前 | 现在 |
|---|---|---|
| 入口 | 只在「需要授权」的注记里 | 卡片 `…` 菜单里**始终**有 |
| 打开链接 | 自己复制粘贴 | Host 直接拉起**系统浏览器** |
| 授权完成后 | 回面板点「重连」 | **自动重连**，工具列表跟着刷新 |
| 令牌续期 | 等 401 触发 | **到期前 5 分钟**主动刷新 |

**为什么打开浏览器是 Host 做而不是 `window.open`。** 面板有两种宿主：Web 模式下面板
就跑在用户的浏览器里；桌面模式下它在 Electron 窗口里，`window.open` 开出来的是**另一个
Electron 窗口**，而授权页要求用户已登录中台 —— 登录态在系统浏览器里，开成 Electron
窗口等于让人在新容器里再登录一次。所以由 Host 调系统命令，两种模式行为一致。

Windows 那条命令有个容易错的细节：`cmd /c start "" <url>` 里的空参数是必须的，
`start` 会把第一个带引号的参数当成窗口标题，少了它 URL 被当成标题、浏览器根本不开。

**为什么预刷新不等 401。** 等 401 意味着「下一次请求已经失败」才动手。对 MCP 来说一次
失败不是单个请求的失败：客户端会退避重试，最后把整台服务器标成「已放弃」并把工具全部
下掉 —— 用户看到的是一台「坏了的服务器」，而不是「令牌过期了」。所以在到期前 5 分钟
先换新令牌。预刷新失败**不清旧令牌**：清掉等于让用户立刻失去连接，而重新授权本来也
还要再走一遍。

**为什么入口搬进菜单。** 注记是按当前状态条件渲染的：服务器一旦被判成别的状态、或用户
想换账号重新授权，入口就消失了。菜单是「对这台服务器能做什么」的固定清单，授权属于
那一类 —— 能不能用由服务器类型决定（OAuth 可用 + http 传输），而不是由某一刻的状态决定。
不可用时**不渲染**，理由是同一个：一个点了只会失败的按钮比没有更糟。

### 15. 端口每次启动都变：不再需要固定它

查清了端口从哪来 —— 桌面版把 Web 端口**写死**在启动参数里：

```js
// dsh-desktop-host/lib/index.js
args: ["--no-open", "--host", "127.0.0.1", "--port", "0"]
```

`--port 0` 让操作系统随机挑，**没有任何配置文件或环境变量暴露它**。而动态注册得到的
`client_id` 与注册时的 `redirect_uri` 绑定 —— 于是每次重启 DSH，缓存里那份 client 就
作废，再点授权只会得到一句难以理解的 `invalid_client`。

理论上能固定：bundle 行可以被用户 profile patch 按 id 覆盖。**但没这么做**——
`server.listen` 失败会 reject，端口一旦被别的程序占住，**整个 Web UI 起不来**。为了一个
OAuth 的便利给日常应用埋一个「打不开」的雷，不划算。

改成插件自己处理：`begin` 之前比对缓存 client 的 `redirect_uris` 与此刻的回调地址，
不一致就丢掉那份 client 让 SDK 重新注册（DCR 本来就是为这种场景设计的）。

三条边界都是刻意的：
- **地址一致时绝不重注册**：有些服务器对注册限流或要求管理员批准，无端重注册会把一条
  本来能用的路径变慢甚至变坏；
- **拿不到当前地址时什么都不清** —— 不知道就别动一份可能有效的凭据；
- **只清注册产物**（`clientInformation` / `pending` / `codeVerifier`），**令牌不动**：
  令牌可能仍然有效，清掉等于让一台本来能用的服务器掉线。

### 16. 勾上的「允许明文 token 端点」没生效（手写字段清单第三次漏项）

真机反馈：开关勾上了，换令牌那一步仍然报「允许明文 token 端点没有打开」。

根因在下游的**手写投影**：

```js
// candidateServers()（修前）
return rows.map((row) => ({ serverName: row.serverName, transport: row.transport, url: row.url, scope: row.scope }))
```

面板把 `allowInsecureTokenEndpoint: true` 写进了行，`serverRows` 也如实带出来了 —— 但
`candidateServers()` 在交给 OAuth 之前把它扔了。于是 `allowInsecure` 永远拿到 `undefined`，
`=== true` 恒为假。

**这个仓库已经是第三次栽在同一个模式上**：`toolCallTimeoutMs` 的投影漏过、`connectionChanged`
的比较清单漏过、现在是这个。共同的教训不是「记得加字段」，而是**别再重列字段**。
所以 `candidateServers()` 现在直接返回 `serverRows` 的结果，消费方各取所需 —— 结构上
没有可漏的清单了。

测试在源头守住：行里写了 `true`，投影必须带出 `true`；没写是 `false`；字符串 `"true"`
不算（配置可以被人手改成字符串）。

### 17. 弹出菜单被切掉：改成视口坐标 + 自动翻转

真机反馈：卡片靠近可视区底部时，`…` 菜单**下半截看不见**。两个原因叠在一起：

1. 菜单是 `position: absolute`，定位祖先是卡片里那个 `position: relative` 的小容器，
   而面板自己的滚动容器有 `overflow` —— 绝对定位的后代会被**裁剪**；
2. 它永远向下展开，根本没考虑「上方还有多少空间」。

改成 `position: fixed` + 打开前测一次触发按钮的位置：优先向下，下方放不下且上方更宽裕
就翻转向上；两边都放不下时选空间更大的一边，用 `max-height` 让菜单自己滚动而不是被切掉。
菜单位置是**视口坐标**，因此逃出了所有祖先的 overflow。

判定逻辑抽成 `lib/src/components/menuAnchor.js` 的纯函数 —— 「像素看起来对不对」只能靠
真机，不该和「该往上还是往下」混在同一个测试里。新增 9 条测试钉住：向下/向上/刚好放得下
时不跳、两边都不够时选宽敞的一边、项数越多越容易翻转、不会溢出视口左边缘、量不出来时
返回 null 安静降级。

顺手补两条真实缺陷：
- 滚动或改变窗口大小**关掉菜单**（视口坐标的菜单一滚就会停在一个已经不在这儿的位置，
  比关掉更糟的是让人点错东西）；
- 给 `.smp-menu` 加 `box-sizing: border-box`，否则 `padding` 会把 `min-width` 撑大一点。

### 18. 「授权」与「重新授权」两个入口各说各话

真机反馈：`…` 菜单说「重新授权」（凭据确实在磁盘上），正文按钮却说「授权」——同一个动作
两个名字，用户会以为按钮要重新走一遍全新的流程。

根因是两处的判据不同：菜单看 `oauthServers[s].present`，正文按钮只看连接状态。现在统一成
**磁盘上有没有凭据**这一个判据。

顺带把「有凭据但服务器仍拒绝」这种情形单独说清楚：此时不该再暗示「还没授权」——
凭据在、服务器仍 401，说明是**服务器不接受这份令牌**（被撤销、或服务器端鉴权配置变了），
重试没有意义。文案改成「已经保存了授权凭据，但这台服务器仍然拒绝了连接……若反复失败，
请检查服务器是否还要求其它的请求头」。这不是故障提示，是让人别再无效重试。

### 19. 明文端点上「重新授权」必然失败（SDK 刷新路径的 TLS 检查）

真机点「重新授权」得到：

```
authorization-could-not-start：Refusing to send credentials to non-https token endpoint…
```

根因在 SDK 的 `authInternal`：

```js
if (tokens?.refresh_token && !forceReauthorization) {
  try { newTokens = await refreshAuthorization(...) }
  catch (error) { if (error instanceof InsecureTokenEndpointError) throw error }
}
```

两件事叠在一起：**只要存在 `refresh_token` 就一定会尝试刷新**（与是否过期无关），
而刷新走的 `executeTokenRequest` 里 TLS 检查无条件执行，且这个错误被**原样上抛、不吞掉**。
所以「已授权 + 明文端点」之后，点重新授权永远炸在 refresh 上，根本走不到授权链接。

修法：明文端点下 `begin` 传 `forceReauthorization: true` 让 SDK **跳过**它自己的刷新。
用户点的是「重新授权」，本来就该拿一次新的授权。例外没开时则直接给出「去开哪个开关」的
说明，而不是把 SDK 的英文原文丢给用户。

transport 那条路径（撞 401）语义不同 —— 那里**刷新才是对的动作**，不该因为令牌过期把
用户弹去登录。所以新增 `prepareAuth`：先让 flow 用自己的实现换一次令牌，成功就让连接
重试；换不了才退回一次新的授权。

### 20. 有凭据却仍显示「需要授权」

鉴权挑战是**缓存值**（TTL 两分钟）。服务器不认这份令牌时（比如它的鉴权配置变了），缓存的
401 会一直把状态钉在「需要授权」上 —— 而用户再点一次授权也不会好，因为问题不在「有没有
授权」。

`deriveStatus` 增加 `hasCredentials`：**有凭据时，缓存的 401 不再产出 `needs-auth`**，
让它按连接的实际情况落到「重试中 / 已放弃」。重新授权的入口一直在 `…` 菜单里，并没有
因此消失。缺省值仍是「没有凭据」—— 不能让漏传参数变成「永远不提示授权」。

### 21. 「重新授权」只在真有用的时候出现

它不是永远有用的：**已连接 + 凭据有效**就证明这套凭据能用，此时把「替换凭据」这个动作
摆在手边只会让菜单变长。所以改成按需出现：

| 状态 | 菜单里有 |
|---|---|
| 没有凭据 | 「授权」（唯一的下一步） |
| 有凭据但没连上 | 「重新授权」（十有八九就是它坏了） |
| 已连上且有凭据 | 不出现 |

想换账号的路径没有断：先「清除凭据」（正文注记里），它会退回「授权」。

### 22. 授权完成后要等很久才正常：四个缓存没清 + 面板只能轮询

真机现象：走完授权回到面板，工具有点慢才出来，中间状态还会显示「需要授权」。

**原因一：授权前那三条观测结论一条都没失效。** 它们各有各的 TTL，都很短命，但都不是
「授权完成」这个事件能自动穿透的：

| 缓存 | TTL | 授权后它还说着 |
|---|---|---|
| `authCache`（鉴权挑战） | 2 分钟 | 「服务器回 401」 |
| `oauthStatusCache`（凭据状态） | 15 秒 | 「没有凭据」 |
| `probeCache`（连接探测） | 12 秒 | 「连接断开」 |

`authCache` 留着旧 401 会让卡片继续显示「需要授权」；`oauthStatusCache` 说「没有凭据」，
上一版加的 `hasCredentials` 抑制也就无从生效；`probeCache` 说「断开」会让重新挂载后的
第一次投影贴错标签。现在授权完成与重新挂载两处都会主动 `invalidateServerCaches()` ——
授权是**明确的状态跃迁**，这类时刻必须主动失效，而不是等缓存自然过期。

**原因二：面板根本不知道授权什么时候结束。** 它在另一个标签页里进行，面板只能等每 5 秒
的 `/runtime` 轮询。回调页和面板**同源**，所以回调页现在广播一声
（`BroadcastChannel`），面板立刻重拉一次。频道名放在 `src/mcp/oauth/channel.js`，两端
共用一份 —— 各写一个字符串迟早会有一边改错，而这种错是静默的。

顺带把回调页那句「如果面板还显示需要授权，点一次重连」删了：Host 现在会自动重连，
留一句用户不必做的指令只会让人以为坏了。

### 23. 新增/删除后列表不刷新（要重开设置页才看见）

真机时间线（用文件监视器抓的）：

```
11:05:25.993  PATCH 写成 3 行（含 gitnexus）   ← HTTP 路由 5ms 就写完了
11:05:26.794  Host rows=2                      ← Loader 还没重载 patch
11:05:32.007  rows=3                           ← 6 秒后才收敛
```

**写入一直是成功的。** 慢在三处，逐条修：

**a) 写完只发布一次，读到的是旧状态。** `publish()` 的行数据来自 **Loader 的 entries**，而
Loader 走文件监听重载 patch，实测约 4 秒。写完后立刻 publish 一次仍读到旧的 2 行，`key`
没变于是什么都不写，面板只能等下一个 5 秒定时器 —— 最坏 6 秒。

改成写完之后**追着发布几次**（300 / 800 / 1500 / 2500 / 4000 ms）。`publish()` 本身按 `key`
去重，所以多调几次的代价只是几次字符串比较，一旦投影真的变了就立刻写出去。这比「把定时器
调成 1 秒」好：那是空转，这是按需。

**b) 列表依赖 settings 文档，而那条路上有一层我们观察不到的镜像缓存。** 面板的乐观卡片 15 秒
超时后消失，于是列表退回旧值 —— 这正是「新增了但页面还是 2 个，重开设置页才看到」。

`/runtime` 是**每次请求现算**的普通 HTTP 应答，没有中间缓存，面板本来就在轮询它。现在行列表
也随它返回，面板**优先用 `/runtime`**，旧 Host 没有这个字段时回落到 settings 投影（两条路都在）。

**c) 完成命令后没有立刻重拉。** 新增了一个 `refreshPing`：一次成功的行命令、一次成功的设置
写入、以及回调页的广播，都会立刻重拉运行时状态，而不是等下一个 5 秒轮询。

**顺带修掉一个会让「新增无反应」变成静默失败的 bug**：

```js
if (!response.ok) throw new Error(`HTTP ${response.status}`)   // ← 被下面的 catch 接住
} catch (error) { queue(); return { ok: true, queued: true } }  // → 显示「已排队」
```

`/rows` 返回 500（Host 写文件真的失败）时，面板显示的是「已排队」，乐观卡片留在那里等一个
永远不会来的投影。现在只有 `404/405/401/403` 才换旧通道；其它非 2xx 是**失败**，并且把 Host
给的原因（响应体里的 `reason`）显示出来。

### 24. 那 4 秒不是写入，是「观察路径」绕了 Loader

写入一直很快：`/rows` 路由直接改 yml，**5 毫秒**。慢的是我们**怎么知道它改了**：

```
HTTP 路由写 yml                      5ms
dsh-hmr 监听到文件变更 + 防抖
重载 profile 插件 → Loader.entries 更新   ≈4s   ← 全卡在这
publish() 才看得见新行
```

`configuredMcpRows` 原来读的是 `loader.entries()` —— **Loader 的内存注册表**。而 Loader 是通过
文件监听才得知这次写入的，所以面板要等整条 profile 重载完。

**但这个文件本来就是我们自己写的。** 现在直接读它：`src/patch/readRows.js` 按 mtime 校验缓存，
读出所有 mcp-client 行；运行态字段 `phase` 仍从 Loader 按 id 合并（那个只有 Loader 知道）。

分工因此变得清楚：

| 来源 | 回答什么 |
|---|---|
| **patch 文件** | 配置真源：有哪些行、字段是什么 |
| **Loader** | 运行态真源：`phase`（连接状态） |

行进来了但 Loader 还没跟上时，卡片显示「连接中」—— 那**是真的**，不是占位符。Loader 追上后
自然变「已连接」。

效果：新增一行从 ~4 秒可见变成 **~几十毫秒**（写完之后 `republishSoon` 的第一次就能读到）。

### 25. 重构之后 smoke 全红：改的是通道，断言还在测旧通道

`13488ff` 把 settings 文档里的队列与投影整个拿掉了（技能只落磁盘、MCP 只做文件 CRUD），
单测跟着改了，**`scripts/host-smoke.mjs` 没改**：它还在断言 `skillRequest` / `skillResult` /
`rowOps` / `profileServers` / `oauthState` / `probeState` / `reconnectRequest` 这些已经不存在
的字段，46 条全红，脚本自己还崩了一次。

关键是**门禁当时是绿的**：`host-smoke.mjs` 找不到 app 的 node_modules 时会

```js
console.log('· 跳过 Host 冒烟…')
process.exit(0)          // ← 跳过 = 成功
```

CI 里没有 DSH 本体，所以这一关从未真正跑过。这个洞以前就有，只是当时冒烟是绿的，没人注意；
这一晚它正好把一条完全红的分支藏住了。

**冒烟重写**，与新架构对齐（121 条断言）：

| 旧（settings 通道） | 新（HTTP 路由 / 文件） |
|---|---|
| `skillRequest` 队列 + `skillResult` 回执 | `POST /skills` 就地回执 **且** 磁盘真的变了 |
| `rowOps` 排空 | `POST /rows` 直接把 patch 写掉，**响应里就带着新行** |
| `profileServers` 投影 | `GET /runtime` 现算（`servers` / `skills` / `probe` / `filter` / `oauth`） |
| — | 7 条路由全部注册、写路由只收 POST、非 JSON 被拒 415 |
| — | 技能读取只收 GET，且拒绝不在扫描结果里的路径（不能读任意文件） |
| — | `Host 从不写 settings`（实测 0 次） |

其中「响应里就带着新行」是这次 4 秒问题的回归钉子：它断言 `applyRowOp` 写完 **回读文件** 再
作答，不等 Loader 重载。反向验证过 —— 把那行回读去掉，两条断言立刻失败。

顺带把那个洞堵上：跳过时打 ⚠ 并明说「跳过不等于通过」，另加 `SMP_SMOKE_REQUIRED=1`
把跳过变成失败，发布流程可以用它确保这一关真的过了。

### 26. 部署脚本手改依赖，让 DSH 加载不到插件（设置页整块消失）

真机现象：部署 0.5.6 并重启后，设置里**整块没有「Skills & MCP」**，而所有 `/…/runtime`、
`/…/rows`、`/…/oauth` 路由全是 404 —— 插件根本没被加载，且没有任何报错。

根因是一次状态的**分裂**：

| 谁 | 认为这个包是什么 |
|---|---|
| profile `package.json`（被 `pack-deploy` 手改） | `file:…/…0.5.6.tgz` |
| pnpm 的 lock / `.modules.yaml`（从没更新过） | `git+https://…/dsh-skills-mcp-panel.git#b0fe723` |

`pack-deploy` 只改 `package.json`、再手工把仓库目录拷进 `node_modules`，**从不让 pnpm 重装**，
于是 pnpm 的记录一直是旧规格。DSH 启动时按自己的记录校正依赖，与磁盘上那份「看起来正确、
其实没人认领」的目录打架 —— 最终插件没被装配进 profile。

最难查的地方在于：手拷进去的代码是完整的、`require.resolve` 能解析、`dist/index.js` 甚至
是当前构建 —— 一切静态检查都正常，只有「它在不在 profile 的装配结果里」这件事是假的。

**修法**：`pack-deploy` 改用官方命令

```
dsh plugin --profile desktop add <tarball>
```

它跑 pnpm：写 `package.json`、更新 lockfile、按 tarball 重新安装，三者在同一次事务里对齐。
手改其中一份，就不可能对齐。同时删掉了「再拷一遍仓库目录」那一步 —— 它正是分裂的另一半：
一份手拷进去的代码会让目录看起来是好的，同时和安装器的记录不一致。

顺带修了一次**自举死锁**：迁移只能在 `apply()` 里跑，而插件加载不起来 `apply()` 就不会跑，
旧键永远清不掉。用产品自己的 `migratePanelConfig()` 在带外跑了一次（同样的锁+备份+原子写），
18 个条目迁移完成，`config` 变成 `{}`，3 个 MCP 行完好。

### 27. 真正的根因：插件不在 `dsh.profile.bundles` 里（装配清单）

接着上一节。重装之后设置页**仍然**没有「Skills & MCP」，路由依旧全 404。最终在
`profiles/desktop/hub.log` 里找到决定性证据：

```
10-20 09:40:06  install  uninstall.start  开始卸载 dsh-skills-mcp-manager
10-20 09:40:06  install  uninstall.done   卸载成功
```

**DSH 在 09:40 那次重启时自己把这个插件卸载了。** 卸载动作把它的名字从 profile 的装配清单
里摘掉了：

```json
"dsh": { "profile": { "bundles": [ … 20 项 … ] } }   ← 没有我们
```

而 `cordis.patch.yml` 里的条目还在、`node_modules` 里的代码也还在（前一次部署手工拷进去的）。
于是三样东西看起来都对，唯独装配清单里没有 —— **插件不加载，设置页整块消失，零报错**。

最坑的一点：`dsh plugin add` 在依赖已存在时会直接说「Already up to date」并**跳过注册**，
所以「再装一次」这个最自然的动作是无效的，反而会让人以为已经装好了。

**正确流程：先 `remove` 再 `add`** —— 这是唯一让管理器完整走一遍注册的组合。照着做完，
`bundles` 从 20 项变成 21 项，我们的包在其中。

`pack-deploy` 因此改成：

1. `dsh plugin remove` → `dsh plugin add`（强制重新注册）
2. **装配清单校验**：`dsh.profile.bundles` 里没有我们的包就当场失败并退出。依赖装上了、
   patch 有条目，都不代表插件会被加载；把这条做成硬失败，才不会又把「设置页为什么空了」
   留给用户去猜。

### 28. 「导入 MCP 能不能写进 yml」这条链路的测试缺口

导入在 0.5.6 里被拆成两段：`POST /import` **只扫描**（返回预览，绝不写盘），面板再对每台调
`POST /rows` 的 add。两段各自都有测试，**接缝没有** —— 而接缝正是最容易坏的地方：

| 扫描给出的形状 | `RowOp` 要求的形状 |
|---|---|
| `args: string[]` | `args: ' '` 分隔的字符串 |
| `env: object` | `env: 'KEY=VALUE'` 多行字符串 |
| `headers: object` | `headers: 'KEY=VALUE'` 多行字符串 |

转换只发生在面板那一行 `addServerOp({...})` 里。**转错不会报错**：行照样写进 yml，只是 stdio
行少了参数、http 行丢了 `Authorization` —— 表现为「导入成功但服务器连不上」，而没人会联想到
是导入时丢的。

新增 `test/import.toPatch.test.mjs`（5 条），从**真实的外部配置文件**开始走完整条链路，
最后逐字段断言 yml：

- stdio：`command` / `args` 还原成数组 / `env` 用户变量保留 / 项目行 `disabled: true`
- http：`url` / `headers` 两个键都保住 / 全局行不写 `scope` 键
- 多台一次导入：各自成行，不互相覆盖
- 同一台导入两次：按行 id 收敛，只留一行且取最新配置（多一行会让同一服务器连两次）
- 扫描本身**绝不写盘**（否则「预览后取消」无从谈起）

反向验证过两次：把 `args` 的转换改坏 → stdio 那条失败；把 `headers` 丢掉 → http 那条失败。

同一条链路也进了 Host 冒烟（8 条断言），因为它是真实写 yml 的路径：

```
✓ 导入扫描识别出 2 台（收到 ["imported-http","imported-stdio"]）
✓ 导入的两台都写进了 cordis.patch.yml
✓ 导入的 http 行保住了 headers（收到 {"Authorization":"Bearer smoke"}）
✓ 导入的 stdio 行 args 还原成数组（收到 ["-y","@smoke/pkg"]）
✓ 项目级导入写成 disabled: true
```

### 29. PATH 不再写进 profile：改成运行时注入

0.5.x 写 stdio 行时会把**宿主机整条 PATH** 塞进 `config.env`。理由是真的（桌面启动的 Host
环境里 `PATH=/usr/bin:/bin:/usr/sbin:/sbin`，不含 `node`，stdio 行会死在
`#!/usr/bin/env node` 上），但**解法放错了层**：

| 问题 | 表现 |
|---|---|
| profile 变成「只在这台机器上对」 | 拷到别的机器，`PATH=/Users/<某人>/…` 就是错的 |
| 面板把它显示给用户 | 「环境变量」文本框里出现几百字符的宿主机路径，既不该看见也不该编辑 |
| 每次保存重写一遍 | diff 里永远是噪音 |

PATH 属于**运行环境**，不是配置。所以：

- `applyRowOp` 的 4 处写盘改为 `userEnvOnly()` —— 只存用户填的变量，一个字节都不注入；
- PATH 由启动子进程时注入，那一步本来就在做，而且做得更对：`stdioMountConfig` 会把
  `npx -y <pkg>` 换成 `<内置 runtime 的 node> <pnpx.mjs> <pkg>`（绕开 pnpm 严格布局下的
  `ERR_PACKAGE_PATH_NOT_EXPORTED`），并把 runtime 的 bin 目录放进子进程 PATH。

**升级时主动清理**：新代码不再写 PATH，但也不会去改已经存在的键，所以迁移里加了一步
`dropInjectedPath()` —— 删掉所有 mcp-client 行 `env` 里的 `PATH`，删空了连 `env` 键一起去掉。

配套测试（改 1 条 / 加 5 条）：

- 原来那条「PATH 例外，它必须保留」改成「PATH 不再落盘」，并断言清空后不残留任何 env
- 新增「用户变量原样写入、不注入宿主机 PATH」：断言 yml 里**没有** `PATH`、**没有** `/Users/`
- 迁移两条：旧 PATH 被删且用户变量保留 / `env` 里只剩 PATH 时整个键去掉
- 新增 `test/project.mount.stdio.test.mjs`（3 条）：钉住**运行时注入**本身 —— 子进程 PATH
  里必须有内置 runtime 的 bin 目录，否则这一改会把 stdio 服务器彻底弄坏，而配置文件看上去
  完全正常

反向验证：关掉 `dropInjectedPath` → 两条迁移测试立刻失败。

### 30. 部署脚本把 Host 冒烟弄丢了

上一节把 `deploy.mjs` 从 `pack-deploy` 里去掉（它会把整个仓库拷进 profile 的 `node_modules`，
正是「安装状态分裂」的另一半）。但冒烟是 `deploy.mjs` 顺带跑的 —— **跟着一起没了**。

于是部署脚本变成「打包 + 改写依赖」，可以装上去一个**加载不起来**的包，而没有任何一步会发现。
这正是冒烟存在的理由：编译和单测都看不见「插件在真实 DSH 里 apply 时炸掉」。

现在冒烟放在**打包之前**显式跑，失败就中止部署。找不到 app 的 `node_modules` 时它自己会跳过
（并明确标注「未运行」），所以没有 DSH 本体的机器照样能部署。

### 31. stdio 服务器连不上：默认用 pnpx，而 pnpx 拉不到依赖

真机：新增 `npx -y @modelcontextprotocol/server-filesystem`，一直「连接中」，最后没连上。
手工按 mount 层解析出来的命令启动，拿到真实错误：

```
Cannot find package 'zod' imported from .../pnpm/store/v11/links/@modelcontextprotocol/
server-filesystem/2026.8.31/.../dist/index.js
```

`stdioMountConfig` 把 npm 家族一律换成「内置 node + pnpx.mjs」。而 pnpx 解析到的是 pnpm store
里那份包，**它的依赖没有被链接进 store 的 links 目录**，于是启动即退出。

对照实验，三个包：

| 包 | 内置 pnpx | 系统 npx |
|---|---|---|
| `server-everything` | ✓ | ✓ |
| `server-memory` | ✗ `ERR_MODULE_NOT_FOUND` | ✓ |
| `server-filesystem` | ✗ `ERR_MODULE_NOT_FOUND` | ✓ |

不是个别包的毛病，而是「用 pnpx 跑第三方包」在 pnpm 严格布局下的通病 —— 这正是
`stdioMountConfig` 注释里提到的 `ERR_PACKAGE_PATH_NOT_EXPORTED` 那一类。

**默认值选反了**。`runtime` 既不在 schema 也不在面板上（只能手改 yml），所以「让用户自己
选 system」这条路是断的。改成：

- **默认走系统 `npx`**（`resolveCommand` 能正确解析到 `/usr/local/bin/npx`）；
- 内置 runtime 保留为**兜底**：只有系统找不到 `npx` 时才用 —— 它的存在理由仍然成立
  （桌面启动的 Host `PATH` 里可能没有 node）；
- `runtime: auto` 仍可显式强制走内置（保留旧行为），`system` 强制走系统。

修复后再手工启动同一个包：`{"serverInfo":{"name":"secure-filesystem-server","version":"2.0.0"}}` ✓

### 32. 「连接中 约 54s」不会自己走，点一下才刷新

`/runtime` 轮询里有这么一句：

```js
if (document.visibilityState === 'hidden') return
```

它把**「不可见」当成「不该更新」**。页面一旦被判成 hidden（浏览器切后台、DSH 的 Web 视图、
某些嵌入场景），倒计时就永远停在某个数字上，界面上没有任何迹象说明它在冻着。用户唯一能做
的是切换卡片 —— 那会重建 effect、立刻拉一次，于是现象变成「点一下才刷新」。

改成**降频而不是停止**：hidden 时距上次成功拉取不足 15 秒就跳过，超过了照常拉。回到前台由
`visibilitychange` 立刻补一次。后台每 15 秒一次的成本可以忽略，换来「计时器永远在走」。

**测试环境的坑**：harness 里原先**根本没有 `document`**，所以 `typeof document !==
'undefined'` 为假，那条 guard 在测试里从没执行过 —— 这个 bug 也就永远测不出来。给 harness
补了 `document` 桩（`visibilityState` 可配置，并能在运行中切换、派发 `visibilitychange`）。

新增测试驱动 5s 定时器两次：① 刚拉过时不该空转（降频生效）；② 把时钟推过 15s 后必须再拉
（不会冻住）。反向验证：把 guard 写回 `return` → 第 ② 条立刻失败。

### 33. 「运行时」下拉是纯装饰：选什么都不生效

用户问得对：「我选择 stdio 选择 harness 运行时，启动不起来，那不就是有 bug 了吗，那默认用的
是运行时」。查下去比这更糟 —— **那个选择从来没到达 Host**：

| 环节 | 有没有 `runtime` |
|---|---|
| 面板下拉框 | ✓ 有 |
| `commonFields()`（发出命令） | **✗ 没有** |
| `RowOp` schema | **✗ 没有** |
| `applyRowOp` 写盘 | **✗ 没有** |
| `serverFromRow` 读回 | **✗ 没有** |

所以 Host 永远走自己的默认分支，用户选什么都一样，而且 yml 里不留任何痕迹、界面上也看不出
异常。这就是「控件不接线」那一类最难自己发现的 bug。

现在整条链路打通，并加了 `test/mcp.runtimeWiring.test.mjs`（5 条）逐层钉住：

```
面板选择 system  →  命令带 system  →  yml 不写键（默认）→  读回 system  →  启动 npx
面板选择 auto    →  命令带 auto    →  yml 写 runtime: auto → 读回 auto   →  启动 内置 node+pnpx
```

**默认值改成 `system`**，因为这个选择器原本标着「跟随 Harness（自带 node + pnpx，**推荐**）」——
而推荐的那一侧正是跑不起来的：pnpx 解析 pnpx store 里那份包时依赖没有被链接进去
（`Cannot find package 'zod'`）。文案也改成如实描述适用范围。

顺带修掉一条测试抓到的回归：`draftFromRow` 把 `runtime` 写死成默认值，导致**用户选过
`auto`、只要编辑一次就被悄悄改回 `system`** —— 改动还发生在用户没碰过的控件上。现在回填
行里的实际值。

### 34. 测试

新增 78 个用例（399 → 454 全绿），四个文件，**都不 import 宿主包**（CI 上没有宿主
`node_modules`，导入宿主包会让测试只在 CI 上炸）：

| 文件 | 覆盖 |
|---|---|
| `test/mcp.oauthState.test.mjs` | `state` 定长比较、长度不等不抛错、多字节按字节比、重复参数拒绝 |
| `test/mcp.oauthStore.test.mjs` | 凭据落盘/权限 0600/坏文件隔离/`tokens()` 无参调用/`expires_in` 换算 |
| `test/mcp.oauthPatch.test.mjs` | 注入生效、lookup 抛错不影响连接、HMR 不叠 wrapper、冻结原型如实失败、`verify()` 能验出「注入了却没进请求头」 |
| `test/mcp.oauthFlow.test.mjs` | 两段式跑通、伪造 state 拒绝、超时、PKCE 跨段存活、**provider 必须单实例共享**、明文端点拒绝/放行两条分支、回调路由只接受 GET、响应体不含令牌 |
| `test/mcp.oauthBrowser.test.mjs` | 只开 http/https（`file:`/`javascript:` 一律拒绝）、三平台命令、Windows 的空参数、不经 shell 重解析、启动器缺失只记 warning 不抛错 |
| `test/mcp.oauthInsecure.test.mjs` | 明文判定与 SDK 的 `isLoopbackHost` 逐字一致、https/回环不误判、每次明文请求必须留 warning、令牌响应收敛（丢掉未知字段）、非 JSON 不谎报成功 |
| `test/components.menuAnchor.test.mjs` | 菜单向下/向上翻转、两边都不够时选宽敞的一边并滚动、项数影响翻转、不溢出边缘、量不到时降级、上下两个方向用互斥的定位属性 |
| `test/styles.panel.test.mjs` | 布局契约：开关行不能有固定高度、文字左/开关贴右/上下居中、文字列 `min-width:0`、旧勾选框样式已删、字段间距 ≥6px、详情值必须用主色 |

每条关键断言都验证过**在修复前会失败**（例如把 `isValidServerName` 的 `.`/`..` 判断去掉、
把补丁的注入点短路掉），而不是只在绿的时候跑过一遍。


## 0.5.5 — 插件身份统一、MCP 配置单源化、行操作改走 HTTP

> **这一版包含破坏性变更。** 升级前后请读 [`docs/MIGRATION-0.5.5.md`](docs/MIGRATION-0.5.5.md)：
> 三项改动都动了「数据存在哪里」，不做迁移的后果分别是面板列表全空、项目级服务器连不上、
> 命令没有响应。**迁移全部自动完成**，但**需要重启一次 DSH**（Host 侧改动无法热加载）。
>
> | 破坏性变更 | 为什么必须动 | 自动迁移 |
> |---|---|---|
> | 插件身份 `skills-mcp-panel` → `dsh-skills-mcp-manager` | 面板靠行 id 找到自己那一行；id 不匹配则**列表全空**，而配置其实完好 | 改行 id + 删除 3 个废弃字段，其余键原样保留 |
> | 项目级 MCP 从 `config.servers[]` 改为带 `scope` 的 profile 行 | 两档曾是两种东西，要合并两个数组才能显示一个列表，且无作用域读注册表**看不到项目级工具**（恒 0） | 逐条转行，字节与手工添加一致；已存在则不覆盖 |
> | 行操作从 settings 队列改为 `POST /<插件名>/rows` | 写 patch 只要 1–5ms，队列通道却让用户等 2–4 秒，且删除的卡片留在屏幕上 | 队列**保留为回退通道**，旧面板/旧 Host 三条路都可用 |
>
> 备份、回退步骤与逐条迁移说明见该文档。

### 迁移要点（详见 docs/MIGRATION-0.5.5.md）

- **顺序**：身份迁移必须早于第一次投影写入，否则新旧两种命名空间的行会同时存在，配置被读两遍。
- **备份**：每次写 profile patch 前自动备份到 `$DSH_HOME/dsh-skills-mcp-manager.backups/`。
  它是**滚动文件**（只留最近一次）且**没有自动恢复路径**，用途是撤销*刚刚那次*操作。
- **旧技能清单**：`skills-mcp-panel.state.json` → `dsh-skills-mcp-manager.state.json`，
  首次读取时导入，且用 `{ flag: 'wx' }` 写入（**绝不覆盖**另一个实例刚创建的文件）。
- **技能落盘根**：条目新增 `id`（`dsh` | `agents`），缺省 `dsh` ⇒ **旧条目语义不变**。
- **旧备份目录 / 旧心跳文件不迁移、不删除**，原地留存，不影响功能。


### 1. 连接与重连默认值改为显式


#### 变更

- **表单预填真实默认值**：`重连首次延迟 / 最大延迟 / 最大次数` 三个输入框打开就是
  `500 / 30000 / 10`，不再是空框配一个「（默认）」占位。以前表单显示"未设置"，而 500 其实
  在生效——那个值住在 `dsh-mcp-client` 里，用户要读别人的源码才知道这一行会怎么重连。
- **落库也写显式默认值**：没填的 `reconnect.*` 现在写成 `{initialDelayMs: 500, maxDelayMs: 30000,
  maxAttempts: 10}`，而不是省略键让客户端补。配置文件长一点，但一眼能看出行为，也不会因为
  上游改了默认值而让"当初没填"的行行为突变。
- **stdio 的「命令」预填 `npx`**（新增表单，以及把传输切成 stdio 时；**只在字段为空时**，
  不会覆盖已填的值或正在编辑的行）。Host 本来就把空命令当 `npx`，现在两端一致。
- `failOnStartupError` 仍只在勾选时写入：`false` 与"键不存在"完全等价，写它只是给每一行加噪音。

#### 实现

- `CONNECTION_DEFAULTS` 是唯一来源：`CONNECTION_DRAFT_DEFAULTS` 由它派生（表单预填），
  `connectionFields` 与 `connectionDraftOf` 都读它，所以表单、磁盘、挂载三条路径说的是同一组数字。
- 客户端直接 `import` `src/mcp/connection.js`（它没有任何 import，可安全进浏览器 bundle），
  而不是在两边各抄一份常量——那样迟早漂移。
- 默认值取自**真实的** `dsh-mcp-client`（`lib/index.js:434-439` `RECONNECT_DEFAULTS`），
  不是照抄注释。

### 2. 技能增删改走 HTTP：新增从约 9 秒降到毫秒级

用户报告「删除很快、新增很慢」。实测**写盘只要 1ms**，延迟全在通道上：技能写入走设置队列，
要连等四个轮询 —— Host 600ms 取请求 + 面板自己的 settings 回读 + Host 2s 对账 + 5s 投影，
最坏合计 **约 9.1 秒**。对照 MCP 走 HTTP 后的 10–30ms，差两个数量级。

**删除只是"看起来"快**：它带乐观墓碑（`removedKeys`）让卡片立刻消失，走的其实是同一个慢通道。
所以修的是通道，不是删除路径。

新增 `POST /<name>/skills`（与 `/<name>/rows` 同一套契约：鉴权在前、只收 POST +
`application/json`、同一 schema 校验、串行执行、失败回执）。两处随之而来的去重：

- **Host 端**：`create/update/rename/delete` 抽成 `applySkillWrite()`，HTTP 与队列**共用一份实现** ——
  两条通道各写一遍必然漂移，而 `serverRows.js` 的两张字段清单已经教过一次这个教训；
- **客户端**：乐观状态变更抽成 `applyOptimisticSkillWrite()`，两个通道产生**完全一致**的界面结果。

新建技能现在**点击即出现卡片**（乐观插入），不再等对账与投影。

`read`（读正文 / 预览）**刻意留在队列**：它是读、已有「正在读取正文…」的即时反馈，
而且不是用户抱怨的痛点 —— 改动越小越安全。路由会明确拒绝 `read`，免得误路由后静默可用。

队列作为回退通道继续排空（旧 Host / 无 webServer / 请求失败三条路都有测试），
所以这一步是优化，不是要求。

### 3. 可配置单次工具调用超时（`toolCallTimeoutMs`）· 来自 PR #1

`dsh-mcp-client` 对单次 `tools/call` 的默认超时是 **60 秒**，而面板此前无从调整它 ——
**任何分钟级的工具调用都会被 60 秒打断**（实测一次 Ghidra「导入 + 全量分析」约 188 秒）。
新增一个顶层字段，沿用既有的「面板扁平字段 → config 片段」管道。

合入时并入本版的「显式默认值」约定：表单预填 `60000`、落库写显式值，与 `reconnect.*` 一致。

> 作者在 PR 里提醒这个值要在 **4 条路径**上都被带上，否则症状很隐蔽：`update` 是逐键写的
> （漏了会「新增能存、编辑存不进去」），`serverRows.js` 有**两张**显式字段清单
> （漏了会「行里有值但读回为空、挂载拿不到」）。合入时逐条实测过这 4 条路径。

### 4. 项目级挂载丢失 env / headers + 项目行状态问错权威源 · 对应 issue #2 / #3

**issue #2：项目级 stdio 行的 `env` 到不了子进程。** 不是宿主的问题，是**形状**不匹配：
`serverRows()` 产出的 `env`/`headers` 已经是解析好的**对象**，而 `mount.js` 对它调
`parseEnv()` —— 后者期望 `KEY=VALUE` 文本行，`String(object)` 是 `"[object Object]"`、
没有 `=`，于是每行都被跳过、返回 `{}`。`JAVA_HOME`、`GHIDRA_INSTALL_DIR` **静默消失**、
没有任何报错；而 0.5.4 的 `config.servers[]` 路径传的是字符串，所以是好的 ——
与报告者观察到的版本差异完全吻合。`headers` 同样中招，后果是 **Authorization 静默丢失**
（一台行里带着凭据的服务器显示「需要授权」）。新增 `envObject()` 同时接受两种形状。

**issue #3：一台工作完全正常的项目行长期显示「已放弃重试」+ `toolCount: 0`。**
`connected` 只在全局档信任 `toolCount > 0`，项目行只能靠 probe；而 probe 问的是 DSH 注册表，
项目行按设计**不注册**进去（`disabled: true` 正是为了让 DSH 不连它），于是必然得到
`unavailable in this agent's scope`，再按重试预算推导成「已放弃重试」。由于本版已让
`readRuntime` **按 agent 自身作用域**读取项目工具，`toolCount` 是真实值，因此 `connected`
对两档一致地信任它：注册表里已有工具就是「服务器正在跟我说话」，比 probe 的推断更直接。

> 报告者的诊断里「`expected` 恒为空」这一层在当前代码已不成立：`readServers()` 读的是
> `loader.entries()`，而 `disabled` 是 entry 的 getter、不是过滤器，所以项目行仍在其中。
> 已在 issue 里说明，避免后续往那个方向排查。

### 5. 技能弹窗与正文读写的五处修复（真机验证后补记）

这一版把技能的写操作搬去 HTTP 之后，连着暴露了四处缺陷。它们的共同点是
**「把声明/定义从一处搬到另一处时，丢了原处的一部分」**，而且症状都不在改动点：

- **弹窗一打开就卡「保存中…」（纯客户端）** —— 弹窗的 pending 是
  `skillNonce !== '' || editBodyPending`，而两个标记**只由匹配的回执清除**。
  一次「编辑 → 正文回执到达前取消」就会把 `editBodyPending` 永久留在 true，
  三个入口（添加 / 编辑 / 取消）没有一个重置它。修法：新增 `resetSkillPending()` 在每个
  入口调用，并给正文读取补 15 秒安全超时（删除流程早有同样护栏）。
- **`Config` 导出丢失 → 技能列表全空** —— 提取共享 schema 时把定义插在了 `export` 与
  `const Config` **之间**，`export` 绑到了下一个声明。宿主靠**读插件导出的 schema** 解析
  命名空间，`Config` 没了 ⇒ 条目不再可配置 ⇒ 每次 `settings.update()` 抛
  `No configurable plugin entry` ⇒ 所有投影写入失败、列表空。而插件看起来完全正常
  （心跳在跳、路由已注册、磁盘 17 个技能都在）—— 只有投影那一环悄悄失败。
- **编辑读不出正文** —— 同一份 `SkillRequest` 丢了 `.volatile()`（宿主只允许写 volatile
  字段）与 `path`（read 请求靠它定位 SKILL.md）。
- **编辑/删除报「未知的写入区域」** —— 上一处修好后又走到另一个极端：`SkillRequest` 被
  同时当作 **Config 字段**与 **HTTP 路由的校验器**，而两者需要不同形态 ——
  **调用一个 volatile schemastery schema 返回 `{}` 而不是校验结果**，于是 `scope`/`id`
  变 undefined、`writableRoots` 匹配不到根。现在拆成 `SkillRequest`（纯 wire schema）与
  `SkillRequestField`（volatile 包装），各自正确。
- **编辑时正文多一行、且每次保存文件都长一点** —— `bodyOf` 只吃掉 frontmatter 结尾的
  一个换行，而 `renderSkillMarkdown` 把那个空行当作格式分隔。读取因此不是写入的逆运算。
  修法：只消费分隔换行（**不能**用 `\s*`，那会吃掉正文的前导缩进，而写入侧是保留缩进的）。

护栏：冒烟新增 `Config` 导出与 schema 元数据断言；新增 `host.configSchema.test.mjs`
（形态不可混用、字段集合完整、走队列的字段必须 volatile）、`skills.route.test.mjs`
（路由必须保留 `scope`/`id`）、`skills.write.test.mjs`（7 种正文形态往返恒等）。
这些断言都实测过**在修复前会失败**。

### 6. MCP 行操作改走 HTTP：新增/删除不再等 2–4 秒


#### 修复

- **新增或删除一台 MCP 服务器后，面板要等 2–4 秒才刷新**，看起来像"必须手动改 yml 才行"。
  这不是写盘慢：`applyRowOp` 写 `cordis.patch.yml` 实测只要 **1–5ms**。等待全在传话链上——
  500ms 排空轮询 + 固定 1200ms 死等 + 写完等 Loader 重载 + 面板自己 700/1500ms 轮询。
  现在命令走 `POST /dsh-skills-mcp-manager/rows`（DSH 官方插件注册路由用的同一个 `webServer` 服务，
  本插件的只读 `/runtime` 也是这么做的），一次请求就落盘并刷新投影。

#### 变更

- **点击立刻看到结果**：删除的卡片在点击瞬间消失，新增的卡片在保存瞬间就以**真实卡片**出现
  （数据取自已提交的表单，不再是「正在写入配置文件…」占位）。真实的投影到达时原地替换。
- **失败可见且会回滚**：Host 拒绝的命令会把乐观状态放回去并显示原因。乐观 UI 只有在失败可见时
  才诚实——否则会给用户看一个配置文件里并不存在的状态。
- settings 的 `rowOps` 队列**保留为回退通道**：旧 Host、没有 webServer 的 profile、或请求失败时
  仍然可用，所以两种 Host 上面板都能工作。

#### 修复（写路径的幂等性）

HTTP 会被重试、也会和周期投影赛跑，所以写路径自己保证安全：

- **`add` 现在是幂等的**：行 id 已存在时**改写那一行**，而不是追加第二行。`insertRow` 原本无条件追加，
  重复的命令会留下两行同 id 的 mcp-client 行，被 Loader 连接两次（两个客户端、两代工具、一个命名空间）。
  这在队列通道下基本碰不到（Host 写 patch 前先清空队列），换 HTTP 后双击/重试就能触发。
- **`delete` 幂等**：行本来就不在时返回成功（目标状态已成立）。以前抛 "not found"，会让用户为一次
  **已经成功**的删除看到一个吓人的失败。
- 命令串行执行，两次点击不会交错成两次 read-modify-write 而丢掉其中一次改动。

#### 安全

写端点比只读端点风险高，因此逐条约束：先过 `connection.requestRejection`（与只读路由同一套信任检查）；
只接受 `POST` 且必须 `content-type: application/json`（跨站 HTML 表单发不出这个类型）；
body 由**同一个 `RowOp` schema** 校验，两个通道不能产生分歧；不返回凭据，失败只回一句原因。

### 7. Skills：去掉项目筛选器、统一标签、四个落盘根


#### 变更

- **Skills 列表跨工作区展示**，工具栏的「项目选择器」删除。它以前会把除当前项目外的所有
  项目级技能都藏起来——刚在别的工作区添加的技能根本不在屏幕上。现在全局在前、然后按工作区
  注册表顺序，与 MCP 完全一致；卡片上的标签说明归属。（MCP 也从没有这个选择器。）
- **卡片标签统一为「全局 / 工作区名」**。以前 skills 按*根名*打标签（`dsh` / `agents`），
  而 MCP 的全局行不打标签——两个页签两套语言，而且「属于哪个工作区」在 skills 那边没被回答。
  哪个根现在写在展开后的「落盘」一行里。
- **新增技能的「区域」显示四个真实绝对路径**：`~/.agents/skills`、`~/.dsh/skills`、
  `<工作区>/.agents/skills`、`<工作区>/.dsh/skills`。DSH 的 provider 四个都读，所以「全局」
  不是一个目录而是两个。选中项目级区域时才出现「工作区」字段（默认当前会话的工作区）——
  用户级根问工作区是个没有效果的字段。

#### 修复

- **写进非默认根的技能会被静默搬走**。`config.skills[]` 的条目以前不记录自己在哪个根，而
  `reconcileSkills` 的 `scopeRoot` 把全局写死成 `~/.dsh/skills`、项目级写死成
  `<root>/.agents/skills`；而 reconcile 每个周期都按配置重写磁盘。于是写到
  `~/.agents/skills` 的文件会在下一轮被删除并在默认根重写，**没有任何报错**——用户会看到
  自己刚建的技能"不见了"或"跑到别的地方"。
  修法：条目增加 `id`（`dsh` | `agents`），`scopeRoot(scope, id)` 按它解析，reconcile 逐条
  使用自己的根。`id` 缺省为 `dsh`，所以旧条目语义不变；编辑条目时若草稿没带 `id`，从原条目
  继承——改文字不该搬动文件。回归测试断言两个根各自只出现自己的文件、重复 reconcile 幂等。
- `upsertSkillByName` 继承落盘根（同上），并补了对应测试。

### 8. Skills 与 MCP 布局统一


#### 变更

- **Skills 页签改用 MCP 的布局**：一份列表，不再有「全局技能 / 项目级技能」两个可折叠
  区块。排序、summary 位置、卡片结构、间距与 MCP 完全一致。
  - **顺序**：全局在前，然后按工作区注册表顺序，注册表之外的作用域按首次出现排在最后；
    组内保持创建顺序。规则抽成两个页签共用的纯函数 `lib/src/components/scopeOrder.js`。
  - **summary** 移到搜索框上方，报「列表里现在有几个」，与 MCP 同一位置同一写法。
  - **「添加技能」移到搜索行**（与「添加服务器」同一个槽位），不再挂在区块标题上。
  - **卡片改为两列**（`.smp-cardRow`）：左列标题 + 作用域标签 + 描述，右列启用开关 +
    `…` 菜单，整行垂直居中。原先三个操作按钮平铺在标题行里，在双行卡片上会偏上。
  - **操作收进 `…` 菜单**（预览 / 编辑 / 删除），与 MCP 行一致。

#### 修复

- **编辑受管技能会静默丢改动**。受管条目（在 `config.skills[]` 里）此前走的是「只写磁盘」
  的对话框，而 Host 每个周期都会按配置条目重写磁盘（`src/skills/reconcile.js`）——
  用户改完几秒后文件被改回去，且没有任何报错。受管条目改为**原地编辑**（卡片变成表单，
  保存写配置条目），磁盘发现（不在配置里）的条目才走对话框，与 MCP 行的编辑方式一致。
  回归测试断言保存后 `config.skills[]` 确实变化。
- **编辑已停用的技能会把它悄悄改回启用**。`skillEntryOf` 把缺失的 `enabled` 当作启用，
  所以原地编辑的草稿必须带上原状态。已补测试。
- **空态文案以空格开头**。`emptySkillText('')` / `emptyMcpText('')` 在无标签时生成
  `" 还没有项目级技能。"`，读起来像渲染坏了；无标签现在是独立的一句。

#### 移除

- `lib/src/components/group.jsx`（分组标题行 + 副标题）与其测试：两个页签都不再有分区标题。
- `globalMcpSubtitle` / `projectMcpSubtitle` / `globalSkillSubtitle` / `projectSkillSubtitle`
  四个副标题函数：数字现在由 summary 行统一给出。

### 9. 插件标识统一


- Host 行 id、settings 命名空间、运行时接口、日志及诊断文件统一使用 `dsh-skills-mcp-manager`。
- 启动时迁移旧配置行，保留连接参数、技能和过滤规则；首次读取时导入旧技能归属清单，之后以新清单为准。
- 旧标识仅保留在数据迁移常量及对应测试中。

### 10. MCP 运行时数据脱离 YAML


- 工具清单、描述和连接状态改从只读 `GET /dsh-skills-mcp-manager/runtime` 获取，沿用 Host 连接鉴权，禁用响应缓存；移除三个运行时字段的配置 schema 和 settings 发布。
- 面板在 MCP 页签打开、卡片展开、页面恢复可见时读取，可见期间每 5 秒刷新。读取失败展示原因并清除过期状态；不回退到旧 YAML 清单。
- 启动时通过配置文件锁、备份和原子写删除旧 `serverTools`、`serverToolsError`、`serverStatus`，保留连接参数、过滤规则及其他配置。
- 投影去重排除扫描时间戳，连接倒计时也不再进入 settings，避免仅运行时变化造成周期性写盘。

### 11. MCP 卡片改版：状态圆点、作用域跟随、开关 + 操作菜单


#### 修复

- **新增的 MCP 会窜到列表第一位**。`serverRows` 用 `localeCompare` **按名字排序**，
  所以后加的 `chrome-devtools` 因为 "c" 排到了 `context7` 前面 —— 读起来像「它把我的
  第一台服务器顶掉了」。改为**保持 patch 的插入顺序**（`serverRows.js`），因为面板是
  这些行唯一的创建入口，顺序就该是用户创建它们的顺序。回归测试断言了前提
  `'chrome-devtools'.localeCompare('context7') < 0`，避免靠巧合通过。
- **每台服务器被发布两条连接状态**（0.5.9 重构的遗留）。重构把项目级也改成
  `mcp-client` 行之后，`readServers()` 同时返回两档，而 `computeServerStatus` 仍按
  旧假设「rows = 全局、entries = 项目」拼装，于是每台服务器都同时发一条
  `tier: 'global'` 和一条 `tier: 'project'`。面板按 tier + scope 匹配，项目行因此会
  拿到那条不存在的全局状态。改为按每行**自己的 `scope`** 分档。
  原先的冒烟夹具只有全局行，所以这个 bug 对 298 个测试完全不可见 —— 已补项目级夹具。

#### 变更

- 🔵 **状态改为「小圆点 + 小号文字」（10px）**，替代原来的药丸标签。药丸的视觉重量与
  卡片自己的标签一样重，于是「一切正常」看起来也像个警告。四档颜色覆盖全部状态：

  | 状态 | 圆点 | 文字 |
  |---|---|---|
  | 已连接 | 🟢 | 可用 · N 个工具 |
  | 首次连接 / 断线重试 | 🟡 | 连接中 · 约 Ns |
  | 已放弃重试 | 🔴 | 已放弃重试 |
  | 激活失败 | 🔴 | **异常** |
  | 需要授权 | 🟡 | 需要授权 |
  | 未挂载 / 状态未知 / 已关闭 | ⚪ | 未挂载 / 状态未知 |

  「连接中」合并了 `pending` 与 `retrying` —— 对用户是同一件事（还在连），两档都不需要
  他动手。黄与红的分界是「会不会自己好」：红只留给不会自愈的。
- **去掉「配置文件」tag**；作用域 tag 移到服务器名旁边 —— 它描述的是「这台服务器是谁的」，
  与右边的运行状态（连没连上）是两件事。全局行不标，因为「没有作用域」就是全局。
- **卡片操作区改为「小号开关 + `…` 竖向菜单」**。三个按钮并排时操作区比它所属的名字还宽，
  两列网格下会把服务器名挤出视野。开关同时表达「现在是哪一档」，一列卡片扫下来能直接看出
  哪些开着；重连/编辑/删除 收进菜单。停用的行不显示操作组；重连只在**启用且异常**时出现。
  菜单点遮罩或按 Esc 关闭 —— 菜单不该在一次无关点击后还开着。
- 重连的可用状态改用**白名单**而非黑名单。改写成黑名单时漏掉了 `needs-auth`，于是
  「需要授权」的服务器又冒出了重连按钮（重连治不了缺授权）。白名单漏一个只是**少给**一个
  按钮，黑名单漏一个会**多给**一个无效按钮 —— 后者更糟，方向必须选对。

#### 测试

- 新增 `openMenu()` 测试助手：操作项都在 popup 里，各用例不该各写一遍位置式查找。
- 受影响用例更新 9 个（按钮进菜单、文案改名、停用标签改开关），新增 2 个
  （开关点击写 toggle 行操作、新增服务器排在最后）。
- `npm run gate` 全绿：**300 通过 / 0 失败** + 真实 Host 装配冒烟通过。

### 12. 「需要授权」：OAuth 拒绝不是故障


**这一版修的是同一类谎言的另一种形态**：前面的状态标签让「悄悄失效」看得见，但受 OAuth 保护
的服务器被拒绝连接时，标签会说「已放弃重试」——把「你去补一次授权就好」说成了「这台服务器
坏了」。

根因是 `@deepseek-ai/dsh-mcp-client` **完全没有 OAuth 支持**：整份实现里没有任何
`authProvider`／`oauth` 字样，`createTransport` 只把 `requestInit.headers` 交给 SDK。于是
SDK 的 401 分支（`if (response.status === 401 && this._authProvider)`）永远不成立，直接落到
`throw new UnauthorizedError()`，客户端随后按普通网络故障重试、预算耗尽后永久放弃。受保护的
服务器拒绝未授权连接是**协议规定的正常行为**，不是故障。

#### 新增

- 🔐 **`需要授权` 状态**（`needs-auth`）。用一次轻量 HTTP 探测读响应里的鉴权挑战：

  | 观测到的响应 | 判定 |
  |---|---|
  | `401`（带或不带 `WWW-Authenticate: Bearer`） | 需要授权 |
  | `403` + `error="insufficient_scope"` | 已授权但范围不足（step-up） |
  | 其它一切（404/405/5xx/超时/网络错误/非 Bearer 挑战） | **不下结论**，回落原本的重试推导 |

  挑战里的 `scope` 与 `error_description` 会转述到卡片上。判定方向刻意偏保守：**漏报可以接受，
  误报不行** —— 给一台真故障的服务器贴「需要授权」会让用户去补一个根本不需要的授权。

- **探测为什么自己发 HTTP**：`mcpResources.request()` 在客户端未连接时会在**发出请求前**就抛
  "server is disconnected"，401 根本到不了那一层。所以探测直接发一个合法的 `initialize` POST
  —— 不用 GET/HEAD，因为 Streamable HTTP 端点对它们的回答五花八门（405/404/SSE），会把
  「不支持 GET」误读成「需要授权」。MCP 规定鉴权发生在协议层之前，所以 `initialize` 能稳定
  拿到 401/403。
- **探测节奏与连接探测分开**：真实 HTTP 往返要几秒，而授权需求不会在 tick 之间忽生忽灭 ——
  连接探测保持 12 秒 TTL，鉴权探测 2 分钟。
- 卡片展开后给出**下一步**，而不只是一个标签：说明这不是故障，并指出 DSH 的客户端不带 OAuth，
  只能靠给这一行加 `Authorization` 请求头（或换成带 token 的地址）来补。

#### 设计要点

- **`needs-auth` 不用红色**（用 warn 而非 danger）：红色会让人以为服务器坏了，而这正是这个状态
  要消除的误解。
- **`needs-auth` 不给「重连」按钮**：重连治不了缺授权，给按钮只会教用户反复点一个无效操作。
  它因此**不在** `RECOVERABLE_STATUSES` 里。
- **已连接优先于鉴权挑战**：挑战是缓存观测值，连接状态才是当下事实。反过来的话，一台已经连上
  的服务器会因为几分钟前的一次 401 被标成需要授权，用户会去补一个已经生效的授权。
- **`expected` 仍然优先**：项目级条目在没有对应会话时压根没挂载，此时谈授权没有意义。

#### 测试

- `test/mcp.auth.test.mjs`（6 项）：`WWW-Authenticate` 解析逐字对齐 SDK
  （含 `error` 与 `error_description` 的前缀易混、引号可有可无、scheme 大小写不敏感），
  以及 `insufficient_scope` 是**下划线**的协议取值。
- `test/mcp.authprobe.test.mjs`（10 项）：只探该探的（stdio／坏 URL／非 http(s) 一概不发请求）、
  网络错误收敛成 null 而不抛错、header 解析，以及**大小写不敏感的头合并**
  （`Accept` 与 `accept` 同时发出会让结果取决于迭代顺序）。
- `test/mcp.status.test.mjs`（+5 项）、`test/client.statusTag.test.mjs`（+4 项）：优先级与 UI。
- `scripts/host-smoke.mjs`：新增一行 401 夹具，在真实 Host 装配下验证「需要授权」，
  并断言用 POST 探测、说明里含「不是故障」。

#### 文档（本轮只提交代码，不发布）

- 新增 [`docs/tools-persistence.md`](docs/tools-persistence.md)：工具清单为什么不该落盘。
  实测 `serverTools` 占 patch 全文 **34.6%**（3179/9176 字节），并**实测确认** patch
  文件每 5 秒被重写一次 —— 根因不是它，而是 `discoveryInfo.at` 每次 scan 都变、
  让 `publish` 的去重 key 永久失效（即那个去重机制目前是坏的）。给出三条路线，
  推荐走 `webServer` 路由（DSH 官方插件同款，无私有 API 依赖）。
- 新增 [`docs/oauth-feasibility.md`](docs/oauth-feasibility.md)：点击授权的可行性
  （**调研，未决策**）。含独立复核发现的三个前置问题，其中最关键的一条是**插件目前
  根本 import 不到 MCP SDK**（未声明依赖 + 真实 profile 里没有
  `@modelcontextprotocol` + DSH 只路由 `@deepseek-ai/dsh-*`）。
- 修正 `docs/ENGINEERING.md` 里过期的仓库名与安装步骤（移除过期名称），
  并删掉 `scripts/deploy.mjs` 里一个从未存在于本仓库历史的 `.scaffold-panel` 过滤项。
- `docs/PUBLISHING.md` 补上使用当前 scoped npm 包名的依据。

## 0.5.4 — 连接状态标签 + 一键重连（含 0.6.x 撤回后的修复）

> **版本说明**：这一版的功能曾以 `0.6.0` / `0.6.1` 发布过，但两个版本都带着缺陷 ——
> `0.6.0` 会误报「激活失败」，`0.6.1` 的观测机制在真机上**从未捕获到任何实例**。
> 两者都已从 npm 撤回，0.5.4 是合并修复后的正式版本，功能与其他修复一并包含在内。

**这一版修的是一个会让人白折腾很久的问题**：如果 DSH 启动时某个 MCP 连不上，它**再也不会
恢复**——哪怕服务器随后正常了，工具也不会回来，而面板上什么都没有。实测一个 `deepwiki`
就这样静默失效了 15 分钟以上（同时服务端一直健康，`HTTP 200` 且能返回完整工具列表）。

根因在 `@deepseek-ai/dsh-mcp-client`（DSH 的依赖，本插件不改它），有两条不同路径：

- **勾了「连不上时拒绝激活」= 一次都不重试**。`apply` 只 await **第一次**尝试的
  `connection.ready`，失败即抛错 → 插件实例失败 → 清理时 `dispose()` 把重试定时器
  `clearTimeout` 掉，重试循环连同实例一起消失。
- **没勾，但重试预算用完就永久放弃**。默认 `maxAttempts: 10`、`initialDelayMs: 500`，
  退避 500→1000→…→30000，**总共只等 151.5 秒**（用户那三条项目级条目
  `initialDelayMs: 1000`，预算是 181 秒）；之后日志是 *"giving up after 10 consecutive
  failed reconnect attempts — reload the plugin or restart the Host to reconnect"*，彻底停止。

两种情况都终结于「只能重启」，而**状态在界面上完全不可见**。

### 新增

- 🚦 **每张 MCP 卡片带连接状态标签**

  | 标签 | 含义 |
  |---|---|
  | `已连接 · N 个工具` | 正常 |
  | `未连接 · 重试中 · 预计剩 Ns` | 还在预算内，会自己恢复 |
  | `已放弃重试` | 预算已用完，**不会**自己恢复 |
  | `激活失败` | 权威信号（Loader / 挂载 fiber）说这个实例失败了 |
  | `需要授权` | 服务器要求先 OAuth 授权（401/403 挑战）—— **不是故障**，见上一条未发布说明 |
  | `连接中` | 首次连接仍在进行（客户端最久等到 `toolCallTimeoutMs`，默认 60 秒） |
  | `未挂载` | 该项目当前没有会话 —— 不是故障 |
  | `状态未知` | 观测机制不可用 —— 如实说明，而不是假装正常 |
  | `已停用` | 用户停用（此时不再显示连接状态，避免留一个过期的「已连接」） |

- 🔁 **一键「重连」**（只在需要它的状态上出现）：全局行让 Loader 重建该行（停用→启用），
  项目级条目失效挂载 key 重挂。两条路都**不需要重启 DSH** —— `dsh-hmr` 用 chokidar
  精确监听 profile 的 patch 文件，写入即时生效。两次写入刻意**跨 tick 分开**并在中间等
  Loader 确认，因为写入后立刻改回可能被合并成「无变化」而根本不触发重载。

### 修复（这正是撤回 0.6.x 的原因）

- **观测机制从未捕获到任何实例**（真机发现）。原做法是劫持 `mcpResources.register` 来
  记录每个实例的连接句柄，但 profile 重新组装时会换成**新的服务实例**，一次性写下的影子
  留在旧实例上，之后所有注册都从旁边走过去 —— 而它仍然报告自己「已装上」，面板因此显示得
  像是一切正常。现在改为调用服务**公开的** `request(server, request, exec)`：它内部按调用者
  scope 解析 provider，每次探测都重新解析，不受实例更替影响，也不再需要劫持任何东西。
  这个改动同时带来了第三种状态 ——「没有 provider」（挂载/激活问题），它与「连不上」
  （网络问题）的处置完全不同，不能混为一谈。
- **误报「激活失败」**。原做法从「观测不到实例」反推激活失败，而注册回调要等 fiber 变成
  ACTIVE 才执行；fiber 在 `apply` 里 await 首次连接期间一直是 LOADING（最久 60 秒），于是
  「还没连完」被当成了「已经失败」。现在「激活失败」只由权威的 `phase === 'failed'` 判定；
  `loading`/`pending` 一律显示 `连接中`；`phase` 为 `active` 时跳过监听判据，按预算给
  「重试中 / 已放弃」，绝不升级成告警。
  **告警误报比没有告警更糟**：用户会去修一个根本没坏的东西。
- **`phase` 一直是个死字段**。原先读 `entry.fiberPhase`，但那是
  `dsh-host-plugin-inventory` **另外算出来的派生字段**，原始 Loader entry 上只有
  `entry.fiber` —— 于是行状态永远是空串，面板无法区分「连上了但没工具」和「压根没加载
  起来」。现在按官方 `FiberState` 映射从 `entry.fiber.state` 推出（项目级条目则用本插件
  挂载时保留的 fiber）。

### 诚实的边界

「重试中 / 已放弃」是按该行配置算出的预算与已耗时**推导**的，不是客户端上报的
（`failedAttempts` 在闭包里，没有任何导出；`connection.ready` 又只代表第一次尝试），
所以界面一律写「预计」。另外新发布 `probeState`（观测机制自身的状态与逐服务器的探测回答），
面板在观测不可用时显示「状态未知」—— 与 0.5.3 的 `filterState` 同理：**「看不见」和
「一切正常」长得一样，是这类告警最坏的失败方式**。

### 想让它以后自己等，而不是靠你点

| 字段 | 建议 | 原因 |
|---|---|---|
| 重连最大次数 | `10000` | 默认 10 次 ≈ 151.5 秒就放弃 |
| 重连最大延迟 | `60000` | 之后持续每 30–60 秒重试，服务器一回来就自动连上 |
| 连不上时拒绝激活 | **不勾** | 勾上等于**一次都不重试** |

### 验证

- 单测覆盖三种探测回答（连着 / 未连接 / 没有 provider）、「别的错误算连着」、**服务实例
  被替换后必须用新实例**（真机那条 bug 的回归守卫）、以及项目级探测必须带上 agent scope
- 状态推导双向覆盖：`phase: loading` + 超过任何宽限期 ⇒ `pending`（不是 `failed`）；
  `phase: active` + 监听漏掉实例 ⇒ 按预算判定（不是 `failed`）
- Host 冒烟新增两行夹具（一行无 provider、一行有 provider 但连不上），断言分别得到
  `pending`/`failed` 与 `retrying`，并断言 Host 真的通过公开 `request()` 探测
- 顺带修掉冒烟夹具自身的缺陷：mock loader 的 `entries()` 每次调用都新建数组，脚本中途
  修改 fiber 改不到 Host 读的那份，断言会**因错误的原因通过**
- `npm run gate` 退出码 0（254 项测试 253 通过 1 跳过，Host 冒烟通过）


## 0.5.3 — 按服务器筛选工具、工具清单可视化、备份只留一个文件

- **备份改成只留一个滚动文件**。以前每次改写 `cordis.patch.yml` 都写一个带时间戳的副本，
  一天下来堆了 **135 个文件、却只有 5 种不同内容**（其中 130 个是逐字节重复，同一份内容
  被备份了 99 次）。备份的用途是**撤销上一次操作**，它只需要保存「当前状态之前的那一份」，
  第 2、第 3、第 100 份同样的字节买不到任何东西。现在固定写在
  `$DSH_HOME/dsh-skills-mcp-manager.backups/cordis.patch.yml.bak`，每次覆盖。

  代价说明白：滚动文件只能回退一步——如果某次改写写坏了、而你在发现前又保存了一次，
  好的状态就会被覆盖。要长期历史应该交给版本控制，而不是让配置目录里躺满副本。
- **修：测试套件一直在往真实的 `$DSH_HOME` 里写备份**（上面那 135 个文件的主因）。
  `backupPatch` 是这条路径上唯一不走 `writeFileAtomic` 的副作用，**却没有注入点**——
  `patch.apply.lossless.test.mjs` 的注释里写着「用 scratch 备份目录，避免碰 ~/.dsh」，
  但那个注入点根本不存在，于是每次跑测试都往真实目录丢一个备份。因为测试用的是固定夹具，
  备份内容还完全相同，这就是「99 次重复」的来源。现在备份目录可注入，该测试指向临时目录，
  并补了一条断言钉住「真实 `$DSH_HOME` 一个字节都不该被写」。
- **新增「只保留需要的工具」：按服务器筛选 MCP 工具**。面板在展开卡片里给出三档
  ——全部保留（默认）/ 只保留勾选 / 只挡勾选——并逐条勾选。被挡下的工具**不会进入
  注册表**，因此也不占用每次组装工具面的 token。

  为什么必须自己实现：`dsh-mcp-client` 的 `Config`（stdio 与 streamable-http 两种
  zod 变体）**没有任何白名单字段**（`allowedTools`/`includeTools`/`excludeTools` 均无），
  而 `ctx.tools.restrict()` 用的是另一条路——它**要求 scoped 上下文**，全局调用会抛错
  （"a context-global restriction would mask every agent"），而且只**遮罩**定义、
  定义仍在注册表里可被内省。唯一能把工具挡在注册表外的接缝是 `register` 本身。

  顺序上正好占优：本插件是 **bundle 层**，而 MCP 行在 profile 的 `cordis.patch.yml`
  （用户补丁层），profile 的组装顺序是先 bundle 补丁、后用户补丁。所以面板在 MCP 客户端
  注册第一批工具**之前**就装好了劫持，无需用户手动排行序。真机验证也证实了这点：
  过滤状态里 `installed: true` 且 `preExisting: []`（没有任何工具在劫持之前注册）。

  劫持只打在工具服务的**实例**上、不打原型：按名字查找的调用方（`syncTools` 正是如此）
  才看得见写入，而原型属于恰好被导入的那份包副本。

  几处刻意的取舍：
  - **fail-open**：判不了名字就放行。过滤器的自身 bug 不该变成「能力凭空消失」。
    `Reflect.set` 在不可写属性上返回 `false` 且可能静默失败，所以写入结果是被**验证**的
    ——否则会出现「报告安装成功、实际一个都没过滤」这种最坏情况（这条已由测试钉住）。
  - **空的白名单 = 未配置**，而不是「清空该服务器」。勾了开关还没选工具是尚未配置，
    按字面理解会把整个服务器清空。
  - **未配置的服务器、非 MCP 的内置工具**一律放行；归属按**最长前缀**判定，
    这样 `github` 与 `github__enterprise` 并存时工具不会挂到错的服务器上。
  - **规则每次注册都重新读取**，所以面板里改完即生效，不需要重启。
  - **已注册的工具无法被注销**（插件做不到），所以新开的规则要等该服务器重新同步
    或重启 DSH 才完全生效——面板就这一点给出明确提示，避免用户以为功能没生效。
  - 过滤器**没装上**（工具服务不可用 / `register` 不可写）时面板如实显示原因，
    而不是让「关着」和「装不上」长得一样。
  - 勾选界面的淡化表示「**不会被注册**」，而**不是**「没勾选」——deny 模式下两者相反，
    照着勾选状态淡化会把保留下来的工具淡化掉（这个错真实发生过，现已由测试钉住）。
- **展开卡片不再显示与传输无关的字段**。http 行不再出现「命令 / 参数 / 环境变量」，
  stdio 行不再出现「地址 / 请求头」——以前是一律显示并填 `—`，整片占位符读起来像表格噪声。
  可选字段（参数、环境变量、请求头）只在有值时出现。
- **补齐请求头（headers）的编辑入口**。`form.js` 里早就声明了这个字段、数据流也贯通，
  但表单从未渲染它 —— 等于 http 传输**根本没有鉴权头的写入入口**。
  同时修正提示文案：host 端按 `KEY=VALUE` 解析（`parseEnv`），而提示原文写的是 `KEY: VALUE`，
  **照提示填会静默失效**；又因为请求头是 `KEY: VALUE` 形态，直接复用环境变量的掩码
  会把 `Authorization: Bearer sk-…` 原样显示出来，所以另加了 `maskHeaders`。
- **请求头与环境变量支持「清空即删除」**。以前留空被当作「未改动」，清掉一个已配好的
  密钥后保存，键会留在配置里；现在由客户端算出 `headersChanged` / `envChanged`
  再交给 Host（沿用连接参数那套做法），清空即删键、未改动则一个字节都不碰。
  环境变量的 `PATH` 例外：`spawnEnv` 必须注入它，否则 stdio 行里的 `npx` 找不到可执行文件。
- **展开卡片新增工具清单**。数据取自 harness 自己的工具注册表
  （`ctx.tools.schemas()`，MCP 客户端把工具注册成 `mcp__<serverName>__<tool>`），
  按服务器归组后发布给面板；**不新建第二条连接**。读态下工具名保持完整——它就是模型要调用的名字；
  进入勾选界面后显示短名（前缀在每行都相同，重复它会埋掉真正不同的那部分），完整名留在 `title` 里。
- **工具清单的失败会说明原因**，而不是笼统的「不可读」。五种状态刻意区分：
  读到（列出工具）、读到但该服务器没有工具、**Host 是旧版本**（错误字段整个缺失 → 提示重启 DSH）、
  Host 正常但尚未发布该行、以及 Host 报告的具体失败（含原始错误信息）。
  起初只返回「空」不够用：判断旧 Host 的依据是 `serverToolsError` 字段**是否存在**，
  拿「原因为空串」当判据会把「注册表健康、只是该服务器没有工具」误报成「需要重启」。
- **工具行的标题与副标题拉开层级**。之前工具名和描述都是 11.5px，两行等价、看不出哪个是
  名称；现在工具名 13px + 字重 500 + 主色，描述 11px + 三级色，行高走面板已有阶梯
  （13px→20px、11px→16px）。字重试过 600，实际偏粗、与 DSH 自身的层级不符，回到 500。
- **描述不再按字符数截断，改为完整展示 + 折行封顶**。原先砍到 140 字符：多数描述本来很短，
  这一刀白白砍掉信息（实测 35 个真实 MCP 工具：中位 74 字符、p25 49）。测量结果也显示长尾
  很极端（p90 318、最长 2006，且 14% 含换行），所以保留完整文本、只给极端长的少数一个
  4 行上限，完整内容仍可通过悬停的 `title` 查看。
- **把 DSH 自动注入的 `PATH` 与用户自填的环境变量分开显示**。每个 stdio 行都会被写进一条
  `PATH`（桌面版 Host 的 PATH 不含 node，不注入的话 `npx` 会死在
  `#!/usr/bin/env node` 上），它的值是**机器的登录 PATH**，几百个字符且每行相同。
  以前它混在「环境变量」里显示，看起来像是用户配的，还会撑爆卡片；现在单独标注为
  「PATH · DSH 自动注入」，用户没填变量时也不再出现「环境变量」行。
  编辑表单仍如实回填它（它确实属于那一行，不回填就会在保存时被删掉），但会说明它是自动的。
- 修 `scripts/host-smoke.mjs` 的两处可移植性缺陷：它硬编码 `npx tsc`（没装 npm 的机器上门禁
  被静默跳过）与 `symlink`（Windows 需提权/开发者模式）。现在直接调用本地 tsc 入口，
  并用目录联接替代符号链接，冒烟门禁在任何机器上都真的会跑。
- 新增 27 个测试（工具清单多状态区分、请求头打码与清空语义、未改动不写坏），
  并把工具清单通道与「错误字段必须存在」纳入 Host 冒烟断言。

## 0.5.2 — 修复：项目级 MCP 的连接参数不回填、编辑后条目跳到列表末尾

- **修复：项目级 MCP 编辑时不回填「连接与重连」**。编辑草稿只填了名称/传输/地址等字段，
  漏了那 4 个连接参数，所以输入框永远是空的（显示 placeholder「500（默认）」），
  一保存就把已配好的值覆盖成默认——看起来就是「设了 1000 不生效」。
  现在项目级编辑与全局一样回填（`draftFromRow` / `connectionDraft` 同一套）。
- **修复：编辑一个项目级条目会把它挪到列表最后**。`replaceServer` 是「过滤掉旧的 + 追加到末尾」，
  改成按原位置替换（找不到才追加）。
- **修复：编辑项目级条目会静默把它重新启用**。保存时原先硬写 `enabled: true`，
  现在沿用该条目原来的启用状态（同时保留 `source` 等未在表单里出现的字段）。
- 新增客户端回归测试：项目级编辑必须回填 `1000/60000/60`、保存后仍在原位置、
  未改动的字段不被清空、且不会串改另一条目。该测试在修复前的代码上会失败
  （`连接字段没回填：["","",""]`），已验证。

## 0.5.1 — 修复：只改 URL 会把已有的 reconnect 配置删掉

- **修复**：编辑一个已配好连接策略的 MCP 行时，只要没碰那 4 个输入框，保存后**不再**动它们。
  原先「留空即删键」在编辑场景下把「用户清空了」和「表单根本没显示过」混为一谈：Host 半若
  是旧版（不投影这些字段）或表单未回填，一次只改 URL 的保存就会把 `reconnect` /
  `failOnStartupError` 静默删掉。现在由客户端计算「是否真的改过」并随 op 传下去
  （`connectionChanged`），Host 只在为真时才写；缺少该标记时保守地视为未改动。
  真清空输入框仍然会删键回到默认值 —— 这条语义没变。
- 新增回归测试：只改 URL 保留已有值 / 标记为改动才写 / 缺少 original 时是 no-op

## 0.5.0 — MCP 连接与重连可配（failOnStartupError / reconnect.*）

- **新增：MCP 的「连接与重连」配置**。添加/编辑 MCP 时多一组输入，直接对应
  `@deepseek-ai/dsh-mcp-client` 自己的字段，全局（配置文件行）与项目级（面板条目）都支持：

  | 表单 | config | 默认 |
  |---|---|---|
  | 连不上时拒绝激活 | `failOnStartupError` | `false` |
  | 重连首次延迟（ms） | `reconnect.initialDelayMs` | `500` |
  | 重连最大延迟（ms） | `reconnect.maxDelayMs` | `30000` |
  | 重连最大次数 | `reconnect.maxAttempts` | `10` |

  **留空即用 DSH 默认值**（不写多余配置）；编辑时清空输入框会把对应键删掉，回到默认。
  边界值取自客户端自己的 zod schema（延迟 `1–2147483647`、次数 `≥1` 的整数）：越界或非整数
  会被拒绝并给出原因 —— 直接写进配置会让整行加载失败。项目级挂载遇到非法值则退回默认值，
  不让一个填错的数字把整次挂载（以及重编排循环）带下去。
- **修复：编辑 profile 里的 stdio 行会把命令行写坏**。行投影里的 `target` 是「命令 + 参数」
  拼出来的（`npx -y pkg`），原先把 `target` 回填进表单的 `command`，保存后该行的 `command`
  就变成了 `npx -y pkg` 这个并不存在的可执行文件。现在投影额外提供原始 `command`，
  编辑改用 `draftFromRow()` 回填，命令与参数各归各位。
- 内部：连接策略字段的解析收进 `src/mcp/connection.js` 一处，两条写路径（写 YAML / 挂载）
  共用同一套边界与回填逻辑

## 0.4.1 — 重新发布（0.4.0 的版本号被 npm 永久保留，不可重用）

- **内容与 0.4.0 完全一致**，没有任何功能改动。0.4.0 从 npm 删除后，registry 永久保留该版本号
  （`npm error 400 Cannot publish over previously published version "0.4.0"`），只能换一个版本号重新发布
- 本次发布由 GitHub Actions 通过 npm **可信发布（Trusted Publisher / OIDC）** 完成，无需任何 token，
  并带 provenance 签名（可在 npm 页面与 sigstore 透明日志核对）

## 0.4.0 — 首个可发布版本：去掉 @local，按 npm / 插件市场的要求打包

- **包名（历史）**：0.4.0 时把包名改成了带 scope 的形式（在不带 scope 的名字被市场目录里
  一个同名同功能条目 `zebbkira/dsh-skills-mcp-manager` 占着的情况下，用 scope 把 npm 名
  固定在自己账号下）。**0.6.0 起收回为无 scope 的自有包名 `dsh-skills-mcp-manager`**
  （见顶部条目）。当时同步改了 `cordis.patch.yml` 行名、客户端 bundle id、部署路径与文档里的每条命令；
  GitHub 仓库名与市场条目名保持不变（仍是 `dsh-skills-mcp-manager`）
- **包名**：本地开发包 → **`dsh-skills-mcp-manager`**（npm / 仓库 / 面板 id 同名）。
  同步改了 `cordis.patch.yml` 的行名、客户端 bundle 的 `__ModuleLoader__.load({ id })`、
  部署目标目录与 `verify-served.mjs` 的匹配串
- **可发布字段**：`license` / `repository` / `homepage` / `bugs` / `author` / `keywords` /
  `main` / `engines.dsh` / `publishConfig.access=public` / `icon.svg`，并加了 `prepack`（发布前自动 build）
- **发布清单**：`files` 白名单收紧成 `dist` + `lib/client.js`（不再把 `lib/src/**` 源码打进包里）
- **市场收录**：新增根目录 `screenshots.json`（两张面板截图）与
  `docs/market-entry.yml`（awesome-dsh-plugin 条目，直接复制进 PR）
- **文档**：新增 `docs/PUBLISHING.md`（npm 发包、GitHub Release、上架插件市场、每次发版清单）；
  README 的「安装」改成用户视角（插件市场 → 命令行 → 从源码），并指向发布文档
- **README 只留用户视角**：自测命令、诊断文件与恢复手册搬到 `docs/DEVELOPMENT.md`（新增），
  README 里只留一条「更多文档」索引；两张预览图改用 raw.githubusercontent 绝对地址，
  这样在 npm 页面与 GitHub 上都能正常显示
- **打包**：`prepack` 改为 `prepare`。`prepare` 除了在 `npm pack` / `npm publish` 前构建，还会在
  **git 安装时**由包管理器执行，于是「源码安装」这条路也能用：两个插件市场在 npm 包未发布时
  都会回退到 `dsh plugin add github:<仓库>/dsh-skills-mcp-manager`（仓库待建），而 `dist/` 不进版本库，
  没有 `prepare` 就装出一个跑不起来的插件（1024 Store 的闸门把这个标签判为
  `entry_missing_no_prepare`，补上后变为 `prepare_builds_entry`）
- **CI**：新增 `.github/workflows/ci.yml` —— push 到 `master` 与所有 PR 在 Node 20 / 22 / 24
  三个版本上各跑一遍 `build` + `gate`，并核对 `npm pack --dry-run` 的清单
- **CI 发布**：新增 `.github/workflows/publish.yml` —— 发布 GitHub Release（tag `v<版本>`）即自动
  核对版本 → 构建 → 跑门禁 → 发包到 npm；优先走 npm 可信发布（OIDC，无需 secret），
  没配 Trusted Publisher 时回退到 `NPM_TOKEN`；支持手动触发与 `dry_run` 演练
- 修复：请求 nonce 从 `String(Date.now())` 改为 `时间戳36进制-序号`。同一毫秒内发出的两次
  操作会生成同一个 nonce，于是「上一次的回执」被当成这一次的回执（删除/保存的转圈一闪而过）；
  客户端集成测试在 Node 18 上偶发复现
- 修复：登录 shell 不再写死 `/bin/zsh`。Linux 上没有 zsh，查 PATH 直接抛错 → stdio MCP 子进程
  拿不到 PATH（`npm run gate` 的两个 runtime.env 测试在 CI 上就是这么挂的）。现在优先用 `$SHELL`、
  退回 `/bin/sh`，PATH 查询改成 POSIX 的 `printf %s "$PATH"`，查不到时回退到本进程的 PATH
- 修复：`npm test` 不再把目录当参数传给 `node --test`（Node 24 会报
  `ERR_UNSUPPORTED_DIR_IMPORT`），改用 test runner 的默认发现，18/20/22/24/26 都一致
- 当时保留原设置命名空间，避免已有配置丢失；当前版本已统一命名并自动迁移。

## 0.3.2 — README 重写为面向用户的插件说明（含两张面板截图）+ 三处小修

- **README**：从 556 行的开发日志改成用户向的插件说明（亮点 / 界面预览 / 安装 / 使用 /
  工作原理 / 开发与自测 / 诊断与恢复 / 已知边界）；产品名定为 **dsh-skills-mcp-manager**
  （当时仍使用本地开发包，升级需要迁移 profile 配置）
- **文档**：原 README 全文搬进 `docs/ENGINEERING.md` 留档（真机验证记录 / 事故复盘 / 踩坑清单）
- **截图**：新增 `scripts/screenshots.mjs`，用真实构建产物离线渲染 `docs/images/mcp-panel.png`
  与 `docs/images/skills-panel.png`（示例数据全是编造的，不带作者的服务器地址与路径）
- 导入卡片文案里漏出的 Markdown 星号（`**用户级**`）改为纯文本
- 技能列表页全局卡片上重复渲染了两个 `key="view"` 的「预览」按钮（同一个 key 渲染两次，
  一个按全局读、一个按项目读）；现在按条目自己的 scope 取一次，并按落盘规则推出
  `SKILL.md` 路径，预览才真的读得到正文
- 导入来源下拉补上 `vscode`：Host 的来源表里一直有 VS Code，面板之前选不到它

## 0.2.0

- 全局 MCP 改为 `cordis.patch.yml` 里的独立 Loader 行（面板通过 row op `add`/`update`/`delete`/`toggle` 管理）
- 项目级 MCP 仍由插件按 `agent/created` + cwd 挂进 agent 作用域
- MCP 导入：26 个来源（Claude / Cursor / VS Code / Gemini / Qwen / Continue / Crush / Zed / opencode / KIMI / Qoder / …），
  全局读用户级配置、项目级读选中工作区，跳过同名不覆盖
- 界面：行卡片对齐模型页、标题/间距/滚动条对齐内置插件页、官方 Modal 做删除确认、
  在途操作 loading（删除/切换/保存/新增）、全局限定行内展开与停用
- 诊断：心跳文件 `$DSH_HOME/dsh-skills-mcp-manager.heartbeat.json`，patch 写入前自动备份

## 0.3.0 — 按 create-dsh-plugin(panel) 规范完成模块化重构

### 工程结构

```
package.json          exports: "." -> ./dist/index.js (Host)，"./client" -> ./lib/client.js
tsconfig.json         tsc 构建 Host 半（allowJs，可增量转 TS）
esbuild.config.mjs    把 lib/src/** 打成单文件 lib/client.js（CSS 以 text loader 内联）
scripts/deploy.mjs    拷贝式安装进 profile（旧版自动备份；不用符号链接，见下）
src/                  Host 半（源码）
  index.js            插件入口（apply / Config / 定时器装配）
  patch/rows.js       配置文件行手术：定位/插入/改字段/启停/删除（纯函数）
  patch/apply.js      applyRowOp + backupPatch（锁与原子写可注入 setPatchIO）
  runtime/env.js      登录 PATH、内置 runtime、裸命令解析、parseEnv/splitArgs/spawnEnv
  import/sources.js   26 个来源表 + 形态适配（zed / opencode）
  import/scan.js      单来源扫描
  project/mount.js    cwd 祖先匹配 + stdio/http 挂载配置（mcp-client 可注入）
  skills/reconcile.js 技能落盘与回收（状态文件记录 owned 文件）
  diagnostics/heartbeat.js  beat / beatFile
lib/src/              Client 半（源码）
  client.js           入口与组件组合
  styles/panel.css    全部面板样式
  crud/servers.js     行操作构造（add/update/toggle/delete + 草稿/条目转换）
  crud/skills.js      技能条目（scope 归属、按 name+scope upsert、名称校验）
  crud/import.js      导入的既有名字集合与新增/跳过拆分
  crud/inflight.js    在途 loading 状态机（含 15s 超时 / 4s 编辑宽限）
  components/dialog.js  官方 Modal 删除确认
  components/card.js    展开详情字段表（环境变量始终打码）
  components/form.js    字段定义、提示文案 HINTS、校验
  components/sections.js 分组副标题与空态文案
  components/filters.js 仅按名称搜索等过滤
test/                 按接口拆分的接口测试（node --test test/）
```

### 命令

```bash
npm run check      # 两半语法检查
npm test           # 接口测试（80 项）
npm run build      # build:host (tsc) + build:client (esbuild)
npm run deploy     # 安装进 desktop profile（旧版备份为 .backup-<时间戳>）
node scripts/integration-import.mjs   # 走真实 settings 通道的导入集成测试（需 app 依赖）
```

### 为什么安装用拷贝而不是符号链接

Node 默认把符号链接解析到真实路径，Host 半的 `@deepseek-ai/*` 依赖只能从 profile 的
`node_modules` 解析 —— 链到工作区必然失败，因此 `scripts/deploy.mjs` 采用拷贝 + 备份。

### 本轮修复的静默失败（拆分过程中暴露）

- 抽 `patch/apply` 时漏导入 `writeFile`，被 `backupPatch` 的空 catch 吞掉 → **备份失效**
- 抽 `diagnostics/heartbeat` 时用 async `mkdir/writeFile` 却导入 sync 版 → **心跳文件从未写出**
- 抽 `skills/reconcile` 时把状态写入切到了 `return` 之后（不可达）→ **技能清理永不生效**
- 客户端搜索用的是整行 JSON 匹配，与"只搜名称"的要求不符 → 已改为只匹配名称
- `matchesName(undefined, 'x')` 因 `String(undefined)` 含字母 x 而假命中 → 非字符串不再匹配
- 行已消失时 toggle 的 loading 会空转到超时 → 改为立即结算

对策：空 `catch` 改为 `SMP_DEBUG=1` 时打印真实异常；新增"通用导入核对"（扫描 src/** 的
导出，谁引用未导入就补齐），这类错误不再靠报错逐个发现。

## 0.3.1 — 技能删除对齐 MCP：去掉多余边框 + 删完卡片立刻消失

用户反馈两点：技能行删除中比 MCP 多一个边框；点了删除列表不刷新。

- **多出来的边框**：删除中状态此前塞在 `data-variant=danger` 的按钮里，按钮自身的
  错误色描边就成了「删除中…」外面那圈圆角框。现在整组动作按钮在删除期间被替换成
  与 MCP 行完全一致的「转圈 + 删除中…」纯文本状态
- **删了卡片还在**：真正的来源是创建时插入的乐观卡片（`optimistic`）——删除成功后设置
  文档不再列出该技能，于是那张本地乐观卡片又被渲染出来（幽灵卡片），用户只好再点一次
  删除，第二次自然回「不存在」。现在删除回执到达即清掉该技能的乐观卡片，并登记
  `name::scope` 墓碑，直到设置文档真的跟上为止；失败且磁盘上已不存在时同样收掉幽灵卡片
- 删除失败的原因现在可见（此前写进 `skillError`，但没有任何地方渲染它）
- 删除 15 秒无回执不再无限转圈（Host 半重载/异常时会留下没有回执的请求）
- Host 半：技能操作抛异常也会写回执（以前只打日志，前端卡片会一直转圈）
- 回归测试：新增 `test/client.deleteFlow.test.mjs`（迷你 React 运行时真跑「创建 → 删除 →
  回执」流程；在修复前的 bundle 上 10 项断言中 3 项失败）；`host-smoke` 增加删除与重复
  删除断言，并把固定等待改为轮询（原先在有计时扰动时会假失败）
- `verify-served.mjs` 解码 esbuild 的 `\uXXXX` 转义后再匹配中文（此前「添加服务器」在
  正确的 bundle 上也必然假失败）
- 删除排查用的临时计时探针（`probeLines`/`probeState`/`probeRef` 与 `.smp-probe` 样式）：
  刷新延迟已定位并修复，面板上不再显示那段「① 发送 / ② 回执 / ③ 列表」的自检卡片
- `.gitignore` 忽略 `.agents/skills/`：本仓库作为工作区时，面板落在这里的项目级技能与
  删除备份属于运行时数据（早先误提交过一个冒烟技能）
