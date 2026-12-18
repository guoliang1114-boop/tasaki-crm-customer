const { memberTab } = require('../../lib/member-tab');
const { listGifts, giftHistory } = require('../../lib/gifts');

Page({
  ...memberTab(async () => ({ records: giftHistory(await listGifts()), selected: null }), { records: [] }),
  detail({ currentTarget }) {
    const record = this.data.records[currentTarget.dataset.index];
    if (record?.status === 'waiting') this.setData({ selected: record });
  },
  closeSheet() {
    this.setData({ selected: null });
  },
});
