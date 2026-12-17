const { localData, request } = require('../../lib/transport');
const { getMember, isBound, displayMember, getPrivacyPolicy } = require('../../lib/membership');
const { formatStart, loadInvitations } = require('../../lib/events');
const { listAppointments } = require('../../lib/booking');
const { getAdvisor, getWorks } = require('../../lib/concierge');
const { openWechatPrivacyContract } = require('../../lib/wechat-consent');
const { ticketUrl, displayNumber, growthView, memberBasics } = require('../../lib/member-wallet');
const { syncMemberTabBar } = require('../../lib/member-tab');

Page({
  data: {
    loading: true, error: '', bound: false, agreed: false, policy: null, policyOpen: false,
    policyError: '', partial: false, notices: [], advisor: null, localData,
  },

  onShow() {
    syncMemberTabBar(this);
    return this.load();
  },
  onReady() { syncMemberTabBar(this); },
  onUnload() { this.closed = true; },
  async onPullDownRefresh() {
    try { await this.load(); } finally { wx.stopPullDownRefresh(); }
  },

  async load() {
    if (this.pending) return this.pending;
    this.pending = this.loadHome();
    try { await this.pending; } finally { this.pending = null; }
  },

  async loadHome() {
    this.setData({ loading: true, error: '', policyError: '' });
    try {
      const member = await getMember();
      if (this.closed) return;
      const bound = isBound(member);
      this.setData({ bound, pointsEnabled: member.points_enabled === true, member: displayMember(member), hasMemberCode: !localData && member.status === 'member', notices: [], advisor: null, partial: false, growth: null });
      if (!bound) {
        getApp().globalData.pendingInvites = 0;
        syncMemberTabBar(this);
        await this.loadPolicy();
        return;
      }
      syncMemberTabBar(this);
      const results = await Promise.allSettled([loadInvitations(), listAppointments(), getAdvisor(), member.features?.works === false ? [] : getWorks(),
        !localData && member.status === 'member' ? request('/api/customer/points/?summary=1') : null]);
      if (this.closed) return;
      const [invitations = [], appointments = [], advisor, works = []] = results.map((result) => result.value);
      const pending = invitations.filter((item) => item.status === 'invited' && item.can_respond);
      const invite = pending[pending.length - 1];
      if (results[0].status === 'fulfilled') {
        getApp().globalData.pendingInvites = pending.length;
        syncMemberTabBar(this);
      }
      const growthError = results[4].status === 'rejected';
      const growth = growthError
        ? await memberBasics(request, results[4].reason)
        : results[4].value ? growthView(results[4].value) : null;
      if (this.closed) return;
      const reserved = new Set((growth?.benefits || []).map(b => b.booking_id).filter(Boolean));
      const next = appointments.filter(item => item.status === 'confirmed' && !reserved.has(item.id)
        && Date.parse(item.starts_at) > Date.now())
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
      const work = works.filter((item) => item.lastCare).sort((first, second) => second.lastCare.localeCompare(first.lastCare))[0];
      const notices = [];
      if (invite) notices.push({ key: 'invite', tag: '邀请', title: invite.title, meta: formatStart(invite.starts_at) + ' · 待您回复', url: '/pages/invite/index?id=' + invite.id });
      if (next) notices.push({ key: 'booking', tag: '预约', title: next.service_name, meta: formatStart(next.starts_at) + ' · ' + next.store_name, url: '/pages/appointments/index', tab: true });
      if (work?.bookingUrl && member.features?.booking !== false) notices.push({ key: 'care', tag: '保养', title: work.name, meta: [work.lastCare, work.lastCareService].filter(Boolean).join(' · '), url: work.bookingUrl });
      for (const benefit of growth?.benefits || []) {
        notices.push({
          key: 'benefit-' + (benefit.ticket || 'claim-' + benefit.id), tag: '礼遇', title: benefit.name,
          meta: benefit.booking ? '已预约 · ' + benefit.booking : benefit.ticket ? '出示礼遇凭证' : '查看本年度礼遇',
          url: benefit.ticket ? ticketUrl(benefit.ticket) : '/pages/benefits/index',
          tab: !benefit.ticket,
        });
      }
      this.setData({
        notices, advisor: advisor || null, growth, growthError, balanceText: displayNumber(growth?.balance),
        partial: results.slice(0, 4).some((result) => result.status === 'rejected'),
      });
    } catch (error) {
      if (!this.closed) {
        getApp().globalData.pendingInvites = 0;
        this.setData({ bound: false, error: error.message || '会员服务暂时无法加载。' });
        syncMemberTabBar(this);
      }
    } finally {
      if (!this.closed) this.setData({ loading: false });
    }
  },

  async loadPolicy() {
    this.setData({ policy: null, agreed: false, policyError: '' });
    try {
      const policy = await getPrivacyPolicy();
      if (!this.closed) this.setData({ policy });
    } catch (error) {
      if (!this.closed) this.setData({ policyError: error.message });
    }
  },

  togglePolicy() { this.setData({ policyOpen: !this.data.policyOpen }); },
  changeAgreement({ detail }) { this.setData({ agreed: detail.value.includes('accept'), policyError: '' }); },

  async openWechatPolicy() {
    try {
      await openWechatPrivacyContract();
    } catch (error) {
      if (!this.closed) this.setData({ policyError: error.message });
    }
  },

  completeJoin() {
    return this.load();
  },

  async reviewUpdatedPolicy() {
    await this.loadPolicy();
    if (!this.closed && this.data.policy) {
      this.setData({ policyOpen: true, policyError: '隐私政策已更新，请重新阅读并确认。' });
    }
  },
});
