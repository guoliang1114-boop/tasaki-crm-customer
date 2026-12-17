const { cancelAppointment, chinaDate, appointmentFeed } = require('../../lib/booking');
const { formatStart, loadInvitations } = require('../../lib/events');
const { getServiceRecords } = require('../../lib/concierge');
const { syncMemberTabBar } = require('../../lib/member-tab');

function serviceRow(item, now) {
  const timestamp = Date.parse(item.starts_at);
  const upcoming = item.status === 'confirmed' && timestamp > now;
  const advisorAvailable = upcoming && item.can_contact_advisor === true;
  const phone = typeof item.store_phone === 'string' ? item.store_phone.replace(/[\s()-]/g, '') : '';
  const storePhone = upcoming && !advisorAvailable && /^\+?\d{5,20}$/.test(phone) ? phone : '';
  return {
    ...item,
    key: 'service-' + item.id,
    type: 'service',
    label: item.voucher_kind ? (item.voucher_kind === '礼遇' ? '礼遇预约' : '兑换预约') : (item.service === 'visit' ? '到店' : '服务'),
    title: item.work_name ? item.service_name + ' · ' + item.work_name : item.service_name,
    when: formatStart(item.starts_at),
    where: item.advisor_name ? item.store_name + ' · 顾问 ' + item.advisor_name : item.store_name,
    statusLabel: upcoming ? '已确认' : ({ completed: '已完成', cancelled: '已取消' }[item.status] || '已过预约时间'),
    upcoming,
    timestamp,
    primaryLabel: advisorAvailable ? '联系顾问' : storePhone ? '联系门店' : '',
    primaryUrl: advisorAvailable ? '/pages/advisor/index' : '',
    storePhone,
    canEdit: upcoming && item.can_change === true,
  };
}

function eventRow(item, now) {
  const timestamp = Date.parse(item.starts_at);
  const active = item.status === 'confirmed' && item.event_status !== 'closed';
  const checkInOpen = active && item.can_check_in === true && Number.isFinite(timestamp)
    && chinaDate(timestamp) === chinaDate(now);
  const upcoming = active && (timestamp > now || checkInOpen);
  const canReply = upcoming && timestamp > now && item.can_respond === true;
  const detailUrl = `/pages/invite/index?id=${item.id}`;
  const companions = item.companion_count ? ' · 携伴 1 位' : '';
  return {
    key: 'event-' + item.id,
    type: 'event',
    label: '活动',
    title: item.title,
    when: formatStart(item.starts_at) + companions,
    where: item.store,
    statusLabel: upcoming ? '已确认' : ({ attended: '已出席', no_show: '未出席' }[item.status] || '活动已结束'),
    upcoming,
    timestamp,
    primaryLabel: upcoming ? (checkInOpen ? '查看签到码' : '查看活动') : '',
    primaryUrl: checkInOpen ? `/pages/checkin/index?id=${item.id}` : detailUrl,
    replyUrl: canReply ? detailUrl + '&reply=1' : '',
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
    tab: 'upcoming',
    loading: true,
    needsJoin: false,
    error: '',
    recordError: '',
    serviceRecords: [],
    cancelError: '',
    cancelling: null,
    items: [],
  },

  onShow() {
    syncMemberTabBar(this);
    return this.load();
  },

  onReady() { syncMemberTabBar(this); },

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
    this.setData({ loading: true, needsJoin: false, error: '', recordError: '', serviceRecords: [] });
    try {
      const feed = appointmentFeed();
      const [appointments, invitations, records] = await Promise.allSettled([feed, loadInvitations(),
        feed.then(result => result.features?.works === false ? [] : getServiceRecords())]);
      if (this.closed || this.loadCycle !== cycle) return;
      this.services = appointments.value?.appointments || [];
      const worksEnabled = appointments.value?.features?.works !== false;
      this.invitations = invitations.value || [];
      this.setData({
        worksEnabled, bookingEnabled: appointments.value?.features?.booking !== false,
        tab: !worksEnabled && this.data.tab === 'services' ? 'history' : this.data.tab,
        recordError: records.status === 'rejected' && records.reason.status !== 404 ? records.reason.message : '',
        serviceRecords: records.value || [],
      });
      if (appointments.status === 'rejected') throw appointments.reason;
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
    if (!['upcoming', 'history', 'services'].includes(tab)) return;
    this.setData({ tab, cancelError: '' });
    this.updateItems();
  },

  updateItems() {
    this.setData({ items: visibleItems(this.services || [], this.invitations || [], this.data.tab) });
  },

  callStore(event) {
    const id = Number(event.currentTarget.dataset.id);
    const item = this.data.items.find((row) => row.type === 'service' && row.id === id);
    if (item?.storePhone && item.timestamp > Date.now()) {
      wx.makePhoneCall({ phoneNumber: item.storePhone });
    }
  },

  async cancelBooking(event) {
    if (this.data.cancelling || this.data.loading) return;
    const id = Number(event.currentTarget.dataset.id);
    const item = this.data.items.find(row => row.type === 'service' && row.id === id);
    if (!item?.canEdit || item.timestamp <= Date.now()) return;
    this.setData({ cancelling: id, cancelError: '' });
    try {
      const approved = await new Promise((resolve) => wx.showModal({
        title: '取消预约',
        content: item.voucher_kind
          ? '只取消本次预约，不会取消' + (item.voucher_kind === '礼遇' ? '已领取的礼遇' : item.voucher_kind === '服务凭证' ? '已领取的服务' : '积分兑换') + '，凭证在有效期内仍可使用。'
          : '取消后，这个时段将释放给其他客户。',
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
