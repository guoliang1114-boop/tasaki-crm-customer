const { drawQrCode } = require('../../lib/qr-canvas');
const { request } = require('../../lib/transport');
const { cancelAppointment } = require('../../lib/booking');
const { path, displayDate, displayCode, benefitRows, confirmClaim } = require('../../lib/member-wallet');

Page({
  data: { loading: true, error: '', ticket: null },
  onLoad(query) {
    this.id = Number(query.id);
    this.benefitId = Number(query.benefit);
  },
  onShow() { return this.load(); },
  onUnload() { this.closed = true; },
  async onPullDownRefresh() {
    try { await this.load(); } finally { wx.stopPullDownRefresh(); }
  },
  async load(action) {
    if (this.closed || this.pending) return;
    this.pending = true;
    this.setData({ loading: true, error: '', ticket: null, code: '', hasQr: false, qrError: '' });
    try {
      if (action === 'cancelBooking') await cancelAppointment(this.bookingId);
      const options = action === 'cancel' || action === 'claim' ? {
        method: 'POST', data: { op: action, id: action === 'claim' ? this.benefitId : this.id, revision: this.revision },
      } : {};
      const query = this.id ? '?ticket=' + this.id : '?benefit=' + this.benefitId;
      const wallet = await request(path + query, options);
      if (this.closed) return;
      this.revision = wallet.revision;
      this.pointsEnabled = wallet.points_enabled === true;
      this.setData({ bookingEnabled: wallet.features?.booking !== false });
      const member = [wallet.name, wallet.growth.level].filter(Boolean).join(' · ');
      if (!this.id && this.benefitId) {
        const item = benefitRows(wallet).find(b => !b.issuedOnly && b.id === this.benefitId);
        const issued = wallet.tickets.find(t => t.benefit_id === this.benefitId && t.state === '待使用');
        if (!issued && item && action !== 'claim') {
          this.setData({
            ticket: { name: item.name, state: '待领取', service: item.service }, status: '待领取',
            item, member, expiry: item.expiry, limit: item.yearly_limit, used: '',
          });
          return;
        }
        this.id = issued?.id;
      }
      const ticket = wallet.tickets.find(t => t.id === this.id && t.kind === '礼遇');
      if (!ticket) throw Error('未找到该礼遇凭证。');
      const benefit = wallet.benefits.find(b => b.id === ticket.benefit_id);
      const qr = wallet.benefit_qr;
      this.matrix = qr?.id === ticket.id && ticket.state === '待使用' && !ticket.inactive && ticket.code ? qr.matrix : null;
      this.setData({
        hasQr: !!this.matrix, ticket, member, item: null, booking: displayDate(ticket.booking, false),
        status: { 待使用: '待核销', 已使用: '已核销' }[ticket.state] || ticket.state,
        code: displayCode(ticket.code, ticket.kind), expiry: displayDate(ticket.expires),
        used: [displayDate(ticket.verified_at), ticket.verified_store].filter(Boolean).join(' · '),
        limit: benefit?.yearly_limit || 0,
      });
    } catch (error) {
      if (!this.closed) this.setData({ error: action !== 'cancelBooking' && error.status === 409 ? '账户状态有变化，请刷新核对。' : error.message });
    } finally {
      this.pending = false;
      if (!this.closed) this.setData({ loading: false }, () => {
        if (this.data.hasQr) this.renderQr(this.matrix);
      });
    }
  },
  renderQr(matrix) {
    this.createSelectorQuery().select('#benefit-code').fields({ node: true, size: true }).exec(results => {
      if (this.closed || this.matrix !== matrix || !this.data.hasQr) return;
      try {
        drawQrCode(results?.[0], matrix);
      } catch {
        this.setData({ hasQr: false, qrError: '二维码暂时无法显示，请向顾问出示下方核销码。' });
      }
    });
  },
  claim() {
    const { item, ticket } = this.data;
    if (!item || !ticket || item.remaining === 0 || this.pending) return;
    confirmClaim(item, () => {
      if (this.data.ticket === ticket) this.load('claim');
    });
  },
  cancelBooking() {
    const { ticket, booking } = this.data;
    if (!ticket?.can_cancel_booking || !ticket.booking_id || this.pending) return;
    wx.showModal({
      title: '取消服务预约', content: ticket.name + ' · ' + booking + '。礼遇凭证仍然有效。',
      cancelText: '保留预约', confirmText: '取消预约',
      success: res => {
        if (!res.confirm || ticket !== this.data.ticket) return;
        this.bookingId = ticket.booking_id;
        this.load('cancelBooking');
      },
    });
  },
  cancel() {
    const ticket = this.data.ticket;
    if (!ticket || ticket.state !== '待使用' || this.pending) return;
    if (ticket.booking) {
      wx.showModal({
        title: '请先取消关联预约', content: ticket.name + ' · ' + ticket.booking + '。取消预约后仍需单独取消领取。',
        cancelText: '返回凭证', confirmText: '查看预约',
        success: res => { if (res.confirm) wx.switchTab({ url: '/pages/appointments/index' }); },
      });
      return;
    }
    wx.showModal({
      title: '取消领取', content: '确认取消领取' + ticket.name + '？将释放本次领取的名额' + (this.pointsEnabled ? '，不影响积分兑换凭证。' : '。'),
      cancelText: '保留礼遇', confirmText: '确认取消',
      success: res => { if (res.confirm && ticket === this.data.ticket) this.load('cancel'); },
    });
  },
});
