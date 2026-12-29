const { localData, request } = require('./transport');
const { readPreview, writePreview } = require('./storage');
const { chinaDate } = require('./booking');
const { isQrMatrix } = require('./qr-canvas');

const invitationsPath = '/api/customer/invitations/';
const defaultEventCover = '/assets/v2/event-cover-default.jpg';
const demoId = 1;
const demoKey = 'event-rsvp';
const demoStart = '2026-12-20T14:00:00+08:00';
const replyLabels = {
  pending: '待回复',
  invited: '待回执',
  confirmed: '出席',
  tentative: '待定',
  declined: '婉拒',
  attended: '已签到',
  waitlist: '候补中',
  no_show: '活动已结束',
};

function invitationId(value) {
  const id = String(value);
  if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new Error('邀请链接无效。');
  }
  return Number(id);
}

function demoInvitation() {
  const reply = readPreview(demoKey, {});
  const status = reply && ['confirmed', 'tentative', 'declined'].includes(reply.status)
    ? reply.status : 'invited';
  const now = Date.now();
  return {
    id: demoId,
    title: '珠韵华章 · 私享鉴赏会',
    starts_at: demoStart,
    store: '上海恒隆广场门店',
    description: '诚邀您近距离鉴赏 TASAKI 珠宝作品，探索珍珠在当代设计中的不同表达。',
    status,
    companion_count: status === 'confirmed' ? reply.companion_count || 0 : 0,
    companion_limit: 3, reply_by: demoStart, host: '陈女士',
    can_respond: now < Date.parse(demoStart),
    can_check_in: status === 'confirmed' && chinaDate(now) === chinaDate(Date.parse(demoStart)),
  };
}

async function loadInvitations() {
  if (localData) return [demoInvitation()];
  const result = await request(invitationsPath);
  if (!result || !Array.isArray(result.invitations)) throw new Error('暂时无法读取活动邀请。');
  const passes = await loadGuestPasses().catch(() => []);
  const invitations = result.invitations.map(item => ({
    ...item, is_companion: passes.some(pass => pass.pass_id === item.id),
  }));
  return invitations.sort((first, second) =>
    (Date.parse(second.starts_at) || 0) - (Date.parse(first.starts_at) || 0));
}

async function loadInvitation(value) {
  const id = invitationId(value);
  if (!localData) return request(`${invitationsPath}${id}/`);
  if (id !== demoId) throw new Error('这条活动邀请暂时无法查看。');
  return demoInvitation();
}

async function saveRsvp(value, status, companions, companionFields = {}) {
  const id = invitationId(value);
  if (!['confirmed', 'tentative', 'declined'].includes(status)) throw new Error('请先选择回执。');
  const data = {
    ...companionFields,
    status,
    companion_count: status === 'confirmed' ? companions : 0,
  };
  if (!localData) return request(`${invitationsPath}${id}/rsvp/`, { method: 'POST', data });
  if (id !== demoId) throw new Error('这条活动邀请暂时无法查看。');
  if (!demoInvitation().can_respond) {
    throw Object.assign(new Error('活动回执已截止。'), { code: 'rsvp_closed' });
  }
  writePreview(demoKey, data);
  return demoInvitation();
}

function validateCheckInCode(result, now = Date.now(), label = '签到码') {
  const matrix = result && result.matrix;
  const expiresAt = Date.parse(result && result.expires_at);
  if (!isQrMatrix(matrix) || !Number.isFinite(expiresAt) || expiresAt <= now) {
    throw new Error(label + '已失效，请重新获取。');
  }
  return { matrix, expiresAt };
}

async function loadCheckInCode(value) {
  const id = invitationId(value);
  if (localData) throw new Error('现场签到码暂不可用。');
  const result = await request(`${invitationsPath}${id}/check-in-code/`, { method: 'POST' });
  return validateCheckInCode(result);
}

async function previewSelfCheckIn(token) {
  return request('/api/customer/check-in/self/', { method: 'POST', data: { token } });
}

async function confirmSelfCheckIn(token, event, selection = {}) {
  return request('/api/customer/check-in/self/', {
    method: 'POST', data: { token, event, confirm: true, ...selection },
  });
}

function formatStart(value, year = false) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '待公布';
  const local = new Date(timestamp + 8 * 60 * 60 * 1000);
  const weekday = '日一二三四五六'[local.getUTCDay()];
  const hour = String(local.getUTCHours()).padStart(2, '0');
  const minute = String(local.getUTCMinutes()).padStart(2, '0');
  return (year ? local.getUTCFullYear() + ' 年 ' : '') + `${local.getUTCMonth() + 1} 月 ${local.getUTCDate()} 日（周${weekday}）${hour}:${minute}`;
}

async function eventList() {
  const items = await loadInvitations();
  if (localData) return items;
  const pending = await request('/api/customer/event-passes/?pending=1');
  return items.concat(pending.filter(row => row.token).map(row => ({ ...row, id: 'pending-' + row.token, status: 'pending' })));
}

function loadGuestPasses() {
  return request('/api/customer/event-passes/');
}

function invitationView(invitation) {
  const [headline, ...rest] = (invitation.title || '').split(/\s*·\s*/);
  const ended = ['completed','closed','cancelled'].includes(invitation.event_status) ||
    (!invitation.can_check_in && Date.parse(invitation.starts_at) < Date.now());
  return {
    ...invitation,
    cover: (typeof invitation.cover_url === 'string' && invitation.cover_url.trim()) || defaultEventCover,
    total: (invitation.links?.registered_companions || 0) + (invitation.companion_count || 0),
    confirmed: invitation.links?.registered_companions || 0,
    deadline: formatStart(invitation.reply_by || invitation.reply_deadline || invitation.starts_at, true).replace(/（周.）/, ' '),
    friends: invitation.companions || invitation.friends || [],
    dateLine: chinaDate(Date.parse(invitation.starts_at)).replace(/-/g, '.') + '　' + formatStart(invitation.starts_at).slice(-5),
    headline, subtitle:rest.join(' · '), ended, fullTime:formatStart(invitation.starts_at,true),
    startLabel: formatStart(invitation.starts_at),
    statusLabel: replyLabels[invitation.status] || '待确认',
  };
}

function invitationGroups(invitations) {
  const items = invitations.map(invitationView);
  const withLink = (item) => ({
    ...item,
    url: item.token ? '/pages/friend-invite/index?token=' + item.token : item.is_companion ?
      '/pages/friend-invite/index?pass=' + item.id : '/pages/invite/index?id=' + item.id,
  });
  return {
    current: items.filter(item => !item.ended).reverse().map(withLink),
    history: items.filter(item => item.ended).map(withLink),
  };
}

module.exports = {
  eventList, invitationGroups, defaultEventCover,
  loadInvitations, loadInvitation, loadGuestPasses, saveRsvp, loadCheckInCode, previewSelfCheckIn, confirmSelfCheckIn,
  validateCheckInCode, formatStart, invitationView,
};
