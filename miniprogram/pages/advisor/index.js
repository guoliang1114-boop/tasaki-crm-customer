const { getAdvisor, getAdvisorWecom } = require('../../lib/concierge');
const { getMember } = require('../../lib/membership');
const { localData } = require('../../lib/transport');

Page({
  data: { loading: true, error: '', unbound: false, advisor: null },

  onLoad() {
    return this.load();
  },

  onShow() {
    if (this.data.unbound || !this.data.advisor) return this.load();
  },

  async load() {
    if (this.fetching) return;
    this.fetching = true;
    this.setData({ loading: true, error: '', unbound: false });
    try {
      const advisor = await getAdvisor();
      const bookingEnabled = advisor || localData ? true : (await getMember()).features?.booking !== false;
      this.setData({ advisor, bookingEnabled });
      if (advisor && !localData) {
        await this.loadContactQr();
      }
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

  async loadContactQr() {
    if (this.data.contactLoading || !this.data.advisor) return;
    this.setData({ contactLoading: true, contactError: '' });
    try {
      const contact = await getAdvisorWecom();
      if (this.data.advisor) this.setData({ advisor: { ...this.data.advisor, ...contact } });
    } catch (error) {
      this.setData({ contactError: error.message || '暂时无法读取顾问二维码。' });
    } finally {
      this.setData({ contactLoading: false });
    }
  },

  callStore() {
    const phone = this.data.advisor?.phone;
    if (phone) wx.makePhoneCall({ phoneNumber: phone });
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
