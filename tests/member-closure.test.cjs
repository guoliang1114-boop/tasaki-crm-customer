const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../miniprogram/lib/membership.js'), 'utf8');
const bound = { status: 'member', wechat_identity_id: 12 };
const newGuest = { status: 'guest', wechat_identity_id: 23 };

function start(storage = new Map()) {
  const state = { profile: bound, signedOut: false, launches: [], globalData: { pendingInvites: 2 } };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    require(name) {
      if (name === './storage') {
        return {
          read: (key, fallback) => storage.has(key) ? storage.get(key) : fallback,
          write: (key, value) => storage.set(key, value),
        };
      }
      assert.equal(name, './transport');
      return {
        isSignedOut: () => state.signedOut,
        setSignedOut: (value) => { state.signedOut = value; },
        request: async () => state.profile,
      };
    },
    wx: { reLaunch: (options) => state.launches.push(options) },
    getApp: () => state,
  });
  return { ...module.exports, state };
}

test('a completed closure opens the login page once, including after a cold start', async () => {
  const storage = new Map();
  await start(storage).getMember();

  const app = start(storage);
  app.state.profile = newGuest;
  const checks = [app.getMember(), app.getMember()];
  await setImmediate();
  assert.deepEqual(app.state.launches.map(({ url }) => url), ['/pages/join/index']);
  app.state.launches[0].success();
  await Promise.all(checks);
  assert.equal(app.state.globalData.pendingInvites, 0);

  const nextLaunch = start(storage);
  nextLaunch.state.profile = newGuest;
  await nextLaunch.getMember();
  assert.equal(nextLaunch.state.launches.length, 0);
});

test('pending closure, unlinking, explicit logout and new visitors do not trigger the closure redirect', async () => {
  const app = start();
  await app.getMember();
  await app.getMember(); // The API still returns the same member while closure is pending.
  app.state.profile = { ...bound, status: 'guest' };
  await app.getMember();
  assert.equal(app.state.launches.length, 0);

  app.logoutMember();
  app.state.profile = newGuest;
  await app.getMember();
  assert.equal(app.state.launches.length, 0);

  const visitor = start();
  visitor.state.profile = newGuest;
  await visitor.getMember();
  assert.equal(visitor.state.launches.length, 0);
});

test('a failed redirect can be retried', async () => {
  const app = start();
  await app.getMember();
  app.state.profile = newGuest;
  const first = app.getMember();
  await setImmediate();
  app.state.launches[0].fail();
  await assert.rejects(first, /暂时无法打开登录注册页/);
  const retry = app.getMember();
  await setImmediate();
  app.state.launches[1].success();
  await retry;
});
