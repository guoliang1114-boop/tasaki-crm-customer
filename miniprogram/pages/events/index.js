const { memberTab, syncMemberTabBar } = require('../../lib/member-tab');
const { invitationGroups, eventList, defaultEventCover } = require('../../lib/events');

Page({
  ...memberTab(
    async function collectEvents() {
      const items = await eventList();
      const pendingInvites = items.filter((item) => item.status === 'pending' || (item.status === 'invited' && item.can_respond)).length;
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
  useDefaultCover({ currentTarget }) {
    const { id, index, past, src } = currentTarget.dataset;
    const group = past ? 'history' : 'current';
    const item = this.data[group][index];
    if (item?.id === id && item.cover === src && src !== defaultEventCover) {
      this.setData({ [`${group}[${index}].cover`]: defaultEventCover });
    }
  },
});
