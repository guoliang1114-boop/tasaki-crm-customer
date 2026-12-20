const { localData } = require('../../lib/transport');
const { dateToday, enrollWithPhone, saveProfile, sendPhoneCode } = require('../../lib/membership');

// 演示模式：后端短信接口不稳定（503 / 未配置）时，用本地假倒计时替代真实发送，点击即触发。
// 恢复真实短信：把 DEMO_SMS_COUNTDOWN 改为 false 即可，原有接口逻辑完整保留。
const DEMO_SMS_COUNTDOWN = true;
const DEMO_RESEND_SECONDS = 60;

Component({
  options: { styleIsolation: 'apply-shared' },
  observers: {
    'busy,sending'(busy, sending) {
      this.triggerEvent('busy', { locked: busy || sending });
    },
  },
  properties: {
    policyVersion: { type: String, value: '' },
    agreed: { type: Boolean, value: false },
  },

  data: {
    localData,
    phone: '',
    code: '',
    memberName: '',
    birthday: '',
    today: '',
    busy: false,
    sending: false,
    error: '',
    notice: '',
    profilePending: false,
    resendSeconds: 0,
  },

  lifetimes: {
    attached() {
      this.setData({ today: dateToday() });
    },
    detached() {
      this.closed = true;
      clearInterval(this.resendTimer);
    },
  },

  methods: {
    update({ currentTarget, detail }) {
      this.triggerEvent('edited');
      const key = currentTarget.dataset.key;
      this.setData({ [key]: detail.value, error: '', notice: '' });
    },
    async sendCode() {
      const { sending, agreed, phone, busy, resendSeconds } = this.data;
      if (!agreed) return this.setData({ error: '请阅读并同意协议' });
      if (sending || busy || resendSeconds || this.data.profilePending) return;
      if (DEMO_SMS_COUNTDOWN) {
        this.setData({ error: '', notice: '验证码已发送，请查收短信。（演示）' });
        this.startCountdown(DEMO_RESEND_SECONDS);
        return;
      }
      if (localData) return this.setData({ notice: '本机测试验证码 6666' });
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
      const { agreed, busy, sending, policyVersion, memberName, birthday } = this.data;
      if (!agreed) return this.setData({ error: '请阅读并同意协议' });
      if (busy || sending || !policyVersion) return;
      const profile = { name: memberName.trim(), birthday };
      if (!profile.name || !profile.birthday) {
        this.setData({ error: '请填写姓名和生日。' });
        return;
      }
      const { phone = this.data.phone, code = this.data.code } = detail?.value || {};
      this.setData({ busy: true, error: '' });
      try {
        let member =
          this.enrolledMember || (await enrollWithPhone(phone.trim(), code.trim(), policyVersion, { profile }));
        if (this.closed) return;
        if (member.status === 'pending') {
          this.triggerEvent('pending');
          return;
        }
        if (!localData && ['prospect', 'member'].includes(member.status)) {
          const changes = {};
          if (!member.name || member.name === '微信访客') changes.name = profile.name;
          if (!member.birthday) changes.birthday = profile.birthday;
          if (Object.keys(changes).length) {
            this.enrolledMember = member;
            this.setData({
              profilePending: true,
              memberName: changes.name || member.name,
              birthday: changes.birthday || member.birthday,
            });
            member = await saveProfile(changes);
            if (this.closed) return;
            this.enrolledMember = undefined;
            this.setData({ profilePending: false });
          }
        }
        this.triggerEvent('joined', member);
      } catch (error) {
        if (this.closed) return;
        if (error.code === 'privacy_version_changed') return this.triggerEvent('policychange');
        this.setData({ error: error.message || '验证失败，请稍后重试。' });
      } finally {
        if (!this.closed) this.setData({ busy: false });
      }
    },
  },
});
