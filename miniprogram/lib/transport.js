const { apiBaseUrl } = require('./config');

const origin = apiBaseUrl.trim().replace(/\/+$/, '');
const configured = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin);
const messages = {
  wechat_not_configured: '会员服务正在准备中。',
  wechat_unavailable: '微信服务暂时不可用，请稍后重试。',
  wechat_login_rejected: '微信凭证已失效，请重新尝试。',
  wechat_phone_rejected: '手机号授权已失效，请重新授权。',
  wechat_token_unavailable: '微信服务暂时不可用，请稍后重试。',
  privacy_version_changed: '隐私政策已更新，请重新阅读并确认。',
  privacy_not_published: '会员协议正在准备中。',
  consumer_identity_conflict: '这份档案的微信关联需要门店核实。',
  consumer_phone_conflict: '该手机号关联的档案需要门店核实。',
  consumer_membership_required: '请先完成手机号核验与隐私授权。',
  capacity_reached: '活动余位不足，请调整携伴人数后重试。',
  rsvp_closed: '本次活动的回执已截止。',
  check_in_unavailable: '签到码将在活动当天对确认出席的客户开放。',
  booking_slot_unavailable: '这个时段已不可选，请重新选择。',
  booking_duplicate_time: '同一时间已有一条预约，请选择其他时段。',
  booking_change_closed: '这条预约的改期或取消时间已过。',
  booking_account_changed: '会员资料已更新，请刷新后重试。',
};

let token = '';
let pendingLogin;

function transportError(response) {
  const body = response.data || {};
  const code = typeof body.code === 'string' ? body.code : '';
  const error = new Error(messages[code] || (response.statusCode === 404 ? '这条记录暂时无法查看。' : '操作未完成，请稍后重试。'));
  error.code = code;
  error.status = response.statusCode;
  return error;
}

function send(path, { method = 'GET', data, authorization = '' } = {}) {
  if (!configured || typeof path !== 'string' || !path.startsWith('/api/customer/')) {
    return Promise.reject(new Error('会员服务尚未连接。'));
  }
  return new Promise((resolve, reject) => {
    wx.request({
      url: origin + path,
      method,
      data,
      timeout: 12000,
      header: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: `Bearer ${authorization}` } : {}),
      },
      success(result) {
        if (result.statusCode >= 200 && result.statusCode < 300) resolve(result.data);
        else reject(transportError(result));
      },
      fail() { reject(new Error('网络连接失败，请检查网络后重试。')); },
    });
  });
}

function login() {
  if (!configured) return Promise.reject(new Error('会员服务尚未连接。'));
  if (token) return Promise.resolve(token);
  if (!pendingLogin) {
    pendingLogin = new Promise((resolve, reject) => {
      wx.login({
        success(result) {
          if (result.code) resolve(result.code);
          else reject(new Error('未取得微信登录凭证，请重试。'));
        },
        fail() { reject(new Error('微信登录失败，请重试。')); },
      });
    }).then((code) => send('/api/customer/auth/wechat/', { method: 'POST', data: { code } }))
      .then((data) => {
        if (!data || typeof data.token !== 'string' || !data.token) throw new Error('未取得会员会话，请重试。');
        token = data.token;
        return token;
      }).finally(() => { pendingLogin = undefined; });
  }
  return pendingLogin;
}

async function request(path, { anonymous = false, method, data } = {}) {
  if (anonymous) return send(path, { method, data });
  const usedToken = await login();
  try {
    return await send(path, { method, data, authorization: usedToken });
  } catch (error) {
    if (error.status !== 401) throw error;
    if (usedToken === token) token = '';
    return send(path, { method, data, authorization: await login() });
  }
}

module.exports = { configured, request, login };
