const { request } = require('../../lib/transport');

const { displayNumber, growthView, memberBasics } = require('../../lib/member-wallet');

Page({
  data: { loading: true, error: '', points: false },
  onLoad(query) {
    const points = query.type === 'points';
    this.setData({ points });
    return this.load();
  },
  onUnload() { this.closed = true; },
  async onPullDownRefresh() {
    try { await this.load(); } finally { wx.stopPullDownRefresh(); }
  },
  async load() {
    if (this.pending) return;
    this.pending = true;
    this.setData({ loading: true, error: '' });
    try {
      const points = this.data.points;
      const data = await request('/api/customer/points/?' + (points ? 'policy' : 'grade') + '=1');
      if (this.closed) return;
      if (points && data.points_enabled === false) {
        this.setData({ pointsEnabled: false, policy: null });
        return wx.switchTab({ url: '/pages/home/index' });
      }
      if (points) wx.setNavigationBarTitle?.({ title: '积分规则' });
      if (!points) {
        data.spend = displayNumber(data.spend);
        data.gap = displayNumber(data.gap);
        for (const level of data.levels) {
          for (const threshold of level.thresholds) threshold.amount = displayNumber(threshold.amount);
        }
      }
      if (!this.closed) this.setData(points ? { pointsEnabled: true, policy: data.policy } : { growth: growthView(data) });
    } catch (err) {
      const basics = !this.data.points && !this.closed ? await memberBasics(request, err) : null;
      if (!this.closed) this.setData({
        error: err.message || '规则暂时无法读取。',
        fallbackLevel: basics?.level || '',
      });
    } finally {
      this.pending = false;
      if (!this.closed) this.setData({ loading: false });
    }
  },
});
