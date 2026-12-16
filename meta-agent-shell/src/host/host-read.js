/**
 * Host 读接口（技术设计文档 §3.1，M5 → Host）——T1.2 实现。
 *
 * 统一信封（§3.1）：成功 `{ok:true, data}`；失败 `{ok:false, code, message, detail?}`
 * ——不抛，code 用 §3.1 总表（视图层按 code 渲染）。
 *
 * - `readAsset(ctx, projectPath, relPath)`：`fs.resolve` → `readText`；
 *   文件缺失（FS_NOT_FOUND）→ `not-generated`；读错误 → `parse-failed`；
 * - `readConfig(ctx, projectPath)`：读 `docs/bootstrap-config.json` +
 *   M7 parseConfig（Host 可 import src/shared 纯函数）——输出配置对象，
 *   成功信封可携带 `missing`（字段级归因）；
 * - `readRegistry(ctx)`：委托 M8（T2.1 实现注册表域）——现返回
 *   `registry-unavailable`（F1 信封，M8 落地后替换）；
 * - `listProjects(ctx)`：注册表 + 每项目 state 摘要——依赖 M8（T2.1），
 *   现为骨架信封。
 */
import { parseConfig } from '../shared/m7-parse.js'

