const { dirty, leave, back, formNavigation } = require('../../lib/form-navigation');
const {
  dateToday,
  displayMember,
  formatMonthDay,
  getMember,
  isBound,
  preferenceLabels,
  saveProfile,
} = require('../../lib/membership');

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
    birthdayLocked: !!birthday,
    preferences,
    preferenceOptions: [...new Set([...preferenceLabels, ...preferences])].map((label) => ({
      label,
      selected: preferences.includes(label),
    })),
    anniversaries: anniversaries.map((item, id) => ({ ...item, id, dateLabel: formatMonthDay(item.date) })),
    nextAnniversaryId: anniversaries.length,
  };
}

Page({
  data: {
    loading: true,
    loadError: '',
    saveError: '',
    saving: false,
    member: null,
    editable: false,
    today: '',
    name: '',
    birthday: '',
    birthdayLocked: false,
    preferences: [],
    preferenceOptions: [],
    anniversaries: [],
    anniversaryLimit,
    nextAnniversaryId: 0,
  },

  ...formNavigation,
  goBack() {
    leave(this, () => back());
  },
  onLoad(query = {}) {
    this.scrollToDays = query.section === 'anniversary';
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
      this.setData({ loading: false }, () => {
        if (this.scrollToDays && this.data.editable) {
          this.scrollToDays = false;
          wx.pageScrollTo({ selector: '#anniversary', offsetTop: -100, duration: 0 });
        }
      });
    }
  },

  changeName(event) {
    dirty(this);
    this.setData({ name: event.detail.value, saveError: '' });
  },

  changeBirthday(event) {
    if (this.data.birthdayLocked) return;
    dirty(this);
    const birthday = event.detail.value;
    this.setData({ birthday, saveError: '' });
  },

  togglePreference(event) {
    const { label } = event.currentTarget.dataset;
    const { preferences, preferenceOptions } = this.data;
    const selected = preferences.includes(label);
    if (!selected && preferences.length >= preferenceLimit) {
      this.setData({ saveError: '最多可选择 20 项偏好。' });
      return;
    }
    dirty(this);
    this.setData({
      preferences: selected ? preferences.filter((item) => item !== label) : [...preferences, label],
      preferenceOptions: preferenceOptions.map((option) =>
        option.label === label ? { ...option, selected: !selected } : option,
      ),
      saveError: '',
    });
  },

  editDay({ currentTarget }) {
    if (this.data.saving) return;
    const index = currentTarget.dataset.index;
    const row = this.data.anniversaries[index];
    this.setData({ day: { index, title: row?.title || '', date: row?.date || '', editing: !!row }, dayError: '' });
  },
  dayTitle({ detail }) {
    this.setData({ 'day.title': detail.value, dayError: '' });
  },
  dayDate({ detail }) {
    this.setData({ 'day.date': detail.value, dayError: '' });
  },
  closeDay() {
    this.setData({ day: null });
  },
  saveDay() {
    const { day, anniversaries, nextAnniversaryId } = this.data;
    const { index, date } = day;
    const title = day.title.trim();
    if (!title || !date) return this.setData({ dayError: '请填写名称和日期' });
    if (!day.editing && anniversaries.length >= anniversaryLimit) return;
    const rows = anniversaries.slice();
    rows[index] = { id: rows[index]?.id ?? nextAnniversaryId, title, date, dateLabel: formatMonthDay(date) };
    dirty(this);
    this.setData({ anniversaries: rows, nextAnniversaryId: nextAnniversaryId + 1, day: null, saveError: '' });
  },
  deleteDay() {
    dirty(this);
    this.setData({
      anniversaries: this.data.anniversaries.filter((_, i) => i !== this.data.day.index),
      day: null,
      saveError: '',
    });
  },
  finish() {
    dirty(this, false);
    back();
    wx.showToast({ title: '资料已保存', icon: 'success' });
  },
  async save() {
    const { name, birthday, preferences, anniversaries, saving, editable, member } = this.data;
    if (saving || !editable) return;
    const changedName = name.trim() !== (member.name || '');
    if (!name.trim()) {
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
    if (!Object.keys(changes).length) return this.finish();

    this.setData({ saving: true, saveError: '' });
    try {
      const saved = await saveProfile(changes);
      this.setData(profileData(saved));
      this.finish();
    } catch (error) {
      this.setData({ saveError: error.message || '资料暂时无法保存，请重试。' });
    } finally {
      this.setData({ saving: false });
    }
  },
});
