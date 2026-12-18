const { localData, request } = require('./transport');
const { dateToday, formatMonthDay } = require('./membership');
const { readPreview, writePreview } = require('./storage');

const endpoint = '/api/customer/gifts/';
const labels = { available: '待领取', waiting: '待到店领取', delivered: '已领取', expired: '已过期' };

// Only used with the existing isolated enrollment preview, scoped to its current account.
function previewGifts() {
  const stored = readPreview('gifts', null);
  const today = dateToday();
  if (stored) return stored.map(gift => gift.status !== 'delivered' && gift.until < today
    ? { ...gift, status: 'expired', date: gift.until } : gift);
  const after = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  const store = '上海恒隆广场精品店';
  return writePreview('gifts', [
    { id: 1, name: '珍珠首饰旅行盒', store, until: after(6), status: 'available' },
    { id: 2, name: '珠宝护理套装', store: '上海国金中心精品店', until: after(10), status: 'waiting', date: today },
    { id: 3, name: '节日限定丝巾', store, until: after(13), status: 'available' },
    { id: 4, name: '生日限定丝巾', store, until: after(-90), status: 'delivered', date: after(-95) },
  ]);
}

function giftView(gift) {
  const short = formatMonthDay(gift.until);
  const year = gift.until.slice(0, 4);
  const deadline = year + ' 年 ' + short;
  const date = gift.date || '';
  return {
    ...gift,
    label: labels[gift.status],
    deadline,
    untilLabel: year === dateToday().slice(0, 4) ? short : deadline,
    dateLabel: date.replace(/-/g, '.'),
    year: date.slice(0, 4),
  };
}

async function listGifts() {
  const rows = localData ? previewGifts() : (await request(endpoint)).gifts;
  if (!Array.isArray(rows)) throw new Error('暂时无法读取礼品。');
  return rows.map(giftView);
}

function activeGifts(rows) {
  return rows.filter(gift => ['available', 'waiting'].includes(gift.status));
}

async function confirmGift(id) {
  if (!localData) return giftView(await request(endpoint + id + '/confirm/', { method: 'POST' }));
  const rows = previewGifts();
  const gift = rows.find(item => item.id === id);
  if (gift?.status === 'waiting') return giftView(gift);
  if (gift?.status !== 'available') {
    throw Object.assign(new Error('礼品状态已更新，请刷新后查看。'), { code: 'gift_unavailable' });
  }
  const updated = { ...gift, status: 'waiting', date: dateToday() };
  writePreview('gifts', rows.map(item => item.id === id ? updated : item));
  return giftView(updated);
}

function giftHistory(rows) {
  return rows.filter(item => item.status !== 'available')
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .map((item, i, sorted) => ({ ...item, showYear: !i || sorted[i - 1].year !== item.year }));
}

module.exports = { listGifts, activeGifts, confirmGift, giftHistory };
