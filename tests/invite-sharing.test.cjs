const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const events = require('../miniprogram/lib/events');

function setup(renderLetter = async (_, item, type) => type, request = async () => ({})) {
  let page;
  vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/invite/index.js'), 'utf8'), {
    Page(value) { page = value; },
    require(name) {
      if (name === '../../lib/events') return events;
      if (name === '../../lib/invitation-art') return { renderLetter };
      if (name === '../../lib/transport') return { request };
      return {};
    },
  });
  page.setData = patch => Object.assign(page.data, patch);
  return page;
}
const open = {
  id: 42, status: 'confirmed', starts_at: '2099-12-27T09:00:00+08:00', can_respond: true,
  companion_limit: 3, companion_count: 2, links: { friend: 'abc', registered_companions: 1 },
};
const full = { ...open, companion_count: 0, links: { registered_companions: 3 } };

test('receipt opens both invitation actions and refresh removes stale poster when full', async () => {
  const page = setup();
  page.setInvitation(open);
  page.setData({ receipt: true });
  await page.shareFriends();
  assert.equal(page.data.receipt, false);
  assert.equal(page.data.sharing, true);
  assert.equal(page.data.invitation.total, 3);
  assert.equal(page.onShareAppMessage().path, '/pages/friend-invite/index?token=abc');
  await page.makePoster();
  assert.equal(page.data.poster, 'poster');
  page.setInvitation(full);
  assert.equal(page.data.poster, '');
  assert.equal(page.data.friendsFull, true);
  assert.equal(page.data.sharing, true);
  assert.equal(page.onShareAppMessage().path, '/pages/events/index');
});

test('full without token opens and closes without drawing, then accepts new seats', async () => {
  let calls = 0;
  const page = setup(async () => ++calls);
  page.setInvitation(full);
  await page.shareFriends();
  await page.makePoster();
  assert.equal(calls, 0);
  assert.equal(page.data.sharing, true);
  page.closeSheet();
  assert.equal(page.data.sharing, false);
  page.setInvitation(open);
  assert.equal(page.data.canInvite, true);
  assert.equal(page.data.friendsFull, false);
});

test('no reservation, closed, declined and guest invitations do not open the sheet', async () => {
  const page = setup();
  for (const changes of [{ links: { registered_companions: 0 } }, { can_respond: false },
    { status: 'declined' }, { is_companion: true }, { event_status: 'closed' }]) {
    page.setInvitation({ ...full, ...changes });
    await page.shareFriends();
    assert.equal(page.data.sharing, false);
  }
});

test('failed card generation can be retried', async () => {
  let first = true;
  const page = setup(async () => {
    if (first) { first = false; throw new Error('failed'); }
    return 'ready';
  });
  page.setInvitation(open);
  await page.shareFriends();
  assert.equal(page.data.shareError, 'failed');
  await page.retryShare();
  assert.equal(page.data.shareError, '');
  assert.equal(page.data.card, 'ready');
});

test('retry regenerates the failed poster and keeps the WeChat card available', async () => {
  const formats = [];
  const page = setup(async (_, item, format) => {
    formats.push(format);
    if (formats.length === 2) throw new Error('code unavailable');
    return format;
  });
  page.setInvitation(open);
  await page.shareFriends();
  await page.makePoster();
  assert.equal(page.data.shareError, 'code unavailable');
  assert.equal(page.onShareAppMessage().path, '/pages/friend-invite/index?token=abc');
  await page.retryShare();
  assert.equal(page.data.shareError, '');
  assert.equal(page.data.poster, 'poster');
  assert.deepEqual(formats, ['card', 'poster', 'poster']);
});

test('saving the poster keeps the invitation scene with or without an API image', async () => {
  for (const image of [null, 'data:image/png;base64,cXJjb2Rl']) {
    const requests = [];
    const posterImages = [];
    const page = setup(async (_, item, format, codeImage) => {
      if (format === 'poster') posterImages.push(codeImage);
      return format;
    }, async (url, options) => {
      requests.push([url, options.method, { ...options.data }]);
      return { scene: 'exampleScene1234', image };
    });
    page.setInvitation(open);
    await page.shareFriends();
    assert.equal(requests.length, 0);
    await page.makePoster();
    assert.deepEqual(requests, [[
      '/api/customer/invitations/42/friend-code/', 'POST', { page: 'pages/friend-invite/index', env_version: 'trial' },
    ]]);
    assert.deepEqual(posterImages, [image]);
    assert.equal(page.data.poster, 'poster');
    assert.equal(page.data.posterScene, 'exampleScene1234');
    page.closeSheet();
    assert.equal(page.data.posterScene, '');
  }
});

test('the fixed-code poster is still available if fetching the scene fails', async () => {
  const page = setup(undefined, async () => { throw new Error('offline'); });
  page.setInvitation(open);
  await page.shareFriends();
  await page.makePoster();
  assert.equal(page.data.poster, 'poster');
  assert.equal(page.data.posterScene, '');
});
