const { getMember, getSubscriptionTemplates, requestSubscriptionAuth } = require('../../lib/membership');
const { dirty, leave, back, formNavigation } = require('../../lib/form-navigation');
const { getWorks } = require('../../lib/concierge');
const {
  bookingDays,
  bookingTime,
  chinaDate,
  createAppointment,
  loadAppointment,
  loadBookingOptions,
  loadSlots,
  rescheduleAppointment,
} = require('../../lib/booking');

const unselectedTime = { id: null, label: '请选择时间' };
const order = ['visit', 'care', 'repair', 'resize', 'restring'];
function label(date, today) {
  const [year, month, day] = date.split('-');
  return (year === today.slice(0, 4) ? '' : year + ' 年 ') + Number(month) + ' 月 ' + Number(day) + ' 日';
}
function calendar(date, delta = 0) {
  const [y, m] = date.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1 + delta, 1));
  const year = start.getUTCFullYear(),
    month = start.getUTCMonth() + 1;
  const prefix = start.toISOString().slice(0, 7);
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array.from({ length: count }, (_, i) => ({
    day: i + 1,
    date: prefix + '-' + String(i + 1).padStart(2, '0'),
  }));
  return { year, month, cells, offset: (start.getUTCDay() + 6) % 7, date: prefix + '-01' };
}
function linkedName(value) {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value).slice(0, 120);
  } catch {
    return value.slice(0, 120);
  }
}

Page({
  ...formNavigation,
  goBack() {
    leave(this, () => back('appointments'));
  },
  openWorks() {
    this.setData({ sheet: 'works' });
  },
  openCalendar() {
    this.setData({ sheet: 'calendar', month: calendar(this.data.date) });
  },
  moveMonth({ currentTarget }) {
    this.setData({ month: calendar(this.data.month.date, Number(currentTarget.dataset.delta)) });
  },
  closeSheet() {
    this.setData({ sheet: '' });
  },
  previous() {
    if (!this.data.saving) {
      this.setData({ step: 0, error: '' });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    }
  },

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
    step: 0,
    weekdays: [...'一二三四五六日'],
    note: '',
    saving: false,
  },

  onLoad(query = {}) {
    this.appointmentId = query.id;
    this.workId = query.work_id;
    this.requestedService = query.service;
    this.setData({
      editing: Boolean(this.appointmentId),
      workName: this.workId ? linkedName(query.work_name) : '',
    });
    // Pre-fetch template ids on load; consent itself must be requested synchronously on submit.
    getSubscriptionTemplates().then((templates) => { this.templates = templates; }).catch(() => { this.templates = {}; });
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
      const [options, existing, member] = await Promise.all([
        loadBookingOptions(),
        this.appointmentId ? loadAppointment(this.appointmentId) : null,
        getMember().catch(() => null),
      ]);
      if (this.closed) return;
      if (existing && !existing.can_change) {
        this.setData({ loadError: '这条预约已无法改期，请返回查看预约记录。' });
        return;
      }
      const today = chinaDate();
      const date = existing ? chinaDate(Date.parse(existing.starts_at)) : today;
      options.services.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      const storeIndex = existing ? options.stores.findIndex((item) => item.id === existing.store) : 0;
      const serviceId = existing ? existing.service : this.requestedService || 'care';
      const serviceIndex = options.services.findIndex((item) => item.id === serviceId);
      const services = (
        existing && serviceIndex < 0 ? [{ id: serviceId, name: existing.service_name || serviceId }] : options.services
      ).map((service) => ({
        ...service,
        bringsWork: service.brings_work ?? service.id !== 'visit',
      }));
      const selectedService = services[serviceIndex];
      if (!existing && !selectedService?.bringsWork) this.workId = null;
      this.existingSlot = existing?.slot;
      this.setData({
        stores: options.stores,
        advisor: member?.advisor || null,
        dateLabel: label(date, today),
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
      if (!existing) {
        try {
          const works = await getWorks();
          if (!this.closed)
            this.setData({
              works,
            });
        } catch {
          if (!this.closed) this.setData({ worksError: true });
        }
      }
    } catch (error) {
      if (!this.closed)
        this.setData({
          loadError: error.message || '暂时无法读取预约信息。',
          needsJoin: error.code === 'consumer_membership_required',
        });
    } finally {
      this.booting = false;
      if (!this.closed) this.setData({ loading: false });
    }
  },

  async retryWorks() {
    try {
      this.setData({ works: await getWorks(), worksError: false });
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    }
  },
  async refreshSlots() {
    const fetchId = (this.latestSlotFetch = (this.latestSlotFetch || 0) + 1);
    const store = this.data.stores[this.data.storeIndex];
    const date = this.data.date;
    this.setData({
      timeOptions: [unselectedTime],
      timeIndex: 0,
      slotCards: [],
      slotsLoading: Boolean(store && date),
      slotError: '',
    });
    if (!store || !date) return;
    try {
      const slots = await loadSlots(store.id, date);
      if (this.closed || fetchId !== this.latestSlotFetch) return;
      const cards = slots
        .filter((slot) => slot.id !== this.existingSlot)
        .map((slot) => ({ ...slot, label: bookingTime(slot.starts_at) }))
        .filter((slot) => slot.label);
      const choices = [unselectedTime, ...cards.filter((slot) => slot.available)];
      this.setData({
        timeOptions: choices,
        slotCards: cards.map((slot) => ({
          ...slot,
          index: slot.available ? choices.findIndex((choice) => choice.id === slot.id) : 0,
        })),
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
    const serviceIndex = Number(event.detail.value);
    if (!this.data.editing && !this.data.saving && this.data.services[serviceIndex]) {
      const service = this.data.services[serviceIndex];
      if (!service.bringsWork) this.workId = null;
      dirty(this);
      this.setData({
        serviceIndex,
        error: '',
        ...(!service.bringsWork ? { workId: null, workName: '' } : {}),
      });
    }
  },

  tapService({ currentTarget }) {
    this.chooseService({ detail: { value: currentTarget.dataset.index } });
  },

  chooseStore(event) {
    const storeIndex = Number(event.detail.value);
    if (this.data.saving || !this.data.stores[storeIndex] || storeIndex === this.data.storeIndex) return;
    dirty(this);
    this.setData({ storeIndex, error: '' });
    return this.refreshSlots();
  },

  chooseCalendarDate(event) {
    const date = event.detail.value;
    if (
      this.data.saving ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      date < this.data.today ||
      date === this.data.date
    )
      return;
    dirty(this);
    this.setData({
      date,
      dateLabel: label(date, this.data.today),
      error: '',
      days: bookingDays(this.data.today, date),
    });
    return this.refreshSlots();
  },

  tapDate({ currentTarget }) {
    this.closeSheet();
    return this.chooseCalendarDate({ detail: { value: currentTarget.dataset.date } });
  },

  chooseTime(event) {
    const timeIndex = Number(event.detail.value);
    if (!this.data.saving && !this.data.slotsLoading && this.data.timeOptions[timeIndex]) {
      dirty(this);
      this.setData({ timeIndex, error: '' });
    }
  },

  tapTime({ currentTarget }) {
    this.chooseTime({ detail: { value: currentTarget.dataset.index } });
  },

  chooseWork({ currentTarget }) {
    if (this.data.editing || this.data.saving) return;
    const id = currentTarget.dataset.id;
    const work = this.data.works.find((item) => item.id === Number(id));
    dirty(this);
    this.workId = work?.id || null;
    this.setData({ workId: this.workId, workName: work?.name || '', sheet: '' });
  },

  writeNote(event) {
    if (!this.data.saving) {
      dirty(this);
      this.setData({ note: event.detail.value });
    }
  },

  async advance() {
    if (this.data.saving) return;
    const { services, serviceIndex, timeOptions, timeIndex, storeIndex, stores, note } = this.data;
    const store = stores[storeIndex];
    const service = services[serviceIndex];
    const slot = timeOptions[timeIndex];
    if (!store || !slot?.id || !service || this.data.slotsLoading || this.data.changeClosed) return;
    if (!this.data.step) {
      this.setData({
        step: 1,
        error: '',
        schedule: this.data.dateLabel + '　' + slot.label,
        serviceTitle: service.name + (this.data.workName ? ' · ' + this.data.workName : ''),
      });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
      return;
    }
    if (this.data.step !== 1) return;
    // Ask for the one-time consent in the tap stack, before creating the appointment. This is what
    // lets the backend's "day-before" WeChat reminder actually reach the member (43101 otherwise).
    requestSubscriptionAuth(['appointment'], this.templates);
    this.setData({ saving: true, error: '' });
    try {
      if (this.appointmentId) {
        await rescheduleAppointment(this.appointmentId, slot.id);
      } else {
        await createAppointment({
          slot: slot.id,
          service: service.id,
          work_id: this.workId,
          work_name: this.data.workName,
          note: note.trim(),
        });
      }
      if (this.closed) return;
      dirty(this, false);
      this.setData({ step: 2 });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this.closed) return;
      if (error.code === 'booking_slot_unavailable' || error.code === 'booking_duplicate_time') {
        this.setData({ step: 0 });
        await this.refreshSlots();
        wx.showToast({ title: error.message || '请选择其他时段', icon: 'none' });
      }
      if (error.code === 'booking_change_closed') this.setData({ changeClosed: true });
      if (!this.closed) this.setData({ error: error.message || '预约暂时无法保存，请稍后重试。' });
    } finally {
      if (!this.closed) this.setData({ saving: false });
    }
  },
});
