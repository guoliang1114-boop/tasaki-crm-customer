const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '../miniprogram');
const defaultGiftPhoto = '/assets/v2/gift-box-default.jpg';
function load(file, deps, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), {
    module, exports: module.exports, require: name => {
      if (!(name in deps)) throw new Error('Unexpected dependency ' + name);
      return deps[name];
    }, ...globals,
  });
  return module.exports;
}
const plain = x => JSON.parse(JSON.stringify(x));
function homeHarness({ added = false, gifts = [], invites = [] } = {}) {
  let page, sheetCalls = [], navigations = [];
  const app = { globalData: {} };
  const wx = { navigateTo: opts => navigations.push(opts.url), showToast() {} };
  load('pages/home/index.js', {
    '../../lib/membership': { getMember: async () => ({ name: '测试会员' }), isBound: () => true, displayMember: x => x },
    '../../lib/events': { loadInvitations: async () => invites, invitationGroups: x => ({ current: x }) },
    '../../lib/concierge': { getAdvisor: async () => ({ name: '测试顾问', wecomAdded: added }) },
    '../../lib/gifts': { listGifts: async () => gifts, activeGifts: x => x.filter(g => g.status === 'waiting'), defaultGiftPhoto },
    '../../lib/member-tab': { syncMemberTabBar() {}, setTabSheet(p, sheet, values) { sheetCalls.push(sheet); p.setData({ sheet, ...values }); } },
  }, { wx, getApp: () => app, Page: x => { page = x; } });
  page.setData = values => Object.assign(page.data, values);
  return { page, sheetCalls, navigations };
}
test('home displays at most three pending gifts and opening is read-only', async () => {
  const h = homeHarness({ gifts: [1,2,3,4].map(id => ({id, status:'waiting'})).concat({id:5,status:'delivered'}) });
  await h.page.load();
  assert.deepEqual(plain(h.page.data.gifts).map(g => g.id), [1,2,3]);
  h.page.openGift({ currentTarget: { dataset: { id: 2 } } });
  assert.equal(h.page.data.sheet, 'gift');
  assert.equal(h.page.data.selected.status, 'waiting');
  h.page.closeSheet();
  assert.equal(h.page.data.selected, null);
});
test('home opens the advisor card for every relationship state', async () => {
  for (const added of [false, true, null]) {
    const h = homeHarness({ added });
    await h.page.load(); h.page.openHomeAdvisor();
    assert.deepEqual(h.navigations, ['/pages/advisor/index']);
  }
});
test('home replaces only the still-current gift photo that failed to load', async () => {
  const photo = 'https://example.test/gift.jpg';
  const { page } = homeHarness({ gifts: [
    { id: 1, status: 'waiting', photo },
    { id: 2, status: 'waiting', photo: defaultGiftPhoto },
  ] });
  await page.load();
  const changes = [];
  page.setData = values => changes.push(plain(values));
  const fail = (index, id, src) => page.fallbackGiftPhoto({ currentTarget: { dataset: { index, id, src } } });
  fail(0, 2, photo);
  fail(0, 1, 'https://example.test/old.jpg');
  fail(1, 2, defaultGiftPhoto);
  fail(0, 1, photo);
  assert.deepEqual(changes, [{ 'gifts[0].photo': defaultGiftPhoto }]);
});
test('home retains selected invitation after refreshing', async () => {
  const h = homeHarness({ invites:[{id:1},{id:2}] });
  await h.page.load(); h.page.changeInvite({detail:{current:1}}); await h.page.load();
  assert.equal(h.page.data.inviteIndex, 1);
});
test('legacy and current gift payloads are viewable without confirmation requests', async () => {
  const calls = [];
  const lib = load('lib/gifts.js', {
    './transport': { localData: false, request: async (...args) => {
      calls.push(args); return {gifts:[
        {id:1,status:'available',until:'2026-12-30',date:null},
        {id:2,status:'waiting',until:'2026-12-31',date:'2026-12-18'},
        {id:3,status:'delivered',until:'2026-12-20',date:'2026-12-17'},
      ]};
    } },
    './membership': { dateToday: () => '2026-12-19', formatMonthDay: x => x.slice(5) },
    './storage': {},
  });
  const rows = await lib.listGifts();
  assert.equal(lib.activeGifts(rows).length,2);
  assert.equal(rows[0].label,'待到店领取');
  assert.equal(lib.giftHistory(rows).length,3);
  assert.deepEqual(calls,[['/api/customer/gifts/']]);
  assert.equal(lib.confirmGift,undefined);
});
