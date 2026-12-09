const { configured, request } = require('./transport');
const { read, write } = require('./storage');

const invitationsPath = '/api/customer/invitations/';
const demoId = 1;
const demoKey = 'event-rsvp';
const replyLabels = {
  invited: '待回执',
  confirmed: '确认出席',
  tentative: '暂定',
  declined: '已婉拒',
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
  const reply = read(demoKey, {});
  const status = reply && ['confirmed', 'tentative', 'declined'].includes(reply.status)
    ? reply.status : 'invited';
  return {
    id: demoId,
    title: '珠韵华章 · 私享鉴赏会',
    starts_at: '2026-12-20T14:00:00+08:00',
    store: '上海恒隆广场门店',
    description: '诚邀您近距离鉴赏 TASAKI 珠宝作品，探索珍珠在当代设计中的不同表达。',
    status,
    companion_count: status === 'confirmed' && reply.companion_count === 1 ? 1 : 0,
    can_respond: true,
    can_check_in: status === 'confirmed',
  };
}

async function loadInvitations() {
  if (!configured) return [demoInvitation()];
  const result = await request(invitationsPath);
  if (!result || !Array.isArray(result.invitations)) throw new Error('暂时无法读取活动邀请。');
  return result.invitations.slice().sort((first, second) =>
    (Date.parse(second.starts_at) || 0) - (Date.parse(first.starts_at) || 0));
}

async function loadInvitation(value) {
  const id = invitationId(value);
  if (configured) return request(`${invitationsPath}${id}/`);
  if (id !== demoId) throw new Error('这条活动邀请暂时无法查看。');
  return demoInvitation();
}

async function saveRsvp(value, status, companions) {
  const id = invitationId(value);
  if (!['confirmed', 'tentative', 'declined'].includes(status)) throw new Error('请先选择回执。');
  const data = {
    status,
    companion_count: status === 'confirmed' && companions === 1 ? 1 : 0,
  };
  if (configured) return request(`${invitationsPath}${id}/rsvp/`, { method: 'POST', data });
  if (id !== demoId) throw new Error('这条活动邀请暂时无法查看。');
  write(demoKey, data);
  return demoInvitation();
}

function validateCheckInCode(result, now = Date.now()) {
  const matrix = result && result.matrix;
  const expiresAt = Date.parse(result && result.expires_at);
  if (
    !Array.isArray(matrix) || matrix.length < 21 || matrix.length > 185
    || !matrix.every((row) =>
      Array.isArray(row) && row.length === matrix.length && row.every((cell) => typeof cell === 'boolean'))
    || !Number.isFinite(expiresAt) || expiresAt <= now
  ) {
    throw new Error('签到码已失效，请重新获取。');
  }
  return { matrix, expiresAt };
}

async function loadCheckInCode(value) {
  const id = invitationId(value);
  if (!configured) throw new Error('本地演示无法生成签到码。');
  const result = await request(`${invitationsPath}${id}/check-in-code/`, { method: 'POST' });
  return validateCheckInCode(result);
}

function formatStart(value) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '待公布';
  const local = new Date(timestamp + 8 * 60 * 60 * 1000);
  const weekday = '日一二三四五六'[local.getUTCDay()];
  const hour = String(local.getUTCHours()).padStart(2, '0');
  const minute = String(local.getUTCMinutes()).padStart(2, '0');
  return `${local.getUTCFullYear()}年${local.getUTCMonth() + 1}月${local.getUTCDate()}日 周${weekday} ${hour}:${minute}`;
}

function invitationView(invitation) {
  return {
    ...invitation,
    startLabel: formatStart(invitation.starts_at),
    statusLabel: replyLabels[invitation.status] || '待确认',
  };
}

module.exports = {
  loadInvitations, loadInvitation, saveRsvp, loadCheckInCode, validateCheckInCode, formatStart, invitationView,
};
