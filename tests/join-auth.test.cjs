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

function membershipHarness({ localData = false, requestResult = {} } = {}) {
  const store = new Map();
  const calls = [];
  const state = { signedOut: true, identity: null };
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
      localData,
      setSignedOut: (value) => { state.signedOut = value; },
      request: async (url, options) => { calls.push(plain({ url, ...options })); return requestResult; },
    },
  });
  return { membership, calls, state, store };
}

test('membership requests an SMS code and submits the phone and code on registration', async () => {
  const { membership, calls, state } = membershipHarness({ requestResult: { status: 'member' } });
  await membership.sendPhoneCode(' +81 90-1234-5678 ');
  assert.deepEqual(calls[0], {
    url: '/api/customer/phone/code/', method: 'POST', data: { phone: '+81 90-1234-5678' },
  });

  const member = await membership.enrollWithPhone(' +81 90-1234-5678 ', '123456', 'v1', {
    profile: { name: '林小满', birthday: '1994-08-16' },
  });
  assert.equal(member.status, 'member');
  assert.deepEqual(calls[1], {
    url: '/api/customer/join/', method: 'POST',
    data: { phone: '+81 90-1234-5678', sms_code: '123456', policy_version: 'v1', name: '林小满', birthday: '1994-08-16' },
  });
  assert.equal(state.signedOut, false);
});

test('membership signs in a recognized customer with consent only', async () => {
  const { membership, calls } = membershipHarness({ requestResult: { status: 'member' } });
  await membership.joinRecognized('v1');
  assert.deepEqual(calls[0], { url: '/api/customer/join/recognized/', method: 'POST', data: { policy_version: 'v1' } });
});

test('local preview registers a typed phone with the fixed code without calling the backend', async () => {
  const { membership, calls, store } = membershipHarness({ localData: true });
  const details = { profile: { name: '林小满', birthday: '1994-08-16' } };
  await assert.rejects(membership.enrollWithPhone('13800135678', '1234', 'v1', details), /验证码不正确/);
  const member = await membership.enrollWithPhone('13800135678', '6666', 'v1', details);
  assert.equal(member.status, 'member');
  assert.equal(member.phone_masked, '138 **** 5678');
  assert.equal(store.get('member').name, '林小满');
  assert.equal(calls.length, 0);
});

function pageHarness(overrides = {}) {
  const events = { toasts: [], pages: [], joined: [], back: [] };
  let config;
  const membership = {
    getPrivacyPolicy: async () => ({ version: 'v1', title: '隐私政策', body: '正文' }),
    isBound: (member) => ['prospect', 'member'].includes(member?.status),
    signInWithWechat: async () => ({ status: 'guest' }),
    joinRecognized: async () => ({ status: 'member' }),
    ...overrides,
  };
  load('pages/join/index.js', {
    '../../lib/membership': membership,
    '../../lib/wechat-consent': { openWechatPrivacyContract: async () => {} },
    '../../lib/form-navigation': {
      dirty: () => {}, leave: (page, run) => run(), back: (target) => events.back.push(target),
      formNavigation: { discard() {}, continueEditing() {} },
    },
  }, {
    Page: (definition) => { config = definition; },
    wx: {
      pageScrollTo() {}, showToast: (options) => events.toasts.push(options.title),
      switchTab: (options) => events.pages.push(options.url), redirectTo: (options) => events.pages.push(options.url),
    },
    getCurrentPages: () => [],
  });
  const page = { ...config, data: { ...config.data }, setData(patch) { Object.assign(this.data, patch); } };
  return { page, events };
}

test('merged login entry requires agreement, then opens registration only for unknown WeChat identities', async () => {
  const { page, events } = pageHarness();
  page.setData({ policy: { version: 'v1' }, loading: false });
  await page.signIn();
  assert.equal(page.data.error, '请阅读并同意协议');

  page.setData({ agreed: true, error: '' });
  await page.signIn();
  assert.equal(page.data.register, true);
  assert.equal(page.data.agreed, true);
  assert.equal(page.data.error, '');
  assert.equal(events.toasts.length, 0);
});

test('registered or recognized WeChat identities log in directly without opening the registration form', async () => {
  const bound = pageHarness({ signInWithWechat: async () => ({ status: 'member' }) });
  bound.page.setData({ policy: { version: 'v1' }, agreed: true });
  await bound.page.signIn();
  assert.deepEqual(bound.events.back, ['home']);
  assert.equal(bound.events.toasts.at(-1), '登录成功');

  let recognizedWith;
  const recognized = pageHarness({
    signInWithWechat: async () => ({ status: 'guest', recognized: true }),
    joinRecognized: async (version) => { recognizedWith = version; return { status: 'member' }; },
  });
  recognized.page.setData({ policy: { version: 'v1' }, agreed: true });
  await recognized.page.signIn();
  assert.equal(recognizedWith, 'v1');
  assert.deepEqual(recognized.events.back, ['home']);
  assert.equal(recognized.page.data.register, false);
});

test('pending accounts retry without the agreement gate and policy updates reset agreement', async () => {
  const { page } = pageHarness({ signInWithWechat: async () => ({ status: 'pending' }) });
  page.setData({ policy: { version: 'v1' }, agreed: true });
  await page.signIn();
  assert.equal(page.data.pending, true);
  await page.retryPending();
  assert.equal(page.data.error, '');

  page.setData({ agreed: true });
  await page.reviewUpdatedPolicy();
  assert.equal(page.data.agreed, false);
  assert.equal(page.data.sheet, 'policy');
  assert.equal(page.data.error, '隐私政策已更新，请重新阅读并确认。');
});

function componentHarness(overrides = {}) {
  const events = [];
  const sends = [];
  let config;
  const membership = {
    dateToday: () => '2026-12-21',
    sendPhoneCode: async (phone) => { sends.push(phone); return { delivery: 'test', resend_in: 60 }; },
    enrollWithPhone: async () => ({ status: 'member', name: '林小满', birthday: '1994-08-16' }),
    ...overrides,
  };
  load('components/phone-enrollment/index.js', {
    '../../lib/transport': { localData: false },
    '../../lib/membership': membership,
  }, {
    Component: (definition) => { config = definition; },
    setInterval: () => 1,
    clearInterval: () => {},
  });
  const instance = {
    ...config.methods,
    data: { ...config.data, policyVersion: 'v1', agreed: true },
    triggerEvent(name, detail) { events.push([name, detail]); },
    setData(patch) { Object.assign(this.data, patch); },
  };
  return { instance, events, sends };
}

test('SMS request requires consent and a phone, then shows the countdown from the backend', async () => {
  const { instance, sends } = componentHarness();
  instance.setData({ agreed: false });
  await instance.sendCode();
  assert.equal(instance.data.error, '请阅读并同意协议');

  instance.setData({ agreed: true });
  await instance.sendCode();
  assert.equal(instance.data.error, '请输入手机号。');
  assert.deepEqual(sends, []);

  instance.setData({ phone: '13800135678' });
  await instance.sendCode();
  assert.deepEqual(sends, ['13800135678']);
  assert.equal(instance.data.notice, '请填写约定的联调验证码。');
  assert.equal(instance.data.resendSeconds, 60);
  await instance.sendCode();
  assert.equal(sends.length, 1);

  const failed = componentHarness({ sendPhoneCode: async () => { throw new Error('短信服务暂不可用'); } });
  failed.instance.setData({ phone: '13800135678' });
  await failed.instance.sendCode();
  assert.equal(failed.instance.data.error, '短信服务暂不可用');
  assert.equal(failed.instance.data.sending, false);
  assert.equal(failed.instance.data.resendSeconds, 0);
});

test('SMS registration validates profile and consent and handles successful and pending accounts', async () => {
  const { instance, events } = componentHarness();
  await instance.submit({});
  assert.equal(instance.data.error, '请填写姓名和生日。');

  const fields = { phone: '13800135678', code: '123456', memberName: '林小满', birthday: '1994-08-16' };
  instance.setData({ ...fields, agreed: false });
  await instance.submit({});
  assert.equal(instance.data.error, '请阅读并同意协议');

  instance.setData({ agreed: true });
  await instance.submit({});
  assert.deepEqual(events.at(-1), ['joined', { status: 'member', name: '林小满', birthday: '1994-08-16' }]);

  const pending = componentHarness({ enrollWithPhone: async () => ({ status: 'pending' }) });
  pending.instance.setData(fields);
  await pending.instance.submit({});
  assert.deepEqual(pending.events.at(-1), ['pending', undefined]);
});

test('扫码验证网络失败时仅在开发版和体验版记录失败接口及脱敏原因，允许重试', async () => {
  const auth = '/api/customer/auth/wechat/';
  const resolve = '/api/customer/assisted-registration/resolve/';
  for (const envVersion of ['trial', 'develop', 'release']) {
    for (const failedPath of [auth, resolve]) {
      const logs = [];
      const failures = [
        ['timeout', 'timeout'],
        ['-101:net::ERR_CONNECTION_RESET', '-101:net::ERR_CONNECTION_RESET'],
        ['net::ERR_CERT_AUTHORITY_INVALID', 'net::ERR_CERT_AUTHORITY_INVALID'],
        ['encode data error', 'encode data error'],
        ['unexpected, code=private-code token=private-invite 13800138000',
          'unexpected, code=[已隐藏] token=[已隐藏] [已隐藏]'],
      ];
      let attempt = 0;
      const wx = {
        getAccountInfoSync: () => ({ miniProgram: { envVersion } }),
        login: o => o.success({ code: 'private-code' }),
        request(o) {
          if (attempt < failures.length && o.url.endsWith(failedPath)) {
            return o.fail({ errMsg: 'request:fail ' + failures[attempt++][0], errno: 600001 });
          }
          o.success({ statusCode: 200, data: o.url.endsWith(auth) ? { token: 'private-session' } : { ok: true } });
        },
      };
      const api = load('lib/transport.js', {
        './config': { apiBaseUrl: 'https://example.com' },
        './storage': { read: () => false },
      }, { wx, console: { warn: (...args) => logs.push(args) } });
      const verify = () => api.request(resolve, { method: 'POST', data: { token: 'private-invite' } });
      for (const failure of failures) await assert.rejects(verify(), /网络连接失败/);
      assert.equal((await verify()).ok, true);
      assert.deepEqual(logs.map(([label, stage, details]) => {
        assert.ok(details.durationMs >= 0);
        return [label, stage, details.method, details.errMsg, details.errno];
      }), envVersion === 'release' ? [] :
        failures.map(([, reason]) => ['[会员登录诊断]', failedPath, 'POST', 'request:fail ' + reason, 600001]));
    }
  }
});
