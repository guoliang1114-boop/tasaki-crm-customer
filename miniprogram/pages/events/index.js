const { memberTab, syncMemberTabBar } = require('../../lib/member-tab');
const { invitationGroups, loadInvitations } = require('../../lib/events');

Page({
  ...memberTab(
    async function collectEvents() {
      const items = await loadInvitations();
      const pendingInvites = items.filter((item) => item.status === 'invited' && item.can_respond).length;
      if (!this.closed) {
        getApp().globalData.pendingInvites = pendingInvites;
        syncMemberTabBar(this);
      }
      return invitationGroups(items);
    },
    { current: [], history: [], past: false },
  ),
  segment({ currentTarget }) {
    this.setData({ past: currentTarget.dataset.past });
  },
});
