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

const rows = load('lib/appointment-rows.js', { './booking': { chinaDate: () => '2026-12-21', bookingTime: () => '14:30' } });
let advisorPayload;
const concierge = load('lib/concierge.js', {
  './transport': { localData: false, request: async () => ({ advisor: advisorPayload }) },
  './appointment-rows': rows,
});

test('advisor carries the store coordinates for map navigation', async () => {
  advisorPayload = {
    name: '王瑶', store: '三亚国际免税城', address: '三亚市海棠区海棠北路 118 号',
    store_latitude: 18.309, store_longitude: 109.748,
  };
  const advisor = await concierge.getAdvisor();
  assert.equal(advisor.canNavigate, true);
  assert.equal(advisor.latitude, 18.309);
  assert.equal(advisor.longitude, 109.748);
});

test('advisor with missing or invalid store coordinates uses the default location', async () => {
  for (const coordinates of [{ store_latitude: null, store_longitude: null }, { store_latitude: 18.309 }, { store_latitude: 91, store_longitude: 109.748 }, {}]) {
    advisorPayload = { name: '王瑶', store: '三亚国际免税城', address: '三亚市海棠区海棠北路 118 号', ...coordinates };
    const advisor = await concierge.getAdvisor();
    assert.equal(advisor.canNavigate, true);
    assert.equal(advisor.latitude, 22.542430);
    assert.equal(advisor.longitude, 114.105728);
  }
});

test('advisor page opens the WeChat map with the store name and address', async () => {
  let page;
  const calls = [];
  load('pages/advisor/index.js', {
    '../../lib/concierge': { getAdvisor: async () => ({}), getAdvisorWecom: async () => ({}) },
    '../../lib/membership': { getMember: async () => ({}) },
    '../../lib/transport': { localData: false },
  }, { wx: { openLocation: (options) => calls.push(options), showToast() {} }, Page: (target) => { page = target; } });
  page.data = { advisor: { canNavigate: true, latitude: 18.309, longitude: 109.748, storeName: '三亚国际免税城', address: '三亚市海棠区海棠北路 118 号' } };
  page.navigateStore();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].latitude, 18.309);
  assert.equal(calls[0].longitude, 109.748);
  assert.equal(calls[0].name, '三亚国际免税城');
  assert.equal(calls[0].address, '三亚市海棠区海棠北路 118 号');
  advisorPayload = { name: '王瑶', store: '三亚国际免税城', store_longitude: 109.748 };
  page.data.advisor = await concierge.getAdvisor();
  page.navigateStore();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].latitude, 22.542430);
  assert.equal(calls[1].longitude, 114.105728);
  assert.equal(calls[1].name, '三亚国际免税城');
  page.data.advisor.canNavigate = false;
  page.navigateStore();
  assert.equal(calls.length, 2);
});

test('advisor page fills a missing address from the matching member store', async () => {
  const storeName = '深圳万象城';
  for (const { address, store, expected } of [
    { address: '', store: { name: storeName, address: ' 门店地址 ' }, expected: '门店地址' },
    { address: '   ', store: { name: '其他门店', address: '其他门店地址' }, expected: '' },
    { address: '', store: undefined, expected: '' },
    { address: '顾问接口地址', store: { name: storeName, address: '门店地址' }, expected: '顾问接口地址' },
  ]) {
    let page;
    let memberRequests = 0;
    load('pages/advisor/index.js', {
      '../../lib/concierge': {
        getAdvisor: async () => ({ storeName, address }),
        getAdvisorWecom: async () => ({ qrUrl: 'https://example.com/qr.png' }),
      },
      '../../lib/membership': {
        getMember: async () => {
          memberRequests++;
          if (!store) throw new Error('门店资料暂时不可用');
          return { store };
        },
      },
      '../../lib/transport': { localData: false },
    }, { Page: (target) => { page = target; } });
    page.setData = (data) => Object.assign(page.data, data);
    await page.load();
    assert.equal(page.data.advisor.address, expected);
    assert.equal(page.data.advisor.qrUrl, 'https://example.com/qr.png');
    assert.equal(page.data.error, '');
    assert.equal(memberRequests, address.trim() ? 0 : 1);
  }
});
