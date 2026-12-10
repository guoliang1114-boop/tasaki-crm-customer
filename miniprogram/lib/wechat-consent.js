function openWechatPrivacyContract() {
  return new Promise((resolve, reject) => {
    if (!wx.openPrivacyContract) {
      reject(new Error('当前微信版本无法打开隐私保护指引，请更新微信。'));
      return;
    }
    wx.openPrivacyContract({
      success: resolve,
      fail: () => reject(new Error('微信小程序隐私保护指引暂时无法打开，请联系管理员。')),
    });
  });
}

module.exports = { openWechatPrivacyContract };
