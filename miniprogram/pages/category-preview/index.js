Page({
  goToMember() {
    const pages = getCurrentPages();
    if (pages.length > 1 && pages[pages.length - 2].route === 'pages/member/index') {
      wx.navigateBack();
    } else {
      wx.reLaunch({ url: '/pages/member/index' });
    }
  },
});
