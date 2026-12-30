const { request, configured } = require('../../lib/transport');
const { dateToday, acceptRegistration } = require('../../lib/membership');
const { openWechatPrivacyContract } = require('../../lib/wechat-consent');
const cleared = { name: '', birthday: '', code: '', confirmed: false, agreed: false, sheet: '' };
const terminal = {
  invite_invalid: '邀请已过期、撤销或失效，请联系顾问重新发起。',
  already_registered: '您已注册，请直接登录。',
  identity_review: '资料需要门店核实，请联系顾问。',
  consumer_identity_conflict: '微信身份需要门店核实，请联系顾问。',
  consumer_phone_conflict: '手机资料需要门店核实，请联系顾问。',
};
function post(action, data) {
  return request('/api/customer/assisted-registration/' + action + '/', { method: 'POST', data });
}
Page({
  data: { ...cleared, stage: 'loading', busy: false, error: '', remaining: 0 },
  onLoad(query = {}) {
    this.token = query.scene;
    if (!configured || !/^[\w-]{32}$/.test(this.token || '')) {
      return this.stop(configured ? terminal.invite_invalid : '请使用正式连接会员服务的小程序。');
    }
    return this.resolve();
  },
  onUnload() {
    this.closed = true;
    this.session = this.token = '';
    clearInterval(this.timer);
    clearTimeout(this.expiry);
  },
  stop(error) {
    this.session = this.token = '';
    clearInterval(this.timer);
    clearTimeout(this.expiry);
    this.setData({ ...cleared, policy: null, stage: 'ended', error });
  },
  async run(fn) {
    if (this.data.busy || this.closed) return;
    this.setData({ busy: true, error: '' });
    try { await fn(); }
    catch (err) {
      if (this.closed) return;
      if (terminal[err.code]) this.stop(terminal[err.code]);
      else if (['verification_required', 'privacy_version_changed', 'notice_required'].includes(err.code)) {
        this.session = '';
        this.setData({ ...cleared, stage: 'loading', error: '验证已失效或告知已更新，请重新验证。' });
      } else this.setData({ error: err.message || '操作未完成，请重试。' });
    } finally { if (!this.closed) this.setData({ busy: false }); }
  },
  resolve() {
    return this.run(async () => {
      const policy = await post('resolve', { token: this.token });
      if (this.closed) return;
      const noticeLead = (policy.notice || '').replace(/下方隐私政策。$/, '');
      this.setData({ policy, noticeLead, stage: 'verify', today: dateToday() });
    });
  },
  send() {
    if (this.data.remaining || this.data.stage !== 'verify') return;
    return this.run(async () => {
      const r = await post('sms/send', { token: this.token, notice_version: this.data.policy.notice_version });
      if (this.closed) return;
      clearInterval(this.timer);
      this.setData({ remaining: r.resend_in, code: '' });
      this.timer = setInterval(() => {
        this.setData({ remaining: this.data.remaining - 1 });
        if (!this.data.remaining) clearInterval(this.timer);
      }, 1000);
    });
  },
  verify() {
    if (!/^\d{6}$/.test(this.data.code)) return this.setData({ error: '请输入六位短信验证码。' });
    return this.run(async () => {
      const proof = await post('sms/verify', { token: this.token, sms_code: this.data.code });
      if (this.closed) return;
      this.session = proof.session;
      this.verifiedUntil = Date.now() + 900000;
      this.setData({ code: '', stage: 'verified' });
      await this.loadProfile();
    });
  },
  retryProfile() { return this.run(() => this.loadProfile()); },
  async loadProfile() {
    const profile = await post('profile', { session: this.session });
    if (this.closed) return;
    this.setData({ ...cleared, name: profile.name, birthday: profile.birthday, stage: 'form' });
    clearTimeout(this.expiry);
    const timeout = Math.min(this.verifiedUntil, Date.parse(this.data.policy.expires_at)) - Date.now();
    this.expiry = setTimeout(() => {
      if (this.data.stage === 'form' && !this.data.busy) {
        this.session = '';
        this.setData({ ...cleared, stage: 'loading', error: '请重新验证手机号。' });
      }
    }, Math.max(0, timeout));
  },
  edit(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value, confirmed: false }); },
  check(e) { this.setData({ [e.currentTarget.dataset.field]: !!e.detail.value.length }); },
  submit() {
    const { name, birthday, agreed, confirmed, policy } = this.data;
    if (!name.trim() || !birthday || !confirmed || !agreed) return this.setData({ error: '请补齐资料、确认信息并阅读同意协议。' });
    return this.run(async () => {
      const data = { session: this.session, name: name.trim(), birthday, confirmed, agreed, policy_version: policy.version };
      try { this.success(await post('complete', data)); }
      catch (err) {
        if (!this.closed && (!err.status || err.status >= 500)) this.setData({ stage: 'unknown' });
        throw err;
      }
    });
  },
  result() {
    return this.run(async () => {
      const member = await post('result', { session: this.session });
      if (this.closed) return;
      if (member.status === 'pending') return this.loadProfile();
      this.success(member);
    });
  },
  success(member) {
    if (this.closed) return;
    acceptRegistration(member);
    this.stop('');
    this.setData({ stage: 'success' });
  },
  showPolicy() { this.setData({ sheet: 'policy' }); },
  closeSheet() { this.setData({ sheet: '' }); },
  openWechatPolicy() {
    return openWechatPrivacyContract().catch(e => wx.showToast({ title: e.message, icon: 'none' }));
  },
  member() { wx.switchTab({ url: '/pages/member/index' }); },
  login() { wx.redirectTo({ url: '/pages/join/index' }); },
});
