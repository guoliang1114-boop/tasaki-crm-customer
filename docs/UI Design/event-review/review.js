const statusLabels = { unpublished: "草稿", draft: "未开始", open: "进行中", closed: "已结束", stopped: "已停止" };
const eventTypes = { store: "门店活动", external: "非门店活动" };
const storageKey = "tasaki-ui-design-event-review-v3";
const journeyStoragePrefix = "tasaki-ui-design-journey-v4-";
const demoAudiences = { "珠宝鉴赏意向会员": 42, "近期活跃会员": 64, "珠宝鉴赏会邀约名单": 240 };
const legacyAudience = "历史名单（来源未记录）";
const historicalEvents = [
  ["balance", "balance 新品品鉴会", "上海恒隆广场", "2025-11-22T18:00", 30, 420, 27],
  ["south-sea", "南洋金珠鉴赏会", "银座本店", "2026-10-26T20:00", 12, 156, 10, 9],
  ["holiday", "圣诞节礼赠甄选会", "上海国金中心", "2026-01-07T19:30", 60, 720, 48],
  ["atelier", "Atelier 高级珠宝私享鉴赏", "北京 SKP", "2026-09-23T15:30", 80, 880, 65],
  ["vic", "VIC 会员答谢晚宴", "成都太古里", "2026-08-18T14:00", 30, 300, 28],
  ["designer", "M/G TASAKI 设计师见面会", "深圳万象城", "2025-11-26T19:00", 20, 180, 16],
  ["care", "珍珠保养沙龙", "杭州大厦", "2025-08-09T19:30", 40, 320, 32],
  ["chants", "chants 系列首发预览", "三亚国际免税城", "2026-11-06T15:00", 60, 900, 55],
  ["champagne", "高级珠宝鉴赏与香槟晚会", "东京中城", "2025-07-07T20:00", 100, 480, 78, 9],
];
const sampleEvents = [
  {
    id: "private-viewing", name: "珠宝鉴赏会", venue: "store", store: "上海恒隆广场",
    date: "2026-12-22T15:30", endDate: "2026-12-22T17:30", status: "open", capacity: 16, invited: 240, attended: 0,
    audience: "珠宝鉴赏会邀约名单", notes: "请来宾从一层中央入口入场。",
  },
  ...historicalEvents.map(([id, name, store, date, capacity, invited, attended, zone = 8]) => ({
    id, name, store, date, capacity, invited, attended, zone, status: "closed", venue: "store", notes: "",
  })),
  {
    id: "exhibition", name: "珍珠艺术展 · 上海站", venue: "external",
    address: "上海市徐汇区龙腾大道 2555 号 · 西岸艺术中心 B 馆", date: "2026-12-19T14:00",
    endDate: "2026-12-21T18:00", status: "draft", capacity: 160, invited: 0, attended: 0, notes: "入场后请至 B 馆接待台签到。",
  },
];
const events = JSON.parse(sessionStorage.getItem(storageKey)) ?? sampleEvents;
const params = new URLSearchParams(location.search);
const numbers = new Intl.NumberFormat("zh-CN");

function activityStatus(activity, now = Date.now()) {
  if (activity.stoppedAt) return "stopped";
  if (activity.status === "unpublished" || activity.status === "closed") return activity.status;
  const offset = "+" + String(activity.zone ?? 8).padStart(2, "0") + ":00";
  if (now < Date.parse(activity.date + offset)) return "draft";
  if (activity.endDate && now >= Date.parse(activity.endDate + offset)) return "closed";
  return "open";
}

function stopButton(name, description, onStop, focusAfterStop) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "button edit stop-action";
  trigger.textContent = "停止";
  trigger.setAttribute("aria-label", "停止 " + name);
  trigger.addEventListener("click", () => {
    const dialog = document.createElement("dialog");
    dialog.className = "stop-dialog";
    dialog.setAttribute("aria-labelledby", "stop-dialog-title");
    dialog.setAttribute("aria-describedby", "stop-dialog-description");
    dialog.innerHTML = `
      <form method="dialog">
        <h2 id="stop-dialog-title"></h2>
        <p id="stop-dialog-description"></p>
        <div class="form-actions">
          <button class="button" value="cancel" autofocus>取消</button>
          <button class="button primary" value="stop">确认停止</button>
        </div>
      </form>`;
    dialog.querySelector("h2").textContent = "停止「" + name + "」？";
    dialog.querySelector("p").textContent = description;
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (dialog.returnValue === "stop") {
        onStop();
        focusAfterStop?.();
      } else {
        trigger.focus();
      }
    });
    document.body.append(dialog);
    dialog.showModal();
  });
  return trigger;
}

function saveActivity(activity, submitter) {
  const saveDraft = submitter?.dataset.action === "save-draft";
  activity.status = saveDraft ? "unpublished" : "draft";
  sessionStorage.setItem(storageKey, JSON.stringify(events));
  location.assign(eventLink(activity) + "&saved=" + (saveDraft ? "unpublished" : "published"));
}

function populateActivityOptions(form) {
  const storeNames = new Set(["上海恒隆广场", "北京 SKP", "成都太古里", ...historicalEvents.map(([, , store]) => store)]);
  for (const store of storeNames) form.elements.store.add(new Option(store));
  for (const audience of Object.keys(demoAudiences)) form.elements.audience.add(new Option(audience));
}

function savedAudience(activity) {
  if (activity.audience) return activity.audience;
  if (!activity.invited) return "";
  return activity.id === "private-viewing" ? "珠宝鉴赏会邀约名单" : legacyAudience;
}

function showVenue(form, venue) {
  for (const field of form.querySelectorAll("[data-venue]")) {
    const visible = field.dataset.venue === venue;
    field.hidden = !visible;
    field.querySelector("input, select").disabled = !visible;
  }
}

function readForm(form) {
  const data = new FormData(form);
  return Object.fromEntries([...data].map(([key, value]) => [key, key === "capacity" ? Number(value) : value.trim()]));
}

function configureActivityDates(form) {
  const start = form.elements.date;
  const end = form.elements.endDate;
  const updateDeadline = () => { end.min = start.value; };
  start.addEventListener("input", updateDeadline);
  updateDeadline();
}

function activityTime(activity, value = activity.date) {
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  return `${year}年${month}月${day}日 ${time} GMT+${activity.zone ?? 8}`;
}

function activityTimeRange(activity) {
  const start = activityTime(activity);
  return activity.endDate ? start + " 至 " + activityTime(activity, activity.endDate) : start;
}

function eventLink(activity, editing = false) {
  return "detail.html?id=" + encodeURIComponent(activity.id) + (editing ? "&edit=1" : "");
}

function announce(message) {
  const notice = document.getElementById("notice");
  notice.textContent = message;
  notice.hidden = false;
}

const createForm = document.getElementById("create-form");
if (createForm) {
  const venue = params.get("type");
  if (venue !== "store" && venue !== "external") {
    location.replace("list.html?create=1");
  } else {
    const title = "新建" + eventTypes[venue];
    document.getElementById("create-title").textContent = title;
    document.getElementById("create-crumb").textContent = title;
    document.title = title + " · TASAKI CRM";
    populateActivityOptions(createForm);
    showVenue(createForm, venue);
    configureActivityDates(createForm);
    createForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = readForm(createForm);
      const activity = {
        ...values, id: crypto.randomUUID(), venue, status: "draft",
        invited: demoAudiences[values.audience] ?? 0, attended: 0,
      };
      events.unshift(activity);
      saveActivity(activity, event.submitter);
    });
  }
}

const rows = document.getElementById("event-rows");
if (rows) {
  const filter = document.getElementById("status-filter");
  const menu = document.getElementById("create-menu");
  const menuTrigger = menu.querySelector("summary");
  const pages = document.getElementById("list-pages");
  let currentPage = 1;

  const metrics = {
    total: events.length,
    invited: events.reduce((total, { invited }) => total + invited, 0),
    attended: events.reduce((total, { attended }) => total + attended, 0),
  };
  for (const [key, value] of Object.entries(metrics)) {
    document.getElementById("metric-" + key).textContent = numbers.format(value);
  }
  let lastStatuses;

  function rowLink(activity, label, editing = false) {
    const link = document.createElement("a");
    link.className = "button edit";
    link.href = eventLink(activity, editing);
    link.textContent = label;
    link.setAttribute("aria-label", label + " " + activity.name);
    return link;
  }

  function renderEvents() {
    const pageSize = 10;
    const now = Date.now();
    const statuses = events.map((activity) => activityStatus(activity, now));
    lastStatuses = statuses.join(",");
    document.getElementById("metric-open").textContent = numbers.format(statuses.filter((status) => status === "open").length);
    const visible = events.filter((_, index) => !filter.value || statuses[index] === filter.value);
    const pageCount = Math.ceil(visible.length / pageSize);
    currentPage = Math.min(currentPage, pageCount || 1);
    const start = (currentPage - 1) * pageSize;
    rows.replaceChildren();

    for (const activity of visible.slice(start, start + pageSize)) {
      const status = activityStatus(activity, now);
      const row = rows.insertRow();
      const nameLink = document.createElement("a");
      nameLink.className = "name-link";
      nameLink.href = eventLink(activity);
      nameLink.textContent = activity.name;
      row.insertCell().append(nameLink);
      row.insertCell().textContent = activity.venue === "store" ? activity.store : "—";
      const time = row.insertCell();
      time.textContent = activityTime(activity);
      if (activity.endDate) {
        const deadline = document.createElement("small");
        deadline.className = "activity-end-time";
        deadline.textContent = "截止 " + activityTime(activity, activity.endDate);
        time.append(deadline);
      }

      const badge = document.createElement("span");
      badge.className = "state " + status;
      badge.textContent = statusLabels[status];
      row.insertCell().append(badge);
      row.insertCell().textContent = activity.capacity;
      row.insertCell().textContent = numbers.format(activity.invited);

      const actions = document.createElement("div");
      actions.className = "row-actions";
      const edit = rowLink(activity, "编辑", true);
      const readOnly = status === "closed" || status === "stopped";
      if (readOnly) {
        edit.removeAttribute("href");
        edit.setAttribute("aria-disabled", "true");
        edit.title = statusLabels[status] + "的活动仅可查看";
      }
      actions.append(rowLink(activity, "详情"), edit);
      if (status === "draft" || status === "open") {
        actions.append(stopButton(activity.name, "确认后活动将停止，已记录的邀约和到场数据会保留。", () => {
          const currentStatus = activityStatus(activity);
          if (currentStatus === "draft" || currentStatus === "open") {
            activity.stoppedAt = new Date().toISOString();
            sessionStorage.setItem(storageKey, JSON.stringify(events));
            announce("已停止活动「" + activity.name + "」。");
          }
          renderEvents();
        }, () => {
          const notice = document.getElementById("notice");
          (notice.hidden ? filter : notice).focus();
        }));
      }
      row.insertCell().append(actions);
    }

    if (!visible.length) {
      const empty = rows.insertRow().insertCell();
      empty.colSpan = 7;
      empty.textContent = "暂无符合条件的活动。";
    }
    document.getElementById("list-count").textContent = "共 " + visible.length + " 条";
    pages.replaceChildren();
    for (let index = 1; pageCount > 1 && index <= pageCount; index++) {
      const button = document.createElement("button");
      button.className = "button edit";
      button.type = "button";
      button.textContent = index;
      button.setAttribute("aria-label", "第 " + index + " 页");
      if (index === currentPage) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => {
        currentPage = index;
        renderEvents();
        pages.children[index - 1].focus();
      });
      pages.append(button);
    }
  }

  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menuTrigger.focus();
    }
  });
  filter.addEventListener("change", () => {
    currentPage = 1;
    renderEvents();
  });
  renderEvents();
  setInterval(() => {
    const statuses = events.map((activity) => activityStatus(activity)).join(",");
    if (statuses !== lastStatuses) renderEvents();
  }, 30_000);
  if (params.has("create")) {
    menu.open = true;
    menuTrigger.focus();
    history.replaceState(null, "", location.pathname);
  }
}

const detail = document.getElementById("event-detail");
if (detail) {
  const activity = events.find(({ id }) => id === (params.get("id") ?? "private-viewing"));
  const form = document.getElementById("edit-form");
  if (!activity) {
    announce("找不到这项活动。请返回活动列表重新选择。");
  } else {
    const status = activityStatus(activity);
    const canEdit = status !== "closed" && status !== "stopped";
    const editing = canEdit && params.has("edit");
    const pageTitle = editing ? "编辑活动" : "活动详情";
    document.getElementById("detail-title").textContent = pageTitle;
    document.getElementById("detail-crumb").textContent = activity.name;
    document.getElementById("detail-subtitle").textContent = activity.name;
    document.title = pageTitle + " · TASAKI CRM";

    const editLink = document.getElementById("edit-event-link");
    editLink.href = eventLink(activity, true);
    editLink.hidden = editing || !canEdit;
    document.getElementById("cancel-edit").href = eventLink(activity);
    document.getElementById("editor-actions").hidden = !editing;

    const run = JSON.parse(sessionStorage.getItem(journeyStoragePrefix + activity.id));
    const audience = savedAudience(activity);
    const scopeLocked = Boolean(run) || activity.attended > 0 || audience === legacyAudience;
    populateActivityOptions(form);
    if (audience && !Object.hasOwn(demoAudiences, audience)) {
      form.elements.audience.add(new Option(audience));
    }
    showVenue(form, activity.venue);
    for (const field of form.elements) {
      if (field.name) field.value = activity[field.name] ?? "";
      if (!editing && field.name) {
        if (field.tagName === "SELECT") field.disabled = true;
        else field.readOnly = true;
      }
    }
    form.elements.audience.value = audience;
    document.getElementById("missing-end-date").hidden = editing || Boolean(activity.endDate);
    const audienceHint = document.getElementById("editor-audience-hint");
    const invited = numbers.format(activity.invited);
    audienceHint.textContent = "当前邀约名单 " + invited + " 位来宾。";
    if (scopeLocked) {
      form.elements.venue.disabled = true;
      form.elements.store.disabled = true;
      form.elements.audience.disabled = true;
      if (editing) audienceHint.textContent += "已保留原名单，活动类型、门店和邀约人群已锁定。";
    } else if (editing) {
      audienceHint.textContent += "更换活动类型、门店或邀约人群后，保存时重新生成名单。";
    }

    form.toggleAttribute("data-readonly", !editing);
    form.hidden = false;

    if (params.get("saved") === "unpublished") announce("活动已保存为草稿。");
    if (params.get("saved") === "published") announce("活动已发布。");
    if (params.has("saved")) history.replaceState(null, "", eventLink(activity));

    if (editing) {
      configureActivityDates(form);
      form.elements.venue.addEventListener("change", () => showVenue(form, form.elements.venue.value));
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const values = readForm(form);
        const venueChanged = !scopeLocked && values.venue !== activity.venue;
        const storeChanged = Object.hasOwn(values, "store") && values.store !== activity.store;
        if (!scopeLocked && (venueChanged || storeChanged || values.audience !== audience)) {
          activity.invited = demoAudiences[values.audience] ?? 0;
        }
        Object.assign(activity, values);
        if (activity.venue === "store") delete activity.address;
        else delete activity.store;
        saveActivity(activity, event.submitter);
      });
    } else {
      form.addEventListener("submit", (event) => event.preventDefault());
    }
  }
}
