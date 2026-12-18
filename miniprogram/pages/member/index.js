const { getWorks, getAdvisor } = require('../../lib/concierge');
const { memberTab, setTabSheet } = require('../../lib/member-tab');
const { logoutMember, getPrivacyPolicy } = require('../../lib/membership');
// Prefer distinct illustrations in the three preview slots when photos are unavailable.
function preview(works) {
  const images = new Set();
  const selection = [],
    remaining = [];
  for (const work of works) {
    const image = work.imageUrl || work.illustration;
    if (images.has(image)) remaining.push(work);
    else {
      images.add(image);
      selection.push(work);
    }
  }
  return selection.concat(remaining).slice(0, 3);
}
Page({
  ...memberTab(async () => {
    const [works, advisor] = await Promise.allSettled([getWorks(), getAdvisor()]);
    return {
      works: preview(works.value || []),
      advisor: advisor.value || null,
      partial: !!(works.reason || advisor.reason),
    };
  }),
  fallback({ currentTarget }) {
    this.setData({ ['works[' + currentTarget.dataset.index + '].imageUrl']: '' });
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
