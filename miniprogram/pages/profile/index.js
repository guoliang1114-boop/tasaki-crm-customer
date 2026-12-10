const { dateToday, displayMember, formatMonthDay, getMember, isBound, preferenceLabels, saveProfile } = require('../../lib/membership');

const anniversaryLimit = 12;
const preferenceLimit = 20;

function profileData(member) {
  const preferences = member.preferences || [];
  const birthday = member.birthday || '';
  const anniversaries = member.anniversaries || [];
  return {
    member: displayMember(member),
    name: member.name || '',
    birthday,
    birthdayLabel: formatMonthDay(birthday),
    preferences,
    preferenceOptions: [...new Set([...preferenceLabels, ...preferences])]
      .map((label) => ({ label, selected: preferences.includes(label) })),
    anniversaries: anniversaries.map((item, id) => ({ ...item, id, dateLabel: formatMonthDay(item.date) })),
    nextAnniversaryId: anniversaries.length,
  };
}

Page({
  data: {
    loading: true, loadError: '', saveError: '', saving: false,
    member: null, editable: false, today: '', name: '', birthday: '', birthdayLabel: '',
    preferences: [], preferenceOptions: [], anniversaries: [], anniversaryLimit, nextAnniversaryId: 0,
  },

  onLoad() {
    this.setData({ today: dateToday() });
    return this.load();
  },

  onShow() {
    if (!this.data.loading && this.data.member && !this.data.editable) return this.load();
  },

  async load() {
    this.setData({ loading: true, loadError: '', saveError: '' });
    try {
      const member = await getMember();
      this.setData({ ...profileData(member), editable: isBound(member) });
    } catch (error) {
      this.setData({ loadError: error.message || '个人资料暂时无法加载。' });
    } finally {
      this.setData({ loading: false });
    }
  },

  changeName(event) {
    this.setData({ name: event.detail.value, saveError: '' });
  },

  changeBirthday(event) {
    const birthday = event.detail.value;
    this.setData({ birthday, birthdayLabel: formatMonthDay(birthday), saveError: '' });
  },

  clearBirthday() {
    this.setData({ birthday: '', birthdayLabel: '', saveError: '' });
  },

  togglePreference(event) {
    const { label } = event.currentTarget.dataset;
    const { preferences, preferenceOptions } = this.data;
    const selected = preferences.includes(label);
    if (!selected && preferences.length >= preferenceLimit) {
      this.setData({ saveError: '最多可选择 20 项偏好。' });
      return;
    }
    this.setData({
      preferences: selected ? preferences.filter((item) => item !== label) : [...preferences, label],
      preferenceOptions: preferenceOptions.map((option) => option.label === label ? { ...option, selected: !selected } : option),
      saveError: '',
    });
  },

  addAnniversary() {
    const { anniversaries, nextAnniversaryId } = this.data;
    if (anniversaries.length >= anniversaryLimit) return;
    this.setData({
      anniversaries: [...anniversaries, { id: nextAnniversaryId, title: '', date: '', dateLabel: '' }],
      nextAnniversaryId: nextAnniversaryId + 1,
      saveError: '',
    });
  },

  changeAnniversaryTitle(event) {
    const { index } = event.currentTarget.dataset;
    this.setData({ ['anniversaries[' + index + '].title']: event.detail.value, saveError: '' });
  },

  changeAnniversaryDate(event) {
    const { index } = event.currentTarget.dataset;
    const date = event.detail.value;
    this.setData({
      ['anniversaries[' + index + '].date']: date,
      ['anniversaries[' + index + '].dateLabel']: formatMonthDay(date),
      saveError: '',
    });
  },

  removeAnniversary(event) {
    const { index } = event.currentTarget.dataset;
    this.setData({ anniversaries: this.data.anniversaries.filter((_, itemIndex) => itemIndex !== index), saveError: '' });
  },

  async save() {
    const { name, birthday, preferences, anniversaries, saving, editable, member } = this.data;
    if (saving || !editable) return;
    const changedName = name.trim() !== (member.name || '');
    if (changedName && !name.trim()) {
      this.setData({ saveError: '请输入姓名。' });
      return;
    }
    const dates = anniversaries.map((item) => ({ title: item.title.trim(), date: item.date }));
    if (dates.some((item) => !item.title || !item.date)) {
      this.setData({ saveError: '请填写每个纪念日的名称和日期。' });
      return;
    }
    const changes = {};
    if (changedName) changes.name = name.trim();
    if ((birthday || null) !== (member.birthday || null)) changes.birthday = birthday || null;
    if (JSON.stringify(preferences) !== JSON.stringify(member.preferences || [])) changes.preferences = preferences;
    const savedDates = (member.anniversaries || []).map(({ title, date }) => ({ title, date }));
    if (JSON.stringify(dates) !== JSON.stringify(savedDates)) changes.anniversaries = dates;
    if (!Object.keys(changes).length) return;

    this.setData({ saving: true, saveError: '' });
    try {
      const saved = await saveProfile(changes);
      this.setData(profileData(saved));
      wx.showToast({ title: '资料已保存', icon: 'success' });
    } catch (error) {
      this.setData({ saveError: error.message || '资料暂时无法保存，请重试。' });
    } finally {
      this.setData({ saving: false });
    }
  },
});
