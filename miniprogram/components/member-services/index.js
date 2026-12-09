const { configured } = require('../../lib/transport');
const { getMember, isBound } = require('../../lib/membership');

const demoAdvisor = { name: '王瑶', store: '上海恒隆广场精品店' };

function visibleName(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return /^(undefined|null)$/i.test(trimmed) ? '' : trimmed;
}

Component({
  properties: {
    showGreeting: { type: Boolean, value: false },
    showAppointmentsShortcut: { type: Boolean, value: false },
  },

  data: {
    demo: !configured,
    bound: false,
    loading: true,
    error: '',
    status: '',
    displayName: '',
    advisor: null,
    benefits: [],
  },

  lifetimes: {
    attached() {
      this.mounted = true;
      return this.loadMember();
    },
    detached() {
      this.mounted = false;
    },
  },

  pageLifetimes: {
    show() {
      return this.loadMember();
    },
  },

  methods: {
    notifyState() {
      this.triggerEvent('statechange', {
        bound: this.data.bound,
        loading: this.data.loading,
        failed: Boolean(this.data.error),
      });
    },

    async loadMember() {
      if (!this.mounted || this.pending) return;
      this.pending = true;
      this.setData({ loading: true, error: '' });
      this.notifyState();
      try {
        const member = await getMember();
        if (!this.mounted) return;

        const bound = Boolean(member && isBound(member));
        const advisor = configured ? member?.advisor : demoAdvisor;
        const advisorName = visibleName(advisor?.name);
        this.setData({
          bound,
          loading: false,
          status: member?.status || 'guest',
          displayName: visibleName(member?.name),
          advisor: bound && advisorName ? { ...advisor, name: advisorName, initial: Array.from(advisorName)[0] } : null,
          benefits: bound && Array.isArray(member?.benefits) ? member.benefits : [],
        });
      } catch (error) {
        if (!this.mounted) return;
        this.setData({
          bound: false,
          loading: false,
          error: error.message || '会员服务暂时无法加载。',
          status: '',
          displayName: '',
          advisor: null,
          benefits: [],
        });
      } finally {
        this.pending = false;
        if (this.mounted) this.notifyState();
      }
    },
  },
});
