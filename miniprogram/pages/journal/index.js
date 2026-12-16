const { request } = require('../../lib/transport');
const { chinaDate } = require('../../lib/booking');
const { getWorks } = require('../../lib/concierge');
const { loadInvitations } = require('../../lib/events');
const base = '/api/customer/journal/';
const intervals = [0, 7, 30, 90, -1];
const since = days => chinaDate(Date.now() - (days - 1) * 86400000);

const { voiceEnabled, ...voice } = require('./voice');

Page({
  ...voice,
  data: {
    voiceEnabled,
    mode: 'list', periods: ['全部', '近7天', '近30天', '近90天', '自定义'], period: 2,
    q: '', start: since(30), end: chinaDate(), notes: [], draft: '', title: '', topic: '',
    topics: ['未关联', '到店体验'], photo: '', feedback: '', busy: false,
  },
  onLoad(query) {
    this.id = Number(query.id) || null;
    if (query.topic || query.new) {
      this.setData({ mode: 'edit', topic: query.topic ? decodeURIComponent(query.topic) : '' });
      this.topics();
    } else if (this.id) this.setData({ mode: 'detail' });
  },
  onShow() {
    if (['edit','summary'].includes(this.data.mode)) return;
    if (this.data.mode === "consent") return this.summarize();
    if (this.id) this.detail();
    else this.list();
  },
  async run(task) {
    if (this.data.busy) return;
    this.setData({ busy: true, feedback: '' });
    try { await task(); }
    catch (e) { this.setData({ feedback: e.message || '操作未完成，请稍后重试。' }); }
    finally { this.setData({ busy: false }); }
  },
  filters() {
    const { period, q, start, end } = this.data;
    const days = intervals[period];
    return { q, ...(days > 0 ? { start: since(days), end: chinaDate() } : days ? { start, end } : {}) };
  },
  list() {
    return this.run(async () => {
      this.setData({ mode: 'list', notes: [], agreed: false, summary: null, failed: false });
      const data = this.filters();
      if (data.start > data.end) throw new Error('开始日期不能晚于结束日期。');
      const result = await request(base, { data });

      this.setData({ notes: result.notes, revision: result.revision, applied: data });
    });
  },
  period(e) {
    if (this.data.busy) return;
    this.setData({ period: Number(e.target.dataset.i) }, () => this.list());
  },
  change(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: e.detail.value });
    if (['start', 'end'].includes(key)) this.list();
  },
  async topics() {
    const works = await getWorks().catch(() => []);
    const events = await loadInvitations().catch(() => []);
    this.setData({ topics: [...new Set(['未关联', '到店体验', ...events.map(x => x.title), ...works.map(x => x.name)])] });
  },
  pick(e) { this.setData({ topic: Number(e.detail.value) ? this.data.topics[e.detail.value] : '' }); },
  detail() {
    return this.run(async () => {
      const { photo, ...note } = await request(base + this.id + '/');
      this.setData({ mode: 'detail', note, photo: photo || '', title: note.title, draft: note.text, topic: note.topic });
    });
  },
  edit() {
    this.setData({ mode: 'edit', feedback: '' });
    this.topics();
  },
  photo() {
    wx.chooseMedia({ count: 1, mediaType: ['image'], sizeType: ['compressed'],
      success: ({ tempFiles }) => {
        const file = tempFiles[0];
        if (file.size > 660000) return this.setData({ feedback: '请选用压缩后不超过 660 KB 的照片。' });
        wx.getFileSystemManager().readFile({
          filePath: file.tempFilePath, encoding: 'base64',
          success: ({ data }) => {
            const mime = data.startsWith('/9j/') ? 'jpeg' : data.startsWith('iVBOR') ? 'png' : '';
            if (!mime) return this.setData({ feedback: '请选择 JPG 或 PNG 格式照片。' });
            this.setData({ photo: 'data:image/' + mime + ';base64,' + data, feedback: '' });
          },
          fail: () => this.setData({ feedback: '无法读取照片，请重试。' }),
        });
      },
    });
  },
  removePhoto() { this.setData({ photo: '' }); },
  save() {
    const { title, draft, photo, topic, preparing, recording, processing } = this.data;
    if (preparing || recording || processing) return;
    if (!draft.trim()) return this.setData({ feedback: '请先写下笔记内容。' });
    return this.action('save', { title: title.trim() || draft.trim().slice(0, 24), text: draft.trim(), topic, photo });
  },
  confirm(e) {
    const action = e.currentTarget.dataset.action;
    const message = {
      share: '允许当前专属顾问查看本篇的文字、照片和关联信息？不包含其他笔记和摘要。',
      revoke: '撤销顾问对本篇笔记的查看权限？',
      delete: '删除后无法恢复，确定删除本篇笔记？',
    };
    wx.showModal({ title: '我的笔记', content: message[action], success: r => { if (r.confirm) this.action(action); } });
  },
  action(action, values = {}) {
    return this.run(async () => {
      const { photo, ...note } = await request(base + (this.id ? this.id + '/' : ''), { method: 'POST', data: { action, ...values } });
      if (action === 'delete') return wx.navigateBack();
      this.id = note.id;
      this.setData({ mode: 'detail', note, title: note.title, draft: note.text, photo: photo || '' });
    });
  },
  async summarize() {
    if (this.data.busy) return;
    await this.list();
    if (this.data.notes.length) this.setData({ mode: 'consent' });
  },
  agree(e) { this.setData({ agreed: e.detail.value.length > 0 }); },
  generate() {
    if (!this.data.agreed || this.data.mode !== 'consent') return;
    return this.run(async () => {
      const data = { ...this.data.applied, revision: this.data.revision, consent: true };
      this.setData({ agreed: false, failed: false });
      try {
        const summary = await request(base + 'summary/', { method: 'POST', data });
        this.setData({ mode: 'summary', summary });
      } catch (e) {
        this.setData({ failed: true });
        throw e;
      }
    });
  },
});
