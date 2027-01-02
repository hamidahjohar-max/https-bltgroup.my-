"use strict";

const projectUrl = "https://zkjhfssvhwlpxnjbqegq.supabase.co";
const publishableKey = "sb_publishable_6fIgSfXNOUqAsaMp_lWXow_JSasGS7G";
const turnstileSiteKey = "0x4AAAAAAHHk8vaiBsAvFFr3";
const roleLabels = {
  master_admin: "Master Admin",
  admin: "Admin lama — peranan belum ditetapkan",
  super_admin: "Super Admin",
  campaign_admin: "Admin Khas",
  data_admin: "Admin Data",
  finance_controller: "Finance Controller",
};
const $ = (id) => document.getElementById(id);
const message = (text) => { $("message").textContent = text; };
const show = (id) => {
  document.body.classList.toggle("is-authenticated", id === "account-section");
  for (const section of ["login-section", "password-section", "account-section"]) {
    $(section).hidden = section !== id;
  }
};
function showConsoleTab(name) {
  document.querySelectorAll("[data-tab]").forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-view]").forEach((view) => {
    view.hidden = view.dataset.view !== name;
  });
}

const defaultDisplayCards = Object.freeze({
  memberCount: true,
  capacity: true,
  activePlans: false,
  passcode: false,
  incompleteReceipts: true,
});
let displayPreferencesUserId = null;
const displaySettingsToggle = $("display-settings-toggle");
const displaySettingsPanel = $("display-settings");
const displayCardToggles = [...document.querySelectorAll("[data-display-card-toggle]")];
const displayCards = [...document.querySelectorAll("[data-display-card]")];

function applyDisplayCards(preferences) {
  for (const toggle of displayCardToggles) {
    toggle.checked = preferences[toggle.dataset.displayCardToggle];
  }
  for (const card of displayCards) {
    card.hidden = !preferences[card.dataset.displayCard];
  }
}

function saveDisplayCards() {
  if (!displayPreferencesUserId) return;
  const preferences = Object.fromEntries(displayCardToggles.map((toggle) => [
    toggle.dataset.displayCardToggle, toggle.checked
  ]));
  try {
    window.localStorage.setItem(
      `admin-display-cards:${displayPreferencesUserId}`,
      JSON.stringify(preferences)
    );
  } catch {
    message("Paparan berubah, tetapi tetapan tidak dapat disimpan pada peranti ini.");
  }
}

function loadDisplayCards(userId) {
  displayPreferencesUserId = userId;
  let preferences = { ...defaultDisplayCards };
  try {
    const saved = window.localStorage.getItem(`admin-display-cards:${userId}`);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
          Object.keys(defaultDisplayCards).some((key) => typeof parsed[key] !== "boolean")) {
        throw new Error("Tetapan paparan tidak sah.");
      }
      preferences = Object.fromEntries(Object.keys(defaultDisplayCards).map((key) => [key, parsed[key]]));
    }
  } catch {
    message("Tetapan paparan tidak dapat dibaca. Klik Set Semula untuk menggunakan pilihan asal.");
  }
  applyDisplayCards(preferences);
}

displaySettingsToggle.addEventListener("click", () => {
  const expanded = displaySettingsToggle.getAttribute("aria-expanded") === "true";
  displaySettingsToggle.setAttribute("aria-expanded", String(!expanded));
  displaySettingsPanel.hidden = expanded;
});
displayCardToggles.forEach((toggle) => toggle.addEventListener("change", () => {
  applyDisplayCards(Object.fromEntries(displayCardToggles.map((item) => [
    item.dataset.displayCardToggle, item.checked
  ])));
  saveDisplayCards();
}));
$("display-settings-reset").addEventListener("click", () => {
  applyDisplayCards(defaultDisplayCards);
  saveDisplayCards();
});

document.querySelectorAll("[data-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    showConsoleTab(tab.dataset.tab);
    if (tab.dataset.tab === "admins" && window.renderAdminResetCaptcha) {
      window.renderAdminResetCaptcha();
    }
    if (tab.dataset.tab === "admins" && $("master-section").hidden) {
      $("admin-access-note").hidden = false;
    } else {
      $("admin-access-note").hidden = true;
    }
  });
});

document.querySelectorAll("[data-member-registration]").forEach((button) => {
  button.addEventListener("click", () => {
    showConsoleTab("member-access");
    setTimeout(() => {
      if (!$("member-add").disabled) $("member-add").click();
    }, 0);
  });
});

document.querySelectorAll("[data-payer-link]").forEach((button) => {
  button.addEventListener("click", () => {
    showConsoleTab("plans");
    setTimeout(() => {
      const tab = document.querySelector('[data-catalog-tab="settings"][data-tab-group="plan"]');
      tab?.click();
    }, 0);
  });
});

document.querySelectorAll("[data-reward-link]").forEach((button) => {
  button.addEventListener("click", () => {
    showConsoleTab("plans");
    setTimeout(() => {
      const tab = document.querySelector('[data-catalog-tab="campaign"][data-tab-group="reward"]');
      tab?.click();
    }, 0);
  });
});

document.querySelectorAll("[data-reward-catalog-link]").forEach((button) => {
  button.addEventListener("click", () => {
    showConsoleTab("plans");
    setTimeout(() => {
      const tab = document.querySelector('[data-catalog-tab="reward-preview"][data-tab-group="reward"]');
      tab?.click();
    }, 0);
  });
});

document.querySelectorAll("[data-not-ready]").forEach((button) => {
  button.addEventListener("click", () => message(button.dataset.notReady));
});

function selectCatalogTab(tab) {
  document.querySelectorAll("[data-catalog-group]").forEach((item) => {
    if (item.dataset.catalogTab) return;
    const active = item.dataset.catalogGroup === tab.dataset.tabGroup;
    item.classList.toggle("catalog-tab-active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-catalog-group-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.catalogGroupPanel !== tab.dataset.tabGroup;
  });
  document.querySelectorAll("[data-catalog-subtabs]").forEach((subtabs) => {
    subtabs.hidden = subtabs.dataset.catalogSubtabs !== tab.dataset.tabGroup;
  });
  document.querySelectorAll("[data-catalog-tab]").forEach((item) => {
    const active = item.dataset.catalogTab === tab.dataset.catalogTab &&
      item.dataset.tabGroup === tab.dataset.tabGroup;
    item.classList.toggle("catalog-tab-active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-catalog-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.catalogPanel !== tab.dataset.catalogTab;
  });
}

document.querySelectorAll("[data-catalog-group]").forEach((group) => {
  if (group.dataset.catalogTab) return;
  group.addEventListener("click", () => {
    const tab = [...document.querySelectorAll("[data-catalog-tab]")]
      .find((item) => item.dataset.tabGroup === group.dataset.catalogGroup);
    if (tab) selectCatalogTab(tab);
  });
});
document.querySelectorAll("[data-catalog-tab]").forEach((tab) => {
  tab.addEventListener("click", () => selectCatalogTab(tab));
});

function malaysiaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function catalogStatus(record, today = malaysiaDate()) {
  if (record.is_active === false) return { text: "TUTUP MANUAL", open: false };
  if (record.starts_on && today < record.starts_on) return { text: "BELUM BUKA", open: false };
  if (record.ends_on && today > record.ends_on) return { text: "TUTUP", open: false };
  return { text: "BUKA", open: true };
}

function renderCatalogPreview({
  plans, payers, selectedId, canEdit, canDelete, onSelect, onEdit, onDelete,
  kind = "plan", linkedPlans = [], today = malaysiaDate(),
}) {
  const isReward = kind === "reward";
  const name = isReward ? "Reward" : "plan";
  const prefix = isReward ? "reward" : "catalog";
  const list = $(`${prefix}-preview-list`);
  const detail = $(`${prefix}-preview-detail`);
  list.replaceChildren();
  detail.replaceChildren();
  const selected = plans.find((plan) => plan.id === selectedId) || plans[0];
  if (!selected) {
    const empty = document.createElement("p");
    empty.textContent = `Tiada ${name} sepadan atau belum ada ${name}.`;
    list.append(empty);
    detail.textContent = `Tiada ${name} untuk dipaparkan.`;
    return null;
  }
  const payerNames = new Map(payers.map((payer) => [payer.id, payer.name]));
  const date = (value) => value ? value.split("-").reverse().join("/") : "Tidak ditetapkan";
  for (const plan of plans) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-preview-item";
    button.setAttribute("aria-pressed", String(plan.id === selected.id));
    const title = document.createElement("strong");
    title.textContent = `${plan.plan_code ? `${plan.plan_code} · ` : ""}${plan.name}`;
    const info = document.createElement("small");
    info.textContent = `${date(plan.starts_on)} – ${date(plan.ends_on)} · ${payerNames.get(plan.payer_id) || "—"}`;
    button.append(title);
    const state = catalogStatus(plan, today);
    const status = document.createElement("span");
    status.className = `plan-status ${state.open ? "is-active" : "is-inactive"}`;
    status.textContent = state.text;
    button.append(status);
    button.append(info);
    button.addEventListener("click", () => onSelect(plan.id));
    list.append(button);
  }

  const selectedStatus = catalogStatus(selected, today);
  const status = document.createElement("span");
  status.className = `plan-status ${selectedStatus.open ? "is-active" : "is-inactive"}`;
  status.textContent = selectedStatus.text;
  detail.append(status);
  const meta = document.createElement("p");
  meta.className = "catalog-preview-meta";
  meta.textContent = `Pembayar: ${payerNames.get(selected.payer_id) || "—"}`;
  detail.append(meta);
  if (isReward) {
    const planNames = new Map(linkedPlans.map((plan) => [
      plan.id, `${plan.plan_code ? `${plan.plan_code} · ` : ""}${plan.name}`,
    ]));
    const links = document.createElement("p");
    links.className = "catalog-preview-meta";
    links.textContent = `Plan ditag: ${selected.catalog_plan_ids.map((id) =>
      planNames.get(id) || `Plan tidak ditemui (${id})`).join(", ") || "Tiada plan ditag"}`;
    detail.append(links);
  }

  const chart = document.createElement("section");
  chart.className = "catalog-chart";
  const heading = document.createElement("h3");
  heading.className = "catalog-chart-title";
  heading.textContent = `${selected.plan_code ? `${selected.plan_code} · ` : ""}${selected.name}`;
  chart.append(heading);
  const dates = document.createElement("div");
  dates.className = "catalog-chart-dates";
  for (const [label, value] of [["Tarikh buka", selected.starts_on], ["Tarikh tutup", selected.ends_on]]) {
    const item = document.createElement("span");
    item.textContent = `${label}: ${date(value)}`;
    dates.append(item);
  }
  chart.append(dates);
  detail.append(chart);

  const config = selected.tier_config;
  if (!config || !config.columns.length || !config.tiers.length) {
    const empty = document.createElement("p");
    empty.className = "catalog-chart-empty";
    empty.textContent = `Jadual tier belum disediakan untuk ${name} ini.`;
    chart.append(empty);
  } else {
    const wrap = document.createElement("div");
    wrap.className = "catalog-chart-scroll";
    const table = document.createElement("table");
    table.className = "catalog-preview-table";
    table.setAttribute("aria-label", `Jadual tier ${selected.plan_code ? `${selected.plan_code} ` : ""}${selected.name}`);
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const includeReward = config.tiers.some((tier) => tier.additionalReward);
    for (const label of [
      "TIER",
      ...config.columns.map((column) =>
        `${column.label}${column.id === config.modalColumnId && column.label.trim().toUpperCase() !== "MODAL" ? " (MODAL)" : ""} (RM)`),
      "JUMLAH PO (RM)",
      ...(includeReward ? ["GANJARAN TAMBAHAN"] : []),
    ]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = document.createElement("tbody");
    config.tiers.forEach((tier, index) => {
      const row = document.createElement("tr");
      for (const value of [
        `Tier ${index + 1}`,
        ...config.columns.map((column) => tier.amounts[column.id]),
        tier.payoutTotal,
        ...(includeReward ? [tier.additionalReward] : []),
      ]) {
        const cell = document.createElement("td");
        cell.textContent = value || "—";
        row.append(cell);
      }
      tbody.append(row);
    });
    table.append(thead, tbody);
    wrap.append(table);
    chart.append(wrap);
  }
  const actions = document.createElement("div");
  actions.className = "catalog-preview-actions";
  if (canEdit) {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "light-button";
    edit.textContent = isReward ? "Edit Reward" : "Edit Plan";
    edit.addEventListener("click", () => onEdit(selected));
    actions.append(edit);
  }
  if (canDelete) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "light-button plan-delete-action";
    remove.textContent = isReward ? "Padam Reward" : "Padam Plan";
    remove.addEventListener("click", () => onDelete(selected));
    actions.append(remove);
  }
  detail.append(actions);
  return selected.id;
}

if (!window.supabase) {
  message("Pustaka log masuk tidak dapat dimuatkan. Semak sambungan internet dan muat semula.");
} else {
  const isInvitation = ["invite", "recovery"].includes(new URLSearchParams(location.hash.slice(1)).get("type"));
  const client = window.supabase.createClient(projectUrl, publishableKey, {
    auth: { flowType: "implicit" }
  });
  const members = typeof window.initMembers === "function" ? window.initMembers(client) : null;
  if (isInvitation) sessionStorage.setItem("admin-invitation", "pending");
  let acceptingInvitation = isInvitation || sessionStorage.getItem("admin-invitation") === "pending";
  let refreshNumber = 0;
  let rolesReady = false;
  const captchaWidgets = {};
  const captchaTokens = {};

  function renderCaptcha(name) {
    if (captchaWidgets[name] !== undefined) return true;
    if (!window.turnstile) {
      message("Semakan keselamatan tidak dapat dimuatkan. Semak sambungan internet dan muat semula.");
      return false;
    }
    try {
      captchaWidgets[name] = window.turnstile.render(`#${name}-captcha`, {
        sitekey: turnstileSiteKey,
        callback: (token) => { captchaTokens[name] = token; },
        "expired-callback": () => { captchaTokens[name] = ""; },
        "error-callback": () => {
          captchaTokens[name] = "";
          message("Semakan keselamatan gagal. Sila cuba lagi.");
        }
      });
      return true;
    } catch {
      message("Semakan keselamatan tidak dapat dimuatkan. Sila muat semula.");
      return false;
    }
  }

  function takeCaptcha(name) {
    if (!renderCaptcha(name) || !captchaTokens[name]) {
      message("Sila lengkapkan semakan keselamatan dahulu.");
      return null;
    }
    const token = captchaTokens[name];
    captchaTokens[name] = "";
    return token;
  }

  function resetCaptcha(name) {
    captchaTokens[name] = "";
    if (window.turnstile && captchaWidgets[name] !== undefined) {
      window.turnstile.reset(captchaWidgets[name]);
    }
  }

  window.renderAdminResetCaptcha = () => {
    if (["master_admin", "super_admin"].includes(currentRole)) renderCaptcha("reset");
  };

  async function manage(body) {
    const { data, error } = await client.functions.invoke("manage-admins", { body });
    if (error) {
      let detail;
      if (error.context && typeof error.context.json === "function") {
        try { detail = await error.context.json(); } catch { /* Response may not be JSON. */ }
      }
      throw new Error(detail?.error || "Permintaan gagal. Sila cuba lagi.");
    }
    return data;
  }

  const catalogRoles = ["master_admin", "super_admin", "campaign_admin"];
  let catalogBound = false;
  let catalogLoader = null;
  let catalogImportReady = false;
  let rewardDeleteReady = false;
  let superDeleteReady = false;
  const canDeleteCatalog = () => currentRole === "master_admin" ||
    (currentRole === "super_admin" && superDeleteReady);
  async function manageCatalog(body) {
    const { data, error } = await client.functions.invoke("manage-catalog", { body });
    if (error) {
      let detail;
      if (error.context && typeof error.context.json === "function") {
        try { detail = await error.context.json(); } catch { /* Response may not be JSON. */ }
      }
      throw new Error(detail?.error || "Permintaan katalog gagal. Sila cuba lagi.");
    }
    return data;
  }

  function bindCatalog() {
    if (catalogBound) return catalogLoader;
    if (document.querySelectorAll("[data-catalog-management]").length === 0) return null;
    catalogBound = true;
    let payers = [];
    let plans = [];
    let rewards = [];
    let serverClockOffset = 0;
    const statusToday = () => malaysiaDate(new Date(Date.now() + serverClockOffset));
    let previewSelectedId = null;
    let rewardPreviewSelectedId = null;
    const tierBuilders = new Map();
    const payerForm = $("payer-form");
    const planForm = $("catalog-plan-form");
    const rewardForm = $("reward-plan-form");
    const makeId = () => window.crypto?.randomUUID?.() ||
      `tier-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const defaultTierConfig = () => {
      const columnId = makeId();
      return {
        columns: [{ id: columnId, label: "Modal" }],
        tiers: [{ id: makeId(), amounts: { [columnId]: "" }, additionalReward: "" }],
        modalColumnId: columnId,
      };
    };
    function renderTierBuilder(entity, value = defaultTierConfig()) {
      const builder = document.querySelector(`[data-tier-builder="${entity}"]`);
      const config = {
        columns: value.columns.map((column) => ({ id: column.id, label: column.label })),
        tiers: value.tiers.map((tier) => ({
          id: tier.id,
          amounts: { ...tier.amounts },
          additionalReward: tier.additionalReward || "",
        })),
        modalColumnId: value.modalColumnId,
      };
      tierBuilders.set(entity, config);
      const columnsHead = builder.querySelector("[data-tier-columns]");
      columnsHead.replaceChildren();
      const corner = document.createElement("th");
      corner.scope = "col";
      corner.textContent = "TIER";
      columnsHead.append(corner);
      for (const column of config.columns) {
        const heading = document.createElement("th");
        heading.scope = "col";
        const labelInput = document.createElement("input");
        labelInput.type = "text";
        labelInput.maxLength = 50;
        labelInput.required = true;
        labelInput.value = column.label;
        labelInput.setAttribute("aria-label", "Nama lajur nombor");
        labelInput.dataset.tierColumnLabel = column.id;
        const modalLabel = document.createElement("label");
        modalLabel.className = "tier-modal-choice";
        const modalRadio = document.createElement("input");
        modalRadio.type = "radio";
        modalRadio.name = `${entity}-modal-column`;
        modalRadio.value = column.id;
        modalRadio.checked = config.modalColumnId === column.id;
        modalRadio.setAttribute("aria-label", `Pilih ${column.label} sebagai modal`);
        modalRadio.dataset.modalColumn = "";
        modalLabel.append(modalRadio, document.createTextNode(" MODAL"));
        heading.append(labelInput, modalLabel);
        if (config.columns.length > 1) {
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "tier-remove-button";
          remove.textContent = "Buang lajur";
          remove.dataset.removeTierColumn = column.id;
          heading.append(remove);
        }
        columnsHead.append(heading);
      }
      const totalHeading = document.createElement("th");
      totalHeading.scope = "col";
      totalHeading.textContent = "TOTAL PO";
      columnsHead.append(totalHeading);
      const rowsBody = builder.querySelector("[data-tier-rows]");
      rowsBody.replaceChildren();
      config.tiers.forEach((tier, index) => {
        const row = document.createElement("tr");
        const rowHeader = document.createElement("th");
        rowHeader.scope = "row";
        rowHeader.textContent = `Tier ${index + 1}`;
        if (config.tiers.length > 1) {
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "tier-remove-button";
          remove.textContent = "Buang";
          remove.dataset.removeTierRow = tier.id;
          rowHeader.append(document.createElement("br"), remove);
        }
        row.append(rowHeader);
        for (const column of config.columns) {
          const cell = document.createElement("td");
          const amount = document.createElement("input");
          amount.type = "text";
          amount.inputMode = "decimal";
          amount.maxLength = 24;
          amount.placeholder = "Contoh: 500,000";
          amount.value = tier.amounts[column.id] || "";
          amount.required = true;
          amount.dataset.tierAmount = column.id;
          amount.setAttribute("aria-label", `Tier ${index + 1}, ${column.label} (RM)`);
          cell.append(amount);
          row.append(cell);
        }
        const totalCell = document.createElement("td");
        const total = document.createElement("output");
        total.dataset.tierTotal = "";
        total.setAttribute("aria-label", `Tier ${index + 1}, jumlah PO`);
        totalCell.append(total);
        row.append(totalCell);
        rowsBody.append(row);
      });
      updateTierTotals(entity);
    }
    function updateTierTotals(entity) {
      const builder = document.querySelector(`[data-tier-builder="${entity}"]`);
      const modalColumnId = builder.querySelector("[data-modal-column]:checked")?.value;
      for (const row of builder.querySelectorAll("[data-tier-rows] tr")) {
        const total = row.querySelector("[data-tier-total]");
        let cents = 0n;
        let valid = Boolean(modalColumnId);
        for (const input of row.querySelectorAll("[data-tier-amount]")) {
          if (input.dataset.tierAmount === modalColumnId) continue;
          const value = input.value.trim();
          if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) {
            valid = false;
            break;
          }
          const [ringgit, sen = ""] = value.replaceAll(",", "").split(".");
          cents += BigInt(ringgit) * 100n + BigInt(sen.padEnd(2, "0"));
        }
        if (!builder.querySelectorAll("[data-tier-column-label]").length) valid = false;
        const whole = String(cents / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        const fractional = String(cents % 100n).padStart(2, "0");
        total.textContent = valid ? `RM ${whole}${fractional === "00" ? "" : `.${fractional}`}` : "—";
      }
    }
    function readTierBuilder(entity) {
      const builder = document.querySelector(`[data-tier-builder="${entity}"]`);
      const columns = [...builder.querySelectorAll("[data-tier-column-label]")].map((input) => ({
        id: input.dataset.tierColumnLabel,
        label: input.value.trim(),
      }));
      const modalColumnId = builder.querySelector("[data-modal-column]:checked")?.value;
      const rows = [...builder.querySelectorAll("[data-tier-rows] tr")].map((row, index) => {
        const amounts = {};
        row.querySelectorAll("[data-tier-amount]").forEach((input) => {
          amounts[input.dataset.tierAmount] = input.value.trim();
        });
        return {
          id: tierBuilders.get(entity).tiers[index]?.id || makeId(),
          amounts,
          additionalReward: tierBuilders.get(entity).tiers[index]?.additionalReward || "",
        };
      });
      const config = { columns, tiers: rows, modalColumnId };
      tierBuilders.set(entity, config);
      return config;
    }
    const cancel = (kind) => {
      const config = {
        payer: { form: payerForm, id: "payer-id", submit: "payer-submit", cancel: "payer-cancel", label: "＋ Tambah Pembayar" },
        plan: { form: planForm, id: "catalog-plan-id", submit: "catalog-plan-submit", cancel: "catalog-plan-cancel", label: "＋ Tambah Plan" },
        reward: { form: rewardForm, id: "reward-plan-id", submit: "reward-plan-submit", cancel: "reward-plan-cancel", label: "＋ Tambah Reward" },
      }[kind];
      config.form.reset();
      $(config.id).value = "";
      $(config.submit).textContent = config.label;
      $(config.cancel).hidden = true;
      if (kind === "plan") renderTierBuilder("catalog-plan");
      if (kind === "reward") {
        updateRewardPlanOptions();
        renderTierBuilder("reward-plan");
      }
    };
    const addCell = (row, value) => {
      const cell = document.createElement("td");
      cell.textContent = value || "—";
      row.append(cell);
      return cell;
    };
    function updatePayerOptions() {
      for (const id of ["catalog-plan-payer", "reward-plan-payer", "catalog-payer"]) {
        const select = $(id);
        const selected = select.value;
        const allOption = id === "catalog-payer" ? "Semua Pembayar" : "Pilih pembayar";
        select.replaceChildren();
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = allOption;
        select.append(empty);
        for (const payer of payers) {
          const option = document.createElement("option");
          option.value = payer.id;
          option.textContent = payer.name;
          select.append(option);
        }
        select.value = selected;
      }
    }
    function updateRewardPlanOptions() {
      const payerId = $("reward-plan-payer").value;
      const select = $("reward-plan-catalogs");
      const selected = new Set([...select.selectedOptions].map((option) => option.value));
      select.replaceChildren();
      for (const plan of plans.filter((item) => item.payer_id === payerId)) {
        const option = document.createElement("option");
        option.value = plan.id;
        option.textContent = `${plan.plan_code ? `${plan.plan_code} · ` : ""}${plan.name}`;
        option.selected = selected.has(plan.id);
        select.append(option);
      }
    }
    function editCatalogPlan(plan) {
      $("catalog-plan-id").value = plan.id;
      $("catalog-plan-name").value = plan.name;
      $("catalog-plan-code").value = plan.plan_code || "";
      $("catalog-plan-start").value = plan.starts_on || "";
      $("catalog-plan-end").value = plan.ends_on || "";
      $("catalog-plan-payer").value = plan.payer_id;
      renderTierBuilder("catalog-plan", plan.tier_config || defaultTierConfig());
      $("catalog-plan-submit").textContent = "Simpan Plan";
      $("catalog-plan-cancel").hidden = false;
      document.querySelector('[data-catalog-tab="catalog"]').click();
      $("catalog-plan-name").focus();
    }
    function deleteCatalogPlan(plan) {
      if (!window.confirm(`Padam plan "${plan.name}" secara kekal?`)) return;
      void runLifecycle("delete-catalog-plan", plan.id, {}, "Plan berjaya dipadam.");
    }
    async function deleteRewardPlan(reward) {
      if (!window.confirm(`Padam Reward "${reward.name}" dan jadual tier secara kekal? Plan yang ditag tidak dipadam.`)) return;
      const deleted = await runLifecycle("delete-reward-plan", reward.id, {}, "Reward berjaya dipadam.");
      if (deleted && $("reward-plan-id").value === reward.id) cancel("reward");
    }
    function editRewardPlan(reward) {
      $("reward-plan-id").value = reward.id;
      $("reward-plan-name").value = reward.name;
      $("reward-plan-start").value = reward.starts_on || "";
      $("reward-plan-end").value = reward.ends_on || "";
      $("reward-plan-payer").value = reward.payer_id;
      renderTierBuilder("reward-plan", reward.tier_config || defaultTierConfig());
      updateRewardPlanOptions();
      for (const option of $("reward-plan-catalogs").options) {
        option.selected = reward.catalog_plan_ids.includes(option.value);
      }
      $("reward-plan-submit").textContent = "Simpan Reward";
      $("reward-plan-cancel").hidden = false;
      document.querySelector('[data-catalog-tab="campaign"]').click();
      $("reward-plan-name").focus();
    }
    function updateCatalogPreview() {
      const search = $("catalog-preview-search").value.trim().toLocaleLowerCase();
      const status = $("catalog-preview-status").value;
      const visiblePlans = plans.filter((plan) =>
        (!search || `${plan.plan_code || ""} ${plan.name}`.toLocaleLowerCase().includes(search)) &&
        (!status || (status === "active" ? catalogStatus(plan, statusToday()).open : !catalogStatus(plan, statusToday()).open)));
      previewSelectedId = renderCatalogPreview({
        plans: visiblePlans, payers, selectedId: previewSelectedId, today: statusToday(),
        canEdit: catalogRoles.includes(currentRole), canDelete: canDeleteCatalog(),
        onSelect: (id) => { previewSelectedId = id; updateCatalogPreview(); },
        onEdit: editCatalogPlan, onDelete: deleteCatalogPlan,
      });
    }
    function updateRewardPreview() {
      const search = $("reward-preview-search").value.trim().toLocaleLowerCase();
      const visibleRewards = rewards.filter((reward) =>
        !search || reward.name.toLocaleLowerCase().includes(search));
      rewardPreviewSelectedId = renderCatalogPreview({
        kind: "reward", plans: visibleRewards, linkedPlans: plans, payers,
        selectedId: rewardPreviewSelectedId, today: statusToday(), canEdit: catalogRoles.includes(currentRole),
        canDelete: rewardDeleteReady && canDeleteCatalog(),
        onSelect: (id) => { rewardPreviewSelectedId = id; updateRewardPreview(); },
        onEdit: editRewardPlan, onDelete: deleteRewardPlan,
      });
    }
    function renderCatalog() {
      updatePayerOptions();
      updateRewardPlanOptions();

      const payerList = $("payer-list");
      payerList.replaceChildren();
      if (!payers.length) {
        const empty = document.createElement("li");
        empty.textContent = "Belum ada pembayar.";
        payerList.append(empty);
      }
      for (const payer of payers) {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = payer.name;
        const planCount = document.createElement("span");
        const count = plans.filter((plan) => plan.payer_id === payer.id).length;
        const campaignCount = rewards.filter((reward) => reward.payer_id === payer.id).length;
        planCount.className = "payer-plan-count";
        planCount.textContent = `${count} plan`;
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "text-button";
        edit.textContent = "Kemas kini";
        edit.addEventListener("click", () => {
          $("payer-id").value = payer.id;
          $("payer-name").value = payer.name;
          $("payer-submit").textContent = "Simpan Pembayar";
          $("payer-cancel").hidden = false;
          $("payer-name").focus();
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "category-remove-button";
        remove.textContent = "×";
        remove.setAttribute("aria-label", `Padam pembayar ${payer.name}`);
        remove.disabled = count + campaignCount > 0;
        remove.title = remove.disabled
          ? "Pembayar hanya boleh dipadam apabila tiada plan atau reward menggunakannya."
          : "Padam pembayar";
        remove.addEventListener("click", () => {
          if (!window.confirm(`Padam pembayar "${payer.name}"?`)) return;
          void runLifecycle("delete-payer", payer.id, {}, "Pembayar berjaya dipadam.");
        });
        item.append(label, planCount, edit);
        if (canDeleteCatalog()) item.append(remove);
        payerList.append(item);
      }

      const payerNames = new Map(payers.map((payer) => [payer.id, payer.name]));
      const planNames = new Map(plans.map((plan) => [
        plan.id, `${plan.plan_code ? `${plan.plan_code} · ` : ""}${plan.name}`,
      ]));
      const filterPayer = $("catalog-payer").value;
      const search = $("catalog-search").value.trim().toLocaleLowerCase();
      const planList = $("catalog-plan-list");
      planList.replaceChildren();
      const visiblePlans = plans.filter((plan) =>
        (!filterPayer || plan.payer_id === filterPayer) &&
        (!search || `${plan.plan_code || ""} ${plan.name}`.toLocaleLowerCase().includes(search)));
      if (!visiblePlans.length) {
        const row = document.createElement("tr");
        const empty = document.createElement("td");
        empty.colSpan = 7;
        empty.className = "no-member-data";
        empty.textContent = plans.length ? "Tiada plan sepadan dengan carian." : "Belum ada Katalog Plan.";
        row.append(empty);
        planList.append(row);
      }
      for (const plan of visiblePlans) {
        const row = document.createElement("tr");
        const categoryCell = document.createElement("td");
        if (catalogRoles.includes(currentRole)) {
          const category = document.createElement("select");
          category.className = "inline-category-select";
          category.setAttribute("aria-label", `Pembayar untuk ${plan.name}`);
          for (const payer of payers) {
            const option = document.createElement("option");
            option.value = payer.id;
            option.textContent = payer.name;
            option.selected = payer.id === plan.payer_id;
            category.append(option);
          }
          category.addEventListener("change", async () => {
            category.disabled = true;
            const updated = await runLifecycle(
              "set-catalog-plan-category", plan.id, { categoryId: category.value },
              "Pembayar plan berjaya dikemas kini."
            );
            if (!updated) category.value = plan.payer_id;
            category.disabled = false;
          });
          categoryCell.append(category);
        } else {
          categoryCell.textContent = payerNames.get(plan.payer_id) || "—";
        }
        row.append(categoryCell);
        addCell(row, plan.plan_code || "—");
        addCell(row, plan.name);
        const campaignCell = document.createElement("td");
        const campaignNames = rewards
          .filter((reward) => reward.catalog_plan_ids.includes(plan.id))
          .map((reward) => reward.name);
        campaignCell.textContent = campaignNames.join(", ") || "—";
        row.append(campaignCell);
        const recordCell = addCell(row, "—");
        recordCell.title = "Kiraan ahli akan tersedia selepas modul ahli disambungkan.";
        row.append(statusCell(plan, "plan"));
        const actions = document.createElement("td");
        if (catalogRoles.includes(currentRole)) {
          const edit = document.createElement("button");
          edit.type = "button";
          edit.className = "text-button plan-row-action";
          edit.textContent = "Kemas kini";
          edit.addEventListener("click", () => editCatalogPlan(plan));
          actions.append(edit);
          if (canDeleteCatalog()) {
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "text-button plan-row-action plan-delete-action";
            remove.textContent = "Padam";
            remove.addEventListener("click", () => deleteCatalogPlan(plan));
            actions.append(remove);
          }
        }
        row.append(actions);
        planList.append(row);
      }

      const rewardList = $("reward-plan-list");
      rewardList.replaceChildren();
      if (!rewards.length) {
        const row = document.createElement("tr");
        const empty = document.createElement("td");
        empty.colSpan = 6;
        empty.className = "no-member-data";
        empty.textContent = "Belum ada Reward.";
        row.append(empty);
        rewardList.append(row);
      }
      updateCatalogPreview();
      updateRewardPreview();
      for (const reward of rewards) {
        const row = document.createElement("tr");
        addCell(row, reward.name);
        addCell(row, reward.catalog_plan_ids.map((id) => planNames.get(id)).filter(Boolean).join(", "));
        addCell(row, payerNames.get(reward.payer_id));
        addCell(row, [reward.starts_on, reward.ends_on].filter(Boolean).join(" – ") || "—");
        row.append(statusCell(reward, "reward"));
        const actions = document.createElement("td");
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "text-button";
        edit.textContent = "Kemas kini";
        edit.addEventListener("click", () => editRewardPlan(reward));
        if (catalogRoles.includes(currentRole)) actions.append(edit);
        if (rewardDeleteReady && canDeleteCatalog()) {
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "text-button plan-row-action plan-delete-action";
          remove.textContent = "Padam";
          remove.addEventListener("click", () => { void deleteRewardPlan(reward); });
          actions.append(remove);
        }
        row.append(actions);
        rewardList.append(row);
      }
    }
    function statusCell(record, kind) {
      const cell = document.createElement("td");
      const state = catalogStatus(record, statusToday());
      const badge = document.createElement("span");
      badge.className = `plan-status ${state.open ? "is-active" : "is-inactive"}`;
      badge.textContent = state.text;
      cell.append(badge);
      if (catalogRoles.includes(currentRole)) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "text-button catalog-status-toggle";
        toggle.textContent = record.is_active === false ? "Guna status automatik" : "Tutup manual";
        toggle.setAttribute("aria-label", `${toggle.textContent} ${record.name}`);
        toggle.addEventListener("click", () => {
          void runLifecycle(
            kind === "plan" ? "set-catalog-plan-status" : "set-reward-plan-status",
            record.id, { isActive: record.is_active === false },
            "Kawalan status berjaya dikemas kini."
          );
        });
        cell.append(toggle);
      }
      return cell;
    }
    function updateSummary() {
      const activeCount = plans.filter((plan) => catalogStatus(plan, statusToday()).open).length;
      $("catalog-summary").textContent =
        `${plans.length} plan · ${activeCount} buka. Status mengikut tarikh Malaysia atau tutup manual.`;
    }
    async function loadCatalog() {
      const data = await manageCatalog({ action: "list" });
      if (!Number.isFinite(data.serverTime)) throw new Error("Masa pelayan tidak dapat dibaca.");
      serverClockOffset = data.serverTime - Date.now();
      payers = data.payers;
      plans = data.catalogPlans;
      rewards = data.rewardPlans;
      updateSummary();
      renderCatalog();
    }
    let statusDate = statusToday();
    if (typeof window.setInterval === "function") {
      window.setInterval(() => {
        const today = statusToday();
        if (today !== statusDate) {
          statusDate = today;
          updateSummary();
          renderCatalog();
        }
      }, 60000);
    }
    async function runLifecycle(action, id, details, successText) {
      try {
        await manageCatalog({ action, id, ...details });
      } catch (error) {
        $("catalog-status").textContent = error.message;
        return false;
      }
      try {
        await loadCatalog();
      } catch {
        $("catalog-status").textContent = "Perubahan berjaya, tetapi senarai tidak dapat dimuat semula.";
        return true;
      }
      $("catalog-status").textContent = successText;
      return true;
    }
    function downloadSpreadsheet(filename, format, rows) {
      if (!window.XLSX || !window.catalogFiles) throw new Error("Pustaka fail tidak dapat dimuatkan. Muat semula halaman.");
      const safeRows = format === "csv"
        ? rows.map((row) => row.map(window.catalogFiles.escapeCsvCell)) : rows;
      const sheet = window.XLSX.utils.aoa_to_sheet(safeRows);
      const book = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(book, sheet, "Data");
      const content = format === "csv"
        ? `\uFEFF${window.XLSX.utils.sheet_to_csv(sheet)}`
        : window.XLSX.write(book, { type: "array", bookType: format === "xls" ? "biff8" : "xlsx" });
      const mime = format === "csv" ? "text/csv;charset=utf-8" :
        format === "xls" ? "application/vnd.ms-excel" :
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      const url = window.URL.createObjectURL(new Blob([content], { type: mime }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}.${format}`;
      link.click();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
    }
    const fileDate = () => new Date().toISOString().slice(0, 10);
    function exportFile(kind, template) {
      try {
        if (!window.XLSX || !window.catalogFiles) throw new Error("Pustaka fail tidak dapat dimuatkan. Muat semula halaman.");
        const format = $(`${kind === "plan" ? "catalog" : "campaign"}-format`).value;
        const filterPayer = $("catalog-payer").value;
        const search = $("catalog-search").value.trim().toLocaleLowerCase();
        const visiblePlans = plans.filter((plan) =>
          (!filterPayer || plan.payer_id === filterPayer) &&
          (!search || `${plan.plan_code || ""} ${plan.name}`.toLocaleLowerCase().includes(search)));
        const records = template ? [] : kind === "plan" ? visiblePlans : rewards;
        const rows = window.catalogFiles.recordsToRows(kind, records, payers, plans);
        const filename = `${template ? "templat" : "eksport"}-${kind === "plan" ? "plan" : "reward"}-${fileDate()}`;
        downloadSpreadsheet(filename, format, rows);
        const missing = records.filter((record) => !record.tier_config).length;
        $("catalog-status").textContent = `${template ? "Templat" : "Eksport"} ${kind === "plan" ? "Plan" : "Reward"} telah dimuat turun.` +
          (missing ? ` ${missing} rekod belum mempunyai tier; isi tier sebelum diimport.` : "");
      } catch (error) {
        $("catalog-status").textContent = error.message;
      }
    }
    async function importFile(kind, file) {
      const prefix = kind === "plan" ? "catalog" : "campaign";
      const result = $(`${prefix}-import-result`);
      const button = $(`${prefix}-import`);
      result.hidden = false;
      result.textContent = "Membaca fail...";
      button.disabled = true;
      try {
        if (!catalogImportReady || !catalogRoles.includes(currentRole)) throw new Error("Anda tidak mempunyai akses import.");
        if (!window.XLSX || !window.catalogFiles) throw new Error("Pustaka fail tidak dapat dimuatkan. Muat semula halaman.");
        if (!file || file.size > 5 * 1024 * 1024) throw new Error("Saiz fail maksimum ialah 5 MB.");
        const extension = file.name.split(".").pop().toLowerCase();
        if (!["csv", "xlsx", "xls"].includes(extension)) throw new Error("Pilih fail CSV, XLSX atau XLS.");
        const data = await file.arrayBuffer();
        const book = window.XLSX.read(data, {
          type: "array", cellDates: true, cellFormula: true, raw: extension === "csv",
        });
        if (book.SheetNames.length !== 1) throw new Error("Fail mesti mempunyai satu helaian sahaja.");
        const sheet = book.Sheets[book.SheetNames[0]];
        if (!sheet || !sheet["!ref"]) throw new Error("Fail tidak mengandungi data.");
        const range = window.XLSX.utils.decode_range(sheet["!ref"]);
        if (range.e.r >= 5001 || range.e.c >= 100) throw new Error("Fail melebihi had 5,000 baris atau 100 lajur.");
        if (Object.entries(sheet).some(([address, cell]) => !address.startsWith("!") && cell.f)) {
          throw new Error("Formula tidak dibenarkan. Salin dan tampal sebagai nilai dahulu.");
        }
        let rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "", blankrows: true });
        if (extension === "csv") rows = rows.map((row) => row.map(window.catalogFiles.unescapeCsvCell));
        await loadCatalog();
        const parsed = window.catalogFiles.rowsToRecords(kind, rows, payers, plans, rewards);
        const report = [...parsed.errors];
        if (!parsed.records.length) {
          result.textContent = `Tiada rekod untuk diimport.\n${report.join("\n")}`;
          return;
        }
        if (!window.confirm(`${parsed.records.length} rekod sah, ${report.length} rekod gagal. Teruskan import rekod yang sah?`)) {
          result.textContent = `Import dibatalkan.\n${report.join("\n")}`;
          return;
        }
        let count = 0;
        for (const record of parsed.records) {
          const { line, ...payload } = record;
          try {
            await manageCatalog(payload);
            count++;
          } catch (error) {
            report.push(`Baris ${line} (${record.name}): ${error.message}`);
          }
          result.textContent = `Sedang mengimport ${count}/${parsed.records.length} rekod...`;
        }
        try {
          await loadCatalog();
        } catch {
          report.push("Senarai tidak dapat dimuat semula. Muat semula halaman untuk menyemak rekod.");
        }
        result.textContent = `${count} rekod berjaya diimport; ${report.length} masalah.\n${report.join("\n")}`;
      } catch (error) {
        result.textContent = `Import gagal: ${error.message}`;
      } finally {
        button.disabled = !catalogImportReady || !catalogRoles.includes(currentRole);
        $(`${prefix}-import-file`).value = "";
      }
    }
    $("catalog-export").addEventListener("click", () => exportFile("plan", false));
    $("catalog-template").addEventListener("click", () => exportFile("plan", true));
    $("campaign-export").addEventListener("click", () => exportFile("reward", false));
    $("campaign-template").addEventListener("click", () => exportFile("reward", true));
    for (const [prefix, kind] of [["catalog", "plan"], ["campaign", "reward"]]) {
      $(`${prefix}-import`).addEventListener("click", () => $(`${prefix}-import-file`).click());
      $(`${prefix}-import-file`).addEventListener("change", (event) => {
        const file = event.currentTarget.files[0];
        if (file) void importFile(kind, file);
      });
    }
    async function saveRecord(button, payload, kind, successText) {
      if (payload.tierConfig) {
        const config = payload.tierConfig;
        const number = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
        const modalColumn = config.columns.find((column) => column.id === config.modalColumnId);
        const valid = config.columns.length >= 1 && config.columns.length <= 8 &&
          config.tiers.length >= 1 && config.tiers.length <= 50 &&
          config.columns.every((column) => column.label && column.label.length <= 50) &&
          config.tiers.every((tier) => config.columns.every((column) =>
            number.test(tier.amounts[column.id] || "")) &&
            (tier.additionalReward || "").length <= 500) &&
          modalColumn && config.tiers.every((tier) =>
            Number(tier.amounts[config.modalColumnId].replaceAll(",", "")) > 0);
        if (!valid) {
          const entity = payload.action === "save-catalog-plan" ? "catalog-plan" : "reward-plan";
          document.querySelector(`[data-tier-builder="${entity}"] [data-tier-status]`).textContent =
            "Isi nama setiap lajur dan amaun dengan nombor RM yang sah; pilih satu lajur modal.";
          return;
        }
      }
      button.disabled = true;
      try {
        await manageCatalog(payload);
        cancel(kind);
        try {
          await loadCatalog();
          $("catalog-status").textContent = successText;
        } catch {
          $("catalog-status").textContent = "Maklumat disimpan, tetapi senarai tidak dapat dimuat semula.";
        }
      } catch (error) {
        $("catalog-status").textContent = error.message;
      } finally {
        button.disabled = false;
      }
    }

    payerForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveRecord($("payer-submit"), {
        action: "save-payer", id: $("payer-id").value || undefined, name: $("payer-name").value,
      }, "payer", "Pembayar berjaya disimpan.");
    });
    planForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveRecord($("catalog-plan-submit"), {
        action: "save-catalog-plan", id: $("catalog-plan-id").value || undefined,
        name: $("catalog-plan-name").value, planCode: $("catalog-plan-code").value,
        payerId: $("catalog-plan-payer").value,
        startsOn: $("catalog-plan-start").value, endsOn: $("catalog-plan-end").value,
        tierConfig: readTierBuilder("catalog-plan"),
      }, "plan", "Katalog Plan berjaya disimpan.");
    });
    rewardForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveRecord($("reward-plan-submit"), {
        action: "save-reward-plan", id: $("reward-plan-id").value || undefined,
        name: $("reward-plan-name").value, payerId: $("reward-plan-payer").value,
        startsOn: $("reward-plan-start").value, endsOn: $("reward-plan-end").value,
        catalogPlanIds: [...$("reward-plan-catalogs").selectedOptions].map((option) => option.value),
        tierConfig: readTierBuilder("reward-plan"),
      }, "reward", "Reward berjaya disimpan.");
    });
    $("payer-cancel").addEventListener("click", () => cancel("payer"));
    $("catalog-plan-cancel").addEventListener("click", () => cancel("plan"));
    $("reward-plan-cancel").addEventListener("click", () => cancel("reward"));
    $("reward-plan-payer").addEventListener("change", updateRewardPlanOptions);
    $("catalog-payer").addEventListener("change", renderCatalog);
    $("catalog-search").addEventListener("input", renderCatalog);
    $("catalog-preview-search").addEventListener("input", updateCatalogPreview);
    $("catalog-preview-status").addEventListener("change", updateCatalogPreview);
    $("reward-preview-search").addEventListener("input", updateRewardPreview);
    for (const entity of ["catalog-plan", "reward-plan"]) {
      const builder = document.querySelector(`[data-tier-builder="${entity}"]`);
      renderTierBuilder(entity);
      builder.querySelector("[data-add-tier-column]").addEventListener("click", () => {
        const config = readTierBuilder(entity);
        if (config.columns.length >= 8) {
          builder.querySelector("[data-tier-status]").textContent = "Maksimum 8 lajur dibenarkan.";
          return;
        }
        const id = makeId();
        config.columns.push({ id, label: `Lajur ${config.columns.length + 1}` });
        for (const tier of config.tiers) tier.amounts[id] = "";
        renderTierBuilder(entity, config);
      });
      builder.querySelector("[data-add-tier-row]").addEventListener("click", () => {
        const config = readTierBuilder(entity);
        if (config.tiers.length >= 50) {
          builder.querySelector("[data-tier-status]").textContent = "Maksimum 50 tier dibenarkan.";
          return;
        }
        const amounts = Object.fromEntries(config.columns.map((column) => [column.id, ""]));
        config.tiers.push({ id: makeId(), amounts, additionalReward: "" });
        renderTierBuilder(entity, config);
      });
      builder.addEventListener("click", (event) => {
        const removeColumnId = event.target.dataset.removeTierColumn;
        const removeTierId = event.target.dataset.removeTierRow;
        if (!removeColumnId && !removeTierId) return;
        const config = readTierBuilder(entity);
        if (removeColumnId) {
          config.columns = config.columns.filter((column) => column.id !== removeColumnId);
          if (config.modalColumnId === removeColumnId) config.modalColumnId = config.columns[0].id;
          for (const tier of config.tiers) delete tier.amounts[removeColumnId];
        } else {
          config.tiers = config.tiers.filter((tier) => tier.id !== removeTierId);
        }
        renderTierBuilder(entity, config);
      });
      builder.addEventListener("input", () => updateTierTotals(entity));
      builder.addEventListener("change", () => updateTierTotals(entity));
    }
    catalogLoader = loadCatalog;
    return catalogLoader;
  }

  let currentRole = null;
  async function loadAdmins() {
    const data = await manage({ action: "list" });
    const list = $("admin-list");
    list.replaceChildren();
    for (const admin of data.admins) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `${admin.name} — ${roleLabels[admin.role] || admin.role}`;
      item.append(label);
      if (currentRole === "master_admin" || admin.role !== "master_admin") {
        const reset = document.createElement("button");
        reset.type = "button";
        reset.textContent = "Reset paskod";
        reset.addEventListener("click", async () => {
          if (!confirm(`Hantar e-mel reset paskod kepada ${admin.name}?`)) return;
          const captchaToken = takeCaptcha("reset");
          if (!captchaToken) return;
          reset.disabled = true;
          try {
            await manage({ action: "reset-passcode", id: admin.id, captchaToken });
            message(`E-mel reset paskod dihantar kepada ${admin.name}.`);
          } catch (error) {
            message(error.message);
          } finally {
            resetCaptcha("reset");
            reset.disabled = false;
          }
        });
        item.append(reset);
      }
      if (currentRole === "master_admin" && admin.role !== "master_admin") {
        const select = $("invite-role").cloneNode(true);
        select.removeAttribute("id");
        select.setAttribute("aria-label", `Peranan untuk ${admin.name}`);
        select.value = admin.role in roleLabels && admin.role !== "admin" ? admin.role : "";
        select.disabled = !rolesReady;
        const save = document.createElement("button");
        save.type = "button";
        save.textContent = "Simpan peranan";
        save.disabled = !rolesReady;
        save.addEventListener("click", async () => {
          if (!select.value) { message("Sila pilih peranan."); return; }
          save.disabled = true;
          try {
            await manage({ action: "set-role", id: admin.id, role: select.value });
            message("Peranan admin telah disimpan.");
            try { await loadAdmins(); } catch { message("Peranan disimpan, tetapi senarai tidak dapat dimuat semula."); }
          } catch (error) {
            message(error.message);
            save.disabled = false;
          }
        });
        item.append(select, save);
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Buang akses";
        button.addEventListener("click", async () => {
          if (!confirm(`Buang akses admin untuk ${admin.name}? Akaun pengguna akan dikekalkan.`)) return;
          button.disabled = true;
          try {
            await manage({ action: "remove", id: admin.id });
            message("Akses admin telah dibuang.");
            try { await loadAdmins(); } catch { message("Akses admin telah dibuang, tetapi senarai tidak dapat dimuat semula."); }
          } catch (error) {
            message(error.message);
            button.disabled = false;
          }
        });
        item.append(button);
      }
      list.append(item);
    }
  }

  async function refresh() {
    const currentRefresh = ++refreshNumber;
    catalogImportReady = false;
    rewardDeleteReady = false;
    superDeleteReady = false;
    $("catalog-import").disabled = true;
    $("campaign-import").disabled = true;
    const { data, error } = await client.auth.getSession();
    if (currentRefresh !== refreshNumber) return;
    if (error) { members?.clear(); message("Sesi tidak dapat dibaca. Sila muat semula."); return; }
    if (!data.session) {
      members?.clear();
      rolesReady = false;
      displayPreferencesUserId = null;
      $("invite-submit").disabled = true;
      show("login-section");
      renderCaptcha("login");
      if (acceptingInvitation) {
        message("Pautan tidak sah atau telah tamat tempoh. Minta pautan baharu.");
        sessionStorage.removeItem("admin-invitation");
        acceptingInvitation = false;
      }
      return;
    }
    members?.resetIfDifferent(data.session.user.id);
    if (acceptingInvitation) { members?.clear(); show("password-section"); return; }
    const { data: admin, error: roleError } = await client.from("admin_users")
      .select("name,role").eq("id", data.session.user.id).maybeSingle();
    if (currentRefresh !== refreshNumber) return;
    if (roleError) {
      members?.clear();
      show("login-section");
      message("Tidak dapat menyemak akses admin. Sila hubungi master admin.");
      return;
    }
    if (!admin || !Object.hasOwn(roleLabels, admin.role)) {
      members?.clear();
      await client.auth.signOut();
      show("login-section");
      message("Akaun ini tidak mempunyai akses admin.");
      return;
    }
    $("welcome").textContent = `Selamat datang, ${admin.name}`;
    $("account-role").textContent = `Peranan: ${admin.role}`;
    $("profile-name").textContent = admin.name;
    $("profile-role").textContent = roleLabels[admin.role].toUpperCase();
    loadDisplayCards(data.session.user.id);
    currentRole = admin.role;
    void members?.setUser(data.session.user.id, admin.role);
    const canResetPasscodes = ["master_admin", "super_admin"].includes(admin.role);
    $("master-section").hidden = !canResetPasscodes;
    $("invite-panel").hidden = admin.role !== "master_admin";
    const canManageCatalog = catalogRoles.includes(admin.role);
    const canViewCatalog = canManageCatalog || admin.role === "finance_controller";
    $("catalog-content").hidden = true;
    const catalogNav = document.querySelector('[data-tab="plans"]');
    catalogNav.hidden = !canViewCatalog;
    document.querySelectorAll("[data-catalog-management]").forEach((section) => {
      section.hidden = !canManageCatalog;
    });
    if ($("account-section").hidden) showConsoleTab("master-list");
    if (!canViewCatalog && document.querySelector('[data-view="plans"]').hidden === false) {
      showConsoleTab("master-list");
    }
    $("admin-access-note").hidden = canResetPasscodes ||
      document.querySelector('[data-view="admins"]').hidden;
    show("account-section");
    if (canViewCatalog) {
      const loadCatalog = bindCatalog();
      try {
        const capabilities = await manageCatalog({ action: "capabilities" });
        if (currentRefresh !== refreshNumber) return;
        if (capabilities.catalog !== true || capabilities.tierTotals !== true ||
            capabilities.autoStatus !== true ||
            (capabilities.masterOnlyDelete !== true && capabilities.catalogDeleteRoles !== true)) {
          throw new Error("Katalog belum dikemas kini pada pelayan. Sila hubungi pentadbir.");
        }
        catalogImportReady = capabilities.catalogImports === true;
        rewardDeleteReady = capabilities.rewardDelete === true;
        superDeleteReady = capabilities.catalogDeleteRoles === true;
        if (loadCatalog) await loadCatalog();
        if (currentRefresh !== refreshNumber) return;
        $("catalog-content").hidden = false;
        $("catalog-import").disabled = !catalogImportReady || !canManageCatalog;
        $("campaign-import").disabled = !catalogImportReady || !canManageCatalog;
        $("catalog-status").textContent = canManageCatalog
          ? catalogImportReady
            ? "Import, eksport dan templat menyokong Excel dan CSV."
            : "Import belum diaktifkan pada pelayan. Eksport dan templat tersedia."
          : "Anda boleh melihat senarai plan sahaja.";
      } catch (catalogError) {
        if (currentRefresh !== refreshNumber) return;
        $("catalog-status").textContent = catalogError.message;
      }
    }
    if (admin.role === "master_admin") {
      rolesReady = false;
      $("invite-submit").disabled = true;
      let ready = false;
      try {
        const capabilities = await manage({ action: "capabilities" });
        ready = capabilities.roles === true;
      } catch {
        // The account list remains available even when role management is not ready.
      }
      if (currentRefresh !== refreshNumber) return;
      rolesReady = ready;
      $("roles-status").textContent = ready ? "" : "Pengurusan peranan belum diaktifkan pada pelayan dan pangkalan data.";
      $("invite-submit").disabled = !rolesReady;
      try { await loadAdmins(); } catch (listError) { message(listError.message); }
    } else {
      rolesReady = false;
      $("invite-submit").disabled = true;
      $("roles-status").textContent = "";
      if (canResetPasscodes) {
        try { await loadAdmins(); } catch (listError) { message(listError.message); }
      }
    }
  }

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button");
    const captchaToken = takeCaptcha("login");
    if (!captchaToken) return;
    button.disabled = true;
    message("");
    try {
      const { error } = await client.auth.signInWithPassword({
        email: $("login-email").value.trim(), password: $("login-password").value,
        options: { captchaToken }
      });
      if (error) { message("Log masuk gagal. Semak emel, paskod dan semakan keselamatan."); return; }
      await refresh();
    } catch {
      message("Log masuk tidak dapat diproses. Sila cuba lagi.");
    } finally {
      $("login-password").value = "";
      button.disabled = false;
      resetCaptcha("login");
    }
  });

  $("forgot-passcode").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const email = $("login-email").value.trim();
    if (!email) { message("Masukkan emel anda dahulu."); return; }
    const captchaToken = takeCaptcha("login");
    if (!captchaToken) return;
    button.disabled = true;
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${location.origin}${location.pathname}`,
        captchaToken
      });
      if (error) throw error;
      message("Jika akaun wujud, e-mel reset akan dihantar. Semak peti masuk dan spam.");
    } catch {
      message("Permintaan tidak dapat diproses. Sila cuba lagi kemudian.");
    } finally {
      resetCaptcha("login");
      button.disabled = false;
    }
  });

  $("password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const passcode = $("new-password").value;
    if (!/^\d{6}$/.test(passcode)) { message("Paskod mesti tepat 6 digit."); return; }
    if (passcode !== $("confirm-password").value) { message("Paskod tidak sepadan."); return; }
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    const { error } = await client.auth.updateUser({ password: $("new-password").value });
    button.disabled = false;
    if (error) { message("Paskod tidak dapat disimpan. Cuba paskod lain atau cuba lagi."); return; }
    $("new-password").value = "";
    $("confirm-password").value = "";
    acceptingInvitation = false;
    sessionStorage.removeItem("admin-invitation");
    message("Paskod telah disimpan.");
    await refresh();
  });

  $("logout").addEventListener("click", async () => {
    const { error } = await client.auth.signOut();
    if (error) { message("Log keluar gagal. Sila cuba lagi."); return; }
    rolesReady = false;
    displayPreferencesUserId = null;
    $("invite-submit").disabled = true;
    $("admin-list").replaceChildren();
    message("Anda telah log keluar.");
    show("login-section");
    renderCaptcha("login");
  });

  $("invite-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      if (!rolesReady) throw new Error("Pengurusan peranan belum diaktifkan.");
      await manage({ action: "invite", name: $("invite-name").value.trim(), email: $("invite-email").value.trim(), role: $("invite-role").value });
      form.reset();
      message("Jemputan dihantar. Admin baharu perlu menyemak emel mereka.");
      try { await loadAdmins(); } catch { message("Jemputan dihantar, tetapi senarai tidak dapat dimuat semula."); }
    } catch (error) {
      message(error.message);
    } finally {
      button.disabled = !rolesReady;
    }
  });

  client.auth.onAuthStateChange(() => { setTimeout(() => { void refresh(); }, 0); });
  void refresh();
}
