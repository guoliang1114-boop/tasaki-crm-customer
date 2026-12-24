const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '../miniprogram');
const plain = (x) => JSON.parse(JSON.stringify(x));

function load(file, deps, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), {
    module, exports: module.exports, require: (name) => {
      if (!(name in deps)) throw new Error('Unexpected dependency ' + name);
      return deps[name];
    }, ...globals,
  });
  return module.exports;
}

const bookingStub = { chinaDate: () => '2026-12-21', bookingTime: () => '14:30' };
const rows = load('lib/appointment-rows.js', { './booking': bookingStub });
const future = () => new Date(Date.now() + 3 * 86400000).toISOString();
const past = () => new Date(Date.now() - 3 * 86400000).toISOString();

function appointment(values = {}) {
  return {
    id: 1, service: 'care', service_name: '保养清洁', store: 7, store_name: '上海恒隆广场精品店',
    starts_at: future(), status: 'confirmed', work_name: '', advisor_name: '', can_change: true,
    can_contact_advisor: false, store_phone: '+86 21-6288 1266', ...values,
  };
}

test('upcoming store-only appointment becomes 联系门店 with store address and hours from booking options', () => {
  const stores = [{ id: 7, name: '上海恒隆广场精品店', address: '上海市静安区南京西路 1266 号', phone: '02162881266', hours: '10:00–22:00' }];
  const [row] = rows.visibleItems([appointment({ store_address: '' })], 'upcoming', stores);
  assert.equal(row.primaryLabel, '联系门店');
  assert.equal(row.primaryUrl, '');
  assert.equal(row.canContactStore, true);
  assert.equal(row.storePhone, '+862162881266');
  assert.equal(row.storeAddress, '上海市静安区南京西路 1266 号');
  assert.equal(row.storeHours, '10:00–22:00');
  assert.equal(row.storeCanNavigate, true);
  assert.equal(row.storeLatitude, 22.542430);
  assert.equal(row.storeLongitude, 114.105728);
});

test('appointment payload store fields win over booking options and support coordinates', () => {
  const stores = [{ id: 7, address: '备用地址', phone: '02100000000' }];
  const item = appointment({ store_address: '接口返回地址', store_hours: '11:00–21:00', store_latitude: 31.229, store_longitude: 121.455 });
  const [row] = rows.visibleItems([item], 'upcoming', stores);
  assert.equal(row.storeAddress, '接口返回地址');
  assert.equal(row.storeHours, '11:00–21:00');
  assert.equal(row.storePhone, '+862162881266');
  assert.equal(row.storeLatitude, 31.229);
  assert.equal(row.storeLongitude, 121.455);
  assert.equal(row.storeCanNavigate, true);
});

test('appointment with incomplete coordinates uses the complete booking store pair', () => {
  const stores = [{ id: 7, latitude: 31.2286, longitude: 121.4553 }];
  const [row] = rows.visibleItems([appointment({ store_latitude: 31.229 })], 'upcoming', stores);
  assert.equal(row.storeLatitude, 31.2286);
  assert.equal(row.storeLongitude, 121.4553);
});

test('advisor contact and history rows never expose the store contact entry', () => {
  const [advisor] = rows.visibleItems([appointment({ can_contact_advisor: true })], 'upcoming', []);
  assert.equal(advisor.primaryLabel, '联系顾问');
  assert.equal(advisor.primaryUrl, '/pages/advisor/index');
  assert.equal(advisor.canContactStore, false);
  assert.equal(advisor.storePhone, '');
  assert.equal(advisor.storeAddress, '');
  const [history] = rows.visibleItems([appointment({ status: 'completed', starts_at: past() })], 'history', []);
  assert.equal(history.primaryLabel, '');
  assert.equal(history.canContactStore, false);
});

test('store contact needs a phone, address or coordinates', () => {
  const [row] = rows.visibleItems([appointment({ store_phone: '' })], 'upcoming', []);
  assert.equal(row.primaryLabel, '');
  assert.equal(row.canContactStore, false);
});

test('navigation needs both coordinates and never falls back to copying the address', () => {
  assert.deepEqual(plain(rows.storeNavigation({ latitude: 31.229, longitude: 121.455, address: '地址' })), {
    latitude: 31.229, longitude: 121.455,
  });
  assert.deepEqual(plain(rows.storeNavigation({ latitude: '31.229', longitude: '121.455' })), { latitude: 31.229, longitude: 121.455 });
  assert.equal(rows.storeNavigation({ latitude: null, longitude: null, address: '南京西路 1266 号' }), null);
  assert.equal(rows.storeNavigation({ latitude: 31.229, longitude: null, address: '南京西路 1266 号' }), null);
  assert.equal(rows.storeNavigation({ latitude: null, longitude: null, address: '' }), null);
});

function pageHarness({ appointments = [appointment()], stores = [], optionsFail = false } = {}) {
  let page;
  const calls = { phone: [], location: [], clipboard: [], toast: [] };
  const wx = {
    makePhoneCall: (opts) => calls.phone.push(opts),
    openLocation: (opts) => calls.location.push(opts),
    setClipboardData: (opts) => { calls.clipboard.push(opts.data); opts.success?.(); },
    showToast: (opts) => calls.toast.push(opts.title),
    stopPullDownRefresh() {},
    pageScrollTo() {},
  };
  load('pages/appointments/index.js', {
    '../../lib/membership': { getMember: async () => ({}), isBound: () => true },
    '../../lib/transport': { localData: false },
    '../../lib/appointment-rows': rows,
    '../../lib/booking': {
      cancelAppointment: async () => ({}),
      listAppointments: async () => appointments,
      loadBookingOptions: async () => { if (optionsFail) throw new Error('offline'); return { stores, services: [] }; },
    },
    '../../lib/concierge': { getServiceRecords: async () => [] },
    '../../lib/member-tab': { syncMemberTabBar() {}, setTabSheet(p, sheet, values = {}) { p.setData({ ...values, sheet }); } },
  }, { wx, getApp: () => ({ globalData: {} }), Page: (x) => { page = x; } });
  page.setData = (values, callback) => { Object.assign(page.data, values); callback?.(); };
  return { page, calls };
}

test('appointment page opens 联系门店 sheet, dials and navigates to the default location when coordinates are missing', async () => {
  const h = pageHarness({ stores: [{ id: 7, address: '上海市静安区南京西路 1266 号', phone: '02162881266', hours: '10:00–22:00' }] });
  await h.page.load();
  const row = h.page.data.items[0];
  assert.equal(row.primaryLabel, '联系门店');
  h.page.openStoreContact({ currentTarget: { dataset: { id: 1 } } });
  assert.equal(h.page.data.sheet, 'store');
  assert.deepEqual(plain(h.page.data.storeContact), {
    name: '上海恒隆广场精品店', phone: '+862162881266', address: '上海市静安区南京西路 1266 号',
    hours: '10:00–22:00', latitude: 22.542430, longitude: 114.105728, canNavigate: true,
  });
  h.page.dialStore();
  assert.deepEqual(plain(h.calls.phone), [{ phoneNumber: '+862162881266' }]);
  h.page.navigateStore();
  assert.deepEqual(h.calls.clipboard, []);
  assert.equal(h.calls.location.length, 1);
  assert.equal(h.calls.location[0].latitude, 22.542430);
  assert.equal(h.calls.location[0].longitude, 114.105728);
  assert.deepEqual(h.calls.toast, []);
  h.page.closeSheet();
  assert.equal(h.page.data.sheet, '');
  assert.equal(h.page.data.storeContact, null);
});

test('appointment page opens WeChat map when coordinates are returned', async () => {
  const h = pageHarness({ appointments: [appointment({ store_latitude: 31.229, store_longitude: 121.455, store_address: '上海市静安区南京西路 1266 号' })], optionsFail: true });
  await h.page.load();
  h.page.openStoreContact({ currentTarget: { dataset: { id: 1 } } });
  assert.equal(h.page.data.storeContact.address, '上海市静安区南京西路 1266 号');
  h.page.navigateStore();
  assert.equal(h.calls.clipboard.length, 0);
  assert.equal(h.calls.location.length, 1);
  assert.equal(h.calls.location[0].latitude, 31.229);
  assert.equal(h.calls.location[0].longitude, 121.455);
  assert.equal(h.calls.location[0].name, '上海恒隆广场精品店');
});

test('appointment page uses the default pair when one coordinate is missing and address lookup fails', async () => {
  const h = pageHarness({ appointments: [appointment({ store_latitude: 31.229 })], optionsFail: true });
  await h.page.load();
  assert.equal(h.page.data.items[0].primaryLabel, '联系门店');
  h.page.openStoreContact({ currentTarget: { dataset: { id: 1 } } });
  assert.equal(h.page.data.storeContact.phone, '+862162881266');
  assert.equal(h.page.data.storeContact.address, '');
  assert.equal(h.page.data.storeContact.canNavigate, true);
  h.page.dialStore();
  assert.deepEqual(plain(h.calls.phone), [{ phoneNumber: '+862162881266' }]);
  h.page.navigateStore();
  assert.equal(h.calls.clipboard.length, 0);
  assert.equal(h.calls.location.length, 1);
  assert.equal(h.calls.location[0].latitude, 22.542430);
  assert.equal(h.calls.location[0].longitude, 114.105728);
});
