Page({
  data: { services: { bound: false, loading: true, failed: false } },

  onServiceState(event) {
    this.setData({ services: event.detail });
  },

  openAppointments() {
    const { bound, loading, failed } = this.data.services;
    if (loading || failed) return;
    const url = bound ? '/pages/appointments/index' : '/pages/join/index?next=appointments';
    wx.navigateTo({ url });
  },
});
