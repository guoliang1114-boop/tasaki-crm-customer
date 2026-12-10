(() => {
  const stateKey = "tasaki-ui-design-communication-v1";
  const query = new URLSearchParams(location.search);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", dateStyle: "short" }).format(new Date());
  const advisors = { chen: "陈顾问", zhou: "周顾问" };
  const sourceNames = { invite: "活动邀约", service: "日常回访" };
  const demoGuests = [
    { id: "xu", name: "许女士", owner: "chen", reply: "待回执" },
    { id: "lin", name: "林女士", owner: "zhou", reply: "待定" },
    { id: "tang", name: "唐先生", owner: "", reply: "待回执" },
  ];
  const seed = {
    tasks: [
      { id: "service-review", customer: "宋女士", title: "珍珠保养回访", source: "service",
        owner: "chen", due: "2026-12-09", channel: "电话", done: false },
      { id: "service-overdue", customer: "赵先生", title: "到店试戴回访", source: "service",
        owner: "zhou", due: "2026-12-08", channel: "企微消息", done: false },
      { id: "service-done", customer: "顾女士", title: "售后服务回访", source: "service",
        owner: "chen", due: "2026-12-09", channel: "企微消息", done: true },
    ],
    records: [
      { taskId: "service-done", customer: "顾女士", title: "售后服务回访", source: "service",
        owner: "chen", channel: "企微消息", result: "已完成沟通", note: "客人确认已收到保养说明。",
        next: "", at: "2026-12-09T02:40:00.000Z" },
    ],
  };
  const state = JSON.parse(sessionStorage.getItem(stateKey)) ?? seed;
  const text = (id, value) => { document.getElementById(id).textContent = value; };

  function persist() {
    sessionStorage.setItem(stateKey, JSON.stringify(state));
  }
  function showNotice(id, message) {
    const notice = document.getElementById(id);
    notice.textContent = message;
    notice.hidden = false;
  }
  function populateAdvisors(select) {
    for (const [id, name] of Object.entries(advisors)) select.add(new Option(name, id));
  }
  function buttonLink(label, href, className = "button edit") {
    const link = document.createElement("a");
    link.className = className;
    link.href = href;
    link.textContent = label;
    return link;
  }
  function digestTime(value) {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai", dateStyle: "medium", timeStyle: "short", hour12: false,
    }).format(new Date(value));
  }
  function titleCell(row, title, description) {
    const cell = row.insertCell();
    const primary = document.createElement("strong");
    primary.textContent = title;
    cell.append(primary);
    if (description) {
      const note = document.createElement("small");
      note.className = "cell-note";
      note.textContent = description;
      cell.append(note);
    }
    return cell;
  }
  function taskPhase(task) {
    if (task.done) return "done";
    if (!task.owner) return "unassigned";
    return "pending";
  }
  function overdue(task) {
    return !task.done && task.due < today;
  }
  function badge(label, style = "") {
    const tag = document.createElement("span");
    tag.className = "state " + style;
    tag.textContent = label;
    return tag;
  }

  function configureInvitation(onCreated) {
    const panel = document.getElementById("invitation-composer");
    const open = document.getElementById("open-invitation");
    const form = document.getElementById("invitation-task-form");
    const eventSelect = form.elements.activity;
    const due = form.elements.due;
    const notice = document.getElementById("invite-notice");
    const eventChoices = events.filter((activity) => !["closed", "stopped"].includes(activityStatus(activity)));
    for (const activity of eventChoices) {
      const status = activityStatus(activity);
      const name = activity.name + (status === "open" ? "" : `（${statusLabels[status]}）`);
      eventSelect.add(new Option(name, activity.id));
    }
    const initial = query.get("activity") ?? "private-viewing";
    if (eventChoices.some(({ id }) => id === initial)) eventSelect.value = initial;
    populateAdvisors(form.elements.owner);
    due.min = today;

    function selectedActivity() {
      return eventChoices.find(({ id }) => id === eventSelect.value);
    }
    function eventPlace(activity) {
      return activity.venue === "store" ? activity.store : activity.address;
    }
    function script(activity) {
      const greeting = form.elements.template.value === "私享活动邀请"
        ? "您好，很高兴邀请您参加 TASAKI 私享活动"
        : "您好，诚邀您参加 TASAKI 活动";
      return greeting + "「" + activity.name + "」。时间为 " + activityTimeRange(activity)
        + "，地点为" + eventPlace(activity)
        + "。如有意向，欢迎回复，我可以为您安排。";
    }
    function eligibleGuests(activity) {
      if (!activity || activityStatus(activity) !== "open" || !activity.invited) return [];
      return demoGuests.slice(0, activity.invited).filter((guest) =>
        (form.elements.audience.value === "all" || guest.reply === "待回执")
        && !state.tasks.some((task) => task.activityId === activity.id && task.guestId === guest.id && task.isInvitation));
    }
    function ownerFor(guest) {
      const rule = form.elements.assignment.value;
      if (rule === "assign") return form.elements.owner.value;
      return rule === "owner" ? guest.owner : "";
    }
    function renderInviteForm() {
      const activity = selectedActivity();
      const fixedOwner = form.elements.assignment.value === "assign";
      document.getElementById("invite-owner-field").hidden = !fixedOwner;
      form.elements.owner.disabled = !fixedOwner;
      const hint = {
        owner: "无归属 BA 的来宾进入 PC 待分配。",
        assign: "本次任务指派不会改变客户归属。",
        queue: "CRM 运营可在「跟进任务」里逐条指派。",
      };
      text("invite-assignment-hint", hint[form.elements.assignment.value]);
      const guests = eligibleGuests(activity);
      const unassigned = guests.filter((guest) => !ownerFor(guest)).length;
      let summary = `将创建 ${guests.length} 条邀约任务，其中 ${unassigned} 条待分配。`;
      if (!activity) summary = "请选择关联活动。";
      else if (activityStatus(activity) !== "open") summary = "请在活动进行期间安排邀约。";
      else if (!activity.invited) summary = "请先为该活动添加邀约名单。";
      else if (activity.date.slice(0, 10) < today) summary = "活动日期已过，无法创建邀约任务。";
      else if (!guests.length) summary = "所选来宾暂无可创建的邀约任务。";
      else if (fixedOwner && !form.elements.owner.value) summary = `已选 ${guests.length} 位示例来宾，请选择 BA。`;
      text("invite-summary", summary);
      text("invite-message-preview", activity ? script(activity) : "选择关联活动后可以预览话术。");
      form.querySelector("button[type=submit]").disabled = !guests.length || (fixedOwner && !form.elements.owner.value);
    }
    function updateEventFields() {
      const activity = selectedActivity();
      due.max = activity?.date.slice(0, 10) ?? "";
      due.value = due.max;
      const sample = demoGuests.slice(0, activity?.invited ?? 0);
      form.elements.audience.options[0].textContent = `活动邀约名单（${sample.length} 位示例来宾）`;
      form.elements.audience.options[1].textContent = `仅未回执来宾（${sample.filter(({ reply }) => reply === "待回执").length} 位）`;
      notice.hidden = true;
    }
    function setComposerOpen(visible, focus = true) {
      panel.hidden = !visible;
      open.hidden = visible;
      open.setAttribute("aria-expanded", String(visible));
      if (focus) (visible ? eventSelect : open).focus();
    }

    open.addEventListener("click", () => setComposerOpen(true));
    document.getElementById("close-invitation").addEventListener("click", () => setComposerOpen(false));
    eventSelect.addEventListener("change", updateEventFields);
    form.addEventListener("change", renderInviteForm);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const activity = selectedActivity();
      const guests = eligibleGuests(activity);
      if (!guests.length) return;
      for (const guest of guests) {
        state.tasks.unshift({
          id: crypto.randomUUID(), activityId: activity.id, activityName: activity.name,
          guestId: guest.id, customer: guest.name, source: "invite", title: "发送活动邀请",
          owner: ownerFor(guest), due: due.value, channel: form.elements.method.value.includes("电话") ? "电话" : "企微消息",
          script: script(activity), eventTime: activityTimeRange(activity), eventPlace: eventPlace(activity),
          isInvitation: true, sent: false, reply: guest.reply, done: false,
        });
      }
      persist();
      renderInviteForm();
      onCreated();
      showNotice("invite-notice", `已创建 ${guests.length} 条邀约任务。邀请发送状态仍待 BA 登记。`);
    });
    updateEventFields();
    renderInviteForm();
    if (query.has("create")) setComposerOpen(true, false);
  }

  if (document.getElementById("followups")) renderFollowups();

  function renderFollowups() {
    const recordsView = query.get("tab") === "records";
    const activityFilter = query.get("activity");
    const taskFilter = query.get("task");
    const search = document.getElementById("followup-search");
    const source = document.getElementById("followup-source");
    const status = document.getElementById("followup-status");
    const body = document.getElementById("followup-rows");
    const form = document.getElementById("assignment-form");
    let selected;
    document.getElementById(recordsView ? "record-tab" : "task-tab").setAttribute("aria-current", "page");
    document.getElementById("followup-status-field").hidden = recordsView;
    document.getElementById("open-invitation").hidden = recordsView;
    populateAdvisors(form.elements.owner);

    if (activityFilter) {
      for (const [id, tab] of [["task-tab", "tasks"], ["record-tab", "records"]]) {
        document.getElementById(id).href = "followups.html?" + new URLSearchParams({ tab, activity: activityFilter });
      }
      const panel = document.querySelector(".review-filters");
      panel.append(buttonLink("清除活动筛选", recordsView ? "followups.html?tab=records" : "followups.html"));
    }
    if (recordsView && taskFilter) {
      document.querySelector(".review-filters").append(buttonLink("查看全部记录", "followups.html?tab=records"));
    }

    const headers = recordsView
      ? ["客户 / 来源", "沟通时间", "跟进人", "沟通方式", "结果与备注", "下次跟进"]
      : ["客户 / 任务", "来源", "负责人", "截止日期", "发送与回执", "任务状态", "操作"];
    const header = document.getElementById("followup-head").insertRow();
    for (const caption of headers) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = caption;
      header.append(cell);
    }

    function showAssignment(task) {
      selected = task;
      text("assignment-title", (task.owner ? "改派任务" : "指派任务") + " · " + task.customer);
      form.elements.owner.value = task.owner;
      form.elements.due.value = task.due;
      form.hidden = false;
      form.elements.owner.focus();
    }
    function renderTable() {
      const phaseNames = { unassigned: "待分配", pending: "待处理", done: "已完成" };
      const term = search.value.trim().toLowerCase();
      const items = (recordsView ? state.records : state.tasks).filter((item) =>
        (!activityFilter || item.activityId === activityFilter)
        && (!taskFilter || !recordsView || item.taskId === taskFilter)
        && (!source.value || item.source === source.value)
        && [item.customer, item.title, item.activityName ?? ""].join(" ").toLowerCase().includes(term)
        && (recordsView || !status.value || (status.value === "overdue" ? overdue(item) : taskPhase(item) === status.value)));
      body.replaceChildren();

      for (const item of items) {
        const row = body.insertRow();
        titleCell(row, item.customer, item.activityName ? item.activityName + " · " + item.title : item.title);
        if (recordsView) {
          row.insertCell().textContent = digestTime(item.at);
          row.insertCell().textContent = advisors[item.owner];
          row.insertCell().textContent = item.channel;
          const result = titleCell(row, item.result, item.note);
          if (item.isInvitation) {
            const delivery = document.createElement("small");
            delivery.className = "cell-note";
            delivery.textContent = item.sent ? "已登记发送邀请" : "尚未发送邀请";
            result.append(delivery);
          }
          row.insertCell().textContent = item.next || "—";
          continue;
        }
        row.insertCell().textContent = sourceNames[item.source];
        row.insertCell().textContent = advisors[item.owner] ?? "—";
        row.insertCell().textContent = item.due;
        row.insertCell().textContent = item.source === "invite"
          ? (item.sent ? "已登记发送" : "尚未发送") + " · " + item.reply
          : "—";
        const phase = taskPhase(item);
        const progress = row.insertCell();
        progress.append(badge(phaseNames[phase], phase === "done" ? "open" : phase === "unassigned" ? "waiting" : ""));
        if (overdue(item)) progress.append(badge("已逾期", "late"));
        const action = row.insertCell();
        if (item.done) {
          action.append(buttonLink("查看记录", "followups.html?tab=records&task=" + encodeURIComponent(item.id)));
        } else {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = item.owner ? "改派" : "指派";
          button.className = "button edit";
          button.setAttribute("aria-label", button.textContent + " " + item.customer);
          button.addEventListener("click", () => showAssignment(item));
          action.append(button);
        }
      }
      if (!items.length) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = headers.length;
        cell.className = "empty-communication";
        cell.textContent = recordsView ? "暂无符合条件的沟通记录。" : "暂无符合条件的跟进任务。";
      }
      text("followup-total", "共 " + items.length + " 条");
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!selected || selected.done) return;
      selected.owner = form.elements.owner.value;
      selected.due = form.elements.due.value;
      persist();
      form.hidden = true;
      showNotice("followup-notice", `已将${selected.customer}的任务指派给${advisors[selected.owner]}。`);
      renderTable();
    });
    document.getElementById("cancel-assignment").addEventListener("click", () => { form.hidden = true; });
    search.addEventListener("input", renderTable);
    source.addEventListener("change", renderTable);
    status.addEventListener("change", renderTable);
    renderTable();
    if (!recordsView) configureInvitation(renderTable);
  }

  if (document.getElementById("ba-workspace")) renderBa();

  function renderBa() {
    const owner = Object.hasOwn(advisors, query.get("advisor")) ? query.get("advisor") : "chen";
    const account = document.getElementById("ba-account");
    const taskId = query.get("task");
    const task = state.tasks.find((item) => item.id === taskId && item.owner === owner);
    const back = "ba.html?advisor=" + encodeURIComponent(owner);
    populateAdvisors(account);
    account.value = owner;
    account.addEventListener("change", () => {
      location.assign("ba.html?advisor=" + encodeURIComponent(account.value));
    });
    text("ba-greeting", "您好，" + advisors[owner]);

    if (!taskId) {
      renderBaList(owner, back);
      return;
    }

    document.getElementById("ba-list").hidden = true;
    document.getElementById("ba-profile").hidden = true;
    const backLink = document.getElementById("ba-back");
    backLink.hidden = false;
    backLink.href = back;
    text("ba-title", task?.title ?? "跟进任务");
    if (!task) {
      showNotice("ba-notice", "此任务当前未分配给所选顾问。");
      return;
    }

    document.getElementById("ba-task-detail").hidden = false;
    text("ba-customer", task.customer);
    text("ba-avatar", task.customer.slice(0, 1));
    text("ba-context", task.activityName ?? sourceNames[task.source]);
    text("ba-task-status", task.done ? "已完成" : overdue(task) ? "已逾期" : "待处理");
    text("ba-method", task.channel);
    text("ba-due", task.due);
    if (task.script) {
      document.getElementById("ba-script").hidden = false;
      text("ba-template-text", task.script);
      text("ba-invite-name", task.activityName);
      text("ba-invite-time", task.eventTime ?? "");
      text("ba-invite-place", task.eventPlace ?? "");
      const preview = document.getElementById("preview-invite");
      const card = document.getElementById("ba-invite-card");
      preview.addEventListener("click", () => {
        card.hidden = !card.hidden;
        preview.setAttribute("aria-expanded", String(!card.hidden));
      });
      document.getElementById("copy-template").addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(task.script);
          showNotice("ba-notice", "已复制话术，可以到企微会话发送。");
        } catch {
          showNotice("ba-notice", "请长按选择话术文字并复制。");
        }
      });
    }

    const form = document.getElementById("ba-result-form");
    form.elements.channel.value = task.channel;
    form.elements.next.min = today;
    form.elements.sent.checked = Boolean(task.sent);
    document.getElementById("sent-field").hidden = !task.isInvitation;

    function showCompleted(next) {
      form.hidden = true;
      document.getElementById("ba-completed").hidden = false;
      document.getElementById("ba-open-record").href = "followups.html?tab=records&task=" + encodeURIComponent(task.id);
      text("ba-completed-note", next ? `已生成 ${next} 的下一次跟进待办。` : "沟通结果已记入 PC 沟通记录。");
      text("ba-task-status", "已完成");
    }

    if (task.done) {
      showCompleted(state.records.find(({ taskId }) => taskId === task.id)?.next);
      return;
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (task.done) return;
      const values = new FormData(form);
      const next = values.get("next");
      task.sent = task.isInvitation ? values.has("sent") : task.sent;
      task.done = true;
      state.records.unshift({
        taskId: task.id, customer: task.customer, title: task.title, source: task.source,
        activityId: task.activityId, activityName: task.activityName, owner,
        channel: values.get("channel"), result: values.get("result"), note: values.get("note").trim(),
        next, at: new Date().toISOString(), isInvitation: task.isInvitation, sent: task.sent,
      });
      if (next) {
        state.tasks.unshift({
          ...task, id: crypto.randomUUID(), title: "再次联系", channel: values.get("channel"),
          due: next, done: false, isInvitation: false,
        });
      }
      persist();
      showCompleted(next);
    });
  }

  function renderBaList(owner, back) {
    const tasks = state.tasks.filter((task) => task.owner === owner && !task.done);
    text("ba-task-count", tasks.length + " 项");
    const list = document.getElementById("ba-tasks");
    if (!tasks.length) {
      const empty = document.createElement("p");
      empty.className = "empty-communication";
      empty.textContent = "暂无待处理任务。";
      list.append(empty);
    }
    for (const task of tasks) {
      const item = document.createElement("article");
      item.className = "ba-work-item";
      const context = document.createElement("div");
      const name = document.createElement("h3");
      name.textContent = task.customer;
      const title = document.createElement("p");
      title.textContent = task.activityName ? task.activityName + " · " + task.title : task.title;
      const due = document.createElement("small");
      due.textContent = "截止 " + task.due;
      context.append(name, title, due);
      if (overdue(task)) context.append(badge("已逾期", "late"));
      item.append(context, buttonLink("去跟进", back + "&task=" + encodeURIComponent(task.id)));
      list.append(item);
    }
  }
})();
