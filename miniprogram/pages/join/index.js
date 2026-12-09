const { configured, request } = require('../../lib/transport');
const { demoPolicy, enrollDemo, isBound } = require('../../lib/membership');

const completionRoutes = new Map([
  ['invite', '/pages/invite/index'],
  ['appointments', '/pages/appointments/index'],
]);

Page({
  data: { demo: !configured, agreed: false, policy: null, policyOpen: false, loading: true, busy: false, error: '' },

  onLoad(query = {}) {
    this.completionRoute = completionRoutes.get(query.next);
    return this.loadPolicy();
  },

  async loadPolicy() {
    this.setData({ loading: true, agreed: false, error: '' });
    try {
      const policy = configured ? await request('/api/customer/privacy/current/', { anonymous: true }) : demoPolicy;
      if (!policy || !policy.version) throw new Error('会员协议正在准备中。');
      this.setData({ policy });
    } catch (error) {
      this.setData({ policy: null, error: error.message || '暂时无法读取隐私政策。' });
    } finally {
      this.setData({ loading: false });
    }
  },

  onAgreementChange(event) {
    this.setData({ agreed: event.detail.value.includes('accept'), error: '' });
  },

  showPolicy() {
    this.setData({ policyOpen: !this.data.policyOpen });
  },

  backToMember() {
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.reLaunch({ url: '/pages/member/index' });
  },

  completeJoin(member) {
    if (this.completionRoute && member && isBound(member)) {
      wx.redirectTo({ url: this.completionRoute, fail: () => this.backToMember() });
    } else {
      this.backToMember();
    }
  },

  tryDemo() {
    if (configured || this.data.busy || !this.data.agreed || !this.data.policy) return;
    try {
      const member = enrollDemo(true);
      wx.showToast({ title: '已完成体验入会', icon: 'success' });
      this.completeJoin(member);
    } catch (error) {
      this.setData({ error: error.message || '暂时无法保存体验结果。' });
    }
  },

  async authorizePhone(event) {
    if (!configured || this.data.busy || !this.data.agreed || !this.data.policy) return;
    const { code } = event.detail || {};
    if (!code) {
      this.setData({ error: '手机号授权尚未完成，请再次点击授权。' });
      return;
    }
    this.setData({ busy: true, error: '' });
    try {
      const member = await request('/api/customer/join/', {
        method: 'POST',
        data: { code, policy_version: this.data.policy.version },
      });
      this.completeJoin(member);
    } catch (error) {
      if (['policy_changed', 'privacy_version_changed'].includes(error.code)) {
        await this.loadPolicy();
        if (this.data.policy) this.setData({ policyOpen: true, error: '隐私政策已更新，请重新阅读并确认。' });
      } else {
        this.setData({ error: error.message || '手机号授权未完成，请重试。' });
      }
    } finally {
      this.setData({ busy: false });
    }
  },
});
