const { configured } = require('../../lib/transport');
const { categories, getWorks } = require('../../lib/concierge');

Page({
  data: {
    demo: !configured,
    loading: true,
    error: '',
    unbound: false,
    category: 'all',
    categories: [],
    summary: '',
    total: 0,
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
    this.setData({ loading: true, error: '', unbound: false });
    try {
      this.records = await getWorks();
      const years = this.records.map((work) => work.year).filter(Boolean).sort();
      const total = this.records.length;
      const summary = total ? total + ' 件珍藏' + (years.length ? ' · 始于 ' + years[0] + ' 年' : '') : '';
      const available = categories.filter((item) => item.id !== 'other' || this.records.some((work) => work.category === 'other'));
      const selected = available.some((item) => item.id === this.data.category) ? this.data.category : 'all';
      this.setData({ categories: available, total, summary, category: selected });
      this.displayWorks(selected);
    } catch (error) {
      this.records = [];
      this.setData({
        error: error.message || '作品暂时无法加载。',
        unbound: error.code === 'consumer_membership_required',
        works: [], total: 0, summary: '',
      });
    } finally {
      this.fetching = false;
      this.setData({ loading: false });
    }
  },

  displayWorks(category) {
    const works = category === 'all' ? this.records : this.records.filter((work) => work.category === category);
    this.setData({ category, works });
  },

  selectCategory(event) {
    const { category } = event.currentTarget.dataset;
    if (this.data.categories.some((item) => item.id === category)) this.displayWorks(category);
  },

  hideBrokenImage(event) {
    const { id, url } = event.currentTarget.dataset;
    this.records = this.records.map((work) => work.id === id && work.imageUrl === url ? { ...work, imageUrl: '' } : work);
    this.displayWorks(this.data.category);
  },
});
