const { memberTab, syncMemberTabBar } = require('../../lib/member-tab');
const { invitationView, loadInvitations } = require('../../lib/events');

Page(memberTab(async function collectEvents() {
  const items = (await loadInvitations()).map(invitationView);
  const now = Date.now();
  const upcoming = (item) => (Date.parse(item.starts_at) > now || item.can_check_in)
    && !['cancelled', 'closed', 'completed'].includes(item.event_status);
  const pendingInvites = items.filter((item) => item.status === 'invited' && item.can_respond).length;
  if (!this.closed) {
    getApp().globalData.pendingInvites = pendingInvites;
    syncMemberTabBar(this);
  }
  return {
    current: items.filter(upcoming).reverse(),
    history: items.filter((item) => !upcoming(item)),
  };
}, { current: [], history: [] }));
