const { categories, getServiceRecords, getWorks } = require('../../lib/concierge');

Page({
  data: {
    loading: true,
    error: '',
    recordError: '',
    unbound: false,
    category: 'all',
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
      this.records = works.value.map((work) => {
        const serviceRecords = byWork.get(work.id) || [];
        const recent = serviceRecords[0];
        return {
          ...work,
          serviceRecords,
          lastCare: work.lastCare || recent?.date || '',
          lastCareService: work.lastCareService || recent?.service || '',
        };
      });
      this.setData({
        works: this.records,
        category: this.records.some(work => work.category === this.data.category) ? this.data.category : 'all',
        year:
          this.records
            .map((w) => w.year)
            .filter(Boolean)
            .sort()[0] || '',
        categories: categories.filter((c) => c.id === 'all' || this.records.some((w) => w.category === c.id)),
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
    this.records = this.records.map((work) =>
      work.id === id && work.imageUrl === url ? { ...work, imageUrl: '' } : work,
    );
    this.setData({ works: this.records });
  },

  filter({ currentTarget }) {
    this.setData({ category: currentTarget.dataset.id });
  },
  openRecords({ currentTarget }) {
    this.setData({ selected: this.records[currentTarget.dataset.index] });
  },
  closeRecords() {
    this.setData({ selected: null });
  },
});
