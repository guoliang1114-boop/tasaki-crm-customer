const { getWorks } = require('../../lib/concierge');
const {
  bookingDays, bookingTime, chinaDate, createAppointment, loadAppointment,
  loadBookingOptions, loadSlots, rescheduleAppointment,
} = require('../../lib/booking');

const unselectedTime = { id: null, label: '请选择时间' };
const serviceDetails = { care: '约 30 分钟', restring: '约 1 小时 · 可留店', visit: '约 45 分钟', repair: '先检查再报价', resize: '先检查再报价' };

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
    editing: false,
    loading: true,
    needsJoin: false,
    loadError: '',
    error: '',
    changeClosed: false,
    stores: [],
    services: [],
    storeIndex: 0,
    serviceIndex: -1,
    today: '',
    date: '',
    days: [],
    slotCards: [],
    timeOptions: [unselectedTime],
    timeIndex: 0,
    slotsLoading: false,
    slotError: '',
    workName: '',
    works: [],
    workId: null,
    otherWork: false,
    note: '',
    saving: false,
  },

  onLoad(query = {}) {
    this.appointmentId = query.id;
    this.workId = query.work_id;
    this.requestedService = query.service;
    this.voucher = query.voucher;
    this.setData({
      editing: Boolean(this.appointmentId),
      voucherBound: Boolean(this.voucher),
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
      if (!existing && options.booking_enabled === false) {
        this.setData({ loadError: '在线预约暂未开放，请联系顾问代为预约。' });
        return;
      }
      if (!existing && options.works_enabled === false) {
        this.workId = null;
        this.setData({ works: [], workId: null, workName: '' });
      }
      if (existing && !existing.can_change) {
        this.setData({ loadError: '这条预约已无法改期，请返回查看预约记录。' });
        return;
      }
      const today = chinaDate();
      const date = existing ? chinaDate(Date.parse(existing.starts_at)) : '';
      const storeIndex = existing ? options.stores.findIndex((item) => item.id === existing.store) : 0;
      const serviceId = existing ? existing.service : this.requestedService;
      const serviceIndex = options.services.findIndex((item) => item.id === serviceId);
      const services = (existing && serviceIndex < 0
        ? [{ id: serviceId, name: existing.service_name || serviceId }]
        : options.services).map((service) => ({
          ...service, detail: service.duration || serviceDetails[service.id] || '',
          bringsWork: service.brings_work ?? service.id !== 'visit',
        }));
      const selectedService = services[serviceIndex];
      if (this.voucher && !selectedService) {
        this.setData({ loadError: '这项凭证服务暂时无法预约，请返回凭证查看。' });
        return;
      }
      if (!existing && !selectedService?.bringsWork) this.workId = null;
      this.existingSlot = existing?.slot;
      this.setData({
        stores: options.stores,
        services,
        storeIndex: Math.max(storeIndex, 0),
        serviceIndex: existing ? Math.max(serviceIndex, 0) : serviceIndex,
        today,
        date,
        days: bookingDays(today, date || today),
        workName: existing ? existing.work_name : selectedService?.bringsWork ? this.data.workName : '',
        note: existing ? existing.note || '' : '',
        workId: this.workId ? Number(this.workId) : null,
      });
      await this.refreshSlots();
      if (!existing && options.works_enabled !== false) {
        try {
          const works = await getWorks();
          if (!this.closed) this.setData({
            works: works.map((work) => ({ ...work, purchaseLabel: (work.purchase || '').split(' · ')[0] })),
          });
        } catch {
          // Work selection is optional. CRM still validates ownership at submission.
        }
      }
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
    const date = this.data.date;
    this.setData({ timeOptions: [unselectedTime], timeIndex: 0, slotCards: [], slotsLoading: Boolean(store && date), slotError: '' });
    if (!store || !date) return;
    try {
      const slots = await loadSlots(store.id, date);
      if (this.closed || fetchId !== this.latestSlotFetch) return;
      const cards = slots
        .filter((slot) => slot.id !== this.existingSlot)
        .map((slot) => ({ ...slot, label: bookingTime(slot.starts_at) }))
        .filter((slot) => slot.label);
      const choices = [unselectedTime, ...cards.filter((slot) => slot.available)];
      this.setData({ timeOptions: choices, slotCards: cards.map((slot) => ({
        ...slot, index: slot.available ? choices.findIndex((choice) => choice.id === slot.id) : 0,
      })) });
    } catch (error) {
      if (!this.closed && fetchId === this.latestSlotFetch) {
        this.setData({ slotError: error.message || '暂时无法读取预约时段。' });
      }
    } finally {
      if (!this.closed && fetchId === this.latestSlotFetch) this.setData({ slotsLoading: false });
    }
  },

  chooseService(event) {
    const serviceIndex = Number(event.detail.value);
    if (!this.voucher && !this.data.editing && !this.data.saving && this.data.services[serviceIndex]) {
      const service = this.data.services[serviceIndex];
      if (!service.bringsWork) this.workId = null;
      this.setData({
        serviceIndex, error: '',
        ...(!service.bringsWork ? { workId: null, workName: '', otherWork: false } : {}),
      });
    }
  },

  tapService({ currentTarget }) { this.chooseService({ detail: { value: currentTarget.dataset.index } }); },

  chooseStore(event) {
    const storeIndex = Number(event.detail.value);
    if (this.data.saving || !this.data.stores[storeIndex] || storeIndex === this.data.storeIndex) return;
    this.setData({ storeIndex, error: '' });
    return this.refreshSlots();
  },

  chooseCalendarDate(event) {
    const date = event.detail.value;
    if (this.data.saving || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
      || date < this.data.today || date === this.data.date) return;
    this.setData({ date, error: '', days: bookingDays(this.data.today, date) });
    return this.refreshSlots();
  },

  tapDate({ currentTarget }) { return this.chooseCalendarDate({ detail: { value: currentTarget.dataset.date } }); },

  chooseTime(event) {
    const timeIndex = Number(event.detail.value);
    if (!this.data.saving && !this.data.slotsLoading && this.data.timeOptions[timeIndex]) {
      this.setData({ timeIndex, error: '' });
    }
  },

  tapTime({ currentTarget }) { this.chooseTime({ detail: { value: currentTarget.dataset.index } }); },

  chooseWork({ currentTarget }) {
    if (this.data.editing || this.data.saving) return;
    const id = currentTarget.dataset.id;
    const work = this.data.works.find((item) => item.id === Number(id));
    const selected = work && work.id !== this.data.workId ? work : null;
    this.workId = selected?.id || null;
    this.setData({ workId: this.workId, workName: selected?.name || '', otherWork: id === 'other' && !this.data.otherWork });
  },

  writeNote(event) {
    if (!this.data.saving) this.setData({ note: event.detail.value });
  },

  async advance() {
    if (this.data.saving) return;
    const { services, serviceIndex, timeOptions, timeIndex, storeIndex, stores, note } = this.data;
    const store = stores[storeIndex];
    const service = services[serviceIndex];
    const slot = timeOptions[timeIndex];
    if (!store || !slot?.id || !service || this.data.slotsLoading || this.data.changeClosed) return;
    this.setData({ saving: true, error: '' });
    try {
      if (this.appointmentId) {
        await rescheduleAppointment(this.appointmentId, slot.id);
      } else {
        await createAppointment({
          voucher: this.voucher,
          slot: slot.id,
          service: service.id,
          work_id: this.workId,
          work_name: this.data.workName,
          note: note.trim(),
        });
      }
      if (this.closed) return;
      wx.showToast?.({ title: this.appointmentId ? '预约已改期' : '预约成功', icon: 'success' });
      this.openAppointments();
    } catch (error) {
      if (this.closed) return;
      if (error.code === 'booking_slot_unavailable' || error.code === 'booking_duplicate_time') {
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
    const previous = pages[pages.length - 2]?.route;
    if (previous === 'pages/appointments/index' || (this.voucher && ['pages/points/index', 'pages/benefit-ticket/index', 'pages/vouchers/index'].includes(previous))) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/appointments/index' });
    }
  },
});
