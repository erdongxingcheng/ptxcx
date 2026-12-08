# 同城跑腿跨端小程序（课程设计原型）

> uni-app + uniCloud 全栈实现：**用户端 / 骑手端 / Web 管理后台** 三合一工程。
> 课程作业原型，不发布、不商用、不接真实支付。

---

## 一、这个项目做了什么

| 模块 | 载体 | 说明 |
|---|---|---|
| 用户端 | 微信小程序 / H5 | 登录、帮我送 / 帮我买、地图选点、下单计价、模拟支付、订单中心、轨迹、取送件码、聊天、评价、投诉、个人中心 |
| 骑手端 | 同一工程，角色区分 | 注册审核、上线开关、自定义半径、订单大厅（围栏派单）、抢单、取件送达、导航、钱包提现 |
| 管理后台 | 同一工程编译为 H5（网页） | 用户管理、骑手审核/位置/奖惩、区域与计价配置、订单管理与手动派单、售后工单、数据看板 |

**答辩核心**（全部在后端云函数实现，前端不可绕过）：

1. **半径围栏派单**：订单大厅只下发「骑手实时位置 → 订单取件点」距离 ≤ 有效半径的订单；
2. **抢单二次校验**：点抢单时云函数**重新查库拿骑手最新坐标**再算一次距离，超范围直接拒绝；
3. **下单距离校验**：「取件点 → 收货点」距离 > 最大配送里程，后端禁止下单；
4. **两个距离分离**：派单用「骑手→取件点」，计价用「取件点→收货点」；
5. **原子抢单**：`where(status='pending' 且 riderId 为空)` 更新，防并发抢同一单。

---

## 二、目录结构

```
ptxcx/
├── pages/                      # 前端页面
│   ├── index/index.vue         # 首页（两个下单入口）
│   ├── login/login.vue         # 模拟微信授权登录
│   ├── picker/place.vue        # 地图选点（含演示地点降级）
│   ├── order/
│   │   ├── create.vue          # 下单 + 预估价（后端计算）
│   │   ├── pay.vue             # 模拟支付
│   │   ├── list.vue            # 订单中心（5 个分类）
│   │   ├── detail.vue          # 详情 + 轨迹 + 取送件码
│   │   ├── chat.vue            # 模拟聊天
│   │   ├── call.vue            # ★ 语音通话（用户 ↔ 骑手，云端状态同步）
│   │   └── review.vue          # 评价
│   ├── complaint/create.vue    # 投诉工单
│   ├── mine/index.vue          # 个人中心
│   ├── rider/                  # 骑手端
│   │   ├── register.vue        # 注册申请
│   │   ├── home.vue            # 工作台（上线/半径/30s 上报）
│   │   ├── hall.vue            # 订单大厅（围栏）
│   │   ├── order.vue           # 配送流程
│   │   ├── wallet.vue          # 钱包 + 模拟提现
│   │   └── nav.vue             # 导航
│   └── admin/                  # 管理后台（H5 网页）
│       ├── login.vue  index.vue(看板)
│       ├── orders.vue  riders.vue  users.vue
│       └── config.vue  complaints.vue
├── components/admin-nav/       # 后台顶部导航（easycom 自动注册）
├── common/
│   ├── api.js                  # 云函数调用统一封装 + 登录态
│   ├── util.js                 # 状态文案 / 时间 / 定位降级
│   └── call.js                 # ★ 通话公共层：来电检测（复用各页轮询）+ 跳转
├── static/tabbar/              # tabBar 图标
├── uniCloud-alipay/
│   ├── cloudfunctions/
│   │   ├── common/
│   │   │   └── paotui-common/  # ★ 公共模块本体：Haversine 距离、计价、鉴权、配置
│   │   │                       #   （common 只是容器目录，模块必须再套一层，uniCloud 规范）
│   │   ├── user-api/           # 登录、个人中心、优惠券
│   │   ├── order-api/          # 下单校验、计价、支付、订单流转、评价、投诉、聊天、★语音通话
│   │   ├── rider-api/          # 注册、上下线、位置上报、★大厅围栏、★抢单校验、配送、钱包
│   │   └── admin-api/          # 后台全部接口
│   └── database/               # 9 张表 schema + db_init.json 初始化数据
├── pages.json / manifest.json / App.vue / main.js
└── README.md / docs/答辩演示脚本.md
```

---

## 三、跑起来（5 步）

> 第一次操作、想照着一步步点的，请看 **[docs/HBuilderX部署操作清单.md](docs/HBuilderX部署操作清单.md)**——里面每一步都写了「点了什么 / 应该看到什么 / 报错怎么办」。
> 下面是压缩版。

### 1. 用 HBuilderX 打开项目

下载 [HBuilderX](https://www.dcloud.io/hbuilderx.html)，**务必选「App 开发版」**（标准版不含 uni-app 编译器）。
`文件 → 导入 → 从本地目录导入`，选中 `ptxcx` 文件夹（也可以直接把文件夹拖进 HBuilderX 窗口）。

> 微信开发者工具需要先打开 `设置 → 安全设置 → 服务端口`，否则 HBuilderX 无法唤起它。

### 2. 创建并关联 uniCloud 服务空间（免费）

- 左侧项目树右键 `uniCloud-alipay` → `关联云服务空间` → `新建` → 选择**支付宝云**、免费版。
- 若提示实名，用支付宝/微信完成个人认证即可（不产生费用）。

### 3. 上传公共模块和云函数（顺序很重要）

1. 右键 `uniCloud-alipay/cloudfunctions/common/paotui-common` → **上传公共模块**；
2. 依次右键 `user-api`、`order-api`、`rider-api`、`admin-api` → **上传部署**。

> 必须先传 `common`，否则其他云函数会报 "找不到模块 common"。

### 4. 初始化数据库

- 右键 `uniCloud-alipay/database/db_init.json` → **初始化云数据库**（会同时创建集合、写入 schema 与测试数据）。
- 若只想建表：逐个右键 `*.schema.json` → 上传 schema，然后手动导入 `db_init.json` 中的数据。

### 5. 运行

**微信小程序（主推）**

1. `工具 → 设置 → 运行配置` 里填写微信开发者工具安装路径；
2. `manifest.json → 微信小程序配置` 填自己的 AppID（没有可先用测试号）；
3. `运行 → 运行到小程序模拟器 → 微信开发者工具`。

**H5 / 管理后台**

`运行 → 运行到浏览器 → Chrome`。首页地址如 `http://localhost:8080`；管理后台地址：

```
http://localhost:8080/#/pages/admin/login
```

> 管理后台采用「同一工程编译 H5」的方式实现（而不是单独搭 uniCloud admin 的 vue-admin 工程），
> 好处是零额外部署、与云函数同一套配置、答辩时一个工程就能演完三端；功能与 uniCloud admin 一致。

---

## 四、测试账号

| 角色 | 账号 | 密码 / 验证码 | 说明 |
|---|---|---|---|
| 管理员 | `admin` | `admin123` | Web 后台登录（也可用手机号 13800000000） |
| 用户 | `13800000001` | 验证码任意或 1234 | 张同学，余额 ¥100 |
| 用户 | `13800000002` | 同上 | 李同学，余额 ¥58.5 |
| 骑手 | `13900000001` | 同上 | 王强，**已审核**，默认在线，位置在国贸 |
| 骑手 | `13900000002` | 同上 | 刘明，**待审核**（用来演示后台审核） |
| 骑手 | `13900000003` | 同上 | 赵磊，已审核，半径 2km，休息中 |

初始化数据里还预置了 5 个订单（待接单 2 个、已完成 1 个、已取消 1 个、待支付 1 个）和 1 个投诉工单。
其中 `o_002` 的取件点在**望京**，与国贸相距约 9.8km —— 专门用来演示「骑手看不到远单」。

---

## 五、平台配置（后台可改，无需改代码）

进入后台 `区域/计价` 页：

| 配置项 | 默认 | 作用 |
|---|---|---|
| 接单半径 defaultRadius | 3 km | 骑手→取件点，超出不下发、不可抢单 |
| 最大里程 maxDistance | 10 km | 取件点→收货点，超出禁止下单 |
| 起步价 startFee | ¥5 | 含 includeKm 公里 |
| 含里程 includeKm | 2 km | 起步价覆盖的里程 |
| 每公里 pricePerKm | ¥1.5 | 超出部分单价 |
| 加急费 urgentFee | ¥3 | 加急单额外加价 |
| 高德 Key amapKey | 空 | 留空则使用内置 10 个北京演示地点 |
| 真实通话 realCallEnabled | 关 | 开启后通话页可直接拨打**对方的联系电话**（uni.makePhoneCall 走系统电话/运营商语音；号码优先取用户在「我的 → 我的联系电话」自定义的号码，留空用登录手机号） |
| 统一转接号 realCallPhone | 空 | 可选；留空拨对方手机号，填写则一律拨此号码 |

计价公式：`总价 = 起步价 + max(0, 取送距离 - 含里程) × 每公里单价 + 加急费`

---

## 六、云函数接口一览

统一返回 `{ code, data, msg }`，`code=0` 成功；`4001` 超最大里程、`4002` 抢单距离过远、`401` 未登录、`403` 无权限、`428` 定位失联。

| 云函数 | action |
|---|---|
| `user-api` | `login` `adminLogin` `profile` `updateProfile` `coupons` `wallet` |
| `order-api` | `estimate` `create` `pay` `list` `detail` `cancel` `review` `messages` `sendMessage` `searchPlace` `demoPlaces` `regeo` `createComplaint` `myComplaints` `callState` `startCall` `answerCall` `endCall` |
| `rider-api` | `register` `status` `toggleOnline` `setRadius` `reportLocation` `hall` `grab` `arrive` `pickup` `deliver` `myOrders` `wallet` `withdraw` |
| `admin-api` | `dashboard` `users` `toggleUser` `userOrders` `riders` `auditRider` `riderPenalty` `getConfig` `saveConfig` `orders` `assignOrder` `cancelOrder` `changeStatus` `complaints` `handleComplaint` |

---

## 七、关键代码位置（答辩时直接翻这里）

| 逻辑 | 文件 | 说明 |
|---|---|---|
| Haversine 距离 | `cloudfunctions/common/paotui-common/lib/geo.js` | 球面距离，单位 km |
| 计价 + 配置读取 | `cloudfunctions/common/paotui-common/lib/helper.js` | `calcFee` / `getConfig` |
| 下单距离拦截 | `cloudfunctions/order-api/index.js` → `validateAndPrice()` | 超 `maxDistance` 抛 4001 |
| 大厅围栏过滤 | `cloudfunctions/rider-api/index.js` → `hall()` | 逐单算「骑手→取件点」，超半径不返回 |
| 抢单二次校验 | 同上 → `grab()` | 重新 `doc(riderId).get()` 拿最新坐标，再算距离 |
| 原子抢单 | 同上 → `grab()` 第 ④ 步 | `where({status:'pending', riderId:''}).update()` |
| 送达码校验 + 结算 | 同上 → `deliver()` | 校验 4 位码，写钱包流水 |
| 位置失联判定 | `common/paotui-common/lib/helper.js` → `isLocationFresh()` | 超过 5 分钟视为失联，大厅/抢单都会拒绝 |
| 手动派单 | `cloudfunctions/admin-api/index.js` → `assignOrder()` | 人工指派不受围栏限制，记录派单距离 |
| 30 秒上报 | `pages/rider/home.vue` → `startTimer()` | 上线后 setInterval 30s |
| 新订单弹窗 | `pages/rider/home.vue` → `checkNewOrders()` | 每 30s 比对大厅数量，增加则弹窗 |
| 用户催单 | `pages/order/detail.vue` → `urge()` | 发消息，骑手配送页轮询后弹窗 |
| 通话状态机 | `cloudfunctions/order-api/index.js` → `callState/startCall/answerCall/endCall` | 一条 `call_logs` 驱动两端：权限校验、号码脱敏、时长后端算、超时自动 missed |
| 来电检测 | `common/call.js` → `checkIncomingCall()` | 复用聊天/详情/配送页已有轮询，不额外起定时器 |
| 超时未接单日志 | `cloudfunctions/admin-api/index.js` → `sweepTimeoutOrders()` | 后台加载订单列表时扫描 >10 分钟无人接单的订单写 `op_logs` |

---

## 八、与需求文档的对应 / 简化说明

**已按需求实现**：模拟微信登录（手机号唯一标识）、两个下单入口、地图选点+搜索、后端距离校验、自动计价、模拟支付、订单 5 分类、详情含骑手信息/模拟轨迹/联系骑手/取送件码、评价、投诉上传图片、个人中心余额优惠券、骑手注册审核、上线开关、自定义半径、大厅围栏、抢单二次校验、取件送达流程、导航、钱包提现、**用户与骑手双向语音通话**、**页面弹窗模拟通知（新订单提醒、用户催单、来电提醒）**、**长期无人接单写操作日志**、后台 6 大模块。

**明确不做（按需求「不需要实现」清单）**：真实支付、短信、人脸核验、隐私号、企业认证、备案、推送服务通知、第三方客服、真实分账保险。

**为课程演示做的简化（面试/答辩可主动说明）**：

1. 登录 token 为随机串存 `users.token`，未加密、未过期刷新（原型够用）；
2. 管理员密码明文比对（`db_init.json` 里可直接看到）；
3. 图片上传走 `uniCloud.uploadFile`，失败时退化为本地临时路径，不影响流程；
4. 围栏筛选用「逐单 Haversine」而非地理索引，订单量小时更直观、更易讲清楚；生产环境可换 `geoNear` + 地理索引；
5. 管理后台是同一工程的 H5 端，而非独立 vue-admin 工程；
6. 语音通话是「云端状态同步的演示通话」而非 VoIP：一条 `call_logs` 记录驱动两端界面（振铃→接通→计时→挂断），不传真实音频；管理后台开启「真实通话」后可调起系统拨号盘（`uni.makePhoneCall`）直接拨打对方注册的手机号（演示账号是虚构号，须双方用真实手机号登录互拨），但真实产品应接隐私号（AXB 中间号），按要求不实现。通话状态同步依赖轮询（通话页 3 秒 / 复用聊天·详情·配送页的既有定时器），生产环境应换 WebSocket。

---

## 九、常见问题

| 现象 | 原因 / 解决 |
|---|---|
| 调接口报「网络异常」 | 云函数没上传，或没关联服务空间；按「第三步」重传 |
| 报「找不到模块 common」 | 先上传 `common` 公共模块，再传其他云函数 |
| 后台登录提示账号不存在 | `db_init.json` 没初始化；重新初始化数据库 |
| 骑手看不到订单 | ① 是否已上线 ② 位置是否在上次 5 分钟内 ③ 订单是否在半径内（可把半径调大） |
| 定位拿到的是「演示定位」 | 小程序未授权定位或开发者工具未开 GPS；代码自动降级到北京国贸，保证演示可跑 |
| 小程序端地图空白 | 需在微信开发者工具中开启真实定位/真机预览；H5 端故意用文字版路线占位 |
| 后台入口在小程序看不到 | 管理后台入口用 `#ifdef H5` 包住，只在 H5 显示，避免小程序审核问题 |

---

## 十、上传体验版（不对外公开）

1. HBuilderX `发行 → 小程序-微信`，或在微信开发者工具里打开 `unpackage/dist/dev/mp-weixin`；
2. 微信开发者工具点「上传」，版本号填 `1.0.0`；
3. 微信公众平台 → 管理 → 版本管理 → 开发版本 → **选为体验版**；
4. 管理 → 成员管理 → 体验成员 → 添加指定微信号；
5. 体验成员扫体验版二维码即可打开（无需发布、无需备案）。
