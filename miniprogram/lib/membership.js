const { read, write, readPreview, writePreview, setPreviewAccount } = require('./storage');
const { isSignedOut, localData, request, setSignedOut } = require('./transport');

const key = 'member';
const memberIdentityKey = 'crm-member-identity';
let memberIdentity = read(memberIdentityKey, null);
let openingSignIn;
const defaultSubscriptions = { appointment: false, activity: false, order: false, benefit: false, marketing: false };
const preferenceLabels = ['珍珠', '钻石', '彩色宝石', '樱花金', '黄金', '婚嫁', '礼赠', '高级珠宝'];
const demoPolicy = {
  version: 'preview',
  title: '隐私说明',
  body: '授权后可以使用会员服务。您可以在「我的」中管理个人资料和通知设置。',
};
const sampleBenefits = [
  { id: 1, name: '生日礼遇', redemption: 'store', description: '生日当月可向精品店了解礼遇' },
  { id: 2, name: '新品优先鉴赏', redemption: 'event', description: '预约鉴赏新系列作品' },
  { id: 3, name: '珍珠项链养护', redemption: 'service', description: '可预约精品店养护服务' },
];

function guest() {
  return {
    status: 'guest', name: '', phone_masked: '', birthday: null,
    preferences: [], anniversaries: [], benefits: [], subscriptions: { ...defaultSubscriptions },
  };
}

function isBound(member) {
  return ['prospect', 'member'].includes(member?.status);
}

function displayMember(member) {
  const since = /^(\d{4})-(\d{2})-\d{2}$/.exec(member.member_since || '');
  const store = typeof member.store === 'string' ? { name: member.store } : member.store || null;
  return {
    ...member,
    store,
    identity: member.status === 'member' ? 'TASAKI 会员' : 'TASAKI 客户',
    shortStore: (store?.name || '').replace(/精品店$/, ''),
    joined: since ? since[1] + ' 年 ' + Number(since[2]) + ' 月入会' : '',
    membership: [since ? '入会于 ' + since[1] + ' 年' : '', store?.name].filter(Boolean).join(' · '),
    label: [
      member.status === 'member' ? 'TASAKI 会员' : 'TASAKI 客户',
      store?.name,
      since ? `${since[1]} 年 ${Number(since[2])} 月入会` : '',
    ].filter(Boolean).join(' · '),
  };
}

async function getPrivacyPolicy() {
  const policy = localData ? demoPolicy : await request('/api/customer/privacy/current/', { anonymous: true });
  if (!policy?.version) throw new Error('会员协议正在准备中。');
  return policy;
}

function enteredPhone(phone) {
  const value = phone.trim();
  if (!value) throw new Error('请输入手机号。');
  return value;
}

function previewPhone(phone) {
  const compact = phone.replace(/[\s\-()]/g, '').replace(/^00/, '+');
  if (!/^\+?[0-9]{1,15}$/.test(compact)) throw new Error('请输入数字测试号码。');
  return compact.replace(/^\+86(?=1[0-9]{10}$)/, '');
}

async function sendPhoneCode(phone) {
  return request('/api/customer/phone/code/', { method: 'POST', data: { phone: enteredPhone(phone) } });
}

async function signInWithWechat() {
  const member = localData ? demoMember() : await request('/api/customer/me/', { restoreSession: true });
  setSignedOut(false);
  rememberMemberIdentity(isBound(member) ? member.wechat_identity_id : null);
  return member;
}

async function enrollWithPhone(phone, code, policyVersion, { profile } = {}) {
  phone = enteredPhone(phone);
  if (!/^[0-9]{4,8}$/.test(code)) throw new Error('请输入验证码。');
  if (!policyVersion) throw new Error('请阅读并同意隐私说明。');
  let member;
  if (localData) {
    if (code !== '6666') throw new Error('验证码不正确，请重新输入。');
    phone = previewPhone(phone);
    const account = previewAccountForPhone(phone);
    member = enrollPreviewMember(phone, account, profile);
    setPreviewAccount(account);
  } else {
    const data = { phone, sms_code: code, policy_version: policyVersion, ...(profile || {}) };
    member = await request('/api/customer/join/', { method: 'POST', data });
  }
  if (isBound(member) || member.status === 'pending') setSignedOut(false);
  if (isBound(member)) rememberMemberIdentity(member.wechat_identity_id);
  return member;
}

// A customer known from another of the brand's mini-programs (same unionid) signs in with consent only.
async function joinRecognized(policyVersion) {
  if (!policyVersion) throw new Error('请阅读并同意隐私说明。');
  const member = localData
    ? demoMember()
    : await request('/api/customer/join/recognized/', { method: 'POST', data: { policy_version: policyVersion } });
  if (isBound(member) || member.status === 'pending') setSignedOut(false);
  if (isBound(member)) rememberMemberIdentity(member.wechat_identity_id);
  return member;
}

function maskPhone(phone) {
  if (phone.length < 8) return '****' + (phone.length < 5 ? '' : phone.slice(-2));
  return phone.slice(0, 3) + ' **** ' + phone.slice(-4);
}

function previewAccountForPhone(phone) {
  const legacyPhone = read('preview-legacy-phone', '');
  if (legacyPhone) return legacyPhone === phone ? '' : phone;

  const legacyMember = read(key, null);
  if (isBound(legacyMember) && legacyMember.phone_masked === maskPhone(phone)) {
    write('preview-legacy-phone', phone);
    return '';
  }
  return phone;
}

function demoMember(account) {
  const member = readPreview(key, guest(), account);
  return member.status === 'member' ? { ...member, benefits: sampleBenefits } : member;
}

function enrollPreviewMember(phone, account, profile) {
  const current = demoMember(account);
  if (isBound(current)) return current;
  return writePreview(key, {
    ...guest(),
    status: 'member',
    name: profile?.name || '陈女士',
    phone_masked: maskPhone(phone),
    birthday: profile?.birthday || '1990-03-12',
    preferences: ['珍珠', '礼赠'],
    anniversaries: [{ title: '结婚纪念日', date: '2020-12-10' }],
    benefits: sampleBenefits,
  }, account);
}

function rememberMemberIdentity(id) {
  if (localData || id === undefined || memberIdentity === id) return;
  memberIdentity = id;
  try {
    write(memberIdentityKey, id);
  } catch {
    // A full storage quota should not prevent using the current session.
  }
}

function openSignInAfterBindingLost() {
  if (!openingSignIn) {
    openingSignIn = new Promise((resolve, reject) => {
      wx.reLaunch({
        url: '/pages/join/index',
        success() {
          rememberMemberIdentity(null);
          getApp().globalData.pendingInvites = 0;
          resolve();
        },
        fail() { reject(new Error('暂时无法打开登录注册页，请重试。')); },
      });
    }).finally(() => { openingSignIn = undefined; });
  }
  return openingSignIn;
}

async function getMember() {
  if (isSignedOut()) return guest();
  if (localData) return demoMember();
  const member = await request('/api/customer/me/');
  if (isBound(member)) rememberMemberIdentity(member.wechat_identity_id);
  // Closure deletes the old identity. An ordinary unlink keeps the same identity.
  else if (member.status === 'guest' && Number.isInteger(memberIdentity)
    && Number.isInteger(member.wechat_identity_id) && member.wechat_identity_id !== memberIdentity) {
    await openSignInAfterBindingLost();
  }
  return member;
}

function logoutMember() {
  setSignedOut(true);
  rememberMemberIdentity(null);
}

async function saveProfile(profile) {
  if (!localData) return request('/api/customer/profile/', { method: 'PATCH', data: profile });
  const member = demoMember();
  if (isSignedOut() || !isBound(member)) throw new Error('请先登录会员账号。');
  if (member.birthday && profile.birthday !== undefined && profile.birthday !== member.birthday) {
    throw Object.assign(new Error('生日设置后不可修改，如需更正请联系门店。'), { code: 'birthday_locked' });
  }
  return writePreview(key, { ...member, ...profile });
}

async function saveSubscriptions(preferences) {
  if (!localData) return request('/api/customer/subscriptions/', { method: 'PATCH', data: preferences });
  const member = demoMember();
  if (isSignedOut() || !isBound(member)) throw new Error('请先登录会员账号。');
  return writePreview(key, { ...member, subscriptions: { ...defaultSubscriptions, ...member.subscriptions, ...preferences } });
}

// Template IDs configured on the CRM 集成 page, used for wx.requestSubscribeMessage.
// Returns { appointment: '...', activity: '...' }; blank values mean not configured yet.
async function getSubscriptionTemplates() {
  if (localData) return { appointment: '', activity: '' };
  const result = await request('/api/customer/subscriptions/');
  return (result && result.templates) || {};
}

// Ask WeChat for the member's consent to receive subscription messages.
// `kinds` is a list of 'appointment' / 'activity'; `templates` is the pre-fetched id map from
// getSubscriptionTemplates(). Call this synchronously inside the user's tap handler: WeChat only
// honours wx.requestSubscribeMessage when it runs in the click call stack, so the ids must already
// be cached, never fetched here. Resolves true only when the member agreed to every configured id.
function requestSubscriptionAuth(kinds, templates) {
  const ids = kinds.map((kind) => (templates || {})[kind]).filter((id) => typeof id === 'string' && id.length > 0);
  if (!ids.length || typeof wx.requestSubscribeMessage !== 'function') return Promise.resolve(false);
  return new Promise((resolve) => {
    wx.requestSubscribeMessage({
      tmplIds: ids,
      success(res) {
        resolve(ids.every((id) => res[id] === 'accept'));
      },
      fail() {
        resolve(false);
      },
    });
  });
}

function formatMonthDay(date) {
  if (!date) return '';
  const parts = date.split('-');
  if (parts.length !== 3) return '';
  return Number(parts[1]) + ' 月 ' + Number(parts[2]) + ' 日';
}

function dateToday() {
  const today = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
}

function acceptRegistration(member) {
  if (member?.status !== 'member') throw new Error('未确认入会结果，请重试。');
  setSignedOut(false);
  rememberMemberIdentity(member.wechat_identity_id);
}

module.exports = { acceptRegistration, dateToday, defaultSubscriptions, displayMember, enrollWithPhone, formatMonthDay, getMember, getPrivacyPolicy, getSubscriptionTemplates, isBound, joinRecognized, logoutMember, preferenceLabels, requestSubscriptionAuth, saveProfile, saveSubscriptions, sendPhoneCode, signInWithWechat };
