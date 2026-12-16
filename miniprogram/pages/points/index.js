const { request } = require('../../lib/transport');
const path = '/api/customer/points/';
const labels = { cancel: '取消并释放名额', confirm: '确认抵扣', exchange: '确认兑换', claim: '领取礼遇' };
Page({
  data: {
    tabs: ['积分明细', '礼遇与兑换', '我的凭证'],
    filters: ['全部', '收入', '支出', '到期'],
    tab: 0,
    filter: 0,
    wallet: null,
    error: '',
    busy: false,
  },
  onLoad(query) {
    this.setData({ tab: Number(query.tab) === 1 ? 1 : 0 });
  },
  onShow() {
    return this.load();
  },
  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  async load(data) {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const wallet = await request(path, data ? { method: 'POST', data } : {});
      const orders = wallet.tickets
        .filter((t) => t.state === '待确认')
        .map((t) => ({
          ...t,
          points: 0,
          net: t.amount,
          limit: Math.max(
            0,
            Math.min(
              Math.floor(wallet.balance / t.rate),
              Math.floor((Math.round(t.amount * 100) * t.cap) / 10000),
            ) * t.rate,
          ),
        }));
      const receipts = wallet.tickets.filter((t) => t.state !== '待确认');
      this.setData({ wallet, orders, receipts, tab: data && data.op !== 'cancel' ? 2 : this.data.tab });
    } catch (error) {
      this.setData({ wallet: null, error: error.status === 409 ? '账户状态有变化，请刷新核对。' : error.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  retry() {
    return this.load();
  },
  tab(e) {
    this.setData({ tab: Number(e.currentTarget.dataset.i) });
  },
  filter(e) {
    this.setData({ filter: Number(e.currentTarget.dataset.i) });
  },
  calculate(e) {
    const orders = this.data.orders.slice();
    const i = e.currentTarget.dataset.i;
    const t = orders[i];
    const points = Number(e.detail.value);
    orders[i] = {
      ...t,
      points,
      invalid: !Number.isInteger(points) || points < 0 || points > t.limit || points % t.rate !== 0,
      net: (t.amount - points / t.rate).toFixed(2),
    };
    this.setData({ orders });
  },
  submit(e) {
    if (this.data.busy) return;
    const { op, item } = e.currentTarget.dataset;
    const revision = this.data.wallet.revision;
    const content =
      op === 'confirm'
        ? item.name + ' · 使用 ' + item.points + ' 积分，实付 ¥' + item.net + '，待门店收款后入账。'
        : item.name + (op === 'exchange' ? ' · 扣除 ' + item.cost + ' 积分，凭证有效 ' + item.days + ' 天。' : '');
    wx.showModal({
      title: labels[op],
      content,
      success: (res) => {
        if (res.confirm)
          this.load({
            op,
            revision,
            id: item.id,
            points: item.points || 0,
            ...(op === 'exchange' ? { cost: item.cost } : {}),
          });
      },
    });
  },
});
