const { getMember, isBound } = require('../../lib/membership');

Component({
  data: { opening: false, error: '' },

  lifetimes: {
    detached() {
      this.openAttempt = (this.openAttempt || 0) + 1;
    },
  },

  pageLifetimes: {
    hide() {
      this.openAttempt = (this.openAttempt || 0) + 1;
      if (this.data.opening) this.setData({ opening: false });
    },
  },

  methods: {
    async openInvitations() {
      if (this.data.opening) return;
      const attempt = this.openAttempt = (this.openAttempt || 0) + 1;
      this.setData({ opening: true, error: '' });
      try {
        const member = await getMember();
        if (this.openAttempt !== attempt) return;
        const url = isBound(member) ? '/pages/invite/index' : '/pages/join/index?next=invite';
        await new Promise((resolve, reject) => wx.navigateTo({ url, success: resolve, fail: reject }));
      } catch (error) {
        if (this.openAttempt === attempt) {
          this.setData({ error: error.message || '暂时无法打开活动邀请，请重试。' });
        }
      } finally {
        if (this.openAttempt === attempt) this.setData({ opening: false });
      }
    },
  },
});
