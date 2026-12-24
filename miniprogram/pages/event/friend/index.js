const { request } = require('../../../lib/transport');
const { defaultEventCover, formatStart, invitationView, loadGuestPasses } = require('../../../lib/events');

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
    this.token = query.token || '';
    this.scene = query.scene || '';
    this.passId = query.pass;
    wx.hideShareMenu?.();
  },
  onShow() { this.load(); },
  onUnload() { this.closed = true; },
  load() { return this.reply(this.passId ? 'pass' : 'preview'); },
  accept() {
    if (!this.data.item.member) return wx.navigateTo({ url: this.joinUrl() });
    return this.reply('register');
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
  async reply(action) {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '', needsJoin: false });
    try {
      const cancelled = action === 'cancel'
        ? await request('/api/customer/event-passes/' + this.passId + '/cancel/', { method: 'POST' }) : null;
      const entry = this.passId ? null : await request('/api/customer/event-entry/', { method: 'POST',
        data: { action, ...(this.scene ? { scene: this.scene } : { token: this.token }) } });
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
      this.setData({ item, message: messages[data.state] || messages.expired });
    } catch (err) {
      if (this.closed) return;
      if (err.code === 'registration_closed' && action !== 'preview' && action !== 'pass') {
        this.setData({ busy: false });
        return await this.load();
      }
      this.setData({ error: err.message, needsJoin: err.code === 'consumer_membership_required',
        duplicate: err.code === 'already_registered' });
    } finally {
      if (!this.closed) this.setData({ loading: false, busy: false });
    }
  },
});
