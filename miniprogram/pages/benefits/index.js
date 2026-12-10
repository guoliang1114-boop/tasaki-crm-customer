const { memberTab } = require('../../lib/member-tab');
const { getBenefits } = require('../../lib/membership');

Page(memberTab(async (member) => ({
  benefits: (await getBenefits(member)).map((item) => ({
    ...item,
    method: { store: '到店咨询', service: '服务礼遇', event: '活动礼遇' }[item.redemption] || '门店咨询',
    url: { service: '/pages/booking/index', event: '/pages/events/index' }[item.redemption],
  })),
}), { benefits: [] }));
