const { configured } = require('../../lib/transport');
const { cancelAppointment, listAppointments } = require('../../lib/booking');
const { formatStart, loadInvitations } = require('../../lib/events');

function serviceRow(item, now) {
  const timestamp = Date.parse(item.starts_at);
  const upcoming = item.status === 'confirmed' && timestamp > now;
  return {
    ...item,
    key: 'service-' + item.id,
    type: 'service',
    label: item.service === 'visit' ? '到店' : '服务',
    title: item.work_name ? item.service_name + ' · ' + item.work_name : item.service_name,
    when: formatStart(item.starts_at),
    where: item.advisor_name ? item.store_name + ' · 顾问 ' + item.advisor_name : item.store_name,
    statusLabel: upcoming ? '已确认' : ({ completed: '已完成', cancelled: '已取消' }[item.status] || '已过预约时间'),
    upcoming,
    timestamp,
    primaryLabel: '联系顾问',
    primaryUrl: '/pages/advisor/index',
  };
}

function eventRow(item, now) {
  const timestamp = Date.parse(item.starts_at);
  const upcoming = item.status === 'confirmed' && (timestamp > now || item.can_check_in);
  const companions = item.companion_count ? ' · 携伴 1 位' : '';
  return {
    key: 'event-' + item.id,
    type: 'event',
    label: '活动',
    title: item.title,
    when: formatStart(item.starts_at) + companions,
    where: item.store,
    statusLabel: upcoming ? '已确认' : item.status === 'attended' ? '已出席' : '活动已结束',
    upcoming,
    timestamp,
    primaryLabel: item.can_check_in ? '查看签到码' : '查看活动',
    primaryUrl: item.can_check_in ? `/pages/checkin/index?id=${item.id}` : `/pages/invite/index?id=${item.id}`,
  };
}

function visibleItems(services, invitations, tab) {
  const now = Date.now();
  const upcoming = tab === 'upcoming';
  const confirmedEvents = invitations.filter((item) => ['confirmed', 'attended', 'no_show'].includes(item.status));
  return services.map((item) => serviceRow(item, now)).concat(confirmedEvents.map((item) => eventRow(item, now)))
    .filter((item) => item.upcoming === upcoming)
    .sort((first, second) => upcoming ? first.timestamp - second.timestamp : second.timestamp - first.timestamp);
}

Page({
  data: {
    demo: !configured,
    tab: 'upcoming',
    loading: true,
    needsJoin: false,
    error: '',
    eventError: '',
    cancelError: '',
    cancelling: null,
    items: [],
  },

  onShow() {
    return this.load();
  },

  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onUnload() {
    this.closed = true;
  },

  async load() {
    if (this.data.cancelling) return;
    const cycle = this.loadCycle = (this.loadCycle || 0) + 1;
    this.setData({ loading: true, needsJoin: false, error: '', eventError: '' });
    try {
      const [services, eventResult] = await Promise.all([
        listAppointments(),
        loadInvitations().then((invitations) => ({ invitations })).catch(() => ({
          invitations: [],
          error: '活动预约暂时无法显示。',
        })),
      ]);
      if (this.closed || this.loadCycle !== cycle) return;
      this.services = services;
      this.invitations = eventResult.invitations;
      this.setData({ eventError: eventResult.error || '' });
      this.updateItems();
    } catch (error) {
      if (!this.closed && this.loadCycle === cycle) this.setData({
        error: error.message || '暂时无法读取预约记录。',
        needsJoin: error.code === 'consumer_membership_required',
      });
    } finally {
      if (!this.closed && this.loadCycle === cycle) this.setData({ loading: false });
    }
  },

  selectTab(event) {
    const tab = event.currentTarget.dataset.tab;
    if (tab !== 'upcoming' && tab !== 'history') return;
    this.setData({ tab, cancelError: '' });
    this.updateItems();
  },

  updateItems() {
    this.setData({ items: visibleItems(this.services || [], this.invitations || [], this.data.tab) });
  },

  async cancelBooking(event) {
    if (this.data.cancelling || this.data.loading) return;
    const id = Number(event.currentTarget.dataset.id);
    if (!this.data.items.some((item) => item.type === 'service' && item.id === id && item.can_change)) return;
    this.setData({ cancelling: id, cancelError: '' });
    try {
      const approved = await new Promise((resolve) => wx.showModal({
        title: '取消预约',
        content: '取消后，这个时段将释放给其他客户。',
        cancelText: '保留预约',
        confirmText: '确认取消',
        success: (answer) => resolve(answer.confirm),
        fail: () => resolve(false),
      }));
      if (!approved || this.closed) return;
      const cancelled = await cancelAppointment(id);
      if (this.closed) return;
      this.services = this.services.map((item) => item.id === id ? cancelled : item);
      this.updateItems();
      wx.showToast?.({ title: '已取消，可在历史中查看', icon: 'none' });
    } catch (error) {
      if (!this.closed) this.setData({ cancelError: error.message || '暂时无法取消预约。' });
    } finally {
      if (!this.closed) this.setData({ cancelling: null });
    }
  },
});
