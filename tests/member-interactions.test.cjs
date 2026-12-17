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

test('积分取消区分结算、礼品、服务与礼遇，已预约时只跳转预约页', () => {
  const p = page('points');
  p.data.wallet = { revision: 1 };
  let prompt, route;
  wx.showModal = options => { prompt = options; };
  wx.switchTab = ({url}) => { route = url; };
  for (const [item, title] of [
    [{state:'待确认'}, '取消结算'], [{kind:'礼遇'}, '取消领取'],
    [{kind:'积分兑换'}, '取消礼品兑换'], [{service:'restring'}, '取消服务兑换'],
    [{service:'restring',booking:'2026-12-20'}, '请先取消关联预约'],
  ]) {
    p.submit({currentTarget:{dataset:{item,op:'cancel'}}});
    assert.equal(prompt.title,title);
    prompt.success({confirm:!!item.booking});
  }
  assert.equal(route,'/pages/appointments/index');
  assert.equal(p.data.busy,false);
});

test('明细切换和空列表、提交失败时保留抵扣输入', async () => {
  const p = page('points',async () => {throw Error('网络异常');});
  p.data.wallet = {entries:[{delta:100},{delta:-10},{held:5,delta:-5}]};
  p.data.orders = [{points:200}];
  for (const [i,count] of [3,1,1,0].entries()) {
    p.filter({currentTarget:{dataset:{i}}});
    assert.equal(p.data.entries.length,count);
  }
  await p.load({op:'confirm'});
  assert.equal(p.data.orders[0].points,200);
  assert.equal(p.data.error,'网络异常');
});

test('潜客创建日期不是入会日期，会员保留入会时间', () => {
  const { displayMember } = require('../miniprogram/lib/membership');
  const profile = { member_since: '2026-09-01', store: '上海' };
  assert.doesNotMatch(displayMember({ ...profile, status: 'prospect' }).label, /入会/);
  assert.match(displayMember({ ...profile, status: 'member' }).label, /2026 年 9 月入会/);
});

test('积分按游标翻页，失败不丢失首屏，快速切换分类忽略先发后到的响应', async () => {
  let finish;
  let failed = false;
  const p = page('points', async url => {
    if (url.endsWith('category=income')) return new Promise(resolve => { finish = resolve; });
    if (url.endsWith('category=expense')) return { entries: [{id: 51, delta: -10}], has_more: true };
    assert.equal(url, '/api/customer/points/?ledger=1&category=expense&before=51');
    if (!failed) { failed = true; throw Error('稍后重试'); }
    return { entries: [{id: 4, delta: -15}], has_more: false };
  });
  p.data.wallet = {has_more: true};
  const change = i => p.filter({ currentTarget: { dataset: { i } } });
  const stale = change(1);
  await change(2);
  finish({ entries: [{id: 12, delta: 8}], has_more: false });
  await stale;
  assert.equal(p.data.entries[0].id, 51);
  await p.ledger();
  assert.equal(p.data.pageError, '稍后重试');
  assert.equal(p.data.entries.length, 1);
  await p.ledger();
  assert.deepEqual(p.data.entries.map(e => e.id), [51, 4]);
  assert.equal(p.data.more, false);
});

test('凭证直达定位本人待用礼遇，个人限额和库存分别显示', async () => {
  const p = page('points', async () => ({
    balance: 8620, tickets: [{id: 9, state: '已使用', benefit_id: 3}, {id: 4, state: '待使用', benefit_id: 3}],
    benefits: [{id: 3, yearly_limit: 4, used: 2, remaining: 1}],
  }));
  p.onLoad({tab: '2', ticket: '4'});
  await p.onShow();
  assert.equal(p.data.tab, 2);
  assert.equal(p.data.balanceText, '8,620');
  assert.equal(p.data.receipts[0].id, 4);
  assert.equal(p.data.benefits[0].ticket.id, 4);
  assert.equal(p.data.benefits[0].personal, 2);
  assert.equal(p.data.benefits[0].remaining, 1);
});

test('按订单发起时的规则预估实付赠分，凭证预约不可换服务', () => {
  const { settlement } = require('../miniprogram/lib/member-wallet');
  const order = settlement({amount: 600.01, cap: 10, rate: 100, earn: 10}, 8620, 4000);
  assert.equal(order.net, '560.01');
  assert.equal(order.expected, 56);
  assert.equal(order.discount, 40);
  const p = page('booking');
  p.voucher = '15';
  p.data.services = [{id: 'care'}, {id: 'visit'}];
  p.data.serviceIndex = 0;
  p.chooseService({detail: {value: '1'}});
  assert.equal(p.data.serviceIndex, 0);
});

test('抵扣上限在正常、超限再恢复时均显示，支付后可回到明细', async () => {
  const order = { id: 6, kind: '门店结算', name: 'A', amount: 600, state: '待确认', rate: 100, cap: 10, earn: 10 };
  const p = page('points', async () => ({ balance: 8620, tickets: [order] }));
  wx.setNavigationBarTitle = () => {};
  p.onLoad({order:'6'});
  await p.onShow();
  assert.equal(p.data.activeOrder.limitText, '6,000');
  p.calculate({detail:{value:'6600'}});
  assert.ok(p.data.activeOrder.invalid);
  p.calculate({detail:{value:'4000'}});
  assert.equal(p.data.activeOrder.limitText, '6,000');
  assert.equal(p.data.activeOrder.net, '560.00');
  assert.equal(p.data.activeOrder.expected, 56);
  Object.assign(order, {state:'已支付', paid:560, points:4000, earned:56});
  await p.onShow();
  assert.equal(p.data.recent[0].orderLabel,'查看抵扣结果');
  assert.equal(p.data.activeOrder.pointsText, '4,000');
  const parent = {route:'pages/points/index', data:{tab:2,filter:3}, setData(changes){Object.assign(this.data,changes);}};
  global.getCurrentPages = () => [parent,p];
  let returned = false;
  wx.navigateBack = () => { returned = true; };
  try { p.viewLedger(); } finally { delete global.getCurrentPages; }
  assert.ok(returned);
  assert.deepEqual(parent.data,{tab:0,filter:0});
});

test('分开显示门店结算、免费礼遇及兑换，按实际宽限数量和兑换条款显示',async () => {
  const p = page('points', async () => ({
    balance: 2032, extended: 70, upcoming: [{date:'2026-12-24', points:120, extended:70}],
    tickets: [
      {id:1,kind:'门店结算',state:'待收款'},
      {id:2,kind:'礼遇',state:'待使用',code:'AB1290CD34EF',benefit_id:5},
      {id:3,kind:'积分兑换',state:'待使用',points:2000,return_grace:9},
    ], products:[{days:7},{days:30}],
  }));
  p.onLoad({tab:'2'});
  await p.onShow();
  assert.equal(p.data.claims[0].url, '/pages/benefit-ticket/index?id=2');
  assert.equal(p.data.exchanges.length,1);
  assert.equal(p.data.recent[0].orderLabel,'待门店收款');
  assert.equal(p.data.upcoming[0].extendedText,'70');
  assert.ok(p.data.multipleTerms);
  let modal;
  wx.showModal = m => {modal = m;};
  p.submit({currentTarget:{dataset:{op:'cancel',item:p.data.exchanges[0]}}});
  assert.match(modal.content,/2,000.*9 天/);
});

test('礼遇详情只展示所选礼遇，已预约时必须先解除预约，失效后不保留旧码', async () => {
  const ticket = {id:7, kind:'礼遇',state:'待使用',code:'AB1290CD34EF',booking:'12-20 14:00'};
  const p = page('benefit-ticket',async () => ({tickets:[ticket],benefits:[],growth:{level:'银卡'},name:'测试'}));
  p.onLoad({id:'7'});
  await p.onShow();
  assert.equal(p.data.code,'AB12 90CD 34EF');
  let modal;
  wx.showModal = m => {modal = m;};
  p.cancel();
  assert.equal(modal.confirmText,'查看预约');
  Object.assign(ticket,{state:'已使用',code:'',verified_store:'门店'});
  await p.onShow();
  assert.equal(p.data.status,'已核销');
  assert.equal(p.data.code,'');
  assert.equal(p.data.used,'门店');
  ticket.kind='积分兑换';
  await p.onShow();
  assert.equal(p.data.ticket,null);
  assert.match(p.data.error,/未找到/);
});

test('等级摘要保留全部礼遇，规则失败只读当前会员数据，拒绝访问时不重试', async () => {
  const { growthView, memberBasics } = require('../miniprogram/lib/member-wallet');
  const grade = growthView({next_rewards:['预览','鉴赏'], rewards:['保养','生日礼遇']});
  assert.equal(grade.nextRewards, '预览、鉴赏');
  assert.equal(grade.currentRewards, '保养、生日礼遇');
  const requests = [];
  const request = async url => {
    requests.push(url);
    if (url.endsWith('grade=1')) throw Error('加载失败');
    return { level:'银卡', balance:0 };
  };
  assert.equal(await memberBasics(request,{status:403}), null);
  const p = page('member-rules',request);
  await p.onLoad({});
  assert.equal(p.data.fallbackLevel,'银卡');
  assert.deepEqual(requests,['/api/customer/points/?grade=1','/api/customer/points/?benefits=1']);
});

test('明细首屏失败仍显示账户与各批宽限天数，重试只读取明细', async () => {
  const requests = [];
  const p = page('points',async url => {
    requests.push(url);
    if (url.endsWith('account=1')) return { balance:8620, due:0, tickets:[], ledger_separate:true,
      grace_periods:[{days:7,points:70},{days:10,points:30},{days:null,points:15}] };
    if (requests.length === 2) throw Error('服务不可用');
    return {entries:[{id:3,order:'SH-12',delta:120}],has_more:false};
  });
  p.onLoad({});
  await p.onShow();
  assert.equal(p.data.balanceText,'8,620');
  assert.equal(p.data.error,'');
  assert.equal(p.data.pageError,'服务不可用');
  assert.equal(p.data.graceText,'70 积分已延长 7 天 · 30 积分已延长 10 天 · 15 积分处于宽限期');
  await p.ledger();
  assert.equal(p.data.pageError,'');
  assert.equal(requests.length,3);
  assert.equal(requests[2],requests[1]);
  assert.equal(p.data.entries[0].order,'SH-12');
});

test('未领取礼遇支持详情领取和原列表直领，领取后仍显示同一凭证', async () => {
  const wallet = {name:'测试',growth:{level:'金卡'},tickets:[],revision:1,
    benefits:[{id:7,remaining:1,yearly_limit:1,used:0,service:'care',name:'保养'}]};
  const p = page('benefit-ticket',async (url, options) => {
    if (options.method === 'POST') {
      assert.deepEqual(options.data,{op:'claim',id:7,revision:1});
      wallet.tickets=[{id:4,benefit_id:7,kind:'礼遇',state:'待使用',code:'012345'}];
      wallet.revision++;
    }
    return wallet;
  });
  p.onLoad({benefit:'7'});
  await p.onShow();
  assert.equal(p.data.status,'待领取');
  assert.equal(p.data.item.detailUrl,'/pages/benefit-ticket/index?benefit=7');
  let modal;
  wx.showModal = m => {modal=m;};
  p.claim();
  modal.success({confirm:false});
  assert.equal(p.data.status,'待领取');
  modal.success({confirm:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(p.data.code,'012 345');
  assert.equal(p.data.status,'待核销');
  await p.onShow();
  assert.equal(p.data.ticket.id,4);
});

test('礼品与服务兑换完成后提示凭证生成，失败时不提示成功', async () => {
  const p = page('points', async (url,options) => {
    if (options.data.id === 3) throw Error('库存不足');
    return {balance:100,tickets:[{id:7,kind:'积分兑换',state:'待使用'}]};
  });
  const tips = [];
  wx.showToast = ({title})=>tips.push(title);
  for (const id of [1,2,3]) await p.load({op:'exchange',id});
  assert.deepEqual(tips,['兑换成功，已生成凭证','兑换成功，已生成凭证']);
  assert.equal(p.data.error,'库存不足');
});

test('礼遇取消预约仅经原预约接口操作，确认后保留核销码并刷新状态', async () => {
  const calls = [];
  const ticket = {id:9,kind:'礼遇',name:'保养',state:'待使用',code:'TEST',booking:'2026-12-19 10:00',booking_id:21,can_cancel_booking:true};
  const transport = require('../miniprogram/lib/transport');
  const bookingPath = require.resolve('../miniprogram/lib/booking');
  const previous = require.cache[bookingPath];
  const local = transport.localData;
  delete require.cache[bookingPath];
  transport.localData = false;
  try {
    const p = page('benefit-ticket',async (url, options) => {
      if (options.method === 'POST') {
        calls.push(url);
        return {};
      }
      return {tickets:[calls.length ? {...ticket,booking:'',can_cancel_booking:false} : ticket],
        name:'陈女士',growth:{level:'金卡'},benefits:[]};
    });
    p.onLoad({id:9});
    await p.onShow();
    let modal;
    wx.showModal = m => {modal = m;};
    p.cancelBooking();
    assert.equal(modal.confirmText,'取消预约');
    modal.success({confirm:false});
    assert.deepEqual(calls,[]);
    p.cancelBooking();
    modal.success({confirm:true});
    modal.success({confirm:true});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,['/api/customer/appointments/21/cancel/']);
    assert.equal(p.data.ticket.booking,'');
    assert.equal(p.data.code,'TEST');
  } finally {
    transport.localData = local;
    if (previous) require.cache[bookingPath] = previous;
    else delete require.cache[bookingPath];
  }
});

test('礼遇二维码只展示匹配的本人凭证，画布不可用仍能手输，积分码格式不变', async () => {
  const ticket = { id: 5, kind: '礼遇', state: '待使用', code: '012345' };
  const qr = { id: 6, matrix: [[true]] };
  const p = page('benefit-ticket', async path => {
    assert.equal(path, '/api/customer/points/?ticket=5');
    return { tickets: [ticket], benefit_qr: qr, benefits: [], growth: {} };
  });
  p.onLoad({ id: '5' });
  await p.onShow();
  assert.equal(p.data.hasQr, false);
  qr.id = 5;
  p.createSelectorQuery = () => ({
    select() { return this; }, fields() { return this; }, exec(cb) { cb([]); },
  });
  await p.onShow();
  assert.match(p.data.qrError, /请向顾问出示/);
  assert.equal(p.data.code, '012 345');
  const { displayCode } = require('../miniprogram/lib/member-wallet');
  assert.equal(displayCode('012345', '积分兑换'), '0123 45');
});

test('暂停积分后旧账户和抵扣链接均返回首页', async () => {
  for (const query of [{}, { order: '12' }]) {
    const p = page('points', async () => ({ points_enabled: false }));
    let route;
    wx.switchTab = ({ url }) => { route = url; };
    p.onLoad(query);
    await p.onShow();
    assert.equal(route, '/pages/home/index');
    assert.equal(p.data.wallet, null);
  }
});

test('我的凭证仅列出历史待办，待收款订单不能由顾客取消', async () => {
  const p = page('vouchers', async () => ({
    points_enabled: false, revision: 8, tickets: [
      { id: 1, kind: '礼遇', state: '待使用' },
      { id: 2, kind: '服务凭证', state: '待使用', service: 'care', code: 'T82601' },
      { id: 3, kind: '礼品凭证', state: '已使用' },
      { id: 4, kind: '门店结算', state: '待收款' },
    ],
  }));
  await p.onShow();
  assert.deepEqual(p.data.rows.map(row => row.id), [2, 4]);
  assert.equal(p.data.rows[0].code, 'T82601');
  wx.showModal = () => assert.fail('不应提示顾客取消待收款订单');
  p.cancel({ currentTarget: { dataset: { id: 4 } } });
});

test('停用积分时旧积分规则链接不展示空规则页', async () => {
  const p = page('member-rules', async () => ({ points_enabled: false, policy: null }));
  let route;
  wx.switchTab = ({ url }) => { route = url; };
  await p.onLoad({ type: 'points' });
  assert.equal(route, '/pages/home/index');
  assert.equal(p.data.pointsEnabled, false);
});

test('暂停礼遇时只列出已发凭证，旧领取链接不能把同号凭证当成可领礼遇', async () => {
  const { benefitRows } = require('../miniprogram/lib/member-wallet');
  const wallet = {
    name: '测试', growth: { level: '金卡' }, features: { benefits: false, booking: false },
    benefits: [], tickets: [
      { id: 7, kind: '礼遇', benefit_id: 3, state: '待使用', code: '012345' },
      { id: 8, kind: '礼遇', benefit_id: 4, state: '已取消' },
    ],
  };
  const rows = benefitRows(wallet);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].issuedOnly, true);
  assert.equal(rows[0].detailUrl, '/pages/benefit-ticket/index?id=7');
  const p = page('benefit-ticket', async () => wallet);
  p.onLoad({ benefit: '7' });
  await p.onShow();
  assert.equal(p.data.ticket, null);
  p.onLoad({ id: '7' });
  await p.onShow();
  assert.equal(p.data.code, '012 345');
  assert.equal(p.data.bookingEnabled, false);
});
