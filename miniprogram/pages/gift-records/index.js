const { memberTab } = require('../../lib/member-tab');
const { listGifts, giftHistory, defaultGiftPhoto, fallbackDetailPhoto } = require('../../lib/gifts');

Page({
  ...memberTab(async () => ({ records: giftHistory(await listGifts()), selected: null }), { records: [] }),
  fallbackDetailPhoto,
  fallbackRecordPhoto({ currentTarget }) {
    const { index, id, src } = currentTarget.dataset;
    const record = this.data.records[index];
    if (record?.id === id && record.photo === src && src !== defaultGiftPhoto) {
      this.setData({ [`records[${index}].photo`]: defaultGiftPhoto });
    }
  },
  detail({ currentTarget }) {
    const record = this.data.records[currentTarget.dataset.index];
    if (record?.status === 'waiting') this.setData({ selected: record });
  },
  closeSheet() {
    this.setData({ selected: null });
  },
});
