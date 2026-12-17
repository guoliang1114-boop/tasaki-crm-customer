const { localData, request } = require('../../lib/transport');
const { getWorks } = require('../../lib/concierge');
const { displayNumber } = require('../../lib/member-wallet');
const { memberTab } = require('../../lib/member-tab');
const { logoutMember } = require('../../lib/membership');

const page = memberTab(async (member) => {
  let works = [];
  let worksError = '';
  try {
    if (member.features?.works !== false) works = (await getWorks()).slice(0, 3);
  } catch (error) {
    worksError = error.message || '暂时无法读取作品。';
  }
  const growth = !localData && member.status === 'member'
    ? await request('/api/customer/points/?summary=1').catch(() => null) : null;
  return {
    works,
    worksError,
    pointsEnabled: member.points_enabled === true,
    growth: growth ? { ...growth, balance: displayNumber(growth.balance) } : null,
    anniversaryCount: member.anniversaries?.length || 0,
    subscriptionCount: ['activity', 'appointment', 'benefit', 'marketing'].filter((key) => member.subscriptions?.[key]).length,
  };
}, { works: [], worksError: '' });

Page({
  ...page,
  logout() {
    logoutMember();
    this.setData({ member: null, works: [], needsJoin: true });
    wx.switchTab({ url: '/pages/home/index' });
  },
});
