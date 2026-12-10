const { getWorks } = require('../../lib/concierge');
const { memberTab } = require('../../lib/member-tab');
const { logoutMember } = require('../../lib/membership');

const page = memberTab(async (member) => {
  let works = [];
  let worksError = '';
  try {
    works = (await getWorks()).slice(0, 3);
  } catch (error) {
    worksError = error.message || '暂时无法读取作品。';
  }
  return {
    works,
    worksError,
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
