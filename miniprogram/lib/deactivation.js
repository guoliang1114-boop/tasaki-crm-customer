// Account deactivation: the member asks to close the account and an administrator carries it out.
// The asset lists only inform the member; a failed lookup never blocks the request.
const { getMember, isBound } = require('./membership');
const { activeGifts, listGifts } = require('./gifts');
const { listAppointments } = require('./booking');
const { loadInvitations } = require('./events');
const { visibleItems } = require('./appointment-rows');
const { localData, request } = require('./transport');
const { read, write } = require('./storage');

const closurePath = '/api/customer/closure/';
const previewClosureKey = 'closure-request';
const previewDays = 15;

function dateLabel(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return match ? `${match[1]} 年 ${Number(match[2])} 月 ${Number(match[3])} 日` : '';
}

function previewClosure() {
  const requested = read(previewClosureKey, '');
  if (!requested) return { status: 'none', requested_at: null, due_at: null, upcoming_bookings: 0, open_services: 0 };
  const due = new Date(new Date(requested).getTime() + previewDays * 86400000);
  return {
    status: 'pending',
    requested_at: requested,
    due_at: Number.isNaN(due.getTime()) ? null : due.toISOString(),
    upcoming_bookings: 0,
    open_services: 0,
  };
}

function loadClosure() {
  return localData ? Promise.resolve(previewClosure()) : request(closurePath);
}

async function submitClosureRequest() {
  if (localData) {
    write(previewClosureKey, new Date().toISOString());
    return previewClosure();
  }
  return request(closurePath, { method: 'POST', data: { confirm: true, reason: '' } });
}

async function withdrawClosureRequest() {
  if (localData) {
    write(previewClosureKey, '');
    return previewClosure();
  }
  return request(closurePath, { method: 'DELETE' });
}

async function loadDeactivationSummary() {
  const [closure, member, gifts, services, invitations] = await Promise.allSettled([
    loadClosure(),
    getMember(),
    listGifts(),
    listAppointments(),
    loadInvitations(),
  ]);
  if (closure.status === 'rejected') throw closure.reason;
  if (member.status === 'rejected') throw member.reason;
  const profile = member.value;
  if (!profile || !isBound(profile)) {
    throw Object.assign(new Error('请先登录会员账号。'), { code: 'consumer_membership_required' });
  }
  const state = closure.value || {};
  const pendingGifts = gifts.status === 'fulfilled'
    ? activeGifts(gifts.value).map((gift) => ({
        id: gift.id,
        name: gift.name,
        deadline: '请于 ' + gift.untilLabel + '前到店领取',
      }))
    : [];
  const upcoming = visibleItems(
    services.status === 'fulfilled' ? services.value : [],
    invitations.status === 'fulfilled' ? invitations.value : [],
    'upcoming',
  ).slice(0, 4).map((item) => ({
    key: item.key,
    title: item.title,
    when: item.when,
    statusLabel: item.statusLabel,
  }));
  return {
    status: state.status === 'pending' ? 'pending' : 'none',
    requestedLabel: dateLabel(state.requested_at),
    dueLabel: dateLabel(state.due_at),
    openServices: Number(state.open_services) || 0,
    upcomingBookings: Number(state.upcoming_bookings) || 0,
    phoneMasked: profile.phone_masked || '',
    gifts: pendingGifts,
    appointments: upcoming,
    hasAssets: pendingGifts.length + upcoming.length > 0,
  };
}

module.exports = { loadDeactivationSummary, submitClosureRequest, withdrawClosureRequest };
