const { configured } = require('../../lib/transport');
const { invitationView, loadInvitation, loadInvitations, saveRsvp } = require('../../lib/events');

const replies = [
  { value: 'confirmed', label: '出席' },
  { value: 'tentative', label: '待定' },
  { value: 'declined', label: '婉拒' },
];

Page({
  data: {
    demo: !configured,
    loading: true,
    saving: false,
    needsJoin: false,
    error: '',
    feedback: '',
    invitation: null,
    choices: [],
    selectedIndex: 0,
    replies,
    draftStatus: '',
    companion: false,
  },

  onLoad(query = {}) {
    this.invitationId = query.id || '';
  },

  onShow() {
    this.load();
  },

  onHide() {
    this.generation = (this.generation || 0) + 1;
  },

  onUnload() {
    this.onHide();
  },

  returnFromInvite() {
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.reLaunch({ url: '/pages/member/index' });
  },

  async load() {
    const generation = this.generation = (this.generation || 0) + 1;
    this.setData({ loading: true, saving: false, needsJoin: false, error: '', feedback: '' });
    try {
      if (this.invitationId) {
        const invitation = await loadInvitation(this.invitationId);
        if (this.generation !== generation) return;
        this.setInvitation(invitation);
      } else {
        const invitations = await loadInvitations();
        if (this.generation !== generation) return;
        this.invitations = invitations;
        const selected = invitations.findIndex((item) => item.id === this.selectedId);
        const selectedIndex = Math.max(0, selected);
        this.setData({ choices: invitations.map((item) => item.title), selectedIndex });
        this.setInvitation(invitations[selectedIndex] || null);
      }
    } catch (error) {
      if (this.generation !== generation) return;
      this.showError(error);
    } finally {
      if (this.generation === generation) this.setData({ loading: false });
    }
  },

  showError(error) {
    this.setInvitation(null);
    this.setData({
      needsJoin: error.code === 'consumer_membership_required',
      error: error.message || '暂时无法读取活动邀请。',
    });
  },

  setInvitation(invitation) {
    const status = invitation && invitation.status;
    this.selectedId = invitation ? invitation.id : undefined;
    this.setData({
      invitation: invitation ? invitationView(invitation) : null,
      draftStatus: replies.some((reply) => reply.value === status) ? status : '',
      companion: status === 'confirmed' && invitation.companion_count === 1,
    });
  },

  chooseInvitation(event) {
    if (this.data.saving || this.data.loading) return;
    const selectedIndex = Number(event.detail.value);
    const invitation = this.invitations && this.invitations[selectedIndex];
    if (!invitation) return;
    this.setData({ selectedIndex, error: '', feedback: '' });
    this.setInvitation(invitation);
  },

  chooseReply(event) {
    if (this.data.saving || !this.data.invitation?.can_respond) return;
    const draftStatus = event.currentTarget.dataset.status;
    if (!replies.some((reply) => reply.value === draftStatus)) return;
    this.setData({
      draftStatus,
      companion: draftStatus === 'confirmed' && this.data.companion,
      error: '',
      feedback: '',
    });
  },

  changeCompanion(event) {
    if (this.data.saving || this.data.draftStatus !== 'confirmed') return;
    this.setData({ companion: Boolean(event.detail.value), error: '', feedback: '' });
  },

  async submitReply() {
    const { invitation, draftStatus, companion, saving } = this.data;
    if (!invitation || !invitation.can_respond || !draftStatus || saving) return;
    const generation = this.generation;
    this.setData({ saving: true, error: '', feedback: '' });
    try {
      const updated = await saveRsvp(invitation.id, draftStatus, companion ? 1 : 0);
      if (this.generation !== generation) return;
      if (this.invitations) this.invitations[this.data.selectedIndex] = updated;
      this.setInvitation(updated);
      this.setData({ feedback: configured ? '回执已提交。' : '回执已保存在本机。' });
    } catch (error) {
      if (this.generation !== generation) return;
      if (error.code === 'rsvp_closed') {
        try {
          const latest = await loadInvitation(invitation.id);
          if (this.generation !== generation) return;
          if (this.invitations) this.invitations[this.data.selectedIndex] = latest;
          this.setInvitation(latest);
        } catch (refreshError) {
          if (this.generation !== generation) return;
          if (refreshError.code === 'consumer_membership_required') {
            this.showError(refreshError);
            return;
          }
          const accessRevoked = [401, 403, 404].includes(refreshError.status);
          this.setInvitation(accessRevoked ? null : { ...invitation, can_respond: false, can_check_in: false });
        }
      } else if ([401, 403, 404].includes(error.status)) {
        this.showError(error);
        return;
      }
      this.setData({ error: error.message || '回执未提交，请稍后重试。' });
    } finally {
      if (this.generation === generation) this.setData({ saving: false });
    }
  },
});
