const test = require('node:test');
const assert = require('node:assert/strict');
const { compileFunction } = require('node:vm');
const { readFileSync } = require('node:fs');
const scene = 't'.repeat(32);
const base = '/api/customer/assisted-registration/';

function harness(t, overrides = {}) {
  let page;
  const calls = [], accepted = [];
  const results = {
    resolve: { version:'v1', notice_version:'n1', expires_at:new Date(Date.now()+7200000).toISOString() },
    'sms/send': { resend_in:60 },
    'sms/verify': { session:'proof' },
    profile: { name:'李明',birthday:'' },
    complete: { status:'member' },
    result: { status:'member' },
    ...overrides,
  };
  const dependencies = {
    configured:true, dateToday:()=>'2026-01-01', acceptRegistration:m=>accepted.push(m),
    async request(path, options) {
      calls.push([path,options]);
      const result = results[path.slice(base.length,-1)];
      if (result instanceof Error) throw result;
      return result;
    },
  };
  compileFunction(readFileSync(__dirname+'/../miniprogram/pages/assisted-registration/index.js','utf8'),
    ['require','Page'])(()=>dependencies,p=>{page=p;});
  page.setData = d => Object.assign(page.data,d);
  t.after(()=>page.onUnload());
  return {p:page,calls,accepted};
}

test('短信通过后才读取资料，号码固定，修改后重新核对并同意协议',async t=>{
  const {p,calls,accepted}=harness(t);
  await p.onLoad({scene});
  await p.send();
  await p.send();
  assert.equal(p.data.name,'');
  assert.deepEqual(calls[1],[base+'sms/send/',{method:'POST',data:{token:scene,notice_version:'n1'}}]);
  p.setData({code:'123456'});
  await p.verify();
  assert.deepEqual(calls[3][1].data,{session:'proof'});
  assert.equal(p.data.name,'李明');
  p.setData({birthday:'1990-01-01',confirmed:true});
  p.edit({currentTarget:{dataset:{field:'name'}},detail:{value:'李华'}});
  assert.equal(p.data.confirmed,false);
  await p.submit();
  assert.equal(calls.length,4);
  p.setData({confirmed:true,agreed:true});
  await Promise.all([p.submit(),p.submit()]);
  assert.equal(calls.length,5);
  assert.equal(calls[4][1].data.name,'李华');
  assert.equal(accepted.length,1);
  assert.equal(p.data.name,'');
  assert.equal(p.session,'');
});

test('无效码或已过期邀请不展示资料',async t=>{
  const {p,calls}=harness(t,{resolve:Object.assign(new Error(),{code:'invite_invalid'})});
  await p.onLoad({scene:'invalid'});
  assert.equal(calls.length,0);
  await p.onLoad({scene});
  assert.equal(p.data.stage,'ended');
  assert.equal(p.data.name,'');
});

test('提交断网只查询结果，不误报成功',async t=>{
  const {p,calls,accepted}=harness(t,{complete:new Error('网络失败')});
  await p.onLoad({scene});
  p.setData({code:'123456'});
  await p.verify();
  p.setData({birthday:'1990-01-01',confirmed:true,agreed:true});
  await p.submit();
  assert.equal(accepted.length,0);
  assert.equal(p.data.stage,'unknown');
  await p.result();
  assert.equal(calls.at(-1)[0],base+'result/');
  assert.equal(accepted.length,1);
});

test('邀请验证和资料核对均可查看隐私政策，关闭后保留输入和勾选状态', async t => {
  const {p,calls} = harness(t, {resolve: {
    notice:'详情见下方隐私政策。', title:'会员隐私协议', body:'协议正文',
    expires_at:new Date(Date.now()+7200000).toISOString(),
  }});
  await p.onLoad({scene});
  assert.equal(p.data.noticeLead,'详情见');
  p.setData({code:'123456'});
  for (const stage of ['verify','form']) {
    assert.equal(p.data.stage,stage);
    const before = {...p.data};
    const requests = calls.length;
    p.showPolicy();
    assert.equal(p.data.sheet,'policy');
    p.closeSheet();
    assert.deepEqual(p.data,before);
    assert.equal(calls.length,requests);
    if (stage === 'verify') {
      await p.verify();
      p.setData({agreed:true,confirmed:true});
    }
  }
  const markup = readFileSync(__dirname+'/../miniprogram/pages/assisted-registration/index.wxml','utf8');
  assert.match(markup,/bindtap="showPolicy">《隐私政策》/);
  assert.doesNotMatch(markup.split('<member-sheet')[0],/policy\.body/);
  assert.match(markup,/sheet==='policy'[^>]*bindclose="closeSheet">\s*<text selectable>{{policy\.body}}/);
});
