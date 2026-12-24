const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '../miniprogram');
const plain = (value) => JSON.parse(JSON.stringify(value));

function load(file, deps, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), {
    module, exports: module.exports,
    require: (name) => {
      if (!(name in deps)) throw new Error('Unexpected dependency ' + name);
      return deps[name];
    },
    ...globals,
  });
  return module.exports;
}

function profileHarness(member, saveProfile = async (changes) => ({ ...member, ...changes })) {
  const saved = [];
  const dirtyCalls = [];
  let config;
  load('pages/profile/index.js', {
    '../../lib/form-navigation': {
      dirty: (_page, value) => dirtyCalls.push(value),
      leave: (_page, run) => run(),
      back: () => {},
      formNavigation: {},
    },
    '../../lib/membership': {
      dateToday: () => '2026-12-21',
      displayMember: (value) => ({ ...value, store: value.store || {} }),
      formatMonthDay: (value) => value,
      getMember: async () => member,
      isBound: () => true,
      preferenceLabels: [],
      saveProfile: async (changes) => {
        saved.push(plain(changes));
        return saveProfile(changes);
      },
    },
  }, {
    Page: (definition) => { config = definition; },
    wx: { showToast() {}, pageScrollTo() {} },
  });
  const page = {
    ...config,
    data: plain(config.data),
    setData(patch, callback) {
      Object.assign(this.data, patch);
      if (callback) callback();
    },
  };
  return { page, saved, dirtyCalls };
}

test('a birthday already on file is read-only and is never submitted for change', async () => {
  const { page, saved, dirtyCalls } = profileHarness({
    status: 'member', name: 'zongji', phone_masked: '****0910', birthday: '1997-12-20', preferences: [], anniversaries: [],
  });
  await page.load();
  assert.equal(page.data.birthdayLocked, true);
  assert.equal(page.data.birthday, '1997-12-20');

  page.changeBirthday({ detail: { value: '2000-01-01' } });
  assert.equal(page.data.birthday, '1997-12-20');
  assert.equal(dirtyCalls.length, 0);

  page.changeName({ detail: { value: 'zongji li' } });
  await page.save();
  assert.deepEqual(saved, [{ name: 'zongji li' }]);
  assert.equal(page.data.birthdayLocked, true);
});

test('a member without a birthday may set it once, after which it locks', async () => {
  const { page, saved } = profileHarness({
    status: 'member', name: 'zongji', phone_masked: '****0910', birthday: null, preferences: [], anniversaries: [],
  });
  await page.load();
  assert.equal(page.data.birthdayLocked, false);

  page.changeBirthday({ detail: { value: '1997-12-20' } });
  assert.equal(page.data.birthday, '1997-12-20');
  await page.save();
  assert.deepEqual(saved, [{ birthday: '1997-12-20' }]);
  assert.equal(page.data.birthdayLocked, true);

  page.changeBirthday({ detail: { value: '2000-01-01' } });
  assert.equal(page.data.birthday, '1997-12-20');
});

test('local preview refuses a second birthday change', async () => {
  const store = new Map();
  const state = { signedOut: true };
  const membership = load('lib/membership.js', {
    './storage': {
      read: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
      write: (key, value) => store.set(key, value),
      readPreview: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
      writePreview: (key, value) => { store.set(key, value); return value; },
      setPreviewAccount: (account) => store.set('preview-account', account),
    },
    './transport': {
      isSignedOut: () => state.signedOut,
      localData: true,
      setSignedOut: (value) => { state.signedOut = value; },
      request: async () => { throw new Error('local preview must not call the backend'); },
    },
  });
  await membership.enrollWithPhone('13800135678', '6666', 'v1', {
    profile: { name: '林小满', birthday: '1994-08-16' },
  });
  await assert.rejects(
    membership.saveProfile({ birthday: '1995-01-01' }),
    (error) => error.code === 'birthday_locked',
  );
  const saved = await membership.saveProfile({ birthday: '1994-08-16', preferences: ['珍珠'] });
  assert.equal(saved.birthday, '1994-08-16');
  assert.deepEqual(plain(saved.preferences), ['珍珠']);
});
