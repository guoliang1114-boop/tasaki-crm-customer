const { localData } = require('../../lib/transport');
const { dateToday, enrollWithPhone, saveProfile, sendPhoneCode, signInWithWechat } = require('../../lib/membership');

Component({
  properties: {
    policyVersion: { type: String, value: '' },
    agreed: { type: Boolean, value: false },
    testMode: { type: Boolean, value: false },
    startOnRegistration: { type: Boolean, value: false },
  },

  data: {
    localData, mode: 'login', phone: '', code: '', memberName: '', birthday: '', today: '',
    busy: false, sending: false, error: '', notice: '', pending: false, profilePending: false, resendSeconds: 0,
  },

  lifetimes: {
    attached() {
      this.setData({ today: dateToday(), mode: this.data.startOnRegistration ? 'join' : 'login' });
    },
    detached() {
      this.closed = true;
      clearInterval(this.resendTimer);
    },
  },

  methods: {
    selectMode({ currentTarget }) {
      const { mode } = currentTarget.dataset;
      if (!['login', 'join'].includes(mode) || this.data.busy || this.data.sending || this.data.profilePending || mode === this.data.mode) return;
      this.setData({ mode, code: '', error: '', notice: '', pending: false });
    },

    changePhone({ detail }) { this.setData({ phone: detail.value, error: '', notice: '' }); },
    changeCode({ detail }) { this.setData({ code: detail.value, error: '' }); },
    changeMemberName({ detail }) { this.setData({ memberName: detail.value, error: '' }); },
    changeBirthday({ detail }) { this.setData({ birthday: detail.value, error: '' }); },

    async signIn() {
      if (this.data.busy) return;
      this.setData({ busy: true, error: '' });
      try {
        const member = await signInWithWechat();
        if (this.closed) return;
        if (member.status === 'guest') {
          this.setData({ mode: 'join' });
        } else {
          this.triggerEvent('joined', member);
        }
      } catch (error) {
        if (!this.closed) this.setData({ error: error.message });
      } finally {
        if (!this.closed) this.setData({ busy: false });
      }
    },

    async sendCode() {
      const { sending, agreed, phone, busy, resendSeconds } = this.data;
      if (localData || sending || !agreed || busy || resendSeconds || this.data.profilePending) return;
      this.setData({ sending: true, error: '', notice: '' });
      try {
        const result = await sendPhoneCode(phone);
        if (!this.closed) {
          const notice = result.delivery === 'test' ? '请填写约定的联调验证码。' : '验证码请求已受理，请输入验证码。';
          this.setData({ notice });
          this.startCountdown(result.resend_in);
        }
      } catch (error) {
        if (!this.closed) this.setData({ error: error.message });
      } finally {
        if (!this.closed) this.setData({ sending: false });
      }
    },

    startCountdown(seconds) {
      clearInterval(this.resendTimer);
      if (!Number.isInteger(seconds) || seconds < 1) return;
      const until = Date.now() + seconds * 1000;
      this.setData({ resendSeconds: seconds });
      this.resendTimer = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        if (remaining !== this.data.resendSeconds) this.setData({ resendSeconds: remaining });
        if (!remaining) clearInterval(this.resendTimer);
      }, 1000);
    },

    async submit({ detail }) {
      const { agreed, busy, sending, pending, policyVersion, mode, memberName, birthday } = this.data;
      if (!agreed || busy || sending || pending || !policyVersion || (!localData && mode === 'login')) return;
      const profile = mode === 'join' ? { name: memberName.trim(), birthday } : undefined;
      if (profile && (!profile.name || !profile.birthday)) {
        this.setData({ error: '请填写姓名和生日。' });
        return;
      }
      const { phone = '', code = '' } = detail?.value || {};
      this.setData({ busy: true, error: '' });
      try {
        let member = this.enrolledMember || await enrollWithPhone(phone.trim(), code.trim(), policyVersion, { profile });
        if (this.closed) return;
        if (member.status === 'pending') {
          this.setData({ pending: true });
          return;
        }
        if (!localData && profile && ['prospect', 'member'].includes(member.status)) {
          const changes = {};
          if (!member.name || member.name === '微信访客') changes.name = profile.name;
          if (!member.birthday) changes.birthday = profile.birthday;
          if (Object.keys(changes).length) {
            this.enrolledMember = member;
            this.setData({ profilePending: true });
            member = await saveProfile(changes);
            if (this.closed) return;
            this.enrolledMember = undefined;
            this.setData({ profilePending: false });
          }
        }
        this.triggerEvent('joined', member);
      } catch (error) {
        if (this.closed) return;
        if (error.code === 'privacy_version_changed') this.triggerEvent('policychange');
        this.setData({ error: error.message || '验证失败，请稍后重试。' });
      } finally {
        if (!this.closed) this.setData({ busy: false });
      }
    },
  },
});
