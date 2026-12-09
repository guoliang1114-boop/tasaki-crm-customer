const { configured } = require('../../lib/transport');
const { defaultSubscriptions, getMember, isBound, saveSubscriptions } = require('../../lib/membership');

const groups = [
  {
    title: '服务通知',
    items: [
      { key: 'appointment', label: '预约与到店提醒', detail: '预约确认、改期与到店提醒' },
      { key: 'activity', label: '活动签到与回执', detail: '邀请函回执确认与活动提醒' },
      { key: 'order', label: '订单与售后进度', detail: '订单、保养与维修进度更新' },
    ],
  },
  {
    title: '礼遇与资讯',
    items: [
      { key: 'marketing', label: '礼遇与品牌资讯', detail: '生日与纪念日礼遇、新品发布与品牌活动' },
    ],
  },
];

Page({
  data: {
    demo: !configured, loading: true, error: '', saveError: '', saving: false, saved: false,
    editable: false, member: null, preferences: { ...defaultSubscriptions }, groups,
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
