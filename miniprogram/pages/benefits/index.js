const { memberTab, setTabSheet } = require('../../lib/member-tab');
const { getBenefits } = require('../../lib/membership');
const { listGifts, activeGifts, confirmGift } = require('../../lib/gifts');

function benefitView(item) {
  const { redemption } = item;
  const action = redemption === 'event' ? '查看活动' : redemption === 'service' ? '预约服务' : '到店咨询';
  return { ...item, action, url: { event: '/pages/events/index', service: '/pages/booking/index' }[redemption] || '' };
}

async function loadGifts(lastGiftId) {
  try {
    const allGifts = await listGifts();
    const gifts = activeGifts(allGifts);
    const showHistoryLink = !gifts.length && allGifts.some(gift => ['delivered', 'expired'].includes(gift.status));
    const current = Math.max(0, gifts.findIndex(gift => gift.id === lastGiftId));
    return { gifts, current, showHistoryLink, giftError: '' };
  } catch (error) {
    if (error.code === 'consumer_membership_required') throw error;
    return { gifts: [], current: 0, showHistoryLink: false, giftError: '专属礼品暂时无法加载，点击重试' };
  }
}

async function loadBenefits(member) {
  try {
    const benefits = await getBenefits(member);
    return { benefits: benefits.map(benefitView), benefitError: '' };
  } catch (error) {
    if (error.code === 'consumer_membership_required') throw error;
    return { benefits: [], benefitError: '会员礼遇暂时无法加载，点击重试' };
  }
}

const tab = memberTab(async function (member) {
  const [benefitState, giftState] = await Promise.all([loadBenefits(member), loadGifts(this.lastGiftId)]);
  return {
    ...giftState,
    ...benefitState,
    showGifts: giftState.gifts.length > 0 || !!giftState.giftError,
    showBenefits: benefitState.benefits.length > 0 || !!benefitState.benefitError,
  };
}, { gifts: [], benefits: [], current: 0, cardHeight: 145, sheet: '', saving: false });

Page({
  ...tab,
  async load() {
    if (this.data.saving || this.loading) return;
    const { globalData } = getApp();
    const target = globalData.giftTarget;
    globalData.giftTarget = null;
    this.lastGiftId = target ?? this.data.gifts[this.data.current]?.id;
    setTabSheet(this, '', { selected: null, claimError: '' });
    await tab.load.call(this);
    if (!this.closed && target != null) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    if (!this.closed && this.data.gifts.length > 1) this.measureCards();
  },
  onResize() {
    if (this.data.gifts.length > 1) this.measureCards();
  },
  measureCards() {
    wx.nextTick(() => {
      if (this.closed) return;
      this.createSelectorQuery().selectAll('.gift-body').boundingClientRect(rects => {
        if (!this.closed && rects?.length) {
          const height = Math.max(145, ...rects.map(rect => Math.ceil(rect.height) + 40));
          if (height !== this.data.cardHeight) this.setData({ cardHeight: height });
        }
      }).exec();
    });
  },
  changeGift({ detail }) {
    if (detail.current !== this.data.current) this.setData({ current: detail.current });
  },
  selectGift({ currentTarget }) {
    this.setData({ current: currentTarget.dataset.index });
  },
  openGift({ currentTarget }) {
    const index = currentTarget.dataset.index;
    if (index !== this.data.current) return this.setData({ current: index });
    const selected = this.data.gifts[index];
    if (!selected || this.data.sheet) return;
    setTabSheet(this, selected.status === 'waiting' ? 'detail' : 'claim', { selected, claimError: '' });
  },
  closeSheet() {
    if (!this.data.saving) setTabSheet(this, '', { selected: null, claimError: '' });
  },
  async confirm() {
    if (this.data.saving || this.data.sheet !== 'claim') return;
    const id = this.data.selected.id;
    this.setData({ saving: true, claimError: '' });
    try {
      const selected = await confirmGift(id);
      if (this.closed) return;
      const gifts = this.data.gifts.map(gift => gift.id === id ? selected : gift);
      setTabSheet(this, 'success', { selected, gifts, saving: false });
      if (gifts.length > 1) this.measureCards();
    } catch (error) {
      if (this.closed) return;
      this.setData({ saving: false });
      if (error.status === 404 || ['gift_unavailable', 'consumer_membership_required'].includes(error.code)) {
        wx.showToast({ title: error.message, icon: 'none' });
        return this.load();
      }
      this.setData({ claimError: error.message || '领取失败，请重试。' });
    }
  },
  showRecords() {
    this.closeSheet();
    wx.navigateTo({ url: '/pages/gift-records/index' });
  },
});
