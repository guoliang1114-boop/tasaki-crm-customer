const test = require('node:test');
const assert = require('node:assert/strict');

function page(name, request = () => { throw Error('Unexpected request'); }) {
  let result;
  global.wx = {
    requirePrivacyAuthorize: ({success}) => success(),
    authorize: ({scope,success}) => { assert.equal(scope,'scope.record'); success(); },
  };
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

test('进入笔记不自动录音，插件加载失败后仍支持输入及保存', async () => {
  const config = require('../miniprogram/app.json');
  assert.equal(config.plugins.WechatSI.provider, 'wx069ba97219f66d99');
  let loaded = false;
  global.requirePlugin = () => { loaded = true; throw Error('unavailable'); };
  const p = page('journal', async (path, {data}) => {
    assert.equal(path, '/api/customer/journal/');
    assert.equal(data.text, '试戴珍珠');
    return {...data, id: 8};
  });
  assert.equal(p.data.voiceEnabled, true);
  assert.equal(loaded, false);
  p.dictate();
  assert.equal(loaded, true);
  assert.equal(p.data.recording, false);
  p.editNote({detail: {value: '试戴珍珠'}});
  await p.save();
  assert.equal(p.data.mode, 'detail');
  assert.equal(p.data.note.text, '试戴珍珠');
});

test('授权模式下语音转写需要手动保存，日期与关键词一并传递给总结', async () => {
  let filter;
  const p = page('journal', async (path, { data }) => {
    if (path === '/api/customer/journal/') return { notes: [{id: 1}], revision: 'r1' };
    assert.equal(path, '/api/customer/journal/summary/');
    filter = data;
    return { count: 1, preferences: '项链', sources: [{id:1}] };
  });
  const manager = { start() { this.onStart(); }, stop() { this.onStop({result:'试戴项链。'}); } };
  global.requirePlugin = () => ({getRecordRecognitionManager: () => manager});
  p.setData({ draft:'今天', period:4, q:'项链', start:'2026-12-01', end:'2026-12-16' });
  p.dictate();
  p.dictate();
  assert.equal(p.data.draft, '今天试戴项链。');
  assert.equal(filter,undefined);
  await p.summarize();
  assert.equal(p.data.mode,'consent');
  await p.generate();
  assert.equal(filter,undefined);
  p.agree({ detail:{value:['yes']} });
  await p.generate();
  assert.deepEqual(filter, {q:'项链',start:'2026-12-01',end:'2026-12-16',consent:true,revision:'r1'});
  assert.equal(p.data.mode,'summary');
});

test('先确认隐私授权，拒绝后不请求麦克风，麦克风被拒后可打开设置', () => {
  const p = page('journal');
  let asked = 0;
  wx.requirePrivacyAuthorize = ({fail}) => fail({errMsg:'privacy denied'});
  wx.authorize = ({fail}) => { asked++; fail({errMsg:'authorize:fail auth deny'}); };
  p.dictate();
  assert.equal(asked,0);
  assert.match(p.data.feedback,/隐私/);
  wx.requirePrivacyAuthorize = ({success}) => success();
  p.dictate();
  assert.equal(asked,1);
  assert.equal(p.data.voiceSettings,true);
  assert.equal(p.data.preparing,false);
  p.voiceSettingChanged({detail:{authSetting:{'scope.record':true}}});
  assert.equal(p.data.voiceSettings,false);
});

test('插件确认启动后才开始录音，失败保留草稿并报告具体错误，重试可追加文字', () => {
  const p = page('journal');
  let starts = 0;
  const manager = {start(){ starts++; },stop(){this.onStop({result:'第二段'});}};
  global.requirePlugin = () => ({getRecordRecognitionManager:()=>manager});
  p.setData({draft:'第一段'});
  p.dictate();
  p.dictate();
  assert.equal(starts,1);
  assert.equal(p.data.preparing,true);
  manager.onStart();
  assert.equal(p.data.recording,true);
  manager.onError({retcode:-30009,msg:'error'});
  assert.match(p.data.feedback,/鉴权.*-30009/);
  assert.equal(p.data.draft,'第一段');
  p.dictate();
  manager.onStart();
  p.dictate();
  assert.equal(p.data.draft,'第一段第二段');
});

test('离开页面后忽略迟到的授权、转写结果', () => {
  const p = page('journal');
  let authorize;
  wx.authorize = ({success}) => { authorize = success; };
  let starts = 0;
  const manager = {start(){ starts++; this.onStart(); },stop(){}};
  global.requirePlugin = () => ({getRecordRecognitionManager:()=>manager});
  p.setData({draft:'原文'});
  p.dictate();
  p.onHide();
  authorize();
  assert.equal(starts,0);
  p.dictate();
  authorize();
  assert.equal(starts,1);
  p.onHide();
  manager.onStop({result:'已离开'});
  assert.equal(p.data.draft,'原文');
});

test('抵扣上限同时受余额和订单约束，确认只提交订单标识、积分和版本', async () => {
  const calls = [];
  const p = page('points', async (url, options) => {
    calls.push([url, options]);
    return { balance: 8620, revision: 7, tickets: [{id: 3, name: 'A1', state: '待确认', amount: 600, rate: 100, cap: 10}] };
  });
  await p.onShow();
  assert.equal(p.data.orders[0].limit, 6000);
  const input = value => p.calculate({currentTarget:{dataset:{i:0}},detail:{value}});
  input('6100');
  assert.equal(p.data.orders[0].invalid, true);
  input('4000');
  assert.equal(p.data.orders[0].net, '560.00');
  wx.showModal = ({success}) => success({confirm:true});
  p.submit({currentTarget:{dataset:{op:'confirm',item:p.data.orders[0]}}});
  assert.deepEqual(calls[1], ['/api/customer/points/', {method:'POST',data:{id:3,revision:7,points:4000,op:'confirm'}}]);
});
