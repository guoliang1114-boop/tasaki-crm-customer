const { localData } = require('../../lib/transport');
const { getPrivacyPolicy, isBound } = require('../../lib/membership');
const { openWechatPrivacyContract } = require('../../lib/wechat-consent');

const completionRoutes = new Map([
  ['invite', '/pages/invite/index'],
  ['appointments', '/pages/appointments/index'],
]);

Page({
  data: { localData, agreed: false, policy: null, policyOpen: false, loading: true, error: '' },

  onLoad(query = {}) {
    this.completionRoute = completionRoutes.get(query.next);
    this.setData({ startOnRegistration: query.mode === 'join' });
    if (query.privacy === '1') {
      wx.setNavigationBarTitle({ title: '隐私协议' });
      this.setData({ privacyOnly: true, policyOpen: true });
    }
    return this.loadPolicy();
  },

  async loadPolicy() {
    this.setData({ loading: true, agreed: false, error: '' });
    try {
      const policy = await getPrivacyPolicy();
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

  async openWechatPolicy() {
    try {
      await openWechatPrivacyContract();
    } catch (error) {
      this.setData({ error: error.message });
    }
  },

  backToMember() {
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.switchTab({ url: '/pages/member/index' });
  },

  completeJoin({ detail: member }) {
    if (this.completionRoute && member && isBound(member)) {
      if (this.completionRoute === '/pages/appointments/index') {
        wx.switchTab({ url: this.completionRoute });
      } else {
        wx.redirectTo({ url: this.completionRoute, fail: () => this.backToMember() });
      }
    } else {
      this.backToMember();
    }
  },

  async reviewUpdatedPolicy() {
    await this.loadPolicy();
    if (this.data.policy) this.setData({ policyOpen: true, error: '隐私政策已更新，请重新阅读并确认。' });
  },
});
