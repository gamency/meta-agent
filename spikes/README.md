# Spike 索引（DSH 0.2.3-alpha.4，web profile）

## 结论速查
| spike | 结论 | 影响决策 | 报告 |
|---|---|---|---|
| S1 | writeText/editText 存在；workspace 内写成功、外被拒 | D2/F6/D11 | results/S1-*.ndjson |
| S2 | storageDomain 可用；meta_agent domain 落 $DSH_HOME/storages | D3/M8 | results/S2-*.ndjson |
| S3 | sidebar.panellist list 席位可共存 | D4/M1/M2 | results/S3-*.ndjson + 截图 |
| S4 | sessionController.create+followup+flush 可用 | D6/D10/M10 | results/S4-*.ndjson |

## 复跑方法
1. 把对应 spike 目录 `plugin_manager install_bundle` 装入 profile；
2. 重启，Host 探针会写 ndjson 到 results/；
3. 对照“结论速查”核对；
4. `remove_bundle` 卸载，确认零 slot 警告。

## 注意
- 基座版本变了（非 0.2.3-alpha.4）→ 必须复跑 S1–S4，结论可能变；
- 复跑前先读 `技术设计文档 v1.0 §8` 的结论，确认“这次要验证什么”。