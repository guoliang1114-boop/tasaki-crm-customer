const { getPrivacyPolicy, isBound, joinRecognized, signInWithWechat } = require('../../lib/membership');
const { openWechatPrivacyContract } = require('../../lib/wechat-consent');
const { dirty, leave, back, formNavigation } = require('../../lib/form-navigation');
Page({
  ...formNavigation,
  data: { register: false, loading: true, error: '', busy: false, agreed: false, policy: null, sheet: '' },
  onLoad(query = {}) {
    this.next = query.next;
    this.nextToken = query.token || '';
    this.nextScene = query.scene || '';
    this.nextPass = query.pass || '';
    this.setData({ register: query.mode === 'join', privacyOnly: query.privacy === '1' });
    return this.loadPolicy();
  },
  async loadPolicy() {
    this.setData({ loading: true, error: '', agreed: false });
    try {
      this.setData({ policy: await getPrivacyPolicy() });
    } catch (error) {
      this.setData({ policy: null, error: error.message || '暂时无法读取隐私政策。' });
    } finally {
      this.setData({ loading: false });
    }
  },
  load() {
    return this.loadPolicy();
  },
  showPolicy() {
    this.setData({ sheet: 'policy' });
  },
  showTerms() {
    this.setData({ sheet: 'terms' });
  },
  closeSheet() {
    this.setData({ sheet: '' });
  },
  async reviewUpdatedPolicy() {
    this.setData({ agreed: false });
    try {
      this.setData({ policy: await getPrivacyPolicy(), sheet: 'policy', error: '隐私政策已更新，请重新阅读并确认。' });
    } catch (error) {
      this.setData({ error: error.message, policy: null });
    }
  },
  async openWechatPolicy() {
    try {
      await openWechatPrivacyContract();
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },
  signIn() {
    return this.signInWithIdentity(false);
  },
  retryPending() {
    return this.signInWithIdentity(true);
  },
  async signInWithIdentity(skipAgreement) {
    if (this.data.busy) return;
    if (!skipAgreement && !this.data.agreed) return this.setData({ error: '请阅读并同意协议' });
    this.setData({ busy: true, error: '' });
    try {
      const member = await signInWithWechat();
      if (isBound(member)) return this.finish();
      if (member.status === 'pending') return this.pendingAccount();
      if (member.recognized) {
        const bound = await joinRecognized(this.data.policy.version);
        if (isBound(bound)) return this.finish();
        if (bound.status === 'pending') return this.pendingAccount();
      }
      this.register();
    } catch (error) {
      if (error.code === 'privacy_version_changed') return this.reviewUpdatedPolicy();
      if (error.code === 'consumer_not_recognized') return this.register();
      this.setData({ error: error.message || '微信登录失败，请重新登录' });
    } finally {
      this.setData({ busy: false });
    }
  },
  register() {
    this.setData({ register: true, pending: false, error: '' });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  welcome() {
    if (this.data.privacyOnly) return back();
    leave(this, () => {
      this.setData({ register: false, pending: false, error: '' });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    });
  },
  changeAgreement() {
    if (this.data.busy) return;
    this.markDirty();
    this.setData({ agreed: !this.data.agreed, error: '' });
  },
  markDirty() {
    dirty(this);
  },
  lock({ detail }) {
    this.setData({ busy: detail.locked });
  },
  pendingAccount() {
    dirty(this, false);
    this.setData({ pending: true, busy: false, register: true, error: '' });
  },
  completeJoin() {
    dirty(this, false);
    this.setData({ sheet: 'success' });
  },
  finish() {
    if (this.next === 'appointments') wx.switchTab({ url: '/pages/appointments/index' });
    else if (this.next === 'invite' && getCurrentPages().length === 1) wx.redirectTo({ url: '/pages/invite/index' });
    else if (this.next === 'friend-invite') {
      const params = [];
      if (this.nextToken) params.push('token=' + encodeURIComponent(this.nextToken));
      if (this.nextScene) params.push('scene=' + encodeURIComponent(this.nextScene));
      if (this.nextPass) params.push('pass=' + encodeURIComponent(this.nextPass));
      wx.redirectTo({ url: '/pages/friend-invite/index' + (params.length ? '?' + params.join('&') : '') });
    }
    else back('home');
    wx.showToast({ title: this.data.register ? '注册成功' : '登录成功', icon: 'none' });
  },
});
