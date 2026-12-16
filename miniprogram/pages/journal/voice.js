// WechatSI is a singleton. Ignore callbacks belonging to an earlier attempt.
let active = null;
const hints = {
  '-30001': '录音接口启动失败。请检查设备麦克风权限，关闭其他录音后重试。',
  '-30002': '录音已中断，请重新录音。',
  '-30003': '没有收到音频或音频发送失败，请检查麦克风和网络。',
  '-30004': '未能取得识别结果，请稍后再试。',
  '-30005': '微信语音识别服务暂时异常，请稍后再试。',
  '-30006': '语音识别超时，请分段录入。',
  '-30007': '录音启动参数异常，请更新小程序。',
  '-30008': '查询识别结果时网络连接失败，请检查网络。',
  '-30009': '微信语音服务鉴权失败，请稍后再试。',
  '-30010': '微信语音服务鉴权请求发送失败，请检查网络。',
  '-30011': '上一段录音仍在处理中，请稍后再试。',
  '-30012': '当前没有进行中的录音，请重新开始。',
};

function finish(session, feedback, text = '', settings = false) {
  if (active !== session) return;
  clearTimeout(session.timer);
  active = null;
  if (session.discard) return;
  const page = session.page;
  const draft = page.data.draft + text;
  page.setData({
    recording: false, preparing: false, processing: false, voiceSettings: settings,
    draft: draft.slice(0, 4000),
    feedback: draft.length > 4000 ? '已截取前 4000 字，请核对。' : feedback,
  });
}

function fail(session, stage, error = {}) {
  if (active !== session) return;
  const code = String(error?.retcode ?? error?.errCode ?? error?.errno ?? '');
  const reason = String(error?.msg || error?.errMsg || error?.message || '');
  const privacy = /privacy|隐私/i.test(reason);
  const denied = /auth deny|auth denied|permission denied|authorize:fail deny|拒绝授权/i.test(reason);
  const simulator = wx.getDeviceInfo?.().platform === 'devtools';
  let message = hints[code] || stage + '失败，请重试或使用键盘输入。';
  if (privacy || stage === '隐私授权') {
    message = /not declared|未声明|未配置|not in the privacy/i.test(reason)
      ? '小程序隐私指引未声明录音用途，请联系管理员。'
      : '微信隐私授权未完成，暂时无法录音。';
  } else if (denied || stage === '麦克风授权') {
    message = '未取得麦克风权限。请在小程序设置中开启录音，并检查系统麦克风权限。';
  } else if (simulator && ['-30001', '-30003'].includes(code)) {
    message += ' 当前为模拟器，也可在手机微信中重试。';
  }
  // Do not log the audio, recognition text, or the private journal.
  console.warn('[journal.voice]', stage, code || 'no_code', simulator ? 'devtools' : 'device');
  finish(session, message + (code ? '（' + code + '）' : ''), '', !privacy && (denied || stage === '麦克风授权' || code === '-30001'));
}

function stop(session) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => finish(session, '等待识别结果超时，请重试。'), 15000);
  try { session.manager.stop(); } catch (e) { fail(session, '结束录音', e); }
}

function start(session) {
  if (active !== session) return;
  try {
    const manager = requirePlugin('WechatSI').getRecordRecognitionManager();
    session.manager = manager;
    manager.onStart = () => {
      if (active !== session || session.discard || session.page.data.processing) return;
      clearTimeout(session.timer);
      session.page.setData({ preparing: false, recording: true, feedback: '' });
      session.timer = setTimeout(() => finish(session, '录音已超时，请重试。'), 75000);
    };
    manager.onRecognize = ({ result } = {}) => {
      if (active === session && result) session.partial = result;
    };
    manager.onStop = ({ result } = {}) => {
      const text = result || session.partial || '';
      finish(session, result ? '请核对转写内容后保存。' : text ? '仅取得部分文字，请核对。' : '未识别到语音，请重试。', text);
    };
    manager.onError = error => fail(session, '语音识别', error);
    session.timer = setTimeout(() => {
      if (active !== session) return;
      finish(session, '录音启动超时，请检查麦克风权限后重试。', '', true);
      try { manager.stop(); } catch { /* no active recorder */ }
    }, 12000);
    manager.start({ lang: 'zh_CN', duration: 60000 });
  } catch (e) { fail(session, '加载语音插件', e); }
}

function authorize(session) {
  if (active !== session) return;
  try {
    wx.authorize({
      scope: 'scope.record',
      success: () => start(session),
      fail: e => fail(session, '麦克风授权', e),
    });
  } catch (e) { fail(session, '麦克风授权', e); }
}

function leave() {
  const session = active;
  if (session?.page !== this || session.discard) return;
  session.discard = true;
  const processing = this.data.processing;
  this.setData({ recording: false, preparing: false, processing: false });
  if (!session.manager) finish(session, '');
  else if (!processing) stop(session);
}

module.exports = {
  voiceEnabled: true,
  onHide: leave,
  onUnload: leave,
  editNote(event) { this.setData({ draft: event.detail.value }); },
  voiceSettingChanged(event) {
    if (event.detail.authSetting?.['scope.record']) {
      this.setData({ voiceSettings: false, feedback: '已允许录音，请重新点击语音转文字。' });
    }
  },
  dictate() {
    if (!this.data.voiceEnabled || this.data.busy || this.data.processing || this.data.preparing) return;
    if (active) {
      if (active.page !== this || active.discard) return this.setData({ feedback: '上一段录音处理中，请稍后重试。' });
      if (!this.data.recording) return;
      this.setData({ processing: true });
      return stop(active);
    }
    if (this.data.draft.length >= 4000) return this.setData({ feedback: '笔记已达到 4000 字上限。' });
    const session = { page: this };
    active = session;
    this.setData({ preparing: true, feedback: '', voiceSettings: false });
    if (!wx.requirePrivacyAuthorize) return authorize(session);
    try {
      wx.requirePrivacyAuthorize({ success: () => authorize(session), fail: e => fail(session, '隐私授权', e) });
    } catch (e) { fail(session, '隐私授权', e); }
  },
};
