(() => {
  const channels = { wecom: "企微邀约任务", wechat: "小程序订阅消息" };
  const audiences = { all: "全部邀约对象", pending: "仅未回执", confirmed: "仅已确认出席" };
  const advisors = { chen: "陈顾问", zhou: "周顾问" };
  const templates = {
    wecom: ["活动邀请", "未回执提醒", "回执确认", "会前提醒", "活动后回访"],
    wechat: ["活动邀请通知", "活动回执提醒", "出席确认通知", "活动开始提醒", "活动回访通知"],
  };
  const key = "tasaki-ui-design-journey-config";
  const journeys = JSON.parse(sessionStorage.getItem(key)) ?? [
    {
      id: "jewelry", name: "发送邀请", activity: "private-viewing", audience: "all",
      executeAt: "2026-12-08T10:00", dueAt: "2026-12-20T18:00",
      channel: "wecom", template: "活动邀请", assignment: "owner", published: true,
      progress: { assigned: 8, executed: 5 },
    },
  ];
  const byId = (id) => document.getElementById(id);
  const findJourney = (id) => journeys.find((journey) => journey.id === id);
  const findActivity = (id) => events.find((activity) => activity.id === id);
  const isTask = (channel) => channel === "wecom";
  const channelName = (channel) => channels[channel] ?? (channel ? "历史渠道" : "—");
  const journeyStatus = (journey) => journey.stoppedAt ? "已停止" : journey.published ? "已发布" : "草稿";
  const canEditJourney = (journey) => !journey.progress && !journey.stoppedAt;
  const scheduleLabel = (channel) => channel === "wechat" ? "发送时间" : "下发时间";
  const journeyUrl = (mode, id) => "journeys.html?" + mode + "=" + encodeURIComponent(id);
  const active = findJourney(params.get("edit"));
  const detail = findJourney(params.get("detail"));
  const source = findJourney(params.get("from"));
  const creating = params.has("create");

  function actionLink(label, href, className) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = href;
    link.className = className;
    return link;
  }

  function setBadge(badge, label, highlight) {
    badge.textContent = label;
    badge.classList.toggle("open", highlight);
  }

  function formatTime(value, activity) {
    return value ? value.replace("T", " ") + " GMT+" + (activity?.zone ?? 8) : "—";
  }

  function renderList() {
    const rows = byId("journey-config-rows");
    const notice = byId("journey-config-notice");
    rows.replaceChildren();
    for (const journey of journeys) {
      const row = rows.insertRow();
      const activity = findActivity(journey.activity);
      const detailUrl = journeyUrl("detail", journey.id);
      row.insertCell().append(actionLink(journey.name, detailUrl, "name-link"));
      row.insertCell().textContent = activity?.name ?? "—";
      row.insertCell().textContent = formatTime(journey.executeAt, activity);
      row.insertCell().textContent = formatTime(journey.dueAt, activity);
      row.insertCell().textContent = channelName(journey.channel);
      const status = document.createElement("span");
      status.className = "state";
      setBadge(status, journeyStatus(journey), journey.published && !journey.stoppedAt);
      row.insertCell().append(status);
      const actions = document.createElement("div");
      actions.className = "row-actions";
      actions.append(actionLink("详情", detailUrl, "button edit"));
      if (canEditJourney(journey)) actions.append(actionLink("编辑", journeyUrl("edit", journey.id), "button edit"));
      actions.append(actionLink("复制", "journeys.html?create=1&from=" + encodeURIComponent(journey.id), "button edit"));
      if (journey.published && !journey.stoppedAt) {
        actions.append(stopButton(journey.name, "确认后将停止后续下发和发送，已记录的执行结果会保留。", () => {
          journey.stoppedAt = new Date().toISOString();
          sessionStorage.setItem(key, JSON.stringify(journeys));
          renderList();
          notice.textContent = "已停止旅程「" + journey.name + "」。";
          notice.hidden = false;
        }, () => notice.focus()));
      }
      row.insertCell().append(actions);
    }
  }

  function describePage(title, crumb = title, description = "") {
    byId("journey-config-title").textContent = title;
    byId("journey-config-crumb").textContent = crumb;
    byId("journey-config-description").hidden = !description;
    byId("journey-config-description").textContent = description;
    byId("journey-config-breadcrumbs").hidden = false;
    byId("journey-create-link").hidden = true;
    byId("journey-config-list").hidden = true;
    document.title = title + " · TASAKI CRM";
  }

  function renderFacts(container, facts) {
    container.replaceChildren();
    for (const [label, value] of facts) {
      const item = document.createElement("div");
      const title = document.createElement("dt");
      const amount = document.createElement("dd");
      title.textContent = label;
      amount.textContent = value;
      item.append(title, amount);
      container.append(item);
    }
  }

  function demoAudience(journey, invited) {
    const surnames = "林陈许周唐顾梁沈徐苏江叶何谢陆程张刘黄杨李杜宋罗朱吴郑邵孟方";
    const givenNames = ["雅琴", "子涵", "静怡", "明悦", "思宁", "文清", "雨薇", "嘉禾", "诗瑶", "安琪",
      "悦心", "若彤", "芷晴", "一诺", "明远", "舒然", "予安", "婉仪", "曼青", "可欣", "思远", "书瑶",
      "云舒", "宁馨", "佳音", "友宁", "心怡", "诗颖", "锦文", "映雪"];
    const roster = Array.from({ length: invited }, (_, index) => {
      const number = index + 1;
      const nameIndex = index + Math.floor(index / surnames.length);
      const name = surnames[index % surnames.length] + givenNames[nameIndex % givenNames.length];
      const reply = number % 10 === 0 ? "declined" : number % 10 < 6 ? "pending" : "confirmed";
      const owner = journey.assignment === "designated" ? advisors[journey.assignee]
        : number % 11 ? (number % 2 ? advisors.chen : advisors.zhou) : "";
      return { name, number, reply, owner };
    });
    return journey.audience && journey.audience !== "all"
      ? roster.filter((customer) => customer.reply === journey.audience)
      : roster;
  }

  function customerContactStatus(customer, channel) {
    if (!Object.hasOwn(channels, channel)) return "待选沟通方式";
    if (customer.reply === "declined") return "已婉拒";
    if (customer.number % 17 === 0) return "触达规则限制";
    if (isTask(channel)) {
      if (customer.number % 13 === 0) return "缺少企微联系人";
      return customer.owner ? "可派发" : "待分配";
    }
    return customer.number % 4 === 0 ? "缺少订阅授权" : "可发送";
  }

  function mountPreview(container) {
    container.append(byId("journey-audience-preview").content.cloneNode(true));
    const message = container.querySelector("[data-roster-message]");
    const table = container.querySelector("[data-roster-table]");
    const rows = container.querySelector("[data-roster-rows]");
    const footer = container.querySelector("[data-roster-footer]");
    const count = container.querySelector("[data-roster-count]");
    const previous = container.querySelector("[data-roster-previous]");
    const next = container.querySelector("[data-roster-next]");
    const pageSize = 6;
    const replyLabels = { pending: "未回执", confirmed: "已确认出席", declined: "已婉拒" };
    let roster = [];
    let channel;
    let pageNumber = 1;

    function renderPage() {
      const pages = Math.ceil(roster.length / pageSize);
      const start = (pageNumber - 1) * pageSize;
      const task = isTask(channel);
      container.querySelector("[data-roster-owner]").hidden = !task;
      table.hidden = footer.hidden = !pages;
      rows.replaceChildren();
      for (const customer of roster.slice(start, start + pageSize)) {
        const row = rows.insertRow();
        row.insertCell().textContent = customer.name;
        row.insertCell().textContent = replyLabels[customer.reply];
        const status = customerContactStatus(customer, channel);
        if (task) row.insertCell().textContent = status === "可派发" ? customer.owner : "—";
        const badge = document.createElement("span");
        badge.className = "state";
        setBadge(badge, status, status === "可派发" || status === "可发送");
        row.insertCell().append(badge);
      }
      count.textContent = `共 ${numbers.format(roster.length)} 位客户 · 第 ${pageNumber} / ${pages} 页`;
      previous.disabled = pageNumber <= 1;
      next.disabled = pageNumber >= pages;
    }

    previous.addEventListener("click", () => {
      pageNumber--;
      renderPage();
      (previous.disabled ? next : previous).focus();
    });
    next.addEventListener("click", () => {
      pageNumber++;
      renderPage();
      (next.disabled ? previous : next).focus();
    });

    return function updatePreview(journey) {
      const activity = findActivity(journey.activity);
      channel = journey.channel;
      roster = demoAudience(journey, journey.rosterSize ?? activity?.invited ?? 0);
      pageNumber = 1;
      message.hidden = Boolean(roster.length);
      message.textContent = activity ? "当前活动和执行对象没有匹配的客户。" : "选择关联活动后查看客户名单。";
      renderPage();
    };
  }

  function renderDetail(journey) {
    const activity = findActivity(journey.activity);
    const task = isTask(journey.channel);
    const published = journey.published;
    describePage(journey.name, "旅程详情", activity?.name);
    byId("journey-detail").hidden = false;
    setBadge(byId("journey-detail-status"), journeyStatus(journey), published && !journey.stoppedAt);
    const facts = [
      ["关联活动", activity?.name ?? "—"],
      ["执行对象", audiences[journey.audience ?? "all"]],
      ["沟通方式", channelName(journey.channel)],
      ["沟通模板", journey.template || "—"],
      [scheduleLabel(journey.channel), formatTime(journey.executeAt, activity)],
    ];
    if (task) {
      const owner = journey.assignment === "designated"
        ? advisors[journey.assignee] ?? "—"
        : "按客户归属 BA 分配";
      facts.push(["完成截止时间", formatTime(journey.dueAt, activity)], ["跟进人", owner]);
    }
    renderFacts(byId("journey-detail-facts"), facts);
    byId("journey-detail-edit").href = journeyUrl("edit", journey.id);
    byId("journey-detail-edit").hidden = !canEditJourney(journey);
    mountPreview(byId("journey-detail-preview"))(journey);

    if (published && task) {
      const progress = journey.progress ?? { assigned: 0, executed: 0 };
      const rate = progress.assigned ? numbers.format(Math.round(progress.executed / progress.assigned * 1000) / 10) + "%" : "—";
      byId("journey-progress").hidden = false;
      const progressState = journey.stoppedAt ? "已停止" : progress.assigned ? "已下发 · 示例数据" : "等待下发";
      setBadge(byId("journey-progress-state"), progressState, Boolean(progress.assigned) && !journey.stoppedAt);
      renderFacts(byId("journey-progress-figures"), [
        ["已派发 BA", numbers.format(progress.assigned) + " 人"],
        ["已执行 BA", numbers.format(progress.executed) + " 人"],
        ["BA 执行率", rate],
      ]);
      byId("journey-progress-hint").textContent = "按 BA 去重，提交过至少一条任务结果即计为已执行。";
    }
    const saved = params.get("saved");
    if (saved === "draft" || saved === "published") {
      const notice = byId("journey-detail-notice");
      notice.textContent = saved === "draft" ? "旅程已保存为草稿。可在下方查看沟通名单。" : "旅程已发布。";
      notice.hidden = false;
      history.replaceState(null, "", journeyUrl("detail", journey.id));
    }
  }

  if (detail || (active && !canEditJourney(active))) {
    renderDetail(detail ?? active);
    return;
  }
  if (!active && !creating) {
    renderList();
    return;
  }

  const existing = active ?? source;
  const title = active ? "编辑 · 邀约旅程" : source ? "复制 · 邀约旅程" : "新建 · 邀约旅程";
  describePage(title, title, "配置活动的邀约、提醒或回访。");
  const form = byId("journey-config-form");
  const fields = form.elements;
  if (active) byId("journey-config-cancel").href = journeyUrl("detail", active.id);
  for (const { id, name } of events) fields.activity.add(new Option(name, id));
  for (const [value, label] of Object.entries(audiences)) fields.audience.add(new Option(label, value));
  for (const [value, label] of Object.entries(advisors)) fields.assignee.add(new Option(label, value));
  fields.activity.value = existing?.activity ?? "";
  fields.name.value = existing?.name ?? "";
  fields.audience.value = existing?.audience ?? "all";
  fields.executeAt.value = existing?.executeAt ?? "";
  fields.dueAt.value = existing?.dueAt ?? "";
  fields.channel.value = Object.hasOwn(channels, existing?.channel) ? existing.channel : "";
  fields.assignment.value = existing?.assignment ?? "owner";
  fields.assignee.value = existing?.assignee ?? "";

  function updateTemplates(selected = "") {
    const options = templates[fields.channel.value] ?? [];
    fields.template.replaceChildren(new Option(options.length ? "请选择沟通模板" : "请先选择沟通方式", ""));
    for (const option of options) fields.template.add(new Option(option));
    fields.template.value = options.includes(selected) ? selected : "";
    fields.template.disabled = !options.length;
  }

  function showField(input, fieldId, visible) {
    byId(fieldId).hidden = !visible;
    input.disabled = !visible;
    input.required = visible;
  }

  const updatePreview = mountPreview(byId("journey-form-preview"));
  function refreshSchedule() {
    fields.dueAt.min = fields.executeAt.value;
    fields.dueAt.setCustomValidity(fields.dueAt.validity.rangeUnderflow ? "完成截止时间须等于或晚于下发时间。" : "");
  }

  function refreshFields() {
    const channel = fields.channel.value;
    const task = isTask(channel);
    showField(fields.assignment, "journey-assignment-field", task);
    showField(fields.assignee, "journey-assignee-field", task && fields.assignment.value === "designated");
    showField(fields.dueAt, "journey-deadline-field", channel !== "wechat");
    byId("journey-schedule-label").textContent = scheduleLabel(channel);
    byId("journey-time-zone").textContent = "GMT+" + (findActivity(fields.activity.value)?.zone ?? 8);
    refreshSchedule();
    updatePreview(readForm(form));
  }

  fields.channel.addEventListener("change", () => updateTemplates());
  fields.name.addEventListener("input", () => fields.name.setCustomValidity(""));
  fields.executeAt.addEventListener("input", refreshSchedule);
  fields.dueAt.addEventListener("input", refreshSchedule);
  for (const field of [fields.activity, fields.channel, fields.audience, fields.assignment, fields.assignee]) {
    field.addEventListener("change", refreshFields);
  }
  updateTemplates(existing?.template);
  refreshFields();
  form.hidden = false;

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = readForm(form);
    fields.name.setCustomValidity(values.name ? "" : "请输入旅程名称。");
    if (!fields.name.reportValidity()) return;
    if (fields.dueAt.validity.rangeUnderflow) {
      fields.dueAt.reportValidity();
      return;
    }

    const published = event.submitter?.dataset.action === "publish";
    const record = { id: active?.id ?? crypto.randomUUID(), ...values, published };
    if (published) record.rosterSize = findActivity(values.activity)?.invited ?? 0;
    if (active) journeys[journeys.indexOf(active)] = record;
    else journeys.unshift(record);
    sessionStorage.setItem(key, JSON.stringify(journeys));
    location.assign(journeyUrl("detail", record.id) + "&saved=" + (published ? "published" : "draft"));
  });
})();
