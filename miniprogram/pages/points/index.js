const { request } = require('../../lib/transport');
const { path, displayNumber, displayDate, entryRow, receiptRow, ticketUrl, settlement, benefitRows, confirmClaim } = require('../../lib/member-wallet');
const categories = ['all', 'income', 'expense', 'expiry'];
const labels = { confirm: '确认抵扣', exchange: '确认兑换' };
function filtered(wallet, filter) {
  return ((wallet && wallet.entries) || []).filter(row =>
    !filter || (filter === 1 && row.delta > 0 && !row.held) ||
    (filter === 2 && row.delta < 0 && !row.held) || (filter === 3 && row.kind === '积分过期'));
}
function cancellation(item) {
  if (item.state === '待确认') return ['取消结算', '本次不会扣除积分。', '继续结算'];
  if (item.kind === '礼遇') return ['取消领取', '将释放本次领取的名额，不影响积分兑换凭证。', '保留礼遇'];
  return [item.service ? '取消服务兑换' : '取消礼品兑换',
    '凭证将失效，释放名额并退还 ' + displayNumber(item.points) + ' 积分。退回积分沿用原有效期，已过期的部分' +
      (item.return_grace ? '宽限 ' + item.return_grace + ' 天。' : '按兑换时的宽限规则处理。'), '保留兑换'];
}
Page({
  data: {
    tabs: ['积分明细', '礼遇与兑换', '我的凭证'],
    filters: ['全部', '收入', '支出', '到期'],
    tab: 0,
    filter: 0,
    wallet: null,
    error: '',
    busy: false, entries: [], more: false, paging: false, pageError: '',
  },
  onLoad(query = {}) {
    this.ticketId = Number(query.ticket);
    const orderId = Number(query.order) || 0;
    this.setData({ orderId, tab: [1, 2].includes(Number(query.tab)) ? Number(query.tab) : 0 });
  },
  onUnload() {
    this.closed = true;
    this.pageRequest = null;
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
    if (this.closed || this.data.busy) return;
    this.pageRequest = null;
    this.setData({ busy: true, error: '', pageError: '', paging: false });
    try {
      const filter = this.data.filter;
      const url = !data && !this.data.orderId ? path + '?account=1'
        : filter ? path + '?category=' + categories[filter] : path;
      const wallet = await request(url, data ? { method: 'POST', data } : {});
      if (this.closed) return;
      if (wallet.points_enabled === false) {
        this.setData({ wallet: null });
        return wx.switchTab({ url: '/pages/home/index' });
      }
      wx.setNavigationBarTitle?.({ title: this.data.orderId ? '积分抵扣现金' : '我的积分' });
      const orders = wallet.tickets.filter(t => t.state === '待确认').map(t => {
        const draft = (this.data.orders || []).find(old => old.id === t.id);
        return settlement(t, wallet.balance, draft ? draft.points : 0);
      });
      if (data && data.op !== 'cancel') {
        this.ticketId = data.op === 'confirm' ? data.id : wallet.tickets[0]?.id;
      }
      const receipts = wallet.tickets.filter(t => t.state !== '待确认').map(receiptRow);
      const selected = receipts.findIndex(t => t.id === this.ticketId);
      if (selected > 0) receipts.unshift(...receipts.splice(selected, 1));
      const settlements = receipts.filter(t => t.kind === '门店结算');
      const waiting = settlements.filter(t => t.state === '待收款');
      const recent = waiting.length ? waiting : orders.length ? [] : settlements.slice(0, 1);
      const products = (wallet.products || []).map(p => ({ ...p, costText: displayNumber(p.cost) }));
      const periods = wallet.grace_periods || (wallet.extended ? [{ points: wallet.extended }] : []);
      const terms = [...new Set(products.map(p => p.days))];
      this.setData({
        recent, products, multipleTerms: terms.length > 1, validity: terms.length === 1 ? '凭证有效期 ' + terms[0] + ' 天' : '凭证有效期见各兑换项目',
        settlements, claims: receipts.filter(t => t.kind === '礼遇'),
        exchanges: receipts.filter(t => t.kind === '积分兑换'),
        upcoming: (wallet.upcoming || []).map(b => ({ ...b, dateText: displayDate(b.date), amountText: displayNumber(b.points), extendedText: displayNumber(b.extended) })),
        graceText: periods.map(({ days, points }) =>
          displayNumber(points) + (days == null ? ' 积分处于宽限期' : ' 积分已延长 ' + days + ' 天')).join(' · '),
        frozenText: displayNumber(wallet.frozen), dueText: displayNumber(wallet.due),
        wallet, balanceText: displayNumber(wallet.balance), entries: (wallet.entries || []).map(entryRow), more: !!wallet.has_more, orders, receipts,
        benefits: benefitRows(wallet), tab: data ? 2 : this.data.tab,
        activeOrder: orders.find(t => t.id === this.data.orderId) || settlements.find(t => t.id === this.data.orderId) || null,
      });
      if (wallet.ledger_separate) return this.ledger();
      if (data?.op === 'exchange') wx.showToast({ title: '兑换成功，已生成凭证', icon: 'none' });
      if (data?.op === 'claim') {
        const ticket = receipts.find(t => t.benefit_id === data.id && t.state === '待使用');
        if (ticket) wx.navigateTo({ url: ticketUrl(ticket.id) });
      }
      if (data && !this.data.orderId && typeof wx.pageScrollTo === 'function') wx.pageScrollTo({ scrollTop: 0 });
    } catch (error) {
      if (!this.closed) this.setData({ error: error.status === 409 ? '账户状态有变化，请刷新核对。' : error.message });
    } finally {
      if (!this.closed) this.setData({ busy: false });
    }
  },
  retry() {
    return this.load();
  },
  viewLedger() {
    const pages = getCurrentPages();
    const previous = pages[pages.length - 2];
    if (previous?.route === 'pages/points/index' && !previous.data.orderId) {
      previous.setData({ tab: 0, filter: 0 });
      wx.navigateBack();
    } else {
      wx.redirectTo({ url: '/pages/points/index' });
    }
  },
  tab(e) {
    this.setData({ tab: Number(e.currentTarget.dataset.i) });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  filter(e) {
    if (this.data.busy) return;
    const filter = Number(e.currentTarget.dataset.i);
    const wallet = this.data.wallet;
    if (!wallet.ledger_separate && wallet.has_more === undefined) {
      this.setData({ filter, entries: filtered(wallet, filter).map(entryRow) });
      return;
    }
    this.setData({ filter, entries: [], more: false });
    return this.ledger();
  },
  async ledger() {
    const token = {};
    this.pageRequest = token;
    const { filter, entries } = this.data;
    const before = entries.length ? '&before=' + entries[entries.length - 1].id : '';
    this.setData({ paging: true, pageError: '' });
    try {
      const rows = await request(path + '?ledger=1&category=' + categories[filter] + before);
      if (this.pageRequest !== token) return;
      this.setData({ entries: entries.concat(rows.entries.map(entryRow)), more: rows.has_more });
    } catch (error) {
      if (this.pageRequest === token) this.setData({ pageError: error.message || '积分明细加载失败。' });
    } finally {
      if (this.pageRequest === token) this.setData({ paging: false });
    }
  },
  calculate(e) {
    const orders = this.data.orders.slice();
    const i = this.data.orderId ? orders.findIndex(t => t.id === this.data.orderId) : e.currentTarget.dataset.i;
    if (!orders[i] || this.data.busy) return;
    orders[i] = settlement(orders[i], this.data.wallet.balance, Number(e.detail.value));
    this.setData({ orders, activeOrder: orders[i] });
  },
  submit(e) {
    if (this.data.busy || this.data.error) return;
    const { op, item } = e.currentTarget.dataset;
    const revision = this.data.wallet.revision;
    if (op === 'claim') return confirmClaim(item, () => this.load({ op, id: item.id, revision }));
    if (op === 'confirm' && item.invalid) return;
    if (op === 'cancel' && item.booking) {
      return wx.showModal({
        title: '请先取消关联预约', content: item.name + ' · ' + item.booking + '。取消预约后仍需单独取消兑换。',
        cancelText: '返回凭证', confirmText: '查看预约',
        success: res => { if (res.confirm) wx.switchTab({ url: '/pages/appointments/index' }); },
      });
    }
    const [title, impact, keep] = cancellation(item);
    const content =
      op === 'confirm'
        ? item.name + ' · 使用 ' + displayNumber(item.points) + ' 积分，实付 ¥' + item.net + (item.expected != null ? '，收款后预计获 ' + item.expected + ' 积分。' : '，待门店收款后入账。')
        : item.name + (op === 'exchange' ? ' · 扣除 ' + displayNumber(item.cost) + ' 积分，凭证有效 ' + item.days + ' 天。先使用最早到期的积分，兑换成功后锁定 1 份额度。' : '');
    const label = op === 'confirm' && !item.limit ? '确认结算' : labels[op];
    wx.showModal({
      title: op === 'cancel' ? title : op === 'exchange' ? label + (item.service ? '服务' : '礼品') : label,
      content: op === 'cancel' ? item.name + ' · ' + impact : content,
      cancelText: op === 'cancel' ? keep : '取消',
      confirmText: op === 'cancel' ? '确认取消' : label,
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
