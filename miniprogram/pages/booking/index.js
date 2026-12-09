const { configured } = require('../../lib/transport');
const { formatStart } = require('../../lib/events');
const {
  bookingDays, bookingTime, chinaDate, createAppointment, loadAppointment,
  loadBookingOptions, loadSlots, rescheduleAppointment,
} = require('../../lib/booking');

function linkedName(value) {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value).slice(0, 120);
  } catch {
    return value.slice(0, 120);
  }
}

Page({
  data: {
    demo: !configured,
    step: 1,
    editing: false,
    loading: true,
    needsJoin: false,
    loadError: '',
    error: '',
    changeClosed: false,
    stores: [],
    services: [],
    storeIndex: 0,
    service: '',
    today: '',
    date: '',
    days: [],
    slots: [],
    slotId: null,
    slotsLoading: false,
    slotError: '',
    workName: '',
    note: '',
    advisorName: '',
    saving: false,
    review: null,
    result: null,
  },

  onLoad(query = {}) {
    this.appointmentId = query.id;
    this.workId = query.work_id;
    this.requestedService = query.service;
    this.setData({
      editing: Boolean(this.appointmentId),
      workName: this.workId ? linkedName(query.work_name) : '',
    });
    return this.load();
  },

  onShow() {
    if (this.data.needsJoin) return this.load();
  },

  onUnload() {
    this.closed = true;
  },

  async load() {
    if (this.booting) return;
    this.booting = true;
    this.setData({ loading: true, loadError: '', needsJoin: false });
    try {
      const [options, existing] = await Promise.all([
        loadBookingOptions(),
        this.appointmentId ? loadAppointment(this.appointmentId) : null,
      ]);
      if (this.closed) return;
      if (existing && !existing.can_change) {
        this.setData({ loadError: '这条预约已无法改期，请返回查看预约记录。' });
        return;
      }
      const today = chinaDate();
      const date = existing ? chinaDate(Date.parse(existing.starts_at)) : today;
      const storeIndex = existing ? options.stores.findIndex((item) => item.id === existing.store) : 0;
      const defaultService = options.services[0]?.id || '';
      const preferredService = options.services.find((item) => item.id === this.requestedService)?.id;
      this.existingSlot = existing?.slot;
      this.setData({
        stores: options.stores,
        services: options.services,
        storeIndex: Math.max(storeIndex, 0),
        service: existing ? existing.service : preferredService || defaultService,
        today,
        date,
        days: bookingDays(date),
        workName: existing ? existing.work_name : this.data.workName,
        note: existing ? existing.note || '' : '',
        advisorName: existing ? existing.advisor_name || '' : '',
      });
      await this.refreshSlots();
    } catch (error) {
      if (!this.closed) this.setData({
        loadError: error.message || '暂时无法读取预约信息。',
        needsJoin: error.code === 'consumer_membership_required',
      });
    } finally {
      this.booting = false;
      if (!this.closed) this.setData({ loading: false });
    }
  },

  async refreshSlots() {
    const fetchId = this.latestSlotFetch = (this.latestSlotFetch || 0) + 1;
    const store = this.data.stores[this.data.storeIndex];
    this.setData({ slots: [], slotId: null, slotsLoading: Boolean(store), slotError: '' });
    if (!store) return;
    try {
      const slots = await loadSlots(store.id, this.data.date);
      if (this.closed || fetchId !== this.latestSlotFetch) return;
      this.setData({
        slots: slots.map((slot) => {
          const existing = slot.id === this.existingSlot;
          return {
            ...slot,
            label: bookingTime(slot.starts_at),
            available: slot.available && !existing,
            reason: existing ? '原预约' : Date.parse(slot.starts_at) > Date.now() ? '已满' : '不可选',
          };
        }),
      });
    } catch (error) {
      if (!this.closed && fetchId === this.latestSlotFetch) {
        this.setData({ slotError: error.message || '暂时无法读取预约时段。' });
      }
    } finally {
      if (!this.closed && fetchId === this.latestSlotFetch) this.setData({ slotsLoading: false });
    }
  },

  chooseService(event) {
    const service = event.currentTarget.dataset.service;
    if (!this.data.editing && this.data.services.some((item) => item.id === service)) {
      this.setData({ service, error: '' });
    }
  },

  chooseStore(event) {
    const storeIndex = Number(event.detail.value);
    if (!this.data.stores[storeIndex] || storeIndex === this.data.storeIndex) return;
    this.setData({ storeIndex, error: '' });
    return this.refreshSlots();
  },

  chooseDay(event) {
    return this.selectDate(event.currentTarget.dataset.date);
  },

  chooseCalendarDate(event) {
    return this.selectDate(event.detail.value);
  },

  selectDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
      || date < this.data.today || date === this.data.date) return;
    const days = this.data.days.some((item) => item.date === date) ? this.data.days : bookingDays(date);
    this.setData({ date, days, error: '' });
    return this.refreshSlots();
  },

  chooseSlot(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (this.data.slots.some((item) => item.id === id && item.available)) this.setData({ slotId: id, error: '' });
  },

  writeNote(event) {
    this.setData({ note: event.detail.value });
  },

  back() {
    if (!this.data.saving) this.setData({ step: 1, error: '' });
  },

  async advance() {
    if (this.data.saving || this.data.step > 2) return;
    const { step, service, services, slots, slotId, storeIndex, stores, note } = this.data;
    const store = stores[storeIndex];
    const slot = slots.find((item) => item.id === slotId && item.available);
    if (!store || !slot || !service) return;
    if (step === 1) {
      this.setData({
        step: 2,
        error: '',
        review: {
          service: services.find((item) => item.id === service)?.name || service,
          store: store.name,
          time: formatStart(slot.starts_at),
        },
      });
      wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
      return;
    }
    this.setData({ saving: true, error: '' });
    try {
      const result = this.appointmentId
        ? await rescheduleAppointment(this.appointmentId, slot.id)
        : await createAppointment({
          slot: slot.id,
          service,
          work_id: this.workId,
          work_name: this.data.workName,
          note: note.trim(),
        });
      if (this.closed) return;
      this.setData({ step: 3, result: { ...result, time: formatStart(result.starts_at) } });
      wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this.closed) return;
      if (error.code === 'booking_slot_unavailable' || error.code === 'booking_duplicate_time') {
        this.setData({ step: 1 });
        await this.refreshSlots();
      }
      if (error.code === 'booking_change_closed') this.setData({ changeClosed: true });
      if (!this.closed) this.setData({ error: error.message || '预约暂时无法保存，请稍后重试。' });
    } finally {
      if (!this.closed) this.setData({ saving: false });
    }
  },

  openAppointments() {
    const pages = getCurrentPages();
    if (pages.length > 1 && pages[pages.length - 2].route === 'pages/appointments/index') {
      wx.navigateBack();
    } else {
      wx.redirectTo({ url: '/pages/appointments/index' });
    }
  },
});
