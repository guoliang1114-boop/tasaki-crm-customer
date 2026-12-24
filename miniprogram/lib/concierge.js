const { localData, request } = require('./transport');
const { storeNavigation, defaultStoreLocation } = require('./appointment-rows');

const categories = [
  { id: 'all', name: '全部' },
  { id: 'necklace', name: '项链' },
  { id: 'earrings', name: '耳环' },
  { id: 'ring', name: '戒指' },
  { id: 'bracelet', name: '手链／手镯' },
  { id: 'brooch', name: '胸针' },
  { id: 'other', name: '其他' },
];

const demoWorks = [
  { id: 1, name: 'balance 项链', series: 'balance', category: 'necklace', material: 'K18 黄金 · Akoya 珍珠', purchased_on: '2026-11-15', store: '恒隆广场' },
  { id: 2, name: 'balance plus 戒指', series: 'balance plus', category: 'ring', material: 'K18 白金 · Akoya 珍珠', purchased_on: '2025-03-08', store: '恒隆广场' },
  { id: 3, name: 'danger 耳环', series: 'danger', category: 'earrings', material: '樱花金 · Akoya 珍珠', purchased_on: '2024-12-12', store: '国金中心' },
  { id: 4, name: 'basic 珍珠项链', series: 'basic', category: 'necklace', material: 'Akoya 珍珠 7.5mm', purchased_on: '2023-05-04', store: '恒隆广场' },
  { id: 5, name: 'bridal 结婚对戒', series: 'bridal', category: 'ring', material: '铂金', purchased_on: '2021-12-18', store: '恒隆广场' },
  { id: 6, name: 'chants 耳环', series: 'chants', category: 'earrings', material: 'K18 黄金 · 钻石', purchased_on: '2021-12-05', store: '恒隆广场' },
];

const demoAdvisor = {
  wecom_added: false,
  name: '王瑶',
  store: '上海恒隆广场精品店',
  greeting: '很高兴为您服务。挑选礼物或预约珠宝保养时，欢迎随时联系我。',
  specialties: ['珍珠鉴赏', '婚嫁定制', '中文 / English'],
  address: '上海市静安区南京西路 1266 号恒隆广场 1 层',
  hours: '10:00–22:00',
  store_latitude: 31.2286,
  store_longitude: 121.4553,
};

function httpsUrl(value) {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  return /^https:\/\/(?:[a-z0-9-]+\.)+[a-z0-9-]+(?::\d{1,5})?(?:[/?#][^\s\\]*)?$/i.test(url) ? url : '';
}

function workView(work) {
  const category = categories.find((item) => item.id === work.category) || categories[categories.length - 1];
  const name = work.name || work.series || category.name;
  const title = work.series || name;
  const description = name.startsWith(title + ' ') ? name.slice(title.length + 1) : name;
  const kind = description === title ? category.name : description;
  const date = /^(\d{4})-(\d{2})-\d{2}$/.exec(work.purchased_on || '');
  const material = work.material || '';
  return {
    id: work.id,
    name,
    category: category.id,
    title,
    details: [kind, material].filter(Boolean).join(' · '),
    purchase: [date && date[1] + '.' + date[2], work.store].filter(Boolean).join(' · '),
    lastCare: work.last_service?.date || '',
    lastCareService: work.last_service?.service || '',
    year: date ? date[1] : '',
    metal: material.includes('樱花') ? 'sakura' : material.includes('黄金') ? 'gold' : 'white',
    imageUrl: httpsUrl(work.image_url),
    bookingUrl: '/pages/booking/index?service=care&work_id=' + encodeURIComponent(work.id) + '&work_name=' + encodeURIComponent(name),
  };
}

async function getWorks() {
  const { works } = localData ? { works: demoWorks } : await request('/api/customer/works/');
  return works.map(workView);
}

async function getServiceRecords() {
  if (localData) return [];
  const { services } = await request('/api/customer/services/');
  if (!Array.isArray(services)) throw new Error('暂时无法读取门店服务记录。');
  return services;
}

async function getAdvisor() {
  const { advisor } = localData ? { advisor: demoAdvisor } : await request('/api/customer/advisor/');
  if (!advisor) return null;
  const url = httpsUrl(advisor.wecom_url);
  const storeLocation = storeNavigation({ latitude: advisor.store_latitude, longitude: advisor.store_longitude });
  const navigation = storeLocation || (advisor.store || advisor.address ? defaultStoreLocation : null);
  return {
    name: advisor.name,
    wecomAdded: typeof advisor.wecom_added === 'boolean' ? advisor.wecom_added : null,
    initial: Array.from(advisor.name.trim())[0] || '顾',
    role: ['客户顾问', advisor.store].filter(Boolean).join(' · '),
    storeName: advisor.store || '',
    phone: publishedPhone(advisor.store_phone || advisor.phone),
    latitude: navigation ? navigation.latitude : null,
    longitude: navigation ? navigation.longitude : null,
    canNavigate: Boolean(navigation),
    greeting: advisor.greeting || '',
    specialties: Array.isArray(advisor.specialties) ? advisor.specialties : [],
    address: advisor.address || '',
    hours: advisor.hours || '',
    avatarUrl: httpsUrl(advisor.avatar_url),
    qrUrl: httpsUrl(advisor.wecom_qr_url),
    contactUrl: /^https:\/\/work\.weixin\.qq\.com\//i.test(url) ? url : '',
  };
}

function publishedPhone(phone) {
  return typeof phone === 'string' && /^\+?[0-9]{5,20}$/.test(phone) ? phone : '';
}

async function getAdvisorWecom() {
  const result = await request('/api/customer/advisor/wecom/');
  const added = result.added === true;
  const qrUrl = httpsUrl(result?.qr_code);
  if (!qrUrl && !added) throw new Error('暂时无法读取顾问二维码。');
  return { qrUrl, added };
}

module.exports = { categories, getWorks, getServiceRecords, getAdvisor, getAdvisorWecom, publishedPhone };
