// 关闭「放弃未保存的内容」离开确认：true = 全程不弹；后续要恢复改为 false 即可。
const DISABLE_DIRTY_GUARD = true;

// Use the same confirmation for the custom back button and guard native swipe-back.
function dirty(page, value = true) {
  if (DISABLE_DIRTY_GUARD) {
    page.hasChanges = false;
    if (!value) wx.disableAlertBeforeUnload?.();
    return;
  }
  if (!!page.hasChanges === value) return;
  page.hasChanges = value;
  if (value) wx.enableAlertBeforeUnload?.({ message: '离开后，本次修改将丢失。' });
  else wx.disableAlertBeforeUnload?.();
}
function leave(page, action) {
  if (DISABLE_DIRTY_GUARD) return action();
  if (page.data.saving || page.data.busy) return;
  if (!page.hasChanges) return action();
  page.discardAction = action;
  page.setData({ confirmDiscard: true });
}
function back(fallback = 'member') {
  if (getCurrentPages().length > 1) wx.navigateBack();
  else wx.switchTab({ url: '/pages/' + fallback + '/index' });
}
const formNavigation = {
  continueEditing() {
    this.setData({ confirmDiscard: false });
  },
  discard() {
    dirty(this, false);
    this.continueEditing();
    this.discardAction?.();
  },
};
module.exports = { dirty, leave, back, formNavigation };
