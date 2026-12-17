const { memberTab } = require('../../lib/member-tab');
const { getBenefits } = require('../../lib/membership');
const { localData, request } = require('../../lib/transport');
const { path, displayNumber, benefitRows, confirmClaim, ticketUrl } = require('../../lib/member-wallet');

function project(wallet) {
  const pending = wallet.tickets.filter(t => t.kind !== '礼遇' && ['待使用', '待确认', '待收款'].includes(t.state));
  return {
    level: wallet.level || '', benefits: benefitRows(wallet), revision: wallet.revision,
    balance: displayNumber(wallet.balance), pointsEnabled: wallet.points_enabled === true,
    pendingLabel: pending.length === 1 ? pending[0].name + ' · ' + pending[0].state
      : pending.length ? pending.length + ' 项待处理' : '',
    claimError: '',
  };
}

const page = memberTab(async (member) => {
  if (!localData && member.status === 'member') {
    const wallet = await request(path + '?benefits=1');
    return project(wallet);
  }
  const benefits = (await getBenefits(member)).map(item => ({
    ...item,
    method: { store: '到店咨询', service: '服务礼遇', event: '活动礼遇' }[item.redemption] || '门店咨询',
    url: { service: member.features?.booking === false ? '' : '/pages/booking/index', event: '/pages/events/index' }[item.redemption],
  }));
  return { benefits, claimError: '' };
}, { benefits: [], busy: false });

Page({
  ...page,
  submit(e) {
    if (this.data.busy || this.data.claimError || !this.data.hasMemberCode) return;
    const { item } = e.currentTarget.dataset;
    const revision = this.data.revision;
    confirmClaim(item, async () => {
      if (this.closed || this.data.busy) return;
      this.setData({ busy: true });
      try {
        const wallet = await request(path + '?benefits=1', { method: 'POST', data: { op: 'claim', id: item.id, revision } });
        if (this.closed) return;
        this.setData(project(wallet));
        const ticket = wallet.tickets.find(t => t.benefit_id === item.id && t.state === '待使用');
        if (ticket) wx.navigateTo({ url: ticketUrl(ticket.id) });
      } catch (err) {
        if (!this.closed) this.setData({ claimError: err.status === 409 ? '账户状态有变化，请刷新核对。' : err.message });
      } finally {
        if (!this.closed) this.setData({ busy: false });
      }
    });
  },
});
