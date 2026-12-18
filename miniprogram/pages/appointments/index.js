const { getMember, isBound } = require('../../lib/membership');
const { localData } = require('../../lib/transport');
const { visibleItems } = require('../../lib/appointment-rows');
const { cancelAppointment, listAppointments } = require('../../lib/booking');
const { loadInvitations } = require('../../lib/events');
const { getServiceRecords } = require('../../lib/concierge');
const { syncMemberTabBar, setTabSheet } = require('../../lib/member-tab');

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
    const { globalData } = getApp();
    this.targetKey = globalData.appointmentTarget;
    globalData.appointmentTarget = null;
    if (this.targetKey) this.setData({ tab: 'upcoming' });
    syncMemberTabBar(this);
    return this.load();
  },

  onHide() {
    this.targetKey = null;
  },

  onReady() {
    syncMemberTabBar(this);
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
    const cycle = (this.loadCycle = (this.loadCycle || 0) + 1);
    setTabSheet(this, '', { loading: true, needsJoin: false, error: '', recordError: '', serviceRecords: [] });
    try {
      if (localData && !isBound(await getMember())) {
        if (!this.closed && this.loadCycle === cycle) this.setData({ needsJoin: true, items: [] });
        return;
      }
      const [appointments, invitations, records] = await Promise.allSettled([
        listAppointments(),
        loadInvitations(),
        getServiceRecords(),
      ]);
      if (this.closed || this.loadCycle !== cycle) return;
      this.services = appointments.value || [];
      this.invitations = invitations.value || [];
      this.setData({
        recordError: records.status === 'rejected' ? records.reason.message || '暂时无法读取门店服务记录。' : '',
        serviceRecords: records.value || [],
        eventError: invitations.status === 'rejected' ? '活动预约暂时无法读取。' : '',
      });
      if (appointments.status === 'rejected') throw appointments.reason;
      this.updateItems();
    } catch (error) {
      if (!this.closed && this.loadCycle === cycle)
        this.setData({
          error: error.message || '暂时无法读取预约记录。',
          needsJoin: error.code === 'consumer_membership_required',
        });
    } finally {
      if (!this.closed && this.loadCycle === cycle)
        this.setData({ loading: false }, () => this.locateAppointment(cycle));
    }
  },

  locateAppointment(cycle) {
    const key = this.targetKey;
    if (!key || this.closed || this.loadCycle !== cycle || this.data.error || this.data.needsJoin) return;
    if (key.startsWith('event-') && this.data.eventError) return;
    const index = this.data.items.findIndex((item) => item.key === key);
    if (index <= 0) this.targetKey = null;
    if (index < 0) {
      wx.showToast({ title: '该预约已不在即将到来的列表中', icon: 'none' });
      return;
    }
    if (index === 0) return wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    // 以首张卡片的位置为基准，避开不同机型的自定义导航栏。
    const query = this.createSelectorQuery();
    query.select('.card').boundingClientRect();
    query.select('#appointment-' + key).boundingClientRect();
    query.exec(([first, target]) => {
      if (this.closed || this.loadCycle !== cycle || this.targetKey !== key) return;
      this.targetKey = null;
      if (!first || !target) return;
      wx.pageScrollTo({ scrollTop: target.top - first.top, duration: 0 });
    });
  },

  selectTab(event) {
    const tab = event.currentTarget.dataset.tab;
    if (!['upcoming', 'history'].includes(tab)) return;
    this.targetKey = null;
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

  showRecords() {
    setTabSheet(this, 'records');
  },
  closeSheet() {
    if (!this.data.cancelling) setTabSheet(this, '', { cancelError: '', selected: null });
  },
  askCancel({ currentTarget }) {
    setTabSheet(this, 'cancel', { selected: this.data.items[currentTarget.dataset.index], cancelError: '' });
  },
  async cancelBooking() {
    if (this.data.cancelling || this.data.loading) return;
    const id = this.data.selected?.id;
    if (
      !this.data.items.some(
        (item) => item.type === 'service' && item.id === id && item.canEdit && item.timestamp > Date.now(),
      )
    )
      return this.setData({ cancelError: '已过取消时间，请刷新预约。' });
    this.setData({ cancelling: id, cancelError: '' });
    try {
      const cancelled = await cancelAppointment(id);
      if (this.closed) return;
      setTabSheet(this, '', { selected: null });
      this.services = this.services.map((item) => (item.id === id ? cancelled : item));
      this.updateItems();
      wx.showToast?.({ title: '已取消，可在历史中查看', icon: 'none' });
    } catch (error) {
      if (!this.closed) this.setData({ cancelError: error.message || '暂时无法取消预约。' });
    } finally {
      if (!this.closed) this.setData({ cancelling: null });
    }
  },
});
