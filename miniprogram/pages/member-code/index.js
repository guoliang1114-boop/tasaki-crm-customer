const { request } = require('../../lib/transport');
const { displayMember, getMember } = require('../../lib/membership');
const { drawQrCode, isQrMatrix } = require('../../lib/qr-canvas');

Page({
  data: { loading: true, error: '', member: null, hasCode: false },

  onLoad() { return this.load(); },
  onUnload() { this.generation++; },

  async load() {
    const generation = this.generation = (this.generation || 0) + 1;
    this.setData({ loading: true, error: '', member: null, hasCode: false });
    try {
      const member = await getMember();
      if (this.generation !== generation) return;
      if (member.status !== 'member') throw new Error('会员码仅向已绑定的会员开放。');
      this.setData({ member: displayMember(member) });
      const payload = await request('/api/customer/member-code/', { method: 'POST' });
      if (this.generation !== generation) return;
      if (!isQrMatrix(payload?.matrix)) throw new Error('暂时无法加载会员码，请重试。');
      this.setData({ loading: false, hasCode: true }, () => this.renderCode(payload.matrix, generation));
    } catch (error) {
      if (this.generation === generation) this.setData({ loading: false, error: error.message || '暂时无法加载会员码。' });
    }
  },

  renderCode(matrix, generation) {
    this.createSelectorQuery().select('#member-code').fields({ node: true, size: true }).exec((results) => {
      if (this.generation !== generation) return;
      try {
        drawQrCode(results?.[0], matrix);
      } catch {
        this.setData({ hasCode: false, error: '会员码暂时无法显示，请重试。' });
      }
    });
  },
});
