const { loadDeactivationSummary, submitClosureRequest, withdrawClosureRequest } = require('../../lib/deactivation');

const consequences = [
  '姓名、手机号、生日、笔记与标签等个人资料',
  '我的作品档案与门店服务记录',
  '会员身份、专属礼遇、活动邀请与会员码',
  '活动回执与签到记录',
];

Page({
  openAdvisor() {
    wx.navigateTo({ url: '/pages/advisor/index', fail: () => wx.showToast({ title: '暂时无法打开顾问名片', icon: 'none' }) });
  },
  data: {
    loading: true,
    error: '',
    needsJoin: false,
    submitted: false,
    status: 'none',
    requestedLabel: '',
    dueLabel: '',
    openServices: 0,
    upcomingBookings: 0,
    gifts: [],
    appointments: [],
    hasAssets: false,
    consequences,
    agreed: false,
    errorText: '',
    sheet: '',
    sheetError: '',
    busy: false,
  },

  onLoad() {
    return this.load();
  },

  onUnload() {
    this.closed = true;
  },

  async load() {
    this.setData({ loading: true, error: '', needsJoin: false });
    try {
      const summary = await loadDeactivationSummary();
      if (!this.closed) this.setData(summary);
    } catch (error) {
      if (!this.closed) {
        this.setData({
          error: error.message || '暂时无法读取账号信息。',
          needsJoin: error.code === 'consumer_membership_required',
        });
      }
    } finally {
      if (!this.closed) this.setData({ loading: false });
    }
  },

  goBack() {
    if (this.data.submitted) return this.finish();
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.switchTab({ url: '/pages/member/index' });
  },

  toggleAgreement() {
    if (this.data.busy) return;
    this.setData({ agreed: !this.data.agreed, errorText: '' });
  },

  apply() {
    if (this.data.busy) return;
    if (!this.data.agreed) return this.setData({ errorText: '请先阅读并勾选知悉注销后果。' });
    this.setData({ sheet: 'confirm', sheetError: '', errorText: '' });
  },

  askWithdraw() {
    if (this.data.busy) return;
    this.setData({ sheet: 'withdraw', sheetError: '', errorText: '' });
  },

  closeSheet() {
    if (!this.data.busy) this.setData({ sheet: '', sheetError: '' });
  },

  async confirm() {
    if (this.data.busy) return;
    this.setData({ busy: true, sheetError: '' });
    try {
      await submitClosureRequest();
      if (this.closed) return;
      this.setData({ busy: false, sheet: '', submitted: true });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this.closed) return;
      this.setData({ busy: false, sheetError: error.message || '暂时无法提交注销申请，请重试。' });
    }
  },

  async confirmWithdraw() {
    if (this.data.busy) return;
    this.setData({ busy: true, sheetError: '' });
    try {
      await withdrawClosureRequest();
      if (this.closed) return;
      this.setData({ busy: false, sheet: '', status: 'none', agreed: false, errorText: '' });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this.closed) return;
      this.setData({ busy: false, sheetError: error.message || '暂时无法撤回申请，请重试。' });
    }
  },

  finish() {
    wx.switchTab({ url: '/pages/member/index' });
  },
});
