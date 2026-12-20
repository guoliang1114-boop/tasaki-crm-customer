const { dirty, leave, back, formNavigation } = require('../../lib/form-navigation');
const { defaultEventCover, invitationView, loadInvitation, loadInvitations, saveRsvp } = require('../../lib/events');
const { getMember, getSubscriptionTemplates, requestSubscriptionAuth } = require('../../lib/membership');

const { renderLetter } = require('../../lib/invitation-art');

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
    companion: 0,
    editingReply: false,
  },

  onLoad(query = {}) {
    wx.hideShareMenu?.();
    this.invitationId = query.id || '';
    this.focusReply = query.reply === '1';
    // Pre-fetch template ids on load; consent is requested synchronously on RSVP submit.
    getSubscriptionTemplates().then((templates) => { this.templates = templates; }).catch(() => { this.templates = {}; });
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
    if (this.data.saving) return;
    this.setData({ adjusting: false, cancelling: false, receipt: false, sharing: false, poster: '', shareError: '' });
  },
  showCode() {
    this.closeSheet();
    wx.navigateTo({ url: '/pages/checkin/index?id=' + this.data.invitation.id });
  },
  useDefaultCover({ currentTarget }) {
    const { id, src } = currentTarget.dataset;
    const invitation = this.data.invitation;
    if (invitation?.id === id && invitation.cover === src && src !== defaultEventCover) {
      this.setData({ 'invitation.cover': defaultEventCover });
    }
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
    const view = invitation && invitationView(invitation);
    // Full reservations no longer receive a friend token.
    const eligible = status === 'confirmed' && view.can_respond && !view.ended &&
      !view.is_companion && view.companion_limit > 0;
    const friendsFull = eligible && view.confirmed > 0 && view.companion_count === 0;
    const canInvite = eligible && view.companion_count > 0 && Boolean(view.links?.friend);
    const minimum = view?.confirmed || 0;
    const cancelled = status === 'declined' && minimum > 0;
    const limit = view?.companion_limit ?? 1;
    this.setData({
      invitation: view, friendsFull, canInvite,
      counts: Array.from({ length: Math.max(1, limit - minimum + 1) }, (_, i) => i + minimum),
      ...(canInvite ? {} : {
        sharing: friendsFull && Boolean(this.data.sharing || this.data.poster),
        poster: '', card: '', shareError: '',
      }),
      replyTitle: cancelled ? '您已取消参加' : {
          confirmed: '我们已为您预留席位',
          tentative: '已记录您的回复',
          declined: '期待下次相见',
          waitlist: '已为您登记候补',
        }[status] || '',
      draftStatus: replies.some((reply) => reply.value === status) ? status : 'confirmed',
      companion: status === 'confirmed' ? view.total : minimum,
      editingReply: Boolean(invitation?.can_respond && ((!cancelled && status !== 'confirmed') || this.focusReply)),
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
      companion: draftStatus === 'confirmed' ? this.data.companion : this.data.invitation.confirmed,
      error: '',
    });
  },

  changeCompanion(event) {
    if (this.data.saving || this.data.draftStatus !== 'confirmed') return;
    dirty(this);
    this.setData({ companion: this.data.counts[Number(event.detail.value)], error: '' });
  },

  async shareFriends() {
    if (this.data.saving) return;
    if (this.data.friendsFull) {
      this.setData({ receipt: false, sharing: true });
      return;
    }
    if (this.data.drawing || !this.data.canInvite) return;
    this.setData({ adjusting: false, cancelling: false, receipt: false, sharing: true, shareError: '', drawing: true, card: '' });
    try {
      this.setData({ card: await renderLetter(this, this.data.invitation, 'card') });
    } catch (err) {
      this.setData({ shareError: err.message, shareRetry: 'card' });
    } finally { this.setData({ drawing: false }); }
  },

  retryShare() {
    return this.data.shareRetry === 'poster' ? this.makePoster() : this.shareFriends();
  },

  onShareAppMessage() {
    const { invitation: item, card } = this.data;
    if (!this.data.canInvite || !item?.links?.friend || !card) return { title: 'TASAKI', path: '/pages/events/index' };
    return {
      title: '邀您一同赴约｜' + item.startLabel.replace(/（周.）/, ' ') + ' · ' + item.store,
      path: '/pages/friend-invite/index?token=' + item.links.friend, imageUrl: card,
    };
  },

  async makePoster() {
    if (!this.data.canInvite || this.data.drawing) return;
    this.setData({ drawing: true, shareError: '' });
    try {
      const poster = await renderLetter(this, { ...this.data.invitation, host: this.data.memberName || this.data.invitation.host }, 'poster');
      if (this.data.canInvite && this.data.sharing) this.setData({ poster, sharing: false });
    } catch (err) {
      this.setData({ shareError: err.message, shareRetry: 'poster' });
    } finally { this.setData({ drawing: false }); }
  },

  savePoster() {
    wx.saveImageToPhotosAlbum({ filePath: this.data.poster,
      success: () => wx.showToast({ title: '已保存至相册' }),
      fail: () => this.setData({ shareError: '保存失败，请检查相册权限后重试。' }) });
  },

  sendPoster() {
    if (!wx.showShareImageMenu) return this.setData({ shareError: '请保存图片后发送给好友。' });
    wx.showShareImageMenu({ path: this.data.poster, fail: err => {
      if (!/cancel/.test(err.errMsg)) this.setData({ shareError: '分享失败，请重试。' });
    } });
  },

  adjustCount() { this.setData({ adjusting: true, companion: this.data.invitation.total, error: '' }); },
  cancelBooking() { this.setData({ cancelling: true, cancelState: 'declined', error: '' }); },
  confirmCancel() { return this.submitReply(this.data.cancelState); },

  async submitReply(override) {
    const { invitation, companion, saving } = this.data;
    const draftStatus = typeof override === 'string' ? override : this.data.draftStatus;
    if (!invitation || !invitation.can_respond || !draftStatus || saving) return;
    const generation = this.generation;
    if (invitation.status === 'confirmed' && draftStatus !== 'confirmed') {
      if (!this.data.cancelling) {
        this.setData({ cancelling: true, cancelState: draftStatus });
        return;
      }
    }
    // Ask for the one-time consent in the tap stack so the event-day WeChat notice can be delivered.
    if (!this.data.cancelling && !this.data.adjusting) requestSubscriptionAuth(['activity'], this.templates);
    this.setData({ saving: true, error: '' });
    try {
      const reserved = Math.max(0, companion - invitation.confirmed);
      const updated = await saveRsvp(invitation.id, draftStatus, reserved);
      if (this.generation !== generation) return;
      this.setInvitation(updated);
      dirty(this, false);
      if (invitation.status === 'invited') {
        const app = getApp().globalData;
        app.pendingInvites = Math.max(0, (app.pendingInvites || 0) - 1);
      }
      const cancelled = this.data.cancelling && draftStatus === 'declined';
      this.setData({ receipt: !this.data.adjusting && !cancelled, adjusting: false, cancelling: false });
      if (cancelled) this.setData({ editingReply: false, replyTitle: '您已取消参加' });
    } catch (error) {
      if (this.generation !== generation) return;
      if (['rsvp_closed', 'registered_companions', 'registration_closed'].includes(error.code)) {
        this.setData({ adjusting: false, cancelling: false });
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
      if (error.code === 'capacity_reached' && error.remaining > 0 && invitation.confirmed) {
        const max = invitation.confirmed + error.remaining - 1;
        this.setData({ error: '本场余位不足，最多可携伴 ' + max + ' 位（含已确认好友）。' });
      } else {
        this.setData({ error: error.message || '回执未提交，请稍后重试。' });
      }
    } finally {
      if (this.generation === generation) this.setData({ saving: false });
    }
  },
});
