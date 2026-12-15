// WechatSI shares one recorder across pages. Keep late results with their owner.
let owner = null;

function finish(page, message, result = '') {
  if (owner !== page) return;
  owner = null;
  page.recorder = null;
  if (page.discardVoice) return;
  const draft = page.data.draft + result;
  page.setData({
    recording: false, processing: false,
    draft: draft.slice(0, 4000),
    feedback: draft.length > 4000 ? '已截取前 4000 字，请核对。' : message,
  });
}

function leave() {
  if (owner !== this) return;
  this.discardVoice = true;
  this.setData({ recording: false, processing: false });
  try { this.recorder.stop(); } catch { finish(this, ''); }
}

module.exports = {
  onHide: leave,
  onUnload: leave,

  editNote(event) { this.setData({ draft: event.detail.value }); },

  dictate() {
    if (this.data.busy || this.data.processing) return;
    if (owner && owner !== this) return this.setData({ feedback: '上一段录音处理中，请稍后重试。' });
    try {
      if (owner === this) {
        this.setData({ processing: true });
        this.recorder.stop();
        return;
      }
      owner = this;
      this.discardVoice = false;
      const manager = requirePlugin('WechatSI').getRecordRecognitionManager();
      this.recorder = manager;
      manager.onStop = ({ result }) => finish(this, result ? '请核对转写内容后保存。' : '未识别到语音，请重试。', result || '');
      manager.onError = () => finish(this, '识别失败，请检查麦克风权限和网络，或手动输入。');
      this.setData({ recording: true, feedback: '' });
      manager.start({ lang: 'zh_CN', duration: 60000 });
    } catch {
      finish(this, '当前环境无法使用语音识别，请手动输入。');
    }
  },

};
