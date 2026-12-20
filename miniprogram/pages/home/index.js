const { getMember, isBound, displayMember } = require('../../lib/membership');
const { loadInvitations, invitationGroups } = require('../../lib/events');
const { getAdvisor } = require('../../lib/concierge');
const { listGifts, activeGifts, defaultGiftPhoto, fallbackDetailPhoto } = require('../../lib/gifts');
const { syncMemberTabBar, setTabSheet } = require('../../lib/member-tab');

Page({
  data: { loading: true, error: '', bound: false, invites: [], inviteIndex: 0, gifts: [], sheet: '', advisor: null },
  fallbackDetailPhoto,
  openHomeAdvisor() {
    if (!this.data.advisor) return;
    wx.navigateTo({ url: '/pages/advisor/index', fail: () => wx.showToast({ title: '暂时无法打开顾问名片', icon: 'none' }) });
  },
  changeInvite({ detail: { current } }) {
    if (this.data.invites[current] && current !== this.data.inviteIndex) {
      this.setData({ inviteIndex: current });
    }
  },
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
  fallbackGiftPhoto({ currentTarget }) {
    const { index, id, src } = currentTarget.dataset;
    const gift = this.data.gifts[index];
    if (gift?.id === id && gift.photo === src && src !== defaultGiftPhoto) {
      this.setData({ [`gifts[${index}].photo`]: defaultGiftPhoto });
    }
  },
  openGift({ currentTarget }) {
    const selected = this.data.gifts.find(gift => gift.id === currentTarget.dataset.id);
    if (selected && !this.data.sheet) setTabSheet(this, 'gift', { selected });
  },
  closeSheet() {
    setTabSheet(this, '', { selected: null });
  },
  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  async load() {
    const cycle = (this.cycle = (this.cycle || 0) + 1);
    const previous = this.data.invites[this.data.inviteIndex];
    this.closeSheet();
    this.setData({ loading: true, error: '', invites: [], inviteIndex: 0, gifts: [], advisor: null, partial: false });
    try {
      const member = await getMember();
      if (this.closed || cycle !== this.cycle) return;
      const bound = isBound(member);
      this.setData({ bound, member: displayMember(member) });
      if (!bound) {
        getApp().globalData.pendingInvites = 0;
        syncMemberTabBar(this);
        return;
      }
      const results = await Promise.allSettled([loadInvitations(), getAdvisor(), listGifts()]);
      if (this.closed || cycle !== this.cycle) return;
      const [events, advisor, gifts] = results;
      const invitations = events.value || [];
      const pending = invitations.filter((i) => i.status === 'invited' && i.can_respond);
      if (events.status === 'fulfilled') {
        getApp().globalData.pendingInvites = pending.length;
        syncMemberTabBar(this);
      }
      const active = activeGifts(gifts.value || []);
      // 先沿用活动页的排序和封面，再排除婉拒项，避免同一活动在两页显示不同封面。
      const invites = invitationGroups(invitations).current.filter(item => item.status !== 'declined');
      this.setData({
        invites,
        inviteIndex: previous ? Math.max(0, invites.findIndex(item => item.id === previous.id)) : 0,
        gifts: active.slice(0, 3),
        advisor: advisor.value || null,
        partial: results.some(result => result.status === 'rejected'),
      });
    } catch (error) {
      if (!this.closed && cycle === this.cycle) this.setData({ error: error.message || '会员服务暂时无法加载。' });
    } finally {
      if (!this.closed && cycle === this.cycle) this.setData({ loading: false });
    }
  },
});
