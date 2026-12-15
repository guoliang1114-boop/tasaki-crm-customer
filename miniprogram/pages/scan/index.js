const { request } = require('../../lib/transport');
const { formatStart } = require('../../lib/events');

Page({
  data: { busy: false, result: null, error: '' },
  onLoad(options) { this.event = Number(options.event) || undefined; },
  onReady() { this.scan(); },
  scan() {
    if (this.data.busy) return;
    this.setData({ busy: true, result: null, error: '' });
    wx.scanCode({
      onlyFromCamera: true, scanType: ['qrCode'],
      success: ({ result }) => { this.token = result; this.submit(false); },
      fail: () => this.setData({ busy: false, error: '未识别现场码，请重试或向顾问出示个人签到码。' }),
    });
  },
  confirm() { if (!this.data.busy && this.token) this.submit(true); },
  async submit(confirm) {
    this.setData({ busy: true, error: '' });
    try {
      const result = await request('/api/customer/check-in/self/', {
        method: 'POST', data: { token: this.token, event: this.event, confirm },
      });
      this.setData({ result: { ...result, time: formatStart(result.starts_at) } });
    } catch (e) { this.setData({ error: e.message, result: null }); }
    finally { this.setData({ busy: false }); }
  },
  write() { wx.navigateTo({ url: '/pages/journal/index?topic=' + encodeURIComponent(this.data.result.title) }); },
});
