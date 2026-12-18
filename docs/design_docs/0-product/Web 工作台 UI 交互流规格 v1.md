## 两个现象，四个根因

### 现象 1：新建项目报 `mainSessionId is not defined`

**根因 1（阻塞，ReferenceError）**——`m6-session-launcher.js` 里：

```js
// 第 44 行定义的变量是 sessionId
let sessionId = input.sessionId
...
// 但 record 里写的是 mainSessionId——未声明
const record = {
  ...
  state_ref: 'docs/state.md',
  mainSessionId,   // ← 未定义变量 → ReferenceError → appendRegistry 之前就抛错
}
```

**修**：`mainSessionId: sessionId`。

**根因 2（阻塞，zod strip）**——`registryRecordSchema` 只有 `{id, ts, path, name, state_ref}`——**没有 `mainSessionId`**。zod 的 `z.object()` 默认 strip 未知字段——就算改了 #1，`schema.parse(record)` 会把 `mainSessionId` 剥掉 → 存不进 registry → 后续「打开主会话」找不到主会话。

**修**：schema 加 `mainSessionId: z.string().optional()`（放 `src/shared/registry-schema.js`）。

> 这两个叠在一起解释了「文件 copy 进去了、session 创建了、但项目不在列表」——**create→轮询→登记链路走到 `appendRegistry` 前抛了**——文件/session 是 bootstrap agent 做的（已成功），登记是外壳做的（崩了）。

### 现象 2：左侧边栏没有项目 workspace 文件夹 + 会话落最底下的 chat workspace

**根因 3（阻塞，workspace 没注册）**——`createProjectFlow` 调 `createSession(ctx, { cwd: input.cwd, workspaceId: input.workspaceId, config })`——**Client 只传了 `cwd`，没传 `workspaceId`**。`createProjectSession` 的 create 调用：

```js
created = await controller.create({
  ...(workspaceId ? { workspaceId } : {}),
  ...(cwd ? { cwd } : {}),
})
```

→ 只有 `cwd` → 会话落**默认 chat workspace**（你看到的「最底下有 session 创建出来」）。

**修**——`createProjectSession` 里**新建时先注册 workspace**（和 `openMainSession` 里那段一样）：

```js
let workspaceId = input.workspaceId
if (!workspaceId && cwd) {
  try {
    const reg = ctx.workspaceRegistry?.create
    if (reg) {
      const ws = await reg(cwd, name)
      workspaceId = ws?.id ?? ws?.workspaceId ?? null
    }
  } catch { /* 降级 cwd */ }
}
// 然后 controller.create({...(workspaceId ? {workspaceId} : {cwd})})
```

这样：左侧 workspaces 出现项目文件夹 + 会话归项目 workspace。

**另一个连带**：`workspaceRegistry.create` 的幂等性没验——`openMainSession` 每次调都会 `create`（如果 API 不幂等 → 每次点都建同名 workspace）。**需要查有无 `get`/`find`/`list`**——或者改成「先 find 再 create」。

### 现象 2 的第二半：点「打开主会话」不跳转，只文字提示

**根因 4（阻塞，导航 API 未查）**——client.js 的按钮：

```js
callHost('openMainSession', { projectPath: project.path })
  .then((r) => {
    if (payload?.ok) {
      setOpenState('已找到'); setOpenMsg(`主会话 ${payload.data.sessionId}——在 DSH 侧栏 workspaces/${project.name} 下…`)
    }
```

**只显示文字——没有调用任何导航**。UI v2.4 明确写的是「**「打开会话」= 跳主会话（带 nodeStep 定位）**」——"文字提示用户去侧栏找"是 v2.4 否定的。

**修**——必须先查 DSH Client 导航 API。可以查的方向（按可能性）：
- `ctx.router` / `ctx.navigation` 有没有 `navigate('/session/' + sessionId)`；
- `ctx.slots.activate('main', key)` 之类切换主区域；
- `window.location` / history API——DSH Web 有 URL 路由（截图 URL 是 `192.168.10.12:3080`，可能带 session 路径）；
- **查已装插件（dsh-agents / task-board 等）怎么做会话切换的**——它们都有会话入口，肯定有 API。

**在查到之前**——至少不要显示「文字提示用户手动找」当作完成——应标「导航 API 待查（阻塞）」而不是假装已实现。

---

## 附带的三个小问题（顺手修）

1. **`sessionController.list` 未验证**——S4 报告只验了 create/resolveAgent/followup/flush，`list` 是这次新增的（`openMainSession` 里 `ctx.sessionController.list({})`）——如果不存在 → catch → 显示「主会话查找失败」。**5 分钟确认 `list` 是否存在**；
2. **`s.workspaceId === workspaceId` 当 `workspaceId` 是 null 时**——`null === null` 为真，会匹配错会话。改 `(workspaceId && s.workspaceId === workspaceId) || s.cwd === projectPath`；
3. **`listProjects` 返回的 projects 缺 `mainSessionId`**——registry 里存了之后，`listProjects` 里也没带出来——Client 拿不到 mainSessionId 做直接跳转。补进 host-read 的 listProjects 映射。

---

## 超级团队结论

| # | 问题 | 严重度 | 修法 |
|---|---|---|---|
| 1 | `mainSessionId` 未定义 → ReferenceError | **阻塞** | `mainSessionId: sessionId` |
| 2 | registry zod schema 无 `mainSessionId` | **阻塞** | `z.string().optional()` |
| 3 | `createProjectSession` 未注册 workspace | **阻塞** | 新建时 `workspaceRegistry.create` 拿 workspaceId 再 create session |
| 4 | 「打开主会话」只文字提示不跳转 | **阻塞** | **查 DSH Client 导航 API**（查已装插件怎么切会话）；查到前标「待查」不是「完成」 |
| 5 | `sessionController.list` 未验证 | 中等 | 5 分钟确认 |
| 6 | `workspaceRegistry.create` 幂等性 | 中等 | 查有无 find/get；否则重复建 |
| 7 | `workspaceId === null` 比较 | 小 | `workspaceId && ...` |
| 8 | listProjects 缺 `mainSessionId` | 小 | host-read 映射补上 |

**现象 1 是两层叠着**（未定义变量 + schema 缺字段）——修完 #1/#2 才能登记进列表；**现象 2 是两层**（workspace 未注册 + 导航没做）——修完 #3 才有项目文件夹，修完 #4 才能真跳。

**先修 #1 #2 #3**（三个都在 Host 侧几行代码）——刷新 → 新建项目 → 应该看到：项目在列表、左侧 workspaces 出现项目文件夹、会话在项目文件夹下。**#4 查 API 后再说**。

---

**一句话**：`mainSessionId is not defined` 是笔误（应为 `sessionId`）+ zod schema 没这个字段——两层都修才登记得进去；workspace 文件夹没出现是 `createProjectSession` 没调 `workspaceRegistry.create`（只有 `openMainSession` 调了）；不跳转是**导航 API 还没查**。前三个修完，新建项目链路就通了——第四个要查 DSH Client API。