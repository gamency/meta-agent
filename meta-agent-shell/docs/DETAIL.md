# Meta-Agent Shell

DSH 插件 bundle：Meta-Agent 软件设计元代理的外壳面板。

## 能力

- 项目列表（M3）：项目卡 + 空态 + 统计带
- 项目概览（M4）：HERO + 5 组两级流程条 + 详情区
- 只读渲染 workspace 资产（state.md / decisions / memory / execution-map / bootstrap-config）
- 新建项目会话（M6/M10）：发起 Fresh / Takeover 会话
- 注册表与配置（M8/M9）：自身配置的读写，不碰资产

## 边界

- 资产写走会话内 agent（方法论纪律）；外壳只写自身配置
- Client 半只读渲染，只发起会话，不裁决、不写
- 详见《Meta-Agent 技术设计文档 v1.0》

## 状态

批次 0 骨架：面板占位。批次 1 起填充只读链路视图。
