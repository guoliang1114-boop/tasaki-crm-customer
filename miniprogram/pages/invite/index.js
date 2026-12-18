const { dirty, leave, back, formNavigation } = require('../../lib/form-navigation');
const { invitationCover, invitationView, loadInvitation, loadInvitations, saveRsvp } = require('../../lib/events');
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
    invitation: null,
    memberName: '',
    replies,
    draftStatus: '',
    companion: false,
    editingReply: false,
  },

  onLoad(query = {}) {
    this.invitationId = query.id || '';
    this.setData({ cover: invitationCover(Number(query.cover)) });
    this.focusReply = query.reply === '1';
  },

  onShow() {
    if (!this.hasChanges || this.data.saving) this.load();
  },

  onHide() {
    this.generation = (this.generation || 0) + 1;
  },

  onUnload() {
    this.onHide();
  },

  ...formNavigation,
  goBack() {
    leave(this, () => back('events'));
  },
  closeSheet() {
    this.setData({ receipt: false });
  },
  showCode() {
    this.closeSheet();
    wx.navigateTo({ url: '/pages/checkin/index?id=' + this.data.invitation.id });
  },
  async load() {
    const generation = (this.generation = (this.generation || 0) + 1);
    this.setData({ loading: true, saving: false, needsJoin: false, error: '' });
    getMember()
      .then((member) => {
        if (this.generation === generation)
          this.setData({ memberName: member.name || '', advisor: member.advisor || null });
      })
      .catch(() => {});
    try {
      if (this.invitationId) {
        const invitation = await loadInvitation(this.invitationId);
        if (this.generation !== generation) return;
        this.setInvitation(invitation);
      } else {
        const invitations = await loadInvitations();
        if (this.generation !== generation) return;
        this.setInvitation(invitations[0] || null);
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
    dirty(this, false);
    this.setInvitation(null);
    this.setData({
      needsJoin: error.code === 'consumer_membership_required',
      error: error.message || '暂时无法读取活动邀请。',
    });
  },

  setInvitation(invitation) {
    const status = invitation && invitation.status;
    this.setData({
      invitation: invitation ? invitationView(invitation) : null,
      replyTitle:
        {
          confirmed: '我们已为您预留席位',
          tentative: '已记录您的回复',
          declined: '期待下次相见',
          waitlist: '已为您登记候补',
        }[status] || '',
      draftStatus: replies.some((reply) => reply.value === status) ? status : 'confirmed',
      companion: status === 'confirmed' && invitation.companion_count === 1,
      editingReply: Boolean(invitation?.can_respond && (status !== 'confirmed' || this.focusReply)),
    });
  },

  editReply() {
    if (this.data.invitation?.can_respond)
      this.setData({ editingReply: true }, () => wx.pageScrollTo({ scrollTop: 9999, duration: 200 }));
  },

  chooseReply(event) {
    if (this.data.saving || !this.data.invitation?.can_respond) return;
    const draftStatus = event.currentTarget.dataset.status;
    if (!replies.some((reply) => reply.value === draftStatus)) return;
    dirty(this);
    this.setData({
      draftStatus,
      companion: draftStatus === 'confirmed' && this.data.companion,
      error: '',
    });
  },

  changeCompanion(event) {
    if (this.data.saving || this.data.draftStatus !== 'confirmed') return;
    dirty(this);
    this.setData({ companion: Boolean(event.detail.value), error: '' });
  },

  async submitReply() {
    const { invitation, draftStatus, companion, saving } = this.data;
    if (!invitation || !invitation.can_respond || !draftStatus || saving) return;
    const generation = this.generation;
    this.setData({ saving: true, error: '' });
    try {
      const updated = await saveRsvp(invitation.id, draftStatus, companion ? 1 : 0);
      if (this.generation !== generation) return;
      this.setInvitation(updated);
      dirty(this, false);
      if (invitation.status === 'invited') {
        const app = getApp().globalData;
        app.pendingInvites = Math.max(0, (app.pendingInvites || 0) - 1);
      }
      this.setData({ receipt: true });
    } catch (error) {
      if (this.generation !== generation) return;
      if (error.code === 'rsvp_closed') {
        dirty(this, false);
        try {
          const latest = await loadInvitation(invitation.id);
          if (this.generation !== generation) return;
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
