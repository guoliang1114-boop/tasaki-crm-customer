# TASAKI 会员小程序

简体中文原生微信小程序，包含会员首页、手机号与短信验证码注册、微信登录、会员码、活动邀请与签到、作品档案、服务预约、顾问和个人设置。

## 本地预览

使用微信开发者工具导入本仓库根目录。项目 AppID 为 `wx3d6a9ab2344302d8`。新版界面按相邻 CRM 仓库的「微信小程序 · 消费者 V2」实现，隐藏 P0、P1、P2 缺失字段。底部显示「首页 / 礼遇 / 活动 / 预约 / 我的」。

开发版、体验版和正式版默认连接 `https://tasaki.d2cgo.com`。在微信公众平台将该域名加入当前 AppID 的 request 合法域名。小程序启动时用微信会话读取 CRM 档案，未绑定手机号的用户通过注册表单入会。

固定码联调时，在 CRM 端配置 `CUSTOMER_SMS_TEST_ACCOUNTS`，为测试微信指定测试手机号。体验版使用该微信打开，勾选隐私协议，输入指定号码并点击「获取验证码」，再填写 `6666` 提交。此流程会调用 CRM 接口并使用 CRM 测试档案。

需要单独预览界面时，可将 `miniprogram/lib/config.js` 中的 `useLocalEnrollmentPreview` 改为 `true`。这个开关仅适用于开发版和体验版。本机测试模式使用固定验证码 `6666`，档案保存在当前设备。

## 小程序、BA 与 PC 联动

- 短信验证码校验成功后，CRM 将小程序微信登录身份绑定到匹配手机号的客户主档。BA 使用员工身份访问授权范围内的客户。
- 活动回执更新 CRM 邀请记录。BA 可用已有的扫码签到流程核销活动签到码。到店预约、改期、取消会写入同一客户档案的互动时间线，供 BA 和 PC 查阅。
- CRM 为每位会员签发固定会员码，长期有效，无需刷新。BA 在「我的客户 → 扫会员码」可打开授权范围内的客户档案。
- 「礼遇」展示 SA 已安排的专属礼品，直接显示「待到店领取」。多份礼品按到期日从近到远排列，可左右滑动。顾客点击仅查看到店说明，不执行领取、不改变额度；实物交付后由 SA「登记送出」，顾客端才显示「已领取」。
- 上线新版联动需要发布更新后的 CRM 后端、PC 前端和 BA 前端，并上传小程序体验版。

## 连接 CRM 后端

- 部署相邻 `tasaki-crm` 仓库的 Django 后端并运行数据库迁移。参见该仓库 README 的「会员小程序接口」。
- `GET /api/customer/gifts/` 返回本人礼品与历史记录，SA 安排后即返回 `waiting`。旧 `POST /api/customer/gifts/<id>/confirm/` 仅保留兼容响应，不再写确认时间；新小程序不调用。历史 `confirmed_at` 原样保留，本轮无需新增或执行迁移。
- 在微信公众平台填写用户隐私保护指引，并在 CRM 发布正式隐私协议。
- 小程序使用 `POST /api/customer/auth/wechat/` 换取会话，再通过 `GET /api/customer/me/` 读取会员档案。登录注册合并为一个入口：已绑定档案的微信直接登录；Union ID 命中品牌其他小程序档案的客户通过 `POST /api/customer/join/recognized/` 确认隐私协议后直接登录；其余进入注册表单。
- 注册表单使用 `POST /api/customer/phone/code/` 获取短信验证码，再向 `POST /api/customer/join/` 提交手机号、验证码、隐私协议版本、姓名和生日。短信发送与校验由 CRM 处理。已绑定档案可在个人资料页通过 `PATCH /api/customer/profile/` 修改姓名；生日仅可填写一次，设置后只读展示，如需更正请联系门店。
- 在 `miniprogram/lib/config.js` 填写 HTTPS API 源地址，包含协议和域名。请求会使用 `/api/customer/` 路径。AppSecret 通过后端的环境变量配置。
- 提交注册后，CRM 会绑定已有客户档案或创建新档案。若返回建档中，点「重新加载」查询状态。
- 「预约 → 历史 → 全部门店服务记录」通过 `GET /api/customer/services/` 查询。作品页按 `work_id` 关联该接口的服务记录，最近保养读取 `GET /api/customer/works/` 的 `last_service`。
- 即将到来的预约在没有可联系顾问时显示「联系门店」，点击弹出底部弹层展示门店名、地址、营业时间，并提供「拨打电话」和「导航」。地址与营业时间优先取 `GET /api/customer/appointments/` 返回的 `store_address`、`store_hours`，缺失时回退到 `GET /api/customer/booking/options/` 的门店卡片。预约和专属顾问的门店导航均调用 `wx.openLocation`，优先使用接口返回的完整坐标。预约可回退到门店卡片的完整坐标，各来源均缺少完整坐标时使用默认纬度 `22.542430`、经度 `114.105728`。
- 活动开始前可以回执，携伴一并占用活动席位。确认出席的受邀人可在活动当天出示 60 秒动态码。门店扫码客户端接入后，调用 CRM 签到核销接口。
- 线上的作品档案来自客户购买记录，预约仅显示 CRM 已开放的门店时段。顾问名片读取 CRM 分配的顾问与配置的企业微信二维码。没有对应数据时会显示空状态。
- 「注销账号」入口在个人资料页底部，通过 `GET /api/customer/closure/`、`POST /api/customer/closure/`、`DELETE /api/customer/closure/` 提交申请与撤回；管理员在 15 天内执行，处理前账号照常使用。待处理权益清单复用礼品、预约与邀请接口，仅作告知、不设门槛。接口约定见 `docs/会员小程序接口清单.md` 3.6，企微 / PC 端的申请状态由后端同步。

通知设置保存客户偏好。实际发送微信订阅消息需要配置对应模板和平台授权。

## W2 首页与赠礼流程

首页按 `tasaki-crm/docs/UI Design/consumer-v2/index.html#home` 确认稿实现。复用 member-nav、jewel、member-card 样式、member-sheet、gift-detail 和现有五个导航。邀请函复用 swiper，各卡片仍按邀请 ID 跳转；最多展示 3 件待到店领取的礼品，全部进入礼遇页。我的预约、作品、纪念日使用现有页面。固定会员码保留在我的页。

顾问卡读取 `/api/customer/advisor/` 的 `wecom_added`：false 为添加顾问，true 为联系顾问；缺少字段时不猜测关系，显示查看顾问并进入名片。正式展示两种确认状态需要先发布本轮后台接口。各入口均打开专属顾问名片。

验证命令：`node --test tests/home-gifts.test.cjs`。后台测试为 `customer_portal.test_gifts customer_portal.tests gifts wecom`，使用独立测试数据库。
