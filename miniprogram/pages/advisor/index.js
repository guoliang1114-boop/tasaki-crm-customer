const { configured } = require('../../lib/transport');
const { getAdvisor } = require('../../lib/concierge');

Page({
  data: { demo: !configured, loading: true, error: '', unbound: false, advisor: null },

  onLoad() {
    return this.load();
  },

  onShow() {
    if (this.data.unbound) return this.load();
  },

  async load() {
    if (this.fetching) return;
    this.fetching = true;
    this.setData({ loading: true, error: '', unbound: false });
    try {
      this.setData({ advisor: await getAdvisor() });
    } catch (error) {
      this.setData({
        advisor: null,
        error: error.message || '顾问名片暂时无法加载。',
        unbound: error.code === 'consumer_membership_required',
      });
    } finally {
      this.fetching = false;
      this.setData({ loading: false });
    }
  },

  hideBrokenAvatar(event) {
    const advisor = this.data.advisor;
    if (advisor && advisor.avatarUrl === event.currentTarget.dataset.url) {
      this.setData({ advisor: { ...advisor, avatarUrl: '' } });
    }
  },

  hideBrokenQr(event) {
    const advisor = this.data.advisor;
    if (advisor && advisor.qrUrl === event.currentTarget.dataset.url) {
      this.setData({ advisor: { ...advisor, qrUrl: '' } });
    }
  },

  contactAdvisor() {
    const advisor = this.data.advisor;
    if (!advisor) return;
    if (advisor.qrUrl) {
      wx.previewImage({
        current: advisor.qrUrl,
        urls: [advisor.qrUrl],
        showmenu: true,
        fail: () => wx.showToast({ title: '名片暂时无法打开', icon: 'none' }),
      });
    } else {
      this.copyContact();
    }
  },

  copyContact() {
    const advisor = this.data.advisor;
    if (!advisor || !advisor.contactUrl) return;
    wx.setClipboardData({
      data: advisor.contactUrl,
      fail: () => wx.showToast({ title: '暂时无法复制链接', icon: 'none' }),
    });
  },
});
