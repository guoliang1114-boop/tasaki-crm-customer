# TASAKI 会员小程序

简体中文原生微信小程序，包含会员首页、手机号与验证码入会、会员码、活动邀请与签到、礼遇、作品档案、服务预约、顾问和个人设置。

## 项目文档

需求、UI 原型和接口文档统一维护在 [tasaki-crm/docs](https://github.com/guoliang1114-boop/tasaki-crm/tree/main/docs)。开发对接请查看[会员小程序接口清单](https://github.com/guoliang1114-boop/tasaki-crm/blob/main/docs/mini-program-api.md)。

两个仓库位于同一父目录时，可用浏览器直接打开 `../tasaki-crm/docs/UI Design/member-center-redesign.html` 查看会员中心原型。

## 本地预览

使用微信开发者工具导入本仓库根目录。项目 AppID 为 `wx3d6a9ab2344302d8`。新版界面参照 [会员中心设计](docs/UI%20Design/member-center-redesign.html)，手机号验证后显示「首页 / 礼遇 / 活动 / 预约 / 我的」。

开发版、体验版和正式版默认连接 `https://tasaki.d2cgo.com`。在微信公众平台将该域名加入当前 AppID 的 request 合法域名。小程序启动时用微信会话读取 CRM 档案，未绑定手机号的用户通过注册表单入会。

固定码联调时，在 CRM 端配置 `CUSTOMER_SMS_TEST_ACCOUNTS`，为测试微信指定测试手机号。体验版使用该微信打开，勾选隐私协议，输入指定号码并点击「获取验证码」，再填写 `6666` 提交。此流程会调用 CRM 接口并使用 CRM 测试档案。

需要单独预览界面时，可将 `miniprogram/lib/config.js` 中的 `useLocalEnrollmentPreview` 改为 `true`。这个开关仅适用于开发版和体验版。本机测试模式使用固定验证码 `6666`，档案保存在当前设备。

## 小程序、SA 与 PC 联动

- 短信验证码校验成功后，CRM 将小程序微信登录身份绑定到匹配手机号的客户主档。SA 使用员工身份访问授权范围内的客户。
- 活动回执更新 CRM 邀请记录。SA 可扫码核销，也可在活动当天为已确认的客户代客签到。SA 在客户档案创建的本店预约与会员自助预约共用时段和余量，会员可在「预约」页查看。SA 的内部备注不会展示给会员。到店预约、改期、取消会写入同一客户档案的互动时间线，供 SA 和 PC 查阅。
- 会员码由 CRM 签发，有效期 60 秒。SA 在「我的客户 → 扫会员码」可打开授权范围内的客户档案。
- 礼遇列表显示 PC 礼遇目录中符合会员等级且有余量的项目。可否实际领取由门店确认。
- 上线新版联动需要发布更新后的 CRM 后端、PC 前端和 SA 前端，并上传小程序体验版。

## 连接 CRM 后端

- 部署相邻 `tasaki-crm` 仓库的 Django 后端并运行数据库迁移。参见该仓库 README 的「会员小程序接口」。
- 在微信公众平台填写用户隐私保护指引，并在 CRM 发布正式隐私协议。
- 小程序使用 `POST /api/customer/auth/wechat/` 换取会话，再通过 `GET /api/customer/me/` 读取会员档案。入会通过 `POST /api/customer/phone/code/` 获取验证码，再向 `POST /api/customer/join/` 提交手机号、验证码和隐私协议版本。新档案的姓名和生日通过 `PATCH /api/customer/profile/` 保存。
- 注册验证码由 CRM 校验。小程序根据接口结果显示状态和错误提示。短信适配约定见 CRM 后端 README。
- 在 `miniprogram/lib/config.js` 填写 HTTPS API 源地址，包含协议和域名。请求会使用 `/api/customer/` 路径。AppSecret 通过后端的环境变量配置。
- 注册时填写姓名和生日。手机号核验后，CRM 会绑定已有客户档案，或在配置了默认门店时新建档案。新号若返回待确认，可在 CRM 完成建档配置后点「继续注册」。
- 预约页的「门店服务」通过 `GET /api/customer/services/` 查询。作品页按 `work_id` 关联该接口的服务记录，最近保养读取 `GET /api/customer/works/` 的 `last_service`。
- 活动开始前可以回执，携伴一并占用活动席位。确认出席的受邀人可在活动当天出示 60 秒动态码。门店扫码客户端接入后，调用 CRM 签到核销接口。
- 线上的作品档案来自客户购买记录，预约仅显示 CRM 已开放的门店时段。顾问名片读取 CRM 分配的顾问与配置的企业微信二维码。没有对应数据时会显示空状态。

通知设置保存客户偏好。实际发送微信订阅消息需要配置对应模板和平台授权。礼遇展示来自 CRM 目录，个人权益发放与核销需由门店确认。
