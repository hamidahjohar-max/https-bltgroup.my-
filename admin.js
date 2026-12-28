"use strict";

const projectUrl = "https://zkjhfssvhwlpxnjbqegq.supabase.co";
const publishableKey = "sb_publishable_6fIgSfXNOUqAsaMp_lWXow_JSasGS7G";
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
    if (tab.dataset.tab === "admins" && $("master-section").hidden) {
      $("admin-access-note").hidden = false;
    } else {
      $("admin-access-note").hidden = true;
    }
  });
});

document.querySelectorAll("[data-not-ready]").forEach((button) => {
  button.addEventListener("click", () => message(button.dataset.notReady));
});

document.querySelectorAll("[data-catalog-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("[data-catalog-tab]").forEach((item) => {
      const active = item.dataset.catalogTab === tab.dataset.catalogTab;
      item.classList.toggle("catalog-tab-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-catalog-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.catalogPanel !== tab.dataset.catalogTab;
    });
  });
});

function calculateTierTotal(values) {
  if (values.length < 2 || values.length > 3 || values.some((value) => !value.trim())) {
    return { total: "—", status: "Sila isi semua tab yang digunakan." };
  }
  let totalSen = 0n;
  for (const value of values) {
    const text = value.trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) {
      return { total: "—", status: "Masukkan amaun RM yang sah, contohnya 500,000.50." };
    }
    const [ringgit, sen = ""] = text.replaceAll(",", "").split(".");
    totalSen += BigInt(ringgit) * 100n + BigInt(sen.padEnd(2, "0"));
  }
  const ringgit = (totalSen / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const sen = (totalSen % 100n).toString().padStart(2, "0");
  return { total: `${ringgit}.${sen}`, status: "" };
}

document.querySelectorAll("[data-tier-calculator]").forEach((calculator) => {
  const values = [...calculator.querySelectorAll("[data-tier-value]")];
  const third = calculator.querySelector("[data-tier-third]");
  const thirdWrapper = calculator.querySelector("[data-tier-third-wrapper]");
  const toggle = calculator.querySelector("[data-tier-toggle]");
  const output = calculator.querySelector("[data-tier-output]");
  const status = calculator.querySelector("[data-tier-status]");
  const update = () => {
    third.disabled = !toggle.checked;
    thirdWrapper.hidden = !toggle.checked;
    const activeValues = toggle.checked ? [...values, third] : values;
    const result = calculateTierTotal(activeValues.map((input) => input.value));
    output.textContent = result.total;
    status.textContent = result.status;
  };
  [...values, third].forEach((input) => input.addEventListener("input", update));
  toggle.addEventListener("change", update);
  update();
});

if (!window.supabase) {
  message("Pustaka log masuk tidak dapat dimuatkan. Semak sambungan internet dan muat semula.");
} else {
  const isInvitation = new URLSearchParams(location.hash.slice(1)).get("type") === "invite";
  const client = window.supabase.createClient(projectUrl, publishableKey, {
    auth: { flowType: "implicit" }
  });
  if (isInvitation) sessionStorage.setItem("admin-invitation", "pending");
  let acceptingInvitation = isInvitation || sessionStorage.getItem("admin-invitation") === "pending";
  let refreshNumber = 0;
  let rolesReady = false;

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
    const payerForm = $("payer-form");
    const planForm = $("catalog-plan-form");
    const rewardForm = $("reward-plan-form");
    const cancel = (kind) => {
      const config = {
        payer: { form: payerForm, id: "payer-id", submit: "payer-submit", cancel: "payer-cancel", label: "＋ Tambah Pembayar" },
        plan: { form: planForm, id: "catalog-plan-id", submit: "catalog-plan-submit", cancel: "catalog-plan-cancel", label: "＋ Tambah Plan" },
        reward: { form: rewardForm, id: "reward-plan-id", submit: "reward-plan-submit", cancel: "reward-plan-cancel", label: "＋ Tambah Reward Plan" },
      }[kind];
      config.form.reset();
      $(config.id).value = "";
      $(config.submit).textContent = config.label;
      $(config.cancel).hidden = true;
      if (kind === "reward") updateRewardPlanOptions();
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
        option.textContent = plan.name;
        option.selected = selected.has(plan.id);
        select.append(option);
      }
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
        item.append(label, planCount, edit);
        payerList.append(item);
      }

      const payerNames = new Map(payers.map((payer) => [payer.id, payer.name]));
      const planNames = new Map(plans.map((plan) => [plan.id, plan.name]));
      const filterPayer = $("catalog-payer").value;
      const search = $("catalog-search").value.trim().toLocaleLowerCase();
      const planList = $("catalog-plan-list");
      planList.replaceChildren();
      const visiblePlans = plans.filter((plan) =>
        (!filterPayer || plan.payer_id === filterPayer) &&
        (!search || plan.name.toLocaleLowerCase().includes(search)));
      if (!visiblePlans.length) {
        const row = document.createElement("tr");
        const empty = document.createElement("td");
        empty.colSpan = 6;
        empty.className = "no-member-data";
        empty.textContent = plans.length ? "Tiada plan sepadan dengan carian." : "Belum ada Katalog Plan.";
        row.append(empty);
        planList.append(row);
      }
      for (const plan of visiblePlans) {
        const row = document.createElement("tr");
        addCell(row, payerNames.get(plan.payer_id));
        addCell(row, plan.name);
        addCell(row, rewards.filter((reward) => reward.catalog_plan_ids.includes(plan.id)).map((reward) => reward.name).join(", "));
        addCell(row, [plan.starts_on, plan.ends_on].filter(Boolean).join(" – "));
        addCell(row, "Aktif");
        const actions = document.createElement("td");
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "text-button";
        edit.textContent = "Kemas kini";
        edit.addEventListener("click", () => {
          $("catalog-plan-id").value = plan.id;
          $("catalog-plan-name").value = plan.name;
          $("catalog-plan-start").value = plan.starts_on || "";
          $("catalog-plan-end").value = plan.ends_on || "";
          $("catalog-plan-payer").value = plan.payer_id;
          $("catalog-plan-submit").textContent = "Simpan Plan";
          $("catalog-plan-cancel").hidden = false;
          document.querySelector('[data-catalog-tab="catalog"]').click();
          $("catalog-plan-name").focus();
        });
        actions.append(edit);
        row.append(actions);
        planList.append(row);
      }

      const rewardList = $("reward-plan-list");
      rewardList.replaceChildren();
      if (!rewards.length) {
        const row = document.createElement("tr");
        const empty = document.createElement("td");
        empty.colSpan = 5;
        empty.className = "no-member-data";
        empty.textContent = "Belum ada Reward Plan.";
        row.append(empty);
        rewardList.append(row);
      }
      for (const reward of rewards) {
        const row = document.createElement("tr");
        addCell(row, reward.name);
        addCell(row, reward.catalog_plan_ids.map((id) => planNames.get(id)).filter(Boolean).join(", "));
        addCell(row, payerNames.get(reward.payer_id));
        addCell(row, [reward.starts_on, reward.ends_on].filter(Boolean).join(" – ") || "Aktif");
        const actions = document.createElement("td");
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "text-button";
        edit.textContent = "Kemas kini";
        edit.addEventListener("click", () => {
          $("reward-plan-id").value = reward.id;
          $("reward-plan-name").value = reward.name;
          $("reward-plan-start").value = reward.starts_on || "";
          $("reward-plan-end").value = reward.ends_on || "";
          $("reward-plan-payer").value = reward.payer_id;
          updateRewardPlanOptions();
          for (const option of $("reward-plan-catalogs").options) {
            option.selected = reward.catalog_plan_ids.includes(option.value);
          }
          $("reward-plan-submit").textContent = "Simpan Reward Plan";
          $("reward-plan-cancel").hidden = false;
          document.querySelector('[data-catalog-tab="reward"]').click();
          $("reward-plan-name").focus();
        });
        actions.append(edit);
        row.append(actions);
        rewardList.append(row);
      }
    }
    async function loadCatalog() {
      const data = await manageCatalog({ action: "list" });
      payers = data.payers;
      plans = data.catalogPlans;
      rewards = data.rewardPlans;
      renderCatalog();
    }
    async function saveRecord(button, payload, kind, successText) {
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
        name: $("catalog-plan-name").value, payerId: $("catalog-plan-payer").value,
        startsOn: $("catalog-plan-start").value, endsOn: $("catalog-plan-end").value,
      }, "plan", "Katalog Plan berjaya disimpan.");
    });
    rewardForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveRecord($("reward-plan-submit"), {
        action: "save-reward-plan", id: $("reward-plan-id").value || undefined,
        name: $("reward-plan-name").value, payerId: $("reward-plan-payer").value,
        startsOn: $("reward-plan-start").value, endsOn: $("reward-plan-end").value,
        catalogPlanIds: [...$("reward-plan-catalogs").selectedOptions].map((option) => option.value),
      }, "reward", "Reward Plan berjaya disimpan.");
    });
    $("payer-cancel").addEventListener("click", () => cancel("payer"));
    $("catalog-plan-cancel").addEventListener("click", () => cancel("plan"));
    $("reward-plan-cancel").addEventListener("click", () => cancel("reward"));
    $("reward-plan-payer").addEventListener("change", updateRewardPlanOptions);
    $("catalog-payer").addEventListener("change", renderCatalog);
    $("catalog-search").addEventListener("input", renderCatalog);
    catalogLoader = loadCatalog;
    return catalogLoader;
  }

  async function loadAdmins() {
    const data = await manage({ action: "list" });
    const list = $("admin-list");
    list.replaceChildren();
    for (const admin of data.admins) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `${admin.name} — ${roleLabels[admin.role] || admin.role}`;
      item.append(label);
      if (admin.role !== "master_admin") {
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
    const { data, error } = await client.auth.getSession();
    if (currentRefresh !== refreshNumber) return;
    if (error) { message("Sesi tidak dapat dibaca. Sila muat semula."); return; }
    if (!data.session) {
      rolesReady = false;
      displayPreferencesUserId = null;
      $("invite-submit").disabled = true;
      show("login-section");
      if (acceptingInvitation) {
        message("Jemputan tidak sah atau telah tamat tempoh. Minta jemputan baharu.");
        sessionStorage.removeItem("admin-invitation");
        acceptingInvitation = false;
      }
      return;
    }
    if (acceptingInvitation) { show("password-section"); return; }
    const { data: admin, error: roleError } = await client.from("admin_users")
      .select("name,role").eq("id", data.session.user.id).maybeSingle();
    if (currentRefresh !== refreshNumber) return;
    if (roleError) {
      show("login-section");
      message("Tidak dapat menyemak akses admin. Sila hubungi master admin.");
      return;
    }
    if (!admin || !Object.hasOwn(roleLabels, admin.role)) {
      await client.auth.signOut();
      show("login-section");
      message("Akaun ini tidak mempunyai akses admin.");
      return;
    }
    $("welcome").textContent = `Selamat datang, ${admin.name}`;
    $("account-role").textContent = `Peranan: ${admin.role}`;
    $("profile-name").textContent = admin.name;
    $("profile-role").textContent = roleLabels[admin.role].toUpperCase();
    $("master-section").hidden = admin.role !== "master_admin";
    const canManageCatalog = catalogRoles.includes(admin.role);
    const catalogNav = document.querySelector('[data-tab="plans"]');
    catalogNav.hidden = !canManageCatalog;
    if ($("account-section").hidden) showConsoleTab("master-list");
    if (!canManageCatalog && document.querySelector('[data-view="plans"]').hidden === false) {
      showConsoleTab("master-list");
    }
    $("admin-access-note").hidden = admin.role === "master_admin" ||
      document.querySelector('[data-view="admins"]').hidden;
    show("account-section");
    if (canManageCatalog) {
      const loadCatalog = bindCatalog();
      try {
        const capabilities = await manageCatalog({ action: "capabilities" });
        if (capabilities.catalog !== true) throw new Error("Modul katalog belum diaktifkan.");
        if (loadCatalog) await loadCatalog();
        $("catalog-status").textContent = "Pratonton tier tidak disimpan. Import, eksport dan templat belum tersedia.";
      } catch (catalogError) {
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
    }
  }

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    message("");
    const { error } = await client.auth.signInWithPassword({
      email: $("login-email").value.trim(), password: $("login-password").value
    });
    $("login-password").value = "";
    button.disabled = false;
    if (error) { message("Log masuk gagal. Semak emel dan kata laluan."); return; }
    await refresh();
  });

  $("password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    const { error } = await client.auth.updateUser({ password: $("new-password").value });
    button.disabled = false;
    if (error) { message("Kata laluan tidak dapat disimpan. Sila cuba lagi."); return; }
    $("new-password").value = "";
    acceptingInvitation = false;
    sessionStorage.removeItem("admin-invitation");
    message("Kata laluan telah disimpan.");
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
