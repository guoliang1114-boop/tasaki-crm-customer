const path = '/api/customer/points/';

function displayNumber(value) {
  if (value == null) return '';
  const [int, decimal] = String(value).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimal ? grouped + '.' + decimal : grouped;
}

function displayDate(value, year = true) {
  if (!value) return '';
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})/, (_, y, m, d) =>
    (year ? y + ' 年 ' : '') + Number(m) + ' 月 ' + Number(d) + ' 日');
}

function growthView(data) {
  return {
    ...data,
    nextRewards: (data.next_rewards || []).filter(Boolean).join('、'),
    currentRewards: (data.rewards || []).filter(Boolean).join('、'),
  };
}

// The benefits projection does not calculate upgrade rules. Keep the current
// member's actual balance and level available if the rules service fails.
async function memberBasics(request, error) {
  if ([401, 403].includes(error?.status)) return null;
  try {
    const { level, balance } = await request(path + '?benefits=1');
    return { level: level || '', balance };
  } catch {
    return null;
  }
}

function displayCode(code, kind) {
  if (kind === '礼遇' && /^\d{6}$/.test(code)) return code.slice(0, 3) + ' ' + code.slice(3);
  return (code || '').replace(/(.{4})(?=.)/g, '$1 ');
}

function benefitRows(wallet) {
  // Existing vouchers remain accessible even when the catalogue stops accepting claims.
  if (wallet.features?.benefits === false) {
    return wallet.tickets.filter(t => t.kind === '礼遇' && ['待使用', '已使用'].includes(t.state)).map(ticket => ({
      id: ticket.id, name: ticket.name, ticket, detailUrl: ticketUrl(ticket.id), url: ticketUrl(ticket.id),
      status: ticket.state === '已使用' ? '已核销' : '待核销', expiry: displayDate(ticket.expires),
      remaining: 0, issuedOnly: true,
    }));
  }
  return (wallet.benefits || []).map(item => {
    const matching = wallet.tickets.filter(t => t.benefit_id === item.id);
    const ticket = matching.find(t => t.state === '待使用') || matching.find(t => t.state === '已使用');
    return {
      detailUrl: ticket ? ticketUrl(ticket.id) : '/pages/benefit-ticket/index?benefit=' + item.id,
      ...item, ticket, bookingEnabled: wallet.features?.booking !== false, pointsEnabled: wallet.points_enabled === true, expiry: displayDate(item.expires), url: ticket && ticketUrl(ticket.id),
      status: ticket ? (ticket.state === '已使用' ? '已核销' : '待核销') : '待领取',
      personal: item.yearly_limit ? Math.max(0, item.yearly_limit - item.used) : null,
    };
  });
}

function confirmClaim(item, onConfirm) {
  wx.showModal({
    title: '领取' + item.name,
    content: (item.yearly_limit ? '本年度剩余 ' + item.personal + ' 次。' : '') + (item.pointsEnabled ? '无需积分，' : '') + '领取后请出示凭证。' + (item.service && item.bookingEnabled !== false ? '可直接到店或提前预约。' : '可直接到店使用。'),
    confirmText: '确认领取', cancelText: '取消',
    success: result => { if (result.confirm) onConfirm(); },
  });
}

function ticketUrl(id) {
  return '/pages/benefit-ticket/index?id=' + id;
}

function settlement(ticket, balance, points = 0) {
  const cents = Math.round(ticket.amount * 100);
  const limit = Math.max(0, Math.min(Math.floor(balance / ticket.rate),
    Math.floor(cents * ticket.cap / 10000)) * ticket.rate);
  const invalid = !Number.isInteger(points) || points < 0 || points > limit || points % ticket.rate !== 0;
  if (invalid) return { ...ticket, limit, limitText: displayNumber(limit), invalid, points };
  const discount = points / ticket.rate;
  const net = cents - discount * 100;
  return {
    ...ticket, points, limit, limitText: displayNumber(limit), invalid, discount, net: (net / 100).toFixed(2),
    expected: ticket.earn ? Math.floor(net / (100 * ticket.earn)) : null,
  };
}

function entryRow(entry) {
  return {
    ...entry,
    amountText: (entry.delta > 0 ? '+' : '') + displayNumber(entry.delta),
    dateText: displayDate(entry.date),
  };
}

function receiptRow(ticket) {
  const names = { 待收款: '待门店收款', 已取消: '查看已取消结算', 已支付: '查看抵扣结果', 已退款: '查看退款结果' };
  return {
    ...ticket,
    orderLabel: names[ticket.state] || '查看结算',
    codeText: displayCode(ticket.code, ticket.kind),
    pointsText: displayNumber(ticket.points),
    costText: displayNumber(ticket.points),
    returnedText: displayNumber(ticket.returned),
    expiry: displayDate(ticket.expires),
    usedAt: displayDate(ticket.verified_at),
    url: ticket.kind === '礼遇' ? ticketUrl(ticket.id) : '/pages/points/index?order=' + ticket.id,
    discount: ticket.rate ? ticket.points / ticket.rate : null,
    expected: ticket.earn ? Math.floor(Math.round(ticket.paid * 100) / (100 * ticket.earn)) : null,
  };
}

module.exports = { path, growthView, memberBasics, displayNumber, displayDate, displayCode, entryRow, receiptRow, benefitRows, confirmClaim, ticketUrl, settlement };
