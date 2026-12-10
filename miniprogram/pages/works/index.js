const { getServiceRecords, getWorks } = require('../../lib/concierge');

Page({
  data: {
    loading: true,
    error: '',
    recordError: '',
    unbound: false,
    works: [],
  },

  onLoad() {
    return this.load();
  },

  onShow() {
    if (this.data.unbound) return this.load();
  },

  async load() {
    if (this.fetching) return;
    this.fetching = true;
    this.setData({ loading: true, error: '', recordError: '', unbound: false });
    try {
      const [works, records] = await Promise.allSettled([getWorks(), getServiceRecords()]);
      if (works.status === 'rejected') throw works.reason;
      const byWork = new Map();
      for (const record of records.value || []) {
        if (record.work_id == null) continue;
        if (!byWork.has(record.work_id)) byWork.set(record.work_id, []);
        byWork.get(record.work_id).push(record);
      }
      this.records = works.value.map((work) => ({ ...work, serviceRecords: byWork.get(work.id) || [] }));
      this.setData({
        works: this.records,
        recordError: records.status === 'rejected' ? '门店服务记录暂时无法读取。' : '',
      });
    } catch (error) {
      this.records = [];
      this.setData({
        error: error.message || '作品暂时无法加载。',
        unbound: error.code === 'consumer_membership_required',
        works: [],
      });
    } finally {
      this.fetching = false;
      this.setData({ loading: false });
    }
  },

  hideBrokenImage(event) {
    const { id, url } = event.currentTarget.dataset;
    this.records = this.records.map((work) => work.id === id && work.imageUrl === url ? { ...work, imageUrl: '' } : work);
    this.setData({ works: this.records });
  },

  toggleServiceRecords(event) {
    const { id } = event.currentTarget.dataset;
    this.records = this.records.map((work) => work.id === id ? { ...work, servicesOpen: !work.servicesOpen } : work);
    this.setData({ works: this.records });
  },
});
