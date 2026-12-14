/**
 * M9 配置服务（Host 侧）——落地文件。
 * 批次：T2.2。依赖：ctx.fs（S1 结论：resolve → writeText，workspace 内）。
 *
 * 职责（技术设计文档 §2）：读/写 bootstrap-config.json（ctx.fs，workspace 内）。
 * 接口（§3.2）：writeConfig(projectPath, config) / readConfig(projectPath)。
 *
 * TODO(T2.2)：fs.resolve(path) 得 FsTarget → writeText(target, json)；
 * 覆盖式写前校验必填字段；workspace 外写返回 FS_SANDBOX_DENIED 并上报（F9）。
 */
export async function writeConfig() {
  throw new Error('M9 writeConfig: 桩未实现（T2.2）')
}

export async function readConfig() {
  throw new Error('M9 readConfig: 桩未实现（T2.2）')
}
