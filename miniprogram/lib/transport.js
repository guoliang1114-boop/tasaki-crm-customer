const { apiBaseUrl, useLocalEnrollmentPreview } = require('./config');
const { read, write } = require('./storage');

const origin = apiBaseUrl.trim().replace(/\/+$/, '');

function isDevelopmentOrTrial() {
  try {
    const { envVersion } = wx.getAccountInfoSync().miniProgram;
    return envVersion === 'develop' || envVersion === 'trial';
  } catch {
    return false;
  }
}

const localData = useLocalEnrollmentPreview && isDevelopmentOrTrial();
const configured = !localData && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin);
const sessionKey = localData ? 'preview-member-signed-out' : 'crm-member-signed-out';
const signInPaths = new Set(['/api/customer/join/', '/api/customer/join/recognized/', '/api/customer/phone/code/']);
for (const action of ['resolve', 'sms/send', 'sms/verify', 'profile', 'complete', 'result']) {
  signInPaths.add('/api/customer/assisted-registration/' + action + '/');
}
const messages = {
  wechat_not_configured: '会员服务正在准备中。',
  wechat_unavailable: '微信服务暂时不可用，请稍后重试。',
  wechat_login_rejected: '微信凭证已失效，请重新尝试。',
  wechat_phone_rejected: '手机号授权已失效，请重新授权。',
  sms_not_configured: '手机号验证服务尚未开放，请联系门店。',
  sms_test_account_not_allowed: '请使用 CRM 中已配置的联调微信和手机号。',
  sms_unavailable: '手机号验证服务暂时不可用，请稍后重试。',
  sms_invalid_code: '验证码不正确或已过期，请重新输入。',
  sms_rate_limited: '验证次数过多，请稍后再试。',
  sms_code_invalid: '验证码不正确，请重新输入。',
  sms_code_expired: '验证码已过期，请重新获取。',
  sms_code_too_soon: '验证码已发送，请稍后再获取。',
  sms_code_limit: '发送次数过多，请稍后再试。',
  sms_code_locked: '验证码尝试次数过多，请重新获取。',
  invalid_phone: '请填写正确的手机号，境外手机号需包含国际区号。',
  wechat_token_unavailable: '微信服务暂时不可用，请稍后重试。',
  privacy_version_changed: '隐私政策已更新，请重新阅读并确认。',
  privacy_not_published: '会员协议正在准备中。',
  consumer_not_recognized: '未找到已注册的会员档案，请完成注册。',
  consumer_identity_conflict: '这份档案的微信关联需要门店核实。',
  consumer_phone_conflict: '该手机号关联的档案需要门店核实。',
  consumer_membership_required: '请先完成手机号核验与隐私授权。',
  birthday_locked: '生日设置后不可修改，如需更正请联系门店。',
  gift_unavailable: '礼品状态已更新，请刷新后查看。',
  capacity_reached: '活动余位不足，请调整携伴人数后重试。',
  event_link_invalid: '邀请已失效，请联系邀请人。',
  already_registered: '您已有本场活动的邀请或报名，请在活动中查看。',
  registered_companions: '人数不能少于已确认的好友，请刷新后重试。',
  registration_closed: '邀请状态已变更，请刷新后查看。',
  companion_limit: '携伴人数超过本场活动上限，请调整后重试。',
  companion_requires_confirmation: '确认出席后才能选择携伴。',
  rsvp_closed: '本次活动的回执已截止。',
  check_in_unavailable: '签到码将在活动当天对确认出席的客户开放。',
  event_link_invalid: '现场签到码无效或已过期，请重新扫码。',
  event_too_early: '活动尚未开始签到，请在活动当天扫码。',
  event_ended: '活动已结束，无法签到。',
  event_unregistered: '您没有本场活动的有效报名记录。',
  check_in_event_mismatch: '签到码与当前活动不匹配，请重新扫码。',
  already_checked_in: '您已完成签到。',
  booking_slot_unavailable: '这个时段已不可选，请重新选择。',
  booking_duplicate_time: '同一时间已有一条预约，请选择其他时段。',
  booking_change_closed: '这条预约的改期或取消时间已过。',
  booking_account_changed: '会员资料已更新，请刷新后重试。',
  advisor_not_on_wecom: '顾问暂未开通企业微信，可致电门店联系。',
  wecom_not_configured: '专属顾问的企业微信服务暂未开通。',
  wecom_unavailable: '企业微信服务暂时不可用，请稍后重试。',
};

let token = '';
let pendingLogin;
let sessionRevision = 0;

function isSignedOut() { return read(sessionKey, false) === true; }

function setSignedOut(value) {
  write(sessionKey, value);
  if (value) {
    token = '';
    sessionRevision++;
  }
}

function signedOutError() {
  return Object.assign(new Error('请先登录会员账号。'), { code: 'consumer_membership_required' });
}

function transportError(response, path, method = 'GET') {
  const body = response.data || {};
  const code = typeof body.code === 'string' ? body.code : '';
  const labels = { phone: '手机号', sms_code: '验证码', birthday: '生日', name: '称呼',
    anniversaries: '纪念日', preferences: '偏好', slot: '预约时段', note: '预约备注', service: '服务' };
  const field = response.statusCode === 400 && Object.keys(labels).find((key) => Array.isArray(body[key]));
  const fieldMessage = field ? '请核对' + labels[field] + '。' : '';
  const notFoundMessage = path === '/api/customer/services/'
    ? '门店服务记录暂时不可用。'
    : method === 'GET' ? '这条记录暂时无法查看。' : '该功能暂未开放，请稍后重试。';
  const error = new Error(messages[code] || fieldMessage || (response.statusCode === 404 ? notFoundMessage : '操作未完成，请稍后重试。'));
  error.code = code;
  if (code === 'capacity_reached' && Number.isInteger(body.remaining)) {
    error.remaining = body.remaining;
    error.message = body.remaining ? '含本人最多可预留 ' + body.remaining + ' 席，请调整携伴人数。' : '活动名额已满。';
  }
  error.status = response.statusCode;
  return error;
}

function logWechatFailure(stage, { errMsg, errno, errCode } = {}, secrets = [], details = {}) {
  if (!isDevelopmentOrTrial()) return;
  let message = typeof errMsg === 'string' ? errMsg : '';
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret) message = message.split(secret).join('[已隐藏]');
  }
  message = message
    .replace(/\?[^\s"'<>]*/g, '?[已隐藏]')
    .replace(/\bBearer\s+[^\s"',;]+/gi, 'Bearer [已隐藏]')
    .replace(/\b(?:authorization|code|token|session|openid|unionid|phone|mobile|appid|appsecret)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi,
      field => field.replace(/([:=]\s*)[\s\S]+/, '$1[已隐藏]'))
    .replace(/(^|[^\d])\+?\d[\d -]{8,}\d(?!\d)/g, '$1[已隐藏]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 1000);
  console.warn('[会员登录诊断]', stage, {
    ...details,
    errMsg: message || null,
    errno: Number.isInteger(errno) ? errno : null,
    errCode: Number.isInteger(errCode) ? errCode : null,
  });
}

function send(path, { method = 'GET', data, authorization = '' } = {}) {
  if (!configured || typeof path !== 'string' || !path.startsWith('/api/customer/')) {
    return Promise.reject(new Error('会员服务暂时不可用，请稍后重试。'));
  }
  const diagnose = path === '/api/customer/auth/wechat/' || path === '/api/customer/assisted-registration/resolve/';
  const startedAt = diagnose ? Date.now() : 0;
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
        else {
          const error = transportError(result, path, method);
          if (diagnose) {
            logWechatFailure(path, {}, [], {
              method, status: result.statusCode, durationMs: Date.now() - startedAt,
              crmCode: /^[a-z]+(?:_[a-z]+)+$/.test(error.code || '') ? error.code : null,
            });
          }
          reject(error);
        }
      },
      fail({ errMsg, errno, errCode } = {}) {
        if (diagnose) logWechatFailure(path, { errMsg, errno, errCode },
          [data?.code, data?.token, authorization], { method, durationMs: Date.now() - startedAt });
        const error = new Error('网络连接失败，请检查网络后重试。');
        if (method === 'PATCH' && /(?:method.*(?:invalid|unsupported|not support|illegal)|(?:invalid|unsupported|illegal).*method)/i.test(errMsg || '')) {
          error.code = 'request_method_unsupported';
        }
        reject(error);
      },
    });
  });
}

function login() {
  if (!configured) return Promise.reject(new Error('会员服务暂时不可用，请稍后重试。'));
  if (token) return Promise.resolve(token);
  if (!pendingLogin) {
    const revision = sessionRevision;
    pendingLogin = new Promise((resolve, reject) => {
      wx.login({
        success(result) {
          if (result.code) resolve(result.code);
          else {
            logWechatFailure('wx.login 未返回 code', result);
            reject(new Error('未取得微信登录凭证，请重试。'));
          }
        },
        fail(error) {
          logWechatFailure('wx.login 失败', error);
          reject(new Error('微信登录失败，请重试。'));
        },
      });
    }).then((code) => send('/api/customer/auth/wechat/', { method: 'POST', data: { code } }))
      .then((data) => {
        if (revision !== sessionRevision) throw signedOutError();
        if (!data || typeof data.token !== 'string' || !data.token) throw new Error('未取得会员会话，请重试。');
        token = data.token;
        return token;
      }).finally(() => { pendingLogin = undefined; });
  }
  return pendingLogin;
}

async function request(path, { anonymous = false, method, data, restoreSession = false } = {}) {
  if (anonymous) return send(path, { method, data });
  if (isSignedOut() && !signInPaths.has(path) && !(restoreSession && path === '/api/customer/me/')) throw signedOutError();
  const revision = sessionRevision;
  const usedToken = await login();
  try {
    const result = await sendForClient(path, { method, data, authorization: usedToken }, revision);
    if (revision !== sessionRevision) throw signedOutError();
    return result;
  } catch (error) {
    if (revision !== sessionRevision) throw signedOutError();
    if (error.status !== 401 || error.code !== 'consumer_login_required') throw error;
    if (usedToken === token) token = '';
    const result = await sendForClient(path, { method, data, authorization: await login() }, revision);
    if (revision !== sessionRevision) throw signedOutError();
    return result;
  }
}

async function sendForClient(path, options, revision) {
  try {
    return await send(path, options);
  } catch (error) {
    if (revision !== sessionRevision) throw signedOutError();
    const hasPostAlias = path === '/api/customer/profile/' || path === '/api/customer/subscriptions/';
    if (options.method !== 'PATCH' || !hasPostAlias || (error.code !== 'request_method_unsupported' && error.status !== 405)) {
      throw error;
    }
    return send(path, { ...options, method: 'POST' });
  }
}

module.exports = { configured, isSignedOut, localData, request, login, setSignedOut };
