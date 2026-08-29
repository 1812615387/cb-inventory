# 熊谷缘库存管理（咖啡门店库存小程序）

面向咖啡门店的**库存全链路管理**工具：原料入库 → 库存 → 出库 → 盘点 → 配方成本 → 低库存/临期预警，并配套 Web 管理后台与采购单批量导入（支持 OCR）。导航标题「咖啡库存」，版本 `v2.1.0`。

## 一、技术架构

- **前端**：微信小程序原生（WXML / WXSS / JS），自定义 tabBar（`app.json` 中 `custom: true`）。
- **后端**：腾讯云开发 CloudBase，云函数 + 云数据库 + 云存储。
- **通信**：前端 `utils/cloud.js` 的 `call(fn, data)` 直连各业务云函数（`wx.cloud.callFunction`），云函数自带 `auth.guard` 鉴权解析用户与空间；Web 后台经 `gw` 网关同源访问。安全地绕过安全域名白名单。
- **数据集合**：
  - `cs_sku`：原料（名称/分类/单位/安全库存/参考单价/默认供应商）
  - `cs_batch`：库存批次（数量/单价，看板库存总额据此计算）
  - `cs_stock_log`：出入库流水（含类型、数量、金额、操作员、门店）
  - `cs_alert`：预警（低库存 / 临期）
  - `cs_recipe`：配方（原料明细 + 份数 + 成本）
  - `cs_settings`：门店信息与规则配置（供应商列表、临期天数等）
- **Web 后台**：`web/` 内联 HTML，经 `/release/gw` 同源访问，零 CORS；管理端采购单模板见 `web/采购单模板.csv`。

## 二、五大 Tab 功能

1. **看板（pages/index）**
   - 门店名片卡 + 四项指标：总 SKU / 今日入库 / 今日出库 / 低库存
   - 快捷操作：入库 / 出库 / 盘点
   - 今日出入库柱状图、低库存预警列表（点击跳预警页）

2. **出入库（pages/stock）**
   - 入库 / 出库：分类筛选 + 关键词搜索，多选批量，步进 / 手输数量，底部「确认入库 / 取消」
   - 盘点：按当前库存生成盘点单，逐项改数并保存（单次上限 10 万），差异回写库存
   - 历史：流水查看、单条**撤销**（库存回退）、按时间段 / 全部清除
   - 新建入库：新增原料 + 首单入库、新建供货商；操作员（店员 / 店长 / 老板 / 合伙人 / 其他）写入日志
   - 预警页「一键补货」直达本页预填

3. **配方（pages/recipe）**
   - 配方卡片（emoji + 分类 + 成本），搜索 / 分类筛选
   - 份数步进与合计成本，「调整配方」编辑，原料成本自动汇总

4. **预警（pages/alert）**
   - 低库存预警（库存水位进度条 + 安全线）+ 临期预警（剩余天数进度条）
   - 紧急 / 预警 / 正常统计；一键补货、标记已处理
   - 订阅消息推送（`dispatchAlerts` / `bindSubscribe`）

5. **我的（pages/mine）**
   - 资料卡（本月操作 / 在岗天数 / 准确率）
   - 临期天数规则滑块（库存规则设置）
   - 账户设置、操作记录、数据导出（Excel / PDF）、通知开关、帮助反馈、关于、退出

## 三、子页面与后台能力

- **登录授权与空间隔离（pages/login / pages/userManage / pages/space）**：微信授权登录；首用户自举成为本门店空间 `owner`（创建默认空间「我的门店」，可改名），后续用户自登录为 `pending`，由管理员在「用户管理」分配空间 / 改角色（owner/admin/member）。各业务云函数按 `spaceId` 隔离数据，未授权用户看空壳页。
- **上传采购单据（pages/upload）**：单笔录入（原料 / 数量 / 单价 / 单据照片）+ 批量导入（Excel / CSV / 图片，`batchParse` + OCR，待建原料可一键新建并入库）。
- **原料管理（pages/sku）**：原料增删改查（分类 / 单位 / 安全库存 / 参考单价 / 供应商）。
- **预警引擎**：`alertScan` 定时扫描低库存 / 临期，`checkAlert` 实时检测，命中经订阅消息推送。

## 四、云函数清单

| 云函数 | 职责 |
| --- | --- |
| `gw` | 统一网关：转发业务调用 / 文件上传 / 返回 Web 后台 |
| `getDashboard` | 看板指标与统计图数据 |
| `sku` | 原料 CRUD |
| `stockIn` | 入库（含新建批次、盘点回写、新建原料入库） |
| `stockOut` | 出库 |
| `stockLogs` | 流水查询 / 撤销 / 清除 |
| `recipe` | 配方 CRUD |
| `settings` | 门店与规则配置（供应商列表等） |
| `alerts` / `alertScan` / `checkAlert` / `dispatchAlerts` | 预警查询 / 定时扫描 / 实时检测 / 推送 |
| `batchParse` | 采购单批量解析（Excel / CSV / 图片 OCR） |
| `user` | 用户与空间管理（注册自举 / 角色 / 空间分配） |
| `bindSubscribe` / `getSubStatus` | 订阅消息绑定与状态 |
| `initData` | 初始化数据 |
| `web` / `webLogin` | Web 后台页面与登录 |

## 五、已修复的关键 UI 问题

- **底部按钮被导航栏遮挡**：根因为自定义 tabBar 系统级渲染，页面内 `fixed` 元素受其遮挡 → 改用组件自身 `hidden` 字段控制（入库 / 出库 / 盘点模式隐藏、历史模式显示，`pages/stock/stock.js` 的 `syncTabBar()`）。
- **盘点页输入法收起后按钮栏悬空（2026-08-16，融元反馈 #1）**：根因 `utils/keyboard.js` 仅在键盘弹起时设高度、未在失焦兜底归零，且底部栏用 `transform: translateY` 跟随键盘有残留风险 → 新增 `resetKb(page)` 兜底归零、盘点输入框加 `bindblur="onCountBlur"`、底部栏由 `transform` 改为 `margin-bottom: {{kbHeight}}px`（与弹层一致，归零即回底）。
- **弹窗键盘上移不复位**：`input` 设 `adjust-position="{{false}}"`，弹层用 `margin-bottom` 跟随键盘避让（`utils/keyboard.js`）。
- **登录卡片右侧被裁切 / 昵称截断**：补 `box-sizing: border-box`。
- **盘点数量上限**：由 999 改为 10 万并加校验（`maxlength="6"`）。
- **按钮统一自适应**：全局 `.btn` 加 `box-sizing` / `padding` / `white-space:nowrap`；所有弹窗右上角加关闭叉号。

## 六、盘点相关需求落地说明（2026-08-16，融元反馈 #2 / #3）

- **盘点数据全局关联同步（#2，已闭环）**：盘点保存走 `stockIn(action:'inventory')` 直接改写 `cs_sku.quantity`，随后 `refreshAlerts()` 自动重算预警阈值；SKU 管理 / 首页看板重新 `loadSkus()` 取的都是改写后的库存，各模块数据天然一致。
- **盘点历史记录 & 撤销回退（#3，已闭环 + 增强）**：历史记录在「历史」Tab，每条支持 `undo` 回退；撤销盘点时云函数会把库存整体恢复为盘点前快照（`beforeQty`），即文档期望的「回退到盘点前状态」。本期补充：历史列表中盘点项增加「盘点」类型标签（`pages/stock/stock.wxml` 的 `history-tag.count`），便于一眼区分盘点 / 入库 / 出库。

## 六、本地运行 / 部署说明

1. 用微信开发者工具打开本项目根目录。
2. 在 `project.config.json` 配置 AppID，并开通云开发（环境 `cloud1-...`，AppID `wxb4d74962df571f8e`）。
3. 部署 `cloudfunctions/` 下各云函数（需在云开发控制台配置 HTTP 触发以启用 `gw` 网关与 Web 后台）。
4. 首次使用：任意微信用户授权登录后，首位用户自举成为本门店空间 `owner`（自动创建默认空间「我的门店」，可改名）；后续用户登录为 `pending`，由管理员在「用户管理」分配空间 / 改角色后方可使用。

> 注意：项目根目录的 `SecretKey.csv` 含敏感信息，请勿提交到公开仓库。
