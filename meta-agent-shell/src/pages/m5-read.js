/**
 * M5 数据读取编排层（Client 侧）——落地文件。
 * 批次：T1.2。依赖：M7、Host 读接口（§3.1 readAsset/readRegistry/readConfig/listProjects）。
 *
 * 职责（技术设计文档 §2）：调 Host 读接口，聚合 state/decisions/memory/
 * execution-map/bootstrap-config，输出视图模型；不做解析（解析在 M7）。
 * 唯一聚合层（D9），避免各视图各读各的。
 *
 * TODO(T1.2)：聚合编排 + 部分失败“可用 + 失败归因”。
 */
export async function readProjectAssets() {
  throw new Error('M5 readProjectAssets: 桩未实现（T1.2）')
}
