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

$("review-member-plans").addEventListener("click", () => {
  showConsoleTab("plans");
  const catalogTab = document.querySelector('[data-catalog-tab="catalog"]');
  if (catalogTab) catalogTab.click();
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
    if ($("account-section").hidden) showConsoleTab("master-list");
    $("admin-access-note").hidden = admin.role === "master_admin" ||
      document.querySelector('[data-view="admins"]').hidden;
    show("account-section");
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
