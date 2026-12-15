const { drawQrCode } = require('../../lib/qr-canvas');
const { localData } = require('../../lib/transport');
const { invitationView, loadInvitation, loadInvitations, loadCheckInCode } = require('../../lib/events');
const { getMember } = require('../../lib/membership');

function unavailableMessage(invitation) {
  if (invitation.status === 'attended') return '您已完成签到。';
  if (invitation.status === 'confirmed') return '签到码将在活动当天开放。';
  return '确认出席后可查看签到信息。';
}

Page({
  data: {
    loading: true,
    error: '',
    needsJoin: false,
    invitation: null,
    attendeeName: '',
    hasCode: false,
    codeReady: false,
    secondsLeft: 0,
  },

  onLoad(query = {}) {
    this.pass = Boolean(query.pass);
    this.invitationId = query.pass || query.id || '';
  },

  onShow() {
    this.load();
  },

  onHide() {
    this.generation = (this.generation || 0) + 1;
    this.clearCode();
    this.setData({ hasCode: false, codeReady: false, secondsLeft: 0 });
  },

  onUnload() {
    this.generation = (this.generation || 0) + 1;
    this.clearCode();
  },

  clearCode() {
    clearInterval(this.countdown);
    this.countdown = undefined;
    this.code = undefined;
  },

  openInvitation() {
    if (this.pass) return wx.redirectTo({ url: '/pages/entry/index' });
    const pages = getCurrentPages();
    if (pages.length > 1 && pages[pages.length - 2].route === 'pages/invite/index') {
      wx.navigateBack();
      return;
    }
    const invitation = this.data.invitation;
    wx.redirectTo({ url: invitation ? `/pages/invite/index?id=${invitation.id}` : '/pages/invite/index' });
  },

  async load() {
    const generation = this.generation = (this.generation || 0) + 1;
    this.clearCode();
    this.setData({ loading: true, error: '', needsJoin: false, hasCode: false, codeReady: false, secondsLeft: 0 });
    getMember().then((member) => {
      if (this.generation === generation) this.setData({ attendeeName: member.name || '' });
    }).catch(() => {});
    try {
      let invitation;
      if (this.pass) {
        const passes = await require('../../lib/transport').request('/api/customer/event-passes/');
        const pass = passes.find(item => String(item.pass_id) === this.invitationId);
        if (!pass) throw new Error('未找到报名记录。');
        invitation = { ...pass, id: pass.pass_id };
      } else if (this.invitationId) {
        invitation = await loadInvitation(this.invitationId);
      } else {
        const invitations = await loadInvitations();
        invitation = invitations.find((item) => item.can_check_in) || invitations[0];
      }
      if (this.generation !== generation) return;
      this.setData({
        invitation: invitation ? invitationView(invitation) : null,
        message: invitation ? unavailableMessage(invitation) : '',
      });
      if (!invitation || !invitation.can_check_in) return;
      if (localData) {
        this.setData({ message: '现场签到码暂不可用，请联系顾问。' });
        return;
      }

      try {
        const result = await loadCheckInCode(invitation.id);
        if (this.generation === generation) this.showCode(result, generation);
      } catch (error) {
        if (this.generation !== generation) return;
        if (this.pass) {
          this.setData({ error: error.message });
          return;
        }
        try {
          const latest = await loadInvitation(invitation.id);
          if (this.generation !== generation) return;
          this.setData({ invitation: invitationView(latest), message: unavailableMessage(latest) });
          if (!latest.can_check_in) return;
        } catch (refreshError) {
          if (this.generation !== generation) return;
          if ([401, 403, 404].includes(refreshError.status)) throw refreshError;
        }
        this.setData({ error: error.message || '暂时无法获取签到码。' });
      }
    } catch (error) {
      if (this.generation !== generation) return;
      this.setData({
        invitation: null,
        needsJoin: error.code === 'consumer_membership_required',
        error: error.message || '暂时无法读取签到信息。',
      });
    } finally {
      if (this.generation === generation) this.setData({ loading: false });
    }
  },

  showCode(code, generation) {
    this.code = code;
    this.setData({
      loading: false,
      hasCode: true,
      secondsLeft: Math.ceil((code.expiresAt - Date.now()) / 1000),
    }, () => this.drawCode(code, generation));

    this.countdown = setInterval(() => {
      if (this.generation !== generation || this.code !== code) return;
      const secondsLeft = Math.max(0, Math.ceil((code.expiresAt - Date.now()) / 1000));
      if (!secondsLeft) {
        this.load();
      } else if (secondsLeft !== this.data.secondsLeft) {
        this.setData({ secondsLeft });
      }
    }, 500);
  },

  drawCode(code, generation) {
    this.createSelectorQuery().select('#check-in-code').fields({ node: true, size: true }).exec((results) => {
      if (this.generation !== generation || this.code !== code) return;
      if (code.expiresAt <= Date.now()) {
        this.load();
        return;
      }
      try {
        drawQrCode(results?.[0], code.matrix);
        this.setData({ codeReady: true });
      } catch {
        this.clearCode();
        this.setData({
          hasCode: false,
          codeReady: false,
          secondsLeft: 0,
          error: '签到码暂时无法显示，请重试。',
        });
      }
    });
  },
});
