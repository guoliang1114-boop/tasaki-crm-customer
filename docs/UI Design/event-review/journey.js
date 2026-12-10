const relatedActivity = events.find(({ id }) => id === (params.get("event") ?? "private-viewing")) ?? events[0];
const reminderHours = document.getElementById("reminder-hours");
const tentativeHours = document.getElementById("tentative-hours");
const prepareLaunch = document.getElementById("prepare-launch");
const confirmation = document.getElementById("launch-confirmation");
const confirmLaunch = document.getElementById("confirm-launch");
const startJourney = document.getElementById("start-journey");
const journeyState = document.getElementById("journey-state");
const journeyNotice = document.getElementById("journey-notice");
const startHint = document.getElementById("start-hint");
const preview = document.getElementById("journey-preview");
const scope = document.getElementById("scope-select");
const recordFilter = document.getElementById("record-filter");
const recordRows = document.getElementById("record-rows");
const journeyStorageKey = journeyStoragePrefix + relatedActivity.id;
const isOffsite = relatedActivity.venue === "external";
let journey = JSON.parse(sessionStorage.getItem(journeyStorageKey));

const nodeDetails = {
  invite: ["启动后按排期发送", "读取有效的订阅模板和来宾授权，实时校验联系黑名单、免打扰时段和发送频次。授权不足或暂时无法触达时，仅对符合联系规则的来宾转人工跟进。", "现有小程序保存通知偏好，CRM 保存模板和频控规则。平台订阅授权、消息发送和结果回写待接入。"],
  delivery: ["消息平台返回发送结果", "记录平台受理时间作为未回执计时起点。技术失败走重试，明确拒绝或黑名单直接停止。仅允许人工联系时进入补邀分派。", "需要发送结果、重试与发送时间记录。"],
  wait: ["客户回执写入 CRM，或发送计时到达阈值", "发送入口可跳转到指定邀请。小程序提交回执，CRM 校验截止时间、活动状态、容量及携伴。", "已接入邀请列表、详情和回执。主动发送与旅程节点监听待接入。"],
  route: ["来宾回执时，或邀请成功发出后达到等待时长", "先判断是否仍可回执，再按确认出席、待定、未回执和婉拒执行不同节点。回执变化时取消已不适用的会前任务。", "三端已有共享邀约状态。待补回执事件接入、超时调度和节点去重。"],
  confirm: ["回执确认后及会前 24 小时", "小程序立即回显确认结果。会前提醒仅面向仍确认出席且符合发送规则的来宾，签到码只在活动当天开放。", "回执确认与当天签到码已具备。会前定时触达待接入。"],
  checkin: ["活动当天，来宾出示有效签到码", "企微 H5 扫码后由 CRM 核销并更新到场状态。后台看板刷新同一条邀约记录。", "门店活动已有扫码核销。非门店活动还需在活动范围内授权执行人员，地点与时区需三端同步。"],
  followup: ["活动结束次日，且 POS 同步覆盖所选归因窗口", "先结算到场与缺席，再按统一客户标识匹配交易。对到场未购买的客户生成 BA 回访任务，对账未就绪时继续等待。", "现有报表可汇总回执和到场。待补活动结束时点、缺席结算、POS 对账与回访。"],
  assignment: ["需要人工跟进的节点命中时", "优先分给活动权限内、在职的归属 BA。否则进入 PC 待分配，由运营从合格 BA 中指派。任务指派与客户长期归属独立记录。", "CRM 已有客户归属与门店权限，待补旅程任务责任人、非门店协作组与手动分派。"],
  "task-result": ["BA 在工作台处理待办后", "回传处理结果和完成时间。回传结果到 CRM。派单重试时复用同一有效任务。来宾后来确认或婉拒时，取消仍未完成的会前跟进任务。", "企微 CRM 模式已有活动名单，提醒只在演示模式记录。待办读取、结果回写和后台分派待接入。"],
  decline: ["来宾在小程序提交婉拒", "结束该来宾的本活动提醒，关闭未完成的本活动邀约任务。", "婉拒已保存到共用邀约记录。取消后续节点和任务待接入。"],
};

const sampleRecords = [
  { type: "delivery", node: "发送活动邀请", target: "示例来宾 001", status: "平台已受理", result: "订阅消息请求成功，等待回执" },
  { type: "delivery", node: "发送活动邀请", target: "示例来宾 002", status: "发送失败", result: "发送请求超时，可重试" },
  { type: "delivery", node: "发送活动邀请", target: "示例来宾 003", status: "已跳过", result: "来宾已退订，停止发送和人工触达" },
  { type: "task", node: "提醒客户回执", target: "示例来宾 004", status: "待分配", result: "邀请平台已受理，超时未回执。无活动范围内的归属 BA。" },
  { type: "task", node: "邀约二次确认", target: "示例来宾 005", status: "待处理", advisor: "陈顾问", result: "来宾回复待定后仍未确认，已派给归属 BA。" },
  { type: "task", node: "提醒客户回执", target: "示例来宾 007", status: "已取消", advisor: "周顾问", result: "来宾随后确认出席，原会前跟进已自动取消。" },
  { type: "attendance", node: "扫码签到", target: "示例来宾 006", status: "已核销", result: "活动现场核销，CRM 已登记到场" },
  { type: "settlement", node: "会后对账与回访", target: "活动名单", status: "等待数据", result: "POS 同步未覆盖归因窗口，暂缓生成回访任务" },
];

const eventAnchor = document.getElementById("journey-event");
eventAnchor.textContent = relatedActivity.name;
eventAnchor.href = eventLink(relatedActivity);
document.getElementById("journey-title").textContent = "邀约旅程 · " + relatedActivity.name;
document.getElementById("journey-event-state").textContent = statusLabels[activityStatus(relatedActivity)];
const audienceLink = document.getElementById("journey-audience");
document.getElementById("launch-audience").textContent = relatedActivity.invited + " 位来宾 · " + statusLabels[activityStatus(relatedActivity)];
document.getElementById("checklist-audience").textContent = relatedActivity.invited + " 位来宾";
audienceLink.href = eventLink(relatedActivity);
document.getElementById("offsite-scope").hidden = !isOffsite;
if (journey) {
  reminderHours.value = journey.reminderHours;
  tentativeHours.value = journey.tentativeHours ?? 24;
  scope.value = journey.scope;
}

function saveJourney() {
  sessionStorage.setItem(journeyStorageKey, JSON.stringify(journey));
}

function canStartJourney() {
  return activityStatus(relatedActivity) === "open" && relatedActivity.invited > 0 && (!isOffsite || Boolean(scope.value));
}

function updateStartState() {
  const ready = canStartJourney();
  const state = journey?.state;
  journeyState.textContent = state === "running" ? "运行中 · 演示" : state === "paused" ? "已暂停 · 演示" : "未启动";
  journeyState.classList.toggle("open", state === "running");
  startJourney.textContent = state === "running" ? "暂停旅程" : state === "paused" ? "继续旅程" : "启动旅程";
  startJourney.disabled = state !== "running" && !ready;
  prepareLaunch.disabled = Boolean(state) || !ready;
  confirmLaunch.disabled = Boolean(state) || !ready;
  reminderHours.disabled = Boolean(state);
  tentativeHours.disabled = Boolean(state);
  document.getElementById("launch-readiness").textContent = ready ? "活动进行中，名单可用" : "活动或名单待确认";
  if (state) confirmation.hidden = true;
  scope.disabled = Boolean(state);

  if (state === "running") {
    startHint.textContent = "运行使用启动时的名单与设置快照。";
  } else if (ready || state === "paused") {
    startHint.textContent = ready ? "可启动。也可先模拟触达与分派。" : "活动当前不可继续投放。";
  } else {
    startHint.textContent = "请先将活动设为进行中并确认邀约名单" + (isOffsite ? "，再指定非门店活动协作组。" : "。");
  }
}

function selectNode(node) {
  const key = node.dataset.node;
  for (const item of document.querySelectorAll("[data-node]")) item.setAttribute("aria-pressed", String(item === node));
  document.getElementById("node-title").textContent = "节点设置 · " + node.querySelector("strong").textContent;
  const hasTimer = key === "task" || key === "tentative";
  document.getElementById("task-settings").hidden = !hasTimer;
  document.getElementById("other-settings").hidden = hasTimer;
  document.getElementById("no-reply-setting").hidden = key !== "task";
  document.getElementById("tentative-setting").hidden = key !== "tentative";
  document.getElementById("task-condition").textContent = key === "tentative"
    ? "仍是待定且尚可回执"
    : "仍未回执且尚可回执";
  if (!hasTimer) {
    const [when, action, gap] = nodeDetails[key];
    document.getElementById("node-when").textContent = when;
    document.getElementById("node-action").textContent = action;
    document.getElementById("node-gap").textContent = gap;
  }
}

function validateHours() {
  for (const [input, node] of [[reminderHours, "task"], [tentativeHours, "tentative"]]) {
    if (!input.validity.valid) {
      selectNode(document.querySelector(`[data-node="${node}"]`));
      return input.reportValidity();
    }
  }
  return true;
}

function renderPreview() {
  if (!validateHours()) return;
  const total = relatedActivity.invited;
  const blocked = Math.round(total * 7 / 240);
  const manual = Math.round(total * 17 / 240);
  const submitted = total - blocked - manual;
  const awaiting = Math.round(submitted * (reminderHours.valueAsNumber <= 48 ? 0.15 : 0.08));
  const figures = [
    ["名单人数", total], ["可提交微信", submitted], ["可转 BA 人工", manual], ["规则拦截", blocked],
  ];

  const target = document.getElementById("preview-figures");
  target.replaceChildren();
  for (const [label, count] of figures) {
    const item = document.createElement("div");
    const title = document.createElement("small");
    title.textContent = label;
    const value = document.createElement("strong");
    value.textContent = count;
    item.append(title, value);
    target.append(item);
  }
  document.getElementById("simulation-summary").textContent =
    `示例数据。邀请发出 ${reminderHours.value} 小时后，预计 ${awaiting} 位邀请已受理的来宾仍未回执，进入 BA 待办分派。待定来宾按回复后的 ${tentativeHours.value} 小时单独计时。模拟运行不会发送消息。`;
  preview.hidden = false;
  preview.focus();
}

function updateRecord(record, state, result) {
  record.status = state;
  record.result = result;
  saveJourney();
  renderRecords();
}

function renderRecords() {
  recordRows.replaceChildren();
  const type = recordFilter.value;
  const records = (journey?.records ?? []).filter((record) =>
    !type || (type === "unassigned" ? record.status === "待分配" : record.type === type)
  );
  document.getElementById("record-table").hidden = !records.length;
  const empty = document.getElementById("execution-empty");
  empty.hidden = Boolean(records.length);
  empty.textContent = journey ? "当前筛选条件下暂无执行记录。" : "启动演示后，这里显示触达、任务、签到和会后对账记录。";

  for (const record of records) {
    const row = recordRows.insertRow();
    row.insertCell().textContent = record.node;
    row.insertCell().textContent = record.target;
    const badge = document.createElement("span");
    badge.className = "state";
    badge.textContent = record.status;
    row.insertCell().append(badge);
    row.insertCell().textContent = record.advisor ?? "—";
    row.insertCell().textContent = record.result;
    const action = row.insertCell();
    const button = document.createElement("button");
    button.className = "button edit";
    button.type = "button";

    if (record.status === "发送失败") {
      button.textContent = "重试";
      button.disabled = journey.state !== "running";
      button.addEventListener("click", () => updateRecord(record, "平台已受理", "模拟重试成功，沿用同一条触达记录"));
      action.append(button);
    } else if (record.status === "待分配") {
      const form = document.createElement("form");
      form.className = "row-actions";
      const advisor = document.createElement("select");
      advisor.setAttribute("aria-label", "选择负责人");
      advisor.required = true;
      advisor.add(new Option("选择 BA", ""));
      advisor.add(new Option("陈顾问", "陈顾问"));
      advisor.add(new Option("周顾问", "周顾问"));
      button.textContent = "指派";
      button.type = "submit";
      button.disabled = journey.state !== "running";
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        record.advisor = advisor.value;
        updateRecord(record, "待处理", "运营已指派，已加入" + advisor.value + "的企微待办");
      });
      form.append(advisor, button);
      action.append(form);
    } else {
      action.textContent = "—";
    }
  }
}

function updateLaunchSummary() {
  document.getElementById("confirm-summary").textContent =
    `将按当前名单启动，共 ${relatedActivity.invited} 位来宾。未回执等待 ${reminderHours.value} 小时，待定等待 ${tentativeHours.value} 小时。`;
}

function showLaunchConfirmation() {
  if (!canStartJourney() || !validateHours()) return;
  updateLaunchSummary();
  confirmation.hidden = false;
  confirmation.focus();
}

function publishRunState(message) {
  saveJourney();
  updateStartState();
  renderRecords();
  journeyNotice.textContent = message;
  journeyNotice.hidden = false;
}

startJourney.addEventListener("click", () => {
  if (!journey) return showLaunchConfirmation();
  journey.state = journey.state === "running" ? "paused" : "running";
  publishRunState(journey.state === "paused" ? "已暂停后续触达和派单的演示。" : "已继续运行演示。");
});
prepareLaunch.addEventListener("click", showLaunchConfirmation);
document.getElementById("cancel-launch").addEventListener("click", () => {
  confirmation.hidden = true;
  startJourney.focus();
});
confirmLaunch.addEventListener("click", () => {
  if (!canStartJourney() || !validateHours() || journey) return;
  journey = {
    state: "running",
    reminderHours: reminderHours.value,
    tentativeHours: tentativeHours.value,
    scope: scope.value,
    records: structuredClone(sampleRecords),
  };
  publishRunState("旅程已启动（演示）。可在执行记录里查看触达与任务分派。");
  startJourney.focus();
});

for (const node of document.querySelectorAll("[data-node]")) {
  node.addEventListener("click", () => selectNode(node));
}
scope.addEventListener("change", updateStartState);
recordFilter.addEventListener("change", renderRecords);
document.getElementById("show-unassigned").addEventListener("click", () => {
  recordFilter.value = "unassigned";
  renderRecords();
});
document.getElementById("simulate-journey").addEventListener("click", renderPreview);
reminderHours.addEventListener("input", updateTiming);
tentativeHours.addEventListener("input", updateTiming);

function updateTiming() {
  if (!reminderHours.validity.valid || !tentativeHours.validity.valid) return;
  document.getElementById("task-timing").textContent = `平台受理满 ${reminderHours.value} 小时`;
  document.getElementById("tentative-timing").textContent = `回复待定满 ${tentativeHours.value} 小时`;
  document.getElementById("unanswered-rule-time").textContent = `平台受理邀请 ${reminderHours.value} 小时后仍未回执`;
  document.getElementById("tentative-rule-time").textContent = `回复待定 ${tentativeHours.value} 小时后仍待定`;
  document.getElementById("launch-rules").textContent = `未回执 ${reminderHours.value} 小时 · 待定 ${tentativeHours.value} 小时`;
  if (!confirmation.hidden) updateLaunchSummary();
}

updateTiming();
updateStartState();
renderRecords();
