const { request } = require('../../lib/transport');
const { displayMember, getMember } = require('../../lib/membership');
const { validateCheckInCode } = require('../../lib/events');
const { drawQrCode } = require('../../lib/qr-canvas');

Page({
  data: { loading: true, error: '', member: null, hasCode: false, secondsLeft: 0 },

  onShow() { return this.load(); },
  onHide() { this.stop(); },
  onUnload() { this.stop(); },

  stop() {
    this.generation = (this.generation || 0) + 1;
    clearInterval(this.countdown);
  },

  async load() {
    this.stop();
    const generation = this.generation;
    this.setData({ loading: true, error: '', hasCode: false, secondsLeft: 0 });
    try {
      const member = await getMember();
      if (this.generation !== generation) return;
      this.setData({ member: null });
      if (member.status !== 'member') throw new Error('会员码仅向已绑定的会员开放。');
      this.setData({ member: displayMember(member) });
      const payload = await request('/api/customer/member-code/', { method: 'POST' });
      if (this.generation !== generation) return;
      const code = validateCheckInCode(payload, Date.now(), '会员码');
      this.setData({ loading: false, hasCode: true }, () => this.renderCode(code, generation));
    } catch (error) {
      if (this.generation === generation) this.setData({ loading: false, error: error.message || '暂时无法加载会员码。' });
    }
  },

  renderCode(code, generation) {
    this.createSelectorQuery().select('#member-code').fields({ node: true, size: true }).exec((results) => {
      if (this.generation !== generation) return;
      try {
        if (code.expiresAt <= Date.now()) return this.load();
        drawQrCode(results?.[0], code.matrix);
        const tick = () => {
          if (this.generation !== generation) return;
          const secondsLeft = Math.ceil((code.expiresAt - Date.now()) / 1000);
          if (secondsLeft <= 0) this.load();
          else if (this.data.secondsLeft !== secondsLeft) this.setData({ secondsLeft });
        };
        this.countdown = setInterval(tick, 500);
        tick();
      } catch {
        this.setData({ hasCode: false, error: '会员码暂时无法显示，请重试。' });
      }
    });
  },
});
