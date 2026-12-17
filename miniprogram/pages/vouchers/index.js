const { request } = require('../../lib/transport');
const { path, displayDate } = require('../../lib/member-wallet');

Page({
  data: { loading: true, rows: [], error: '' },
  onShow() { return this.load(); },
  onUnload() { this.closed = true; },
  async onPullDownRefresh() {
    try { await this.load(); } finally { wx.stopPullDownRefresh(); }
  },
  async load(action) {
    if (this.pending || this.closed) return;
    this.pending = true;
    this.setData({ loading: true, error: '' });
    try {
      const wallet = await request(path + '?benefits=1', action ?
        { method: 'POST', data: { ...action, revision: this.revision } } : {});
      if (this.closed) return;
      if (wallet.points_enabled) return wx.switchTab({ url: '/pages/benefits/index' });
      this.revision = wallet.revision;
      const rows = wallet.tickets
        .filter(t => t.kind !== '礼遇' && ['待使用', '待确认', '待收款'].includes(t.state))
        .map(t => ({ ...t, expiry: displayDate(t.expires), booked: displayDate(t.booking, false) }));
      this.setData({ rows, bookingEnabled: wallet.features?.booking !== false });
      if (action) wx.showToast({ title: '已取消', icon: 'success' });
    } catch (err) {
      if (!this.closed) this.setData({ error: err.status === 409 ? '凭证状态已变化，请重新加载。' : err.message });
    } finally {
      this.pending = false;
      if (!this.closed) this.setData({ loading: false });
    }
  },
  retry() { return this.load(); },
  cancel(event) {
    const id = Number(event.currentTarget.dataset.id);
    const item = this.data.rows.find(row => row.id === id);
    if (!item || this.pending || item.state === '待收款') return;
    const order = item.kind === '门店结算';
    wx.showModal({
      title: order ? '取消结算' : '取消凭证',
      content: item.name + (order ? '，确认取消本次结算？' : '，取消后将释放本次名额。'),
      confirmText: '确认取消', cancelText: '返回',
      success: res => { if (res.confirm && this.data.rows.includes(item)) this.load({ op: 'cancel', id }); },
    });
  },
});
