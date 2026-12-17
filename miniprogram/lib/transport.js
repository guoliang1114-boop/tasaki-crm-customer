const { apiBaseUrl, useLocalEnrollmentPreview } = require('./config');
const { read, write } = require('./storage');

const origin = apiBaseUrl.trim().replace(/\/+$/, '');

function allowsLocalData() {
  try {
    const { envVersion } = wx.getAccountInfoSync().miniProgram;
    return envVersion === 'develop' || envVersion === 'trial';
  } catch {
    return false;
  }
}

const localData = useLocalEnrollmentPreview && allowsLocalData();
const configured = !localData && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin);
const sessionKey = localData ? 'preview-member-signed-out' : 'crm-member-signed-out';
const signInPaths = new Set(['/api/customer/join/', '/api/customer/phone/code/']);
const messages = {
  feature_disabled: '此功能暂未开放，请返回上一页。',
  event_link_invalid: '链接或现场码已失效，请重新获取。',
  registration_closed: '报名已关闭或邀请名额已用完。',
  already_registered: '已有活动邀请或报名，请在活动页查看。',
  event_unregistered: '尚未确认出席，请先完成报名或等待审核。',
  registered_companions: '已有同行好友登记，请联系顾问变更出席。',
  event_ended: '活动已结束或未开放。',
  event_too_early: '请在活动当天签到。',
  already_checked_in: '您已完成签到，无需重复操作。',
  check_in_event_mismatch: '现场码与所选活动不符。',
  invalid_photo: '请使用 660 KB 以内的 JPG 或 PNG 照片。',
  summary_too_large: '请缩小时间范围，每次最多 100 篇、含标题约 1 万字。',
  summary_consent: '请确认本次 AI 总结授权。',
  summary_changed: '笔记内容已变化，请返回列表重新核对。',
  summary_unavailable: 'AI 服务暂不可用，请稍后重试。',
  advisor_unavailable: '当前没有可分享的专属顾问。',
  invalid_dates: '请选择正确的起止日期。',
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
  consumer_identity_conflict: '这份档案的微信关联需要门店核实。',
  consumer_phone_conflict: '该手机号关联的档案需要门店核实。',
  consumer_membership_required: '请先完成手机号核验与隐私授权。',
  capacity_reached: '活动余位不足，请调整携伴人数后重试。',
  companion_requires_confirmation: '确认出席后才能选择携伴。',
  rsvp_closed: '本次活动的回执已截止。',
  check_in_unavailable: '签到码将在活动当天对确认出席的客户开放。',
  booking_slot_unavailable: '这个时段已不可选，请重新选择。',
  booking_duplicate_time: '同一时间已有一条预约，请选择其他时段。',
  booking_change_closed: '这条预约的改期或取消时间已过。',
  booking_account_changed: '会员资料已更新，请刷新后重试。',
  advisor_not_on_wecom: '顾问暂未开通企业微信，可致电门店联系。',
  wecom_not_configured: '专属顾问的企业微信服务暂未开通。',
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

function transportError(response, path) {
  const body = response.data || {};
  const code = typeof body.code === 'string' ? body.code : '';
  const labels = { phone: '手机号', sms_code: '验证码', birthday: '生日', name: '称呼',
    anniversaries: '纪念日', preferences: '偏好', slot: '预约时段', note: '预约备注', service: '服务' };
  const field = response.statusCode === 400 && Object.keys(labels).find((key) => Array.isArray(body[key]));
  const fieldMessage = field ? '请核对' + labels[field] + '。' : '';
  const notFoundMessage = path === '/api/customer/services/' ? '门店服务记录暂时不可用。' : '这条记录暂时无法查看。';
  const error = new Error(messages[code] || fieldMessage || (response.statusCode === 404 ? notFoundMessage : '操作未完成，请稍后重试。'));
  error.code = code;
  error.status = response.statusCode;
  return error;
}

function send(path, { method = 'GET', data, authorization = '' } = {}) {
  if (!configured || typeof path !== 'string' || !path.startsWith('/api/customer/')) {
    return Promise.reject(new Error('会员服务暂时不可用，请稍后重试。'));
  }
  return new Promise((resolve, reject) => {
    wx.request({
      url: origin + path,
      method,
      data,
      timeout: path === '/api/customer/journal/summary/' ? 55000 : 12000,
      header: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: `Bearer ${authorization}` } : {}),
      },
      success(result) {
        if (result.statusCode >= 200 && result.statusCode < 300) resolve(result.data);
        else reject(transportError(result, path));
      },
      fail({ errMsg } = {}) {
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
          else reject(new Error('未取得微信登录凭证，请重试。'));
        },
        fail() { reject(new Error('微信登录失败，请重试。')); },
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
