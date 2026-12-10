const entries = [
  { icon: 'home', label: '首页', route: 'pages/home/index' },
  { icon: 'benefits', label: '礼遇', route: 'pages/benefits/index' },
  { icon: 'events', label: '活动', route: 'pages/events/index' },
  { icon: 'bookings', label: '预约', route: 'pages/appointments/index' },
  { icon: 'me', label: '我的', route: 'pages/member/index' },
];

Component({
  properties: {
    pageRoute: {
      type: String,
      value: '',
      observer(route) {
        if (route) this.setData({ activeRoute: route, hidden: false });
      },
    },
  },
  data: { entries, activeRoute: 'pages/home/index', hidden: true, pendingInvites: 0 },
  methods: {
    selectEntry({ currentTarget }) {
      const route = currentTarget.dataset.route;
      if (route !== this.data.activeRoute) wx.switchTab({ url: '/' + route });
    },
  },
});
