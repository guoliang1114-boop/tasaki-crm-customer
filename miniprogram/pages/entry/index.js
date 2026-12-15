const { request } = require('../../lib/transport');
const { invitationView } = require('../../lib/events');

Page({
  data: { busy: false, passes: [], phone: '', name: '', sms_code: '', consent: false },
  onLoad({ token }) { this.token = token && decodeURIComponent(token); },
  onShow() { this.load(); },
  field(e) { this.setData({ [e.target.dataset.key]: e.detail.value }); },
  consent(e) { this.setData({ consent: e.detail.value.length > 0 }); },
  async send() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      await request('/api/customer/phone/code/', { method: 'POST', data: { phone: this.data.phone } });
      wx.showToast({ title: '验证码已发送', icon: 'none' });
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ busy: false }); }
  },
  register() { this.load(true); },
  async load(register = false) {
    const { busy, phone, name, sms_code, consent, info } = this.data;
    if (busy) return;
    if (register && !info.member && !(phone && name.trim() && sms_code && consent)) {
      return this.setData({ error: '请填写称呼、手机号和验证码，并确认活动登记授权。' });
    }
    this.setData({ busy: true, error: '' });
    try {
      if (this.token) {
        const result = await request('/api/customer/event-entry/', { method: 'POST',
          data: { token: this.token, ...(register ? { action: 'register', name, phone, sms_code, consent } : {}) } });
        this.setData(result.pass_id ? { passes: [invitationView(result)], info: null, sms_code: '', phone: '' }
          : { info: invitationView(result) });
      } else {
        const passes = await request('/api/customer/event-passes/');
        this.setData({ passes: passes.map(invitationView) });
      }
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ busy: false }); }
  },
});
