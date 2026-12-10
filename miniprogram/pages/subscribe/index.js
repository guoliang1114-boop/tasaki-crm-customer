const { defaultSubscriptions, getMember, isBound, saveSubscriptions } = require('../../lib/membership');

const options = [
  { key: 'activity', label: '活动邀请', detail: '新品鉴赏会、私享活动' },
  { key: 'appointment', label: '预约提醒', detail: '预约确认、改期与到店提醒' },
  { key: 'benefit', label: '礼遇提醒', detail: '生日与纪念日礼遇开放时' },
  { key: 'marketing', label: '新品资讯', detail: '新系列发布' },
];

Page({
  data: {
    loading: true, error: '', saveError: '', saving: false, saved: false,
    editable: false, member: null, preferences: { ...defaultSubscriptions }, options,
  },

  onLoad() {
    return this.load();
  },

  onShow() {
    if (!this.data.loading && this.data.member && !this.data.editable) return this.load();
  },

  async load() {
    this.setData({ loading: true, error: '' });
    try {
      const member = await getMember();
      this.setData({ member, editable: isBound(member), preferences: { ...defaultSubscriptions, ...member.subscriptions } });
    } catch (error) {
      this.setData({ error: error.message || '通知偏好暂时无法加载。' });
    } finally {
      this.setData({ loading: false });
    }
  },

  async changePreference(event) {
    const { key } = event.currentTarget.dataset;
    if (!this.data.editable || this.data.saving || !Object.prototype.hasOwnProperty.call(defaultSubscriptions, key)) return;
    const { preferences } = this.data;
    const value = event.detail.value;
    this.setData({ preferences: { ...preferences, [key]: value }, saving: true, saved: false, saveError: '' });
    try {
      const updated = await saveSubscriptions({ [key]: value });
      this.setData({ preferences: { ...defaultSubscriptions, ...updated.subscriptions }, saved: true });
    } catch (error) {
      this.setData({ preferences, saveError: error.message || '偏好暂时无法保存，请重试。' });
    } finally {
      this.setData({ saving: false });
    }
  },
});
