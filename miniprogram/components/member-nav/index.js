Component({
  properties: {
    title: String,
    back: Boolean,
    customBack: Boolean,
    gray: Boolean,
    fallback: { type: String, value: 'home' },
  },
  data: { status: 0, height: 44, compact: false },
  lifetimes: {
    attached() {
      const { statusBarHeight: status, windowWidth } = wx.getWindowInfo();
      const capsule = wx.getMenuButtonBoundingClientRect();
      const height = capsule.top >= status && capsule.height ? capsule.height + 2 * (capsule.top - status) : 44;
      this.setData({ status, height, compact: windowWidth < 390 || capsule.left - windowWidth / 2 < 83 });
    },
  },
  methods: {
    goBack() {
      if (this.data.customBack) return this.triggerEvent('return');
      if (getCurrentPages().length > 1) wx.navigateBack();
      else wx.switchTab({ url: '/pages/' + this.data.fallback + '/index' });
    },
  },
});
