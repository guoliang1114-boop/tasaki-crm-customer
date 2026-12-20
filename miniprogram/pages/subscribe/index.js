const { defaultSubscriptions, getMember, getSubscriptionTemplates, isBound, requestSubscriptionAuth, saveSubscriptions } = require('../../lib/membership');

const options = [
  { key: 'appointment', group: '服务通知', label: '预约与到店提醒', detail: '预约确认、改期与前一日提醒' },
  { key: 'activity', label: '活动签到与回执', detail: '邀请函回执确认、活动当日提醒' },
  { key: 'order', label: '订单与售后进度', detail: '保养、维修进度更新' },
  { key: 'benefit', group: '礼遇与资讯', label: '生日与纪念日礼遇', detail: '专属礼遇领取提醒' },
  { key: 'marketing', label: '新品与活动邀请', detail: '新系列发布、品牌活动' },
];
const AUTH_KINDS = { appointment: 'appointment', activity: 'activity' };

Page({
  data: {
    loading: true,
    error: '',
    saveError: '',
    saving: false,
    saved: false,
    editable: false,
    member: null,
    preferences: { ...defaultSubscriptions },
    templates: {},
    options,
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
      const [member, templates] = await Promise.all([getMember(), getSubscriptionTemplates()]);
      this.setData({
        member,
        templates,
        editable: isBound(member),
        preferences: { ...defaultSubscriptions, ...member.subscriptions },
      });
    } catch (error) {
      this.setData({ error: error.message || '通知偏好暂时无法加载。' });
    } finally {
      this.setData({ loading: false });
    }
  },

  async changePreference(event) {
    const { key } = event.currentTarget.dataset;
    if (!this.data.editable || this.data.saving || !Object.prototype.hasOwnProperty.call(defaultSubscriptions, key))
      return;
    const { preferences, templates } = this.data;
    const value = event.detail.value;

    // For WeChat-delivered notices, opening the switch must also obtain the member's consent.
    // requestSubscribeMessage has to run synchronously in the tap stack, using the pre-fetched ids.
    if (value && AUTH_KINDS[key]) {
      const agreed = await requestSubscriptionAuth([AUTH_KINDS[key]], templates);
      if (!agreed) {
        wx.showToast({ title: '需同意微信通知授权', icon: 'none' });
        this.setData({ preferences, saved: false, saveError: '未获得微信通知授权，开关已还原。' });
        return;
      }
    }

    this.setData({ preferences: { ...preferences, [key]: value }, saving: true, saved: false, saveError: '' });
    try {
      const updated = await saveSubscriptions({ [key]: value });
      this.setData({ preferences: { ...defaultSubscriptions, ...updated.subscriptions }, saved: true });
    } catch (error) {
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
      this.setData({ preferences, saveError: error.message || '偏好暂时无法保存，请重试。' });
    } finally {
      this.setData({ saving: false });
    }
  },
});
