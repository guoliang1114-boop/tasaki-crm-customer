const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');

let page, response, member, scroll;
const transport = require('../miniprogram/lib/transport');
transport.isSignedOut = () => false;
transport.request = async path => {
  if (path === '/api/customer/me/') return member;
  assert.equal(path, '/api/customer/gifts/');
  if (response instanceof Error) throw response;
  return { gifts: response };
};
global.wx = { nextTick: fn => fn(), pageScrollTo: opts => { scroll = opts.scrollTop; } };
global.Page = options => { page = options; };
require('../miniprogram/pages/benefits/index');
const { defaultGiftPhoto } = require('../miniprogram/lib/gifts');
const benefitsPage = page;
require('../miniprogram/pages/gift-records/index');
const recordsPage = page;
page = benefitsPage;
const initial = page.data;
const gift = (id, status = 'waiting') => ({ id, name: '礼盒', status, until: '2027-01-01' });

test.beforeEach(() => {
  member = { status: 'member' };
  page.scrollTop = scroll = 0;
  page.data = { ...initial };
  page.setData = patch => {
    for (const [key, value] of Object.entries(patch)) {
      const photo = key.match(/^gifts\[(\d+)\]\.photo$/);
      if (photo) page.data.gifts[photo[1]].photo = value;
      else if (key === 'selected.photo') page.data.selected = { ...page.data.selected, photo: value };
      else page.data[key] = value;
    }
  };
});
test('all pending rows open directly, including after returning from records', async () => {
  response = [gift(1), gift(3, 'expired'), gift(4, 'available'), gift(5), gift(8)];
  await page.onShow();
  assert.deepEqual(page.data.gifts.map(g => g.id), [1, 4, 5, 8]);
  assert.equal(page.data.gifts[0].listDeadline, '2027年1月1日');
  for (const id of [8, 1]) {
    page.openGift({ currentTarget: { dataset: { id } } });
    assert.equal(page.data.selected.id, id);
    assert.equal(page.data.sheet, 'detail');
    page.closeSheet();
    assert.equal(page.data.selected, null);
  }
  page.onPageScroll({ scrollTop: 110 });
  await page.onShow();
  assert.equal(scroll, 110);
});
test('missing and failed photos show the bundled gift box, while stale errors leave valid photos', async () => {
  const src = 'https://example.com/photo.jpg';
  response = [gift(1), { ...gift(2), image_url: src }];
  await page.load();
  assert.ok(existsSync(join(__dirname, '../miniprogram', defaultGiftPhoto)));
  assert.equal(page.data.gifts[0].photo, defaultGiftPhoto);
  page.fallbackPhoto({ currentTarget: { dataset: { index: 1, id: 2, src: src + '?old' } } });
  assert.equal(page.data.gifts[1].photo, src);
  page.fallbackPhoto({ currentTarget: { dataset: { index: 1, id: 2, src } } });
  assert.equal(page.data.gifts[1].photo, defaultGiftPhoto);
  assert.equal(page.data.gifts[1].name, '礼盒');
  page.openGift({ currentTarget: { dataset: { id: 2 } } });
  assert.equal(page.data.selected.photo, defaultGiftPhoto);
});
test('record thumbnails and pending record details show the supplied photo or the fallback', async () => {
  const src = 'https://example.com/photo.jpg';
  response = [gift(1), { ...gift(2), image_url: src }, { ...gift(3, 'delivered'), image_url: src }, gift(4, 'expired')];
  const records = { ...recordsPage, data: { ...recordsPage.data } };
  records.setData = patch => {
    for (const [key, value] of Object.entries(patch)) {
      const photo = key.match(/^records\[(\d+)\]\.photo$/);
      if (photo) records.data.records[photo[1]].photo = value;
      else if (key === 'selected.photo') records.data.selected = { ...records.data.selected, photo: value };
      else records.data[key] = value;
    }
  };
  await records.onShow();
  const indexOf = id => records.data.records.findIndex(row => row.id === id);
  const open = id => records.detail({ currentTarget: { dataset: { index: indexOf(id) } } });
  const photo = id => records.data.records[indexOf(id)].photo;
  assert.deepEqual([1, 2, 3, 4].map(photo), [defaultGiftPhoto, src, src, defaultGiftPhoto]);
  const failThumbnail = (id, index) => records.fallbackRecordPhoto({ currentTarget: { dataset: { id, index, src } } });
  failThumbnail(2, indexOf(3));
  assert.equal(photo(3), src);
  open(2);
  assert.equal(records.data.selected.photo, src);
  records.fallbackDetailPhoto({ currentTarget: { dataset: { id: 1, src } } });
  assert.equal(records.data.selected.photo, src);
  records.fallbackDetailPhoto({ currentTarget: { dataset: { id: 2, src } } });
  assert.equal(records.data.selected.photo, defaultGiftPhoto);
  failThumbnail(2, indexOf(2));
  failThumbnail(3, indexOf(3));
  assert.equal(photo(3), defaultGiftPhoto);
  open(2);
  assert.equal(records.data.selected.photo, defaultGiftPhoto);
  open(1);
  assert.equal(records.data.selected.photo, defaultGiftPhoto);
  records.closeSheet();
  open(3);
  assert.equal(records.data.selected, null);
});
test('retry, single gift, history only, empty and signed out', async () => {
  response = new Error('offline');
  await page.load();
  assert.match(page.data.giftError, /重试/);
  response = [gift(1)];
  await page.load();
  assert.equal(page.data.giftError, '');
  assert.equal(page.data.gifts.length, 1);
  response = [gift(1, 'delivered')];
  await page.load();
  assert.equal(page.data.showHistoryLink, true);
  assert.equal(page.data.gifts.length, 0);
  response = [];
  await page.load();
  assert.equal(page.data.showHistoryLink, false);
  member = { status: 'guest' };
  await page.load();
  assert.equal(page.data.needsJoin, true);
});
