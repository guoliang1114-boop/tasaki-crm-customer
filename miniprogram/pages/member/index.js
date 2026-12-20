const { getWorks, getAdvisor } = require('../../lib/concierge');
const { memberTab, setTabSheet } = require('../../lib/member-tab');
const { logoutMember, getPrivacyPolicy } = require('../../lib/membership');

Page({
  ...memberTab(async (member) => {
    const [works, advisor] = await Promise.allSettled([getWorks(), getAdvisor()]);
    return {
      works: (works.value || []).slice(0, 3),
      worksError: works.reason ? '暂时无法读取作品。' : '',
      anniversaryCount: member.anniversaries?.length || 0,
      subscriptionCount: Object.values(member.subscriptions || {}).filter(value => value === true).length,
      advisor: advisor.value || null,
      partial: !!(works.reason || advisor.reason),
    };
  }),
  hideBrokenImage({ currentTarget }) {
    const { id, url } = currentTarget.dataset;
    const index = this.data.works.findIndex(work => work.id === id && work.imageUrl === url);
    if (index >= 0) this.setData({ ['works[' + index + '].imageUrl']: '' });
  },
  async privacy() {
    try {
      const policy = await getPrivacyPolicy();
      if (!this.closed) setTabSheet(this, 'policy', { policy });
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    }
  },
  askLogout() {
    setTabSheet(this, 'logout');
  },
  closeSheet() {
    setTabSheet(this, '');
  },
  logout() {
    logoutMember();
    getApp().globalData.pendingInvites = 0;
    this.setData({ sheet: '', member: null, works: [], advisor: null, needsJoin: true });
    wx.reLaunch({ url: '/pages/join/index' });
  },
});
