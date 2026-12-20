const asset = '../../../miniprogram/assets/member/';
const arrow = '<img class="arrow" src="../../../miniprogram/assets/v2/right.svg" alt="">';
const params = new URLSearchParams(location.search);
let state = params.get('state') || 'normal';
const routes = {
  code: ['会员码', '/pages/member-code/index', 'navigateTo'],
  works: ['我的作品', '/pages/works/index', 'navigateTo'],
  profile: ['个人资料与纪念日', '/pages/profile/index', 'navigateTo'],
  subscribe: ['消息订阅', '/pages/subscribe/index', 'navigateTo'],
  home: ['首页', '/pages/home/index', 'switchTab'],
  benefits: ['礼遇', '/pages/benefits/index', 'switchTab'],
  events: ['活动', '/pages/events/index', 'switchTab'],
  appointments: ['预约', '/pages/appointments/index', 'switchTab'],
  member: ['我的', '/pages/member/index', 'switchTab'],
  join: ['微信登录', '/pages/join/index', 'navigateTo'],
};
const $ = id => document.getElementById(id);
function notify(text) { parent.postMessage({ type: 'member-review', text }, '*'); }
function link(key, body, cls = '') { return `<a href="#${key}" data-route="${key}" class="${cls}">${body}</a>`; }
function row(key, title, detail = '') {
  return link(key, `<span class="fill">${title}${detail ? `<small>${detail}</small>` : ''}</span>${arrow}`, 'mline');
}
const keep = '<i class="mark keep">保留</i>';
function closeSheet() { $('sheet').hidden = true; $('shade').hidden = true; $('tabs').hidden = false; }
function sheet(title, body) {
  $('sheet-title').textContent = title; $('sheet-body').innerHTML = body;
  $('sheet').hidden = false; $('shade').hidden = false; $('tabs').hidden = true; $('close').focus();
}
function render() {
  closeSheet();
  if (state === 'loading') {
    $('content').innerHTML = `<div class="ring-loading" role="status" aria-label="正在载入"><img class="ring-loading-ring" src="${asset}loading-ring.png" alt=""></div>`;
    return;
  }
  if (state === 'error') {
    $('content').innerHTML = '<section class="block"><small role="alert">暂时无法读取会员信息。</small><button class="outline" data-action="retry">重新加载</button></section>';
    return;
  }
  if (state === 'signedout') {
    $('content').innerHTML = '<section class="block"><small>请登录会员账号后继续。</small>' + link('join', '微信登录', 'solid') + '</section>';
    return;
  }
  const prospect = state === 'prospect', empty = state === 'empty' || prospect, partial = state === 'partial';
  const pieces = ['white', 'gold', 'sakura'].slice(0, state === 'oneWork' ? 1 : state === 'twoWorks' ? 2 : 3);
  const workImages = pieces.map(metal =>
    `<span class="work-image ${metal}" aria-label="作品占位图"><span class="balance">${'<span class="pearl"></span>'.repeat(5)}</span></span>`
  ).join('');
  $('content').innerHTML = `<section class="block member"><div class="between"><span class="fill"><span class="serif name">${state === 'long' ? '欧阳雨桐·陈' : '陈女士'}</span><small>TASAKI ${prospect ? '客户' : '会员'} · 上海恒隆广场</small>${prospect ? '' : '<small>2024 年 3 月入会</small>'}</span>${prospect ? '' : link('code', `<img src="${asset}icon-code.png" alt=""><small>会员码</small>`, 'qr')}</div></section>
    <section class="block slim">${row('works', '<span class="section-label">我的作品</span> ' + keep, partial ? '暂时无法读取作品。' : empty ? '暂无已购作品' : '已购作品与保养记录')}
    ${empty || partial ? '' : link('works', workImages, 'pieces')}</section>
    <section><h3 class="title">资料与设置 ${keep}</h3><div class="block slim">${row('profile', '个人资料与纪念日', prospect ? '管理个人资料和重要日子' : '已记录 2 个纪念日')}${row('subscribe', '消息订阅', '已开启 3 项通知偏好')}${row('advisor', '专属顾问', state === 'noadvisor' ? '' : '周宁 · 上海恒隆广场')}</div></section>
    ${partial ? '<section><button class="outline" data-action="retry">部分信息暂时无法读取，点击重试</button></section>' : ''}
    <section class="block"><h3 class="title">更多</h3><button class="mline" data-action="privacy"><span class="fill">隐私协议</span>${arrow}</button><button class="outline" data-action="logout">退出登录</button></section>`;
}
// One pending invitation is sample data; markup and styling mirror custom-tab-bar.
$('tabs').innerHTML = [['home', 'home', '首页'], ['benefits', 'benefits', '礼遇'], ['events', 'events', '活动'], ['appointments', 'bookings', '预约'], ['member', 'me-active', '我的']].map(([route, icon, title]) => `<button data-route="${route}" aria-current="${route === 'member' ? 'page' : 'false'}" class="store-tab ${route === 'member' ? 'store-tab-active' : ''}"><img class="store-tab-icon" src="${asset + icon}.png" alt=""><span>${title}</span>${route === 'events' ? '<span class="store-tab-badge" aria-label="1 个待回复邀请">1</span>' : ''}</button>`).join('');
window.addEventListener('message', event => {
  if (event.source === parent && event.data?.type === 'review-marks') document.body.classList.toggle('clean', !event.data.show);
  if (event.source === parent && event.data?.type === 'review-locate') {
    const title = [...$('content').querySelectorAll('h3')].find(node => node.textContent.includes('资料与设置'));
    if (title) $('content').scrollTop = title.parentElement.offsetTop - 40;
  }
});
$('close').onclick = closeSheet; $('shade').onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
document.addEventListener('click', e => {
  const a = e.target.closest('[data-route]');
  if (a) {
    e.preventDefault(); const key = a.dataset.route;
    if (key === 'advisor') {
      notify('专属顾问打开 /pages/advisor/index 顾问名片。此预览不请求企微。');
      return;
    }
    const [name, path, method] = routes[key];
    notify(`${name} → ${path}（${method}）。地址来自当前小程序；HTML 仅核对入口，不执行微信跳转。`);
    return;
  }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'privacy') {
    notify('隐私协议：沿用 getPrivacyPolicy() + member-sheet，读取当前版本；不再跳转旧版登录页。下方为交互示意。');
    sheet('隐私说明', '<p>授权后可以使用会员服务。您可以在「我的」中管理个人资料和通知设置。</p><button class="cta" data-action="close">知道了</button>');
  }
  if (action === 'logout') {
    notify('退出登录：保留当前二次确认；真实小程序确认后清理登录态并 reLaunch 到 /pages/join/index。预览不影响账户。');
    sheet('退出登录', '<p>确认退出当前账户？</p><button class="cta" data-action="confirm-logout">确认退出</button><button class="cta clear" data-action="close">取消</button>');
  }
  if (action === 'close') closeSheet();
  if (action === 'confirm-logout') {
    closeSheet(); state = 'signedout'; render();
    notify('已模拟退出后的未登录状态；实际版本确认后 reLaunch → /pages/join/index。未操作真实账户。');
  }
  if (action === 'retry') {
    state = 'normal'; render(); notify('已模拟重试成功。实际版本继续使用现有 load()，失败可再次重试。');
  }
});
render();
