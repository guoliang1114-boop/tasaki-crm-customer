const { getSubscriptionTemplates, requestSubscriptionAuth } = require('../../../lib/membership');
const { request } = require('../../../lib/transport');
const { defaultEventCover, formatStart, invitationView, loadGuestPasses, previewSelfCheckIn, confirmSelfCheckIn } = require('../../../lib/events');

const messages = {
  confirmed: ['已确认出席', '活动当天可在「活动」中出示您的签到码。'],
  attended: ['您已完成签到', ''],
  withdrawn: ['您已取消参加', '其他人的报名不受影响。'],
  declined: ['已婉拒邀请', '您的回复已告知邀请人。'],
  expired: ['回复已截止', '本次邀请已停止接受回执。'],
  unavailable: ['暂时无法接受邀请', '如需参加，请与邀请人联系。'],
  full: ['携伴名额已满', '如需参加，请与邀请人联系。'],
  waitlist: ['已登记候补', '请等待确认。'],
};

Page({
  data: { loading: true, busy: false, error: '', item: null },
  onLoad(query) {
    getSubscriptionTemplates().then(templates => { this.templates = templates; }).catch(() => {});
    this.token = query.token || '';
    this.scene = query.scene || '';
    this.passId = query.pass;
    wx.hideShareMenu?.();
  },
  onShow() { this.load(); },
  onUnload() { this.closed = true; },
  load() { return this.reply(this.passId ? 'pass' : 'preview'); },
  accept() {
    if (!this.data.item.member && this.data.item.allow_visitors && this.data.item.companion_mode === 'self_signup') {
      return this.setData({ visitor: true, visitorError: '' });
    }
    if (!this.data.item.member) return wx.navigateTo({ url: this.joinUrl() });
    requestSubscriptionAuth(['activity'], this.templates);
    return this.reply('register');
  },
  async scanVenue() {
    const { item, busy, scanning } = this.data;
    if (!item?.can_check_in || item.self_check_in_enabled !== true || busy || scanning) return;
    this.setData({ scanning: true, scanError: '' });
    try {
      const code = await new Promise((resolve, reject) => wx.scanCode({
        onlyFromCamera: true, scanType: ['qrCode'], success: resolve, fail: reject,
      }));
      const preview = await previewSelfCheckIn(code.result);
      if (preview.event !== item.event) throw new Error('此签到码不属于当前活动。');
      const confirm = await new Promise(resolve => wx.showModal({ title: '确认签到',
        content: preview.title, success: result => resolve(result.confirm), fail: () => resolve(false) }));
      if (!confirm) return;
      const result = await confirmSelfCheckIn(code.result, item.event);
      if (result.status !== 'attended') throw new Error('尚未完成签到，请重试。');
      await this.load();
      wx.showToast({ title: '签到成功', icon: 'success' });
    } catch (error) {
      if (!/cancel/i.test(error.errMsg || '')) this.setData({ scanError: error.message || '签到失败，请重试。' });
    } finally {
      this.setData({ scanning: false });
    }
  },
  editVisitor(event) {
    this.setData({ [event.currentTarget.dataset.field]: event.detail.value, visitorError: '' });
  },
  confirmVisitorConsent(event) {
    this.setData({ visitorConsent: event.detail.value.length > 0 });
  },
  async sendVisitorCode() {
    if (this.data.sendingCode || this.data.busy) return;
    const phone = (this.data.visitorPhone || '').trim();
    if (!phone) return this.setData({ visitorError: '请输入手机号。' });
    this.setData({ sendingCode: true, visitorError: '' });
    try {
      await request('/api/customer/phone/code/', { method: 'POST', data: { phone } });
      wx.showToast({ title: '验证码已发送', icon: 'none' });
    } catch (error) { this.setData({ visitorError: error.message }); }
    finally { this.setData({ sendingCode: false }); }
  },
  acceptVisitor() {
    const { visitorName, visitorPhone, visitorCode, visitorConsent } = this.data;
    if (!visitorName?.trim() || !visitorPhone?.trim() || !visitorCode?.trim() || !visitorConsent) {
      return this.setData({ visitorError: '请填写姓名、手机号和验证码，并确认同意。' });
    }
    return this.reply('register', { name: visitorName.trim(), phone: visitorPhone.trim(),
      sms_code: visitorCode.trim(), consent: true });
  },
  decline() { this.setData({ confirmation: 'decline' }); },
  withdraw() { this.setData({ confirmation: 'cancel' }); },
  closeSheet() { this.setData({ confirmation: '' }); },
  confirmAction() {
    const action = this.data.confirmation;
    this.closeSheet();
    if (action) return this.reply(action);
  },
  later() {
    if (!this.data.item.member) return wx.navigateTo({ url: this.joinUrl() });
    wx.switchTab({ url: '/pages/events/index' });
  },
  joinUrl() {
    const params = ['next=friend-invite'];
    if (this.token) params.push('token=' + encodeURIComponent(this.token));
    if (this.scene) params.push('scene=' + encodeURIComponent(this.scene));
    if (this.passId) params.push('pass=' + encodeURIComponent(this.passId));
    return '/pages/join/index?' + params.join('&');
  },
  useDefaultCover() {
    if (this.data.item?.cover !== defaultEventCover) this.setData({ 'item.cover': defaultEventCover });
  },
  async reply(action, visitorFields = {}) {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '', needsJoin: false });
    try {
      const cancelled = action === 'cancel'
        ? await request('/api/customer/event-passes/' + this.passId + '/cancel/', { method: 'POST' }) : null;
      const entry = this.passId ? null : await request('/api/customer/event-entry/', { method: 'POST',
        data: { action, ...visitorFields, ...(this.scene ? { scene: this.scene } : { token: this.token }) } });
      if (entry?.pass_id) this.passId = entry.pass_id;
      const pass = this.passId && !cancelled
        ? (await loadGuestPasses().catch(error => {
          if (!entry) throw error;
          return [];
        })).find(row => String(row.pass_id) === String(this.passId)) : null;
      if (this.passId && !pass && !entry && !cancelled) throw new Error('暂时无法查看这条报名记录。');
      const data = { ...(cancelled ? this.data.item : null), ...entry, ...pass, ...cancelled };
      if (cancelled) Object.assign(data, { state: 'withdrawn', can_cancel: false, can_check_in: false });
      if (!data.state) {
        data.state = data.status === 'declined' ? 'withdrawn' : data.status ||
          (data.available ? 'pending' : Date.parse(data.starts_at) <= Date.now() ? 'expired' : 'unavailable');
      }
      if (pass && data.can_cancel === undefined) {
        data.can_cancel = ['confirmed', 'waitlist'].includes(pass.status) && Date.parse(pass.starts_at) > Date.now();
      }
      if (this.closed) return;
      if (this.data.item?.state === 'pending' && ['confirmed', 'declined'].includes(data.state)) {
        const app = getApp().globalData;
        app.pendingInvites = Math.max(0, (app.pendingInvites || 0) - 1);
      }
      const item = invitationView(data);
      const replyDeadline = data.reply_by || data.reply_deadline;
      item.replyPrompt = Number.isFinite(Date.parse(replyDeadline))
        ? '敬请于 ' + formatStart(replyDeadline).replace(/（周.）/, ' ') + ' 前回复'
        : '';
      const schedule = /^(.*)（(周.)）(\d{2}:\d{2})$/.exec(item.fullTime);
      item.eventDate = schedule ? schedule[1] : item.fullTime;
      item.eventTime = schedule ? schedule[2] + ' · ' + schedule[3] : '';
      item.host = item.inviter?.name?.trim() || item.host || '';
      item.invitationText = (item.host || '诚') + (/[A-Za-z0-9]$/.test(item.host) ? ' ' : '') + '邀您一同赴约';
      this.setData({ item, ...(data.pass_id && { visitor: false }), message: messages[data.state] || messages.expired });
    } catch (err) {
      if (this.closed) return;
      if (err.code === 'registration_closed' && action !== 'preview' && action !== 'pass') {
        this.setData({ busy: false });
        return await this.load();
      }
      if (this.data.visitor) return this.setData({ visitorError: err.message });
      this.setData({ error: err.message, needsJoin: err.code === 'consumer_membership_required',
        duplicate: err.code === 'already_registered' });
    } finally {
      if (!this.closed) this.setData({ loading: false, busy: false });
    }
  },
});
