const { memberTab, setTabSheet } = require('../../lib/member-tab');
const { listGifts, activeGifts, defaultGiftPhoto, fallbackDetailPhoto } = require('../../lib/gifts');

async function loadGifts() {
  try {
    const allGifts = await listGifts();
    const gifts = activeGifts(allGifts).map(gift => ({
      ...gift,
      listDeadline: gift.deadline.replace(/\s/g, ''),
    }));
    const showHistoryLink = !gifts.length && allGifts.some(gift => ['delivered', 'expired'].includes(gift.status));
    return { gifts, showHistoryLink, giftError: '' };
  } catch (error) {
    if (error.code === 'consumer_membership_required') throw error;
    return { gifts: [], showHistoryLink: false, giftError: '专属礼品暂时无法加载，点击重试' };
  }
}

const tab = memberTab(loadGifts, { gifts: [], sheet: '', selected: null });

Page({
  ...tab,
  fallbackDetailPhoto,
  async load() {
    if (this.loading) return;
    const scrollTop = this.scrollTop;
    this.closeSheet();
    await tab.load.call(this);
    if (!this.closed && scrollTop && this.data.gifts.length && this.data.member) {
      wx.nextTick(() => wx.pageScrollTo({ scrollTop, duration: 0 }));
    }
  },
  onPageScroll({ scrollTop }) {
    this.scrollTop = scrollTop;
  },
  fallbackPhoto({ currentTarget }) {
    const { index, id, src } = currentTarget.dataset;
    const gift = this.data.gifts[index];
    if (gift?.id === id && gift.photo === src && src !== defaultGiftPhoto) {
      this.setData({ [`gifts[${index}].photo`]: defaultGiftPhoto });
    }
  },
  openGift({ currentTarget }) {
    const selected = this.data.gifts.find(gift => gift.id === currentTarget.dataset.id);
    if (selected && !this.data.sheet) setTabSheet(this, 'detail', { selected });
  },
  closeSheet() {
    setTabSheet(this, '', { selected: null });
  },
});
