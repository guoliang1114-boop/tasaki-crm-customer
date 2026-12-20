const { formatStart } = require('./events');
const { chinaDate, bookingTime } = require('./booking');
function serviceTime(startsAt, upcoming) {
  const timestamp = Date.parse(startsAt);
  if (!Number.isFinite(timestamp)) return '待公布';
  const [year, month, day] = chinaDate(timestamp).split('-');
  const prefix = upcoming && year === chinaDate().slice(0, 4) ? '' : year + ' 年 ';
  return prefix + Number(month) + ' 月 ' + Number(day) + ' 日' + (upcoming ? '　' + bookingTime(startsAt) : '');
}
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
    place: item.store_name,
    label: item.service === 'visit' ? 'VISIT' : 'SERVICE',
    title: item.work_name ? item.service_name + ' · ' + item.work_name : item.service_name,
    when: serviceTime(item.starts_at, upcoming),
    where: upcoming && item.advisor_name ? item.store_name + ' · 顾问 ' + item.advisor_name : item.store_name,
    statusLabel: upcoming ? '已确认' : { completed: '已完成', cancelled: '已取消' }[item.status] || '已过预约时间',
    upcoming,
    timestamp,
    primaryLabel: advisorAvailable ? '联系顾问' : storePhone ? '致电门店' : '',
    primaryUrl: advisorAvailable ? '/pages/advisor/index' : '',
    storePhone,
    canEdit: upcoming && item.can_change === true,
  };
}

function eventRow(item, now) {
  const timestamp = Date.parse(item.starts_at);
  const active = item.status === 'confirmed' && !['closed', 'cancelled', 'completed'].includes(item.event_status);
  const checkInOpen =
    active && item.can_check_in === true && Number.isFinite(timestamp) && chinaDate(timestamp) === chinaDate(now);
  const upcoming = active && (timestamp > now || checkInOpen);
  const canReply = upcoming && timestamp > now && item.can_respond === true;
  const detailUrl = item.is_companion ? `/pages/friend-invite/index?pass=${item.id}` : `/pages/invite/index?id=${item.id}`;
  const count = (item.companion_count || 0) + (item.links?.registered_companions || 0);
  const companions = count ? ' · 携伴 ' + count + ' 位' : '';
  const previewWhen = formatStart(item.starts_at, !upcoming);
  return {
    key: 'event-' + item.id,
    type: 'event',
    place: item.store,
    label: upcoming ? 'PRIVATE VIEWING' : 'EVENT',
    title: item.title,
    previewWhen,
    when: previewWhen + companions,
    where: item.store,
    statusLabel: upcoming ? '已确认' : { attended: '已出席', no_show: '未出席' }[item.status] || '活动已结束',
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
  return services
    .map((item) => serviceRow(item, now))
    .concat(confirmedEvents.map((item) => eventRow(item, now)))
    .filter((item) => item.upcoming === upcoming)
    .sort((first, second) => (upcoming ? first.timestamp - second.timestamp : second.timestamp - first.timestamp));
}

module.exports = { visibleItems };
