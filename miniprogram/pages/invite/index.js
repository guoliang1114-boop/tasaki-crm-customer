const { invitationView, loadInvitation, loadInvitations, saveRsvp } = require('../../lib/events');
const { getMember } = require('../../lib/membership');

const replies = [
  { value: 'confirmed', label: '出席' },
  { value: 'tentative', label: '待定' },
  { value: 'declined', label: '婉拒' },
];

Page({
  data: {
    loading: true,
    saving: false,
    needsJoin: false,
    error: '',
    feedback: '',
    invitation: null,
    memberName: '',
    choices: [],
    selectedIndex: 0,
    replies,
    draftStatus: '',
    companion: false,
    editingReply: false,
  },

  onLoad(query = {}) {
    this.invitationId = query.id || '';
    this.focusReply = query.reply === '1';
  },

  onShareAppMessage(event) {
    const item = this.data.invitation;
    const kind = event.target?.dataset?.kind === 'friend' ? 'friend' : 'share';
    const token = item?.links?.[kind];
    if (!token) return { title: 'TASAKI', path: '/pages/home/index' };
    return { title: (kind === 'friend' ? '邀请您一同出席 · ' : '') + item.title,
      path: '/pages/entry/index?token=' + encodeURIComponent(token), imageUrl: '/assets/member/event-night.png' };
  },

  onShow() {
    wx.hideShareMenu?.();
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
    else wx.switchTab({ url: '/pages/events/index' });
  },

  async load() {
    const generation = this.generation = (this.generation || 0) + 1;
    this.setData({ loading: true, saving: false, needsJoin: false, error: '', feedback: '' });
    getMember().then((member) => {
      if (this.generation === generation) this.setData({ memberName: member.name || '' });
    }).catch(() => {});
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
      if (this.generation === generation) {
        this.setData({ loading: false }, () => {
          if (this.generation !== generation || !this.focusReply || !this.data.invitation?.can_respond) return;
          this.focusReply = false;
          wx.pageScrollTo({ selector: '#invite-rsvp', duration: 0 });
        });
      }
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
      replyTitle: { confirmed: '我们已为您预留席位', tentative: '已记录您的回复', declined: '期待下次相见', waitlist: '已为您登记候补' }[status] || '',
      draftStatus: replies.some((reply) => reply.value === status) ? status : '',
      companion: status === 'confirmed' && invitation.companion_count === 1,
      editingReply: Boolean(invitation?.can_respond && (status === 'invited' || this.focusReply)),
    });
  },

  editReply() {
    if (this.data.invitation?.can_respond) this.setData({ editingReply: true, feedback: '' });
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
      this.setData({ feedback: '回执已提交。' });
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
