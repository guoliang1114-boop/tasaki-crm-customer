const test = require('node:test');
const assert = require('node:assert/strict');

function page(name, request = () => { throw Error('Unexpected request'); }) {
  let result;
  global.wx = {};
  global.Page = definition => { result = definition; };
  const transport = require('../miniprogram/lib/transport');
  transport.request = request;
  const file = require.resolve('../miniprogram/pages/' + name + '/index');
  delete require.cache[file];
  require(file);
  result.setData = (values, callback) => { Object.assign(result.data, values); callback?.(); };
  return result;
}

test('微信转发区分携伴和普通分享，未开放时不带出个人邀请', () => {
  const p = page('invite');
  p.data.invitation = { id: 89, title: '活动', links: { friend: 'direct:1', share: 'public:2' } };
  const send = kind => p.onShareAppMessage({ target: { dataset: { kind } } }).path;
  assert.equal(send('friend'), '/pages/entry/index?token=direct%3A1');
  assert.equal(send('share'), '/pages/entry/index?token=public%3A2');
  p.data.invitation.links = {};
  assert.equal(send('friend'), '/pages/home/index');
});

test('来宾收到邀请后需填写登记授权，提交成功即显示个人签到入口', async () => {
  let count = 0;
  const p = page('entry', async (path, {data}) => {
    count++;
    assert.equal(path, '/api/customer/event-entry/');
    assert.equal(data.token, 'direct:1');
    return data.action ? { status: 'confirmed', pass_id: 19 } : { available: true, member: false };
  });
  p.onLoad({token:'direct%3A1'});
  await p.load();
  await p.load(true);
  assert.equal(count, 1);
  p.setData({phone:'13900000000',name:'示例',sms_code:'123456',consent:true});
  await p.load(true);
  assert.equal(p.data.passes[0].pass_id,19);
  assert.equal(p.data.sms_code,'');
});

test('扫描现场码后先预览再确认', async () => {
  const calls = [];
  const p = page('scan', async (path, { data }) => {
    calls.push(data);
    return { status: data.confirm ? 'attended' : 'confirmed' };
  });
  p.onLoad({event:'12'});
  p.token = 'code';
  await p.submit(false);
  assert.equal(p.data.result.status,'confirmed');
  await p.submit(true);
  assert.deepEqual(calls.map(x=>[x.event,x.confirm]), [[12,false],[12,true]]);
  assert.equal(p.data.result.status,'attended');
});

test('语音转写需要手动保存，日期与关键词一并传递给总结', async () => {
  let filter;
  const p = page('journal', async (path, { data }) => {
    assert.equal(path, '/api/customer/journal/summary/');
    filter = data;
    return { count: 1, highlights: [] };
  });
  const manager = { start() {}, stop() { this.onStop({result:'试戴项链。'}); } };
  global.requirePlugin = () => ({getRecordRecognitionManager: () => manager});
  p.setData({ draft:'今天', period:4, q:'项链', start:'2026-12-01', end:'2026-12-16' });
  p.dictate();
  p.dictate();
  assert.equal(p.data.draft, '今天试戴项链。');
  assert.equal(filter,undefined);
  await p.summarize();
  assert.deepEqual(filter, {q:'项链',start:'2026-12-01',end:'2026-12-16'});
  assert.equal(p.data.mode,'summary');
});
