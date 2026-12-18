const { localData } = require('../../lib/transport');
const { getMember, isBound, displayMember } = require('../../lib/membership');
const { loadInvitations, invitationGroups } = require('../../lib/events');
const { listAppointments } = require('../../lib/booking');
const { listGifts, activeGifts } = require('../../lib/gifts');
const { visibleItems } = require('../../lib/appointment-rows');
const { syncMemberTabBar } = require('../../lib/member-tab');

function giftSummary(gifts) {
  if (!gifts.length) return null;
  const first = gifts[0];
  const sameStatus = gifts.every(item => item.status === first.status);
  const earliest = gifts.reduce((a, b) => a.until <= b.until ? a : b);
  const count = gifts.length > 1 ? '共 ' + gifts.length + ' 份' : '';
  return {
    id: first.id,
    label: [sameStatus && first.label, count].filter(Boolean).join(' · '),
    deadline: `请在 ${earliest.untilLabel}前领取`,
  };
}

Page({
  data: { loading: true, error: '', bound: false, invites: [], inviteIndex: 0 },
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
  openGift() {
    const { globalData } = getApp();
    if (!this.data.gift || globalData.giftTarget != null) return;
    globalData.giftTarget = this.data.gift.id;
    wx.switchTab({
      url: '/pages/benefits/index',
      fail() {
        globalData.giftTarget = null;
        wx.showToast({ title: '暂时无法打开礼遇，请重试', icon: 'none' });
      },
    });
  },
  openAppointment({ currentTarget }) {
    const key = currentTarget.dataset.key;
    if (!this.data.upcoming.some(item => item.key === key)) return;
    // switchTab 不支持查询参数，由预约页在 onShow 时取走本次目标。
    const { globalData } = getApp();
    if (globalData.appointmentTarget) return;
    globalData.appointmentTarget = key;
    wx.switchTab({
      url: '/pages/appointments/index',
      fail() {
        globalData.appointmentTarget = null;
        wx.showToast({ title: '暂时无法打开我的预约，请重试', icon: 'none' });
      },
    });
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
    this.setData({ loading: true, error: '', invites: [], inviteIndex: 0, gift: null, upcoming: [], showFeature: false, partial: false });
    try {
      const member = await getMember();
      if (this.closed || cycle !== this.cycle) return;
      const bound = isBound(member);
      this.setData({ bound, member: displayMember(member), hasMemberCode: !localData && member.status === 'member' });
      if (!bound) {
        getApp().globalData.pendingInvites = 0;
        syncMemberTabBar(this);
        return;
      }
      const results = await Promise.allSettled([loadInvitations(), listAppointments(), listGifts()]);
      if (this.closed || cycle !== this.cycle) return;
      const [events, services, gifts] = results;
      const invitations = events.value || [];
      const pending = invitations.filter((i) => i.status === 'invited' && i.can_respond);
      if (events.status === 'fulfilled') {
        getApp().globalData.pendingInvites = pending.length;
        syncMemberTabBar(this);
      }
      const active = activeGifts(gifts.value || []);
      const upcoming = visibleItems(services.value || [], invitations, 'upcoming').slice(0, 2);
      // 先沿用活动页的排序和封面，再排除婉拒项，避免同一活动在两页显示不同封面。
      const invites = invitationGroups(invitations).current.filter(item => item.status !== 'declined');
      const activityCount = Number(invites.length > 0) + Number(active.length > 0) + upcoming.length;
      this.setData({
        invites,
        inviteIndex: previous ? Math.max(0, invites.findIndex(item => item.id === previous.id)) : 0,
        gift: giftSummary(active),
        upcoming,
        showFeature: activityCount <= 1,
        partial: results.some(result => result.status === 'rejected'),
      });
    } catch (error) {
      if (!this.closed && cycle === this.cycle) this.setData({ error: error.message || '会员服务暂时无法加载。' });
    } finally {
      if (!this.closed && cycle === this.cycle) this.setData({ loading: false });
    }
  },
});
