const { displayMember, getMember, isBound } = require('./membership');
const { localData } = require('./transport');

function syncMemberTabBar(page) {
  const tabBar = page.getTabBar?.();
  if (!tabBar || !page.route) return;
  tabBar.setData({
    activeRoute: page.route,
    hidden: Boolean(page.data.sheet),
    pendingInvites: getApp().globalData.pendingInvites || 0,
  });
}

function setTabSheet(page, sheet, updates = {}) {
  page.setData({ ...updates, sheet });
  syncMemberTabBar(page);
}

function memberTab(getContent, data = {}) {
  return {
    data: { loading: true, error: '', needsJoin: false, member: null, ...data },
    onShow() {
      syncMemberTabBar(this);
      return this.load();
    },
    onReady() {
      syncMemberTabBar(this);
    },
    onUnload() {
      this.closed = true;
    },
    async onPullDownRefresh() {
      try {
        await this.load();
      } finally {
        wx.stopPullDownRefresh();
      }
    },
    async load() {
      if (this.loading) return;
      this.loading = true;
      this.setData({ loading: true, error: '', needsJoin: false, member: null });
      try {
        const member = await getMember();
        if (this.closed) return;
        if (!isBound(member)) {
          this.setData({ needsJoin: true });
          return;
        }
        const content = await getContent.call(this, member);
        if (!this.closed)
          this.setData({
            member: displayMember(member),
            hasMemberCode: !localData && member.status === 'member',
            ...content,
          });
      } catch (error) {
        if (!this.closed)
          this.setData({
            error: error.message || '暂时无法读取会员信息。',
            needsJoin: error.code === 'consumer_membership_required',
          });
      } finally {
        this.loading = false;
        if (!this.closed) this.setData({ loading: false });
      }
    },
  };
}

module.exports = { memberTab, syncMemberTabBar, setTabSheet };
