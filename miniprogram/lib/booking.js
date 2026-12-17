const { localData, request } = require('./transport');
const { readPreview, writePreview } = require('./storage');

const appointmentsPath = '/api/customer/appointments/';
const demoStorage = 'service-appointments';
const demoStores = [
  { id: 1, name: '上海恒隆广场精品店' },
  { id: 2, name: '上海国金中心精品店' },
];
const demoServices = [
  { id: 'visit', name: '到店鉴赏' },
  { id: 'care', name: '保养清洁' },
  { id: 'restring', name: '珍珠项链重穿' },
  { id: 'repair', name: '维修' },
  { id: 'resize', name: '尺寸调整' },
];
const demoTimes = ['11:00', '13:00', '14:30', '16:00', '17:30', '19:00'];
const dayLength = 24 * 60 * 60 * 1000;
const chinaOffset = 8 * 60 * 60 * 1000;

function chinaDate(timestamp = Date.now()) {
  return new Date(timestamp + chinaOffset).toISOString().slice(0, 10);
}

function bookingDays(today, selected) {
  const end = Date.parse(today + 'T00:00:00Z') + 6 * dayLength;
  const start = Date.parse(selected + 'T00:00:00Z') > end ? selected : today;
  const first = Date.parse(start + 'T00:00:00Z');
  return Array.from({ length: 7 }, (_, index) => {
    const value = new Date(first + index * dayLength);
    return { date: value.toISOString().slice(0, 10), weekday: '周' + '日一二三四五六'[value.getUTCDay()], day: value.getUTCDate(), month: value.getUTCMonth() + 1 };
  });
}

function bookingId(value) {
  const id = Number(value);
  if (!/^[1-9][0-9]*$/.test(String(value)) || !Number.isSafeInteger(id)) {
    throw new Error('预约链接无效。');
  }
  return id;
}

function bookingTime(startsAt) {
  const timestamp = Date.parse(startsAt);
  if (!Number.isFinite(timestamp)) return '';
  return new Date(timestamp + chinaOffset).toISOString().slice(11, 16);
}

function demoSlotId(store, day, index) {
  return Number(day.replace(/-/g, '')) * 1000 + 100 * store + index;
}

function demoAppointment(id, service, store, day, index, values = {}) {
  return {
    id,
    service,
    service_name: demoServices.find((option) => option.id === service).name,
    store: store.id,
    store_name: store.name,
    slot: demoSlotId(store.id, day, index),
    starts_at: day + 'T' + demoTimes[index] + ':00+08:00',
    status: 'confirmed',
    work_id: null,
    work_name: '',
    note: '',
    advisor_name: '王瑶',
    ...values,
  };
}

function demoAppointments() {
  const stored = readPreview(demoStorage, null);
  if (Array.isArray(stored)) return stored;
  const seeds = [
    demoAppointment(1, 'care', demoStores[0], chinaDate(Date.now() + 3 * dayLength), 1, { work_name: 'balance 项链' }),
    demoAppointment(2, 'visit', demoStores[0], chinaDate(Date.now() - 15 * dayLength), 0, { status: 'completed' }),
    demoAppointment(3, 'repair', demoStores[1], chinaDate(Date.now() - 92 * dayLength), 0, { status: 'completed' }),
  ];
  return writePreview(demoStorage, seeds);
}

function demoView(appointment) {
  return {
    ...appointment,
    can_change: appointment.status === 'confirmed' && Date.parse(appointment.starts_at) > Date.now(),
  };
}

function findDemoAppointment(value) {
  const id = bookingId(value);
  const appointment = demoAppointments().find((item) => item.id === id);
  if (!appointment) throw new Error('这条预约暂时无法查看。');
  return demoView(appointment);
}

function demoSlot(store, day, index) {
  const id = demoSlotId(store, day, index);
  const startsAt = day + 'T' + demoTimes[index] + ':00+08:00';
  const occupied = demoAppointments().some((item) => item.slot === id && item.status === 'confirmed');
  return {
    id,
    starts_at: startsAt,
    available: index !== 2 && !occupied && Date.parse(startsAt) > Date.now(),
  };
}

function findDemoSlot(value) {
  const id = bookingId(value);
  const encoded = String(Math.floor(id / 1000));
  const day = encoded.slice(0, 4) + '-' + encoded.slice(4, 6) + '-' + encoded.slice(6);
  const store = demoStores.find((item) => item.id === Math.floor((id % 1000) / 100));
  const index = id % 100;
  if (!store || !demoTimes[index] || encoded.length !== 8) throw new Error('这个时段暂时无法预约。');
  return { ...demoSlot(store.id, day, index), store, day, index };
}

async function loadBookingOptions() {
  if (!localData) return request('/api/customer/booking/options/');
  return { stores: demoStores, services: demoServices };
}

async function loadSlots(store, day) {
  const storeId = bookingId(store);
  if (!localData) {
    const result = await request(`/api/customer/booking/slots/?store=${storeId}&date=${encodeURIComponent(day)}`);
    if (!result || !Array.isArray(result.slots)) throw new Error('暂时无法读取预约时段。');
    return result.slots;
  }
  return demoTimes.map((_, index) => demoSlot(storeId, day, index));
}

async function appointmentFeed() {
  if (localData) return { appointments: demoAppointments().map(demoView), features: {} };
  const result = await request(appointmentsPath + '?features=1');
  if (!Array.isArray(result?.appointments)) throw new Error('暂时无法读取预约记录。');
  return result;
}

async function listAppointments() {
  if (localData) return demoAppointments().map(demoView);
  const result = await request(appointmentsPath);
  if (!result || !Array.isArray(result.appointments)) throw new Error('暂时无法读取预约记录。');
  return result.appointments;
}

async function loadAppointment(value) {
  const id = bookingId(value);
  if (!localData) return request(`${appointmentsPath}${id}/`);
  return findDemoAppointment(id);
}

async function createAppointment(input) {
  const data = { service: input.service, slot: bookingId(input.slot), note: input.note || '' };
  if (input.voucher) data.voucher = bookingId(input.voucher);
  if (input.work_id) data.work_id = bookingId(input.work_id);
  if (!localData) return request(appointmentsPath, { method: 'POST', data });
  const slot = findDemoSlot(data.slot);
  const records = demoAppointments();
  const repeated = records.find((item) => item.slot === slot.id && item.status === 'confirmed'
    && item.service === data.service && item.work_id === (data.work_id || null) && item.note === data.note);
  if (repeated) return demoView(repeated);
  if (!slot.available) throw new Error('这个时段已不可选，请重新选择。');
  const id = Math.max(0, ...records.map((item) => item.id)) + 1;
  const appointment = demoAppointment(id, data.service, slot.store, slot.day, slot.index, {
    work_id: data.work_id || null,
    work_name: data.work_id ? input.work_name || '' : '',
    note: data.note,
  });
  writePreview(demoStorage, records.concat(appointment));
  return demoView(appointment);
}

function saveDemoAppointment(appointment) {
  writePreview(demoStorage, demoAppointments().map((item) => item.id === appointment.id ? appointment : item));
  return demoView(appointment);
}

async function rescheduleAppointment(value, slotValue) {
  const id = bookingId(value);
  const slot = bookingId(slotValue);
  if (!localData) return request(`${appointmentsPath}${id}/reschedule/`, { method: 'POST', data: { slot } });
  const appointment = findDemoAppointment(id);
  if (!appointment.can_change) throw new Error('这条预约已无法改期。');
  if (appointment.slot === slot) return appointment;
  const destination = findDemoSlot(slot);
  if (!destination.available) throw new Error('这个时段已不可选，请重新选择。');
  return saveDemoAppointment({
    ...appointment,
    slot,
    store: destination.store.id,
    store_name: destination.store.name,
    starts_at: destination.starts_at,
  });
}

async function cancelAppointment(value) {
  const id = bookingId(value);
  if (!localData) return request(`${appointmentsPath}${id}/cancel/`, { method: 'POST' });
  const appointment = findDemoAppointment(id);
  if (appointment.status === 'cancelled') return appointment;
  if (!appointment.can_change) throw new Error('这条预约已无法取消。');
  return saveDemoAppointment({ ...appointment, status: 'cancelled' });
}

module.exports = {
  bookingDays,
  chinaDate, bookingTime, loadBookingOptions, loadSlots, listAppointments, appointmentFeed,
  loadAppointment, createAppointment, rescheduleAppointment, cancelAppointment,
};
