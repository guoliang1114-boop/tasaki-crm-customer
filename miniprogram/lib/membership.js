const { read, write } = require('./storage');
const { configured, request } = require('./transport');

const key = 'member';
const defaultSubscriptions = { appointment: false, activity: false, order: false, marketing: false };
const preferenceLabels = ['珍珠', '钻石', '彩色宝石', '樱花金', '黄金', '婚嫁', '礼赠', '高级珠宝'];
const demoPolicy = {
  version: 'preview',
  title: '演示隐私说明',
  body: '本地演示使用虚构会员资料，只在当前设备保存体验结果。请在个人资料中使用示例信息。正式服务以发布后的会员条款和隐私政策为准。',
};

function guest() {
  return {
    status: 'guest', name: '', phone_masked: '', birthday: null,
    preferences: [], anniversaries: [], benefits: [], subscriptions: { ...defaultSubscriptions },
  };
}

function isBound(member) {
  return ['prospect', 'member'].includes(member.status);
}

function demoMember() {
  return read(key, guest());
}

function enrollDemo(agreed) {
  if (configured || !agreed) throw new Error('请阅读并同意演示隐私说明。');
  const current = demoMember();
  if (isBound(current)) return current;
  return write(key, {
    ...guest(),
    status: 'member',
    name: '陈女士',
    phone_masked: '138 **** 5678',
    birthday: '1990-03-12',
    preferences: ['珍珠', '礼赠'],
    anniversaries: [{ title: '结婚纪念日', date: '2020-12-10' }],
    benefits: [
      { id: 1, name: '生日礼遇', description: '演示礼遇，向您致以生日祝福' },
      { id: 2, name: '新品优先鉴赏', description: '演示礼遇，新系列鉴赏体验' },
      { id: 3, name: '珍珠项链养护', description: '演示礼遇，珍爱您的珠宝作品' },
    ],
  });
}

async function getMember() {
  return configured ? request('/api/customer/me/') : demoMember();
}

async function saveProfile(profile) {
  if (configured) return request('/api/customer/profile/', { method: 'POST', data: profile });
  const member = demoMember();
  if (!isBound(member)) throw new Error('请先完成体验入会。');
  return write(key, { ...member, ...profile });
}

async function saveSubscriptions(preferences) {
  if (configured) return request('/api/customer/subscriptions/', { method: 'POST', data: preferences });
  const member = demoMember();
  if (!isBound(member)) throw new Error('请先完成体验入会。');
  return write(key, { ...member, subscriptions: { ...defaultSubscriptions, ...member.subscriptions, ...preferences } });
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

module.exports = { dateToday, defaultSubscriptions, demoPolicy, enrollDemo, formatMonthDay, getMember, isBound, preferenceLabels, saveProfile, saveSubscriptions };
