const { chinaDate, bookingTime } = require('./booking');

const defaultStoreLocation = { latitude: 22.542430, longitude: 114.105728 };

function serviceTime(startsAt, upcoming) {
  const timestamp = Date.parse(startsAt);
  if (!Number.isFinite(timestamp)) return '待公布';
  const [year, month, day] = chinaDate(timestamp).split('-');
  const prefix = upcoming && year === chinaDate().slice(0, 4) ? '' : year + ' 年 ';
  return prefix + Number(month) + ' 月 ' + Number(day) + ' 日' + (upcoming ? '　' + bookingTime(startsAt) : '');
}

function normalizePhone(value) {
  const phone = typeof value === 'string' ? value.replace(/[\s()-]/g, '') : '';
  return /^\+?\d{5,20}$/.test(phone) ? phone : '';
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function coordinate(value, limit) {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function storeNavigation(store) {
  if (!store) return null;
  const latitude = coordinate(store.latitude, 90);
  const longitude = coordinate(store.longitude, 180);
  return latitude !== null && longitude !== null ? { latitude, longitude } : null;
}

function serviceRow(item, now, stores) {
  const timestamp = Date.parse(item.starts_at);
  const upcoming = item.status === 'confirmed' && timestamp > now;
  const advisorAvailable = upcoming && item.can_contact_advisor === true;
  const store = stores[item.store] || {};
  const contactable = upcoming && !advisorAvailable;
  const phone = contactable ? normalizePhone(item.store_phone) || normalizePhone(store.phone) : '';
  const address = contactable ? cleanText(item.store_address) || cleanText(store.address) : '';
  const hours = contactable ? cleanText(item.store_hours) || cleanText(store.hours) : '';
  const storeLocation = storeNavigation({ latitude: item.store_latitude, longitude: item.store_longitude }) || storeNavigation(store);
  const canContactStore = Boolean(contactable && (phone || address || storeLocation));
  const navigation = canContactStore ? storeLocation || defaultStoreLocation : null;
  return {
    ...item,
    key: 'service-' + item.id,
    type: 'service',
    place: item.store_name,
    label: item.service === 'visit' ? 'VISIT' : 'SERVICE',
    title: item.work_name ? item.service_name + ' · ' + item.work_name : item.service_name,
    when: serviceTime(item.starts_at, upcoming),
    where: upcoming && item.advisor_name ? item.store_name + ' · 顾问 ' + item.advisor_name : item.store_name,
    statusLabel: upcoming ? '已确认' : { completed: '已完成', cancelled: '已取消' }[item.status] || '已过预约时间',
    upcoming,
    timestamp,
    primaryLabel: advisorAvailable ? '联系顾问' : canContactStore ? '联系门店' : '',
    primaryUrl: advisorAvailable ? '/pages/advisor/index' : '',
    canContactStore,
    storePhone: phone,
    storeAddress: address,
    storeHours: hours,
    storeLatitude: navigation?.latitude ?? null,
    storeLongitude: navigation?.longitude ?? null,
    storeCanNavigate: Boolean(navigation),
    canEdit: upcoming && item.can_change === true,
  };
}

function visibleItems(services, tab, stores) {
  const now = Date.now();
  const upcoming = tab === 'upcoming';
  const storeMap = Array.isArray(stores) ? Object.fromEntries(stores.map((store) => [store.id, store])) : stores || {};
  return services
    .map((item) => serviceRow(item, now, storeMap))
    .filter((item) => item.upcoming === upcoming)
    .sort((first, second) => (upcoming ? first.timestamp - second.timestamp : second.timestamp - first.timestamp));
}

module.exports = { visibleItems, storeNavigation, defaultStoreLocation };
