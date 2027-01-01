"use strict";

window.initMembers = (client) => {
  const $ = (id) => document.getElementById(id);
  const roles = ["master_admin", "super_admin", "campaign_admin", "data_admin", "finance_controller"];
  const editors = ["master_admin", "super_admin"];
  const fields = {
    member_no: "member-no", name: "member-name", identity_no: "member-identity",
    phone: "member-phone", email: "member-email", bank: "member-bank",
    account_no: "member-account", account_type: "member-account-type",
    heir_name: "member-heir-name", heir_identity_no: "member-heir-identity",
    heir_phone: "member-heir-phone", status: "member-status",
  };
  let userId = null;
  let role = null;
  let generation = 0;
  let listVersion = 0;
  let offset = 0;
  let search = "";
  let hasMore = false;
  let ready = false;
  let saving = false;
  const canEdit = () => ready && editors.includes(role);
  const clear = () => {
    generation++;
    listVersion++;
    userId = null;
    role = null;
    ready = false;
    saving = false;
    offset = 0;
    search = "";
    hasMore = false;
    $("member-list").replaceChildren();
    $("member-form").reset();
    $("member-record-id").value = "";
    $("member-search").value = "";
    $("member-search").disabled = true;
    $("member-search-submit").disabled = true;
    $("member-add").disabled = true;
    $("member-previous").disabled = true;
    $("member-next").disabled = true;
    $("member-page").textContent = "";
    $("member-message").textContent = "Modul ahli belum disediakan.";
    $("member-form-message").textContent = "";
    $("member-close").disabled = false;
    $("member-save").disabled = false;
    if ($("member-dialog").open) $("member-dialog").close();
  };
  async function invoke(body) {
    const { data, error } = await client.functions.invoke("manage-members", { body });
    if (error) {
      let detail;
      if (error.context && typeof error.context.json === "function") {
        try { detail = await error.context.json(); } catch { /* Response may not be JSON. */ }
      }
      throw new Error(detail?.error || "Permintaan ahli gagal. Sila cuba lagi.");
    }
    return data;
  }
  function setForm(member, editable) {
    $("member-form").reset();
    $("member-record-id").value = member?.id || "";
    for (const [field, id] of Object.entries(fields)) {
      $(id).value = member ? member[field] ?? "" : field === "status" ? "AKTIF" : "";
      $(id).disabled = !editable;
    }
    $("member-save").hidden = !editable;
    $("member-form-message").textContent = "";
    $("member-dialog-title").textContent = member ? editable ? "Kemas kini Ahli" : "Maklumat Ahli" : "Tambah Ahli";
  }
  async function openMember(id) {
    if (saving) return;
    const current = generation;
    try {
      $("member-message").textContent = "Memuatkan maklumat ahli...";
      const member = await invoke({ action: "get", id });
      if (generation !== current) return;
      setForm(member, canEdit());
      $("member-message").textContent = "";
      $("member-dialog").showModal();
    } catch (error) {
      if (generation === current) $("member-message").textContent = error.message;
    }
  }
  async function loadList() {
    const current = generation;
    const version = ++listVersion;
    $("member-message").textContent = "Memuatkan senarai ahli...";
    $("member-previous").disabled = true;
    $("member-next").disabled = true;
    try {
      const data = await invoke({ action: "list", search, offset });
      if (generation !== current || version !== listVersion) return;
      if (!data || !Array.isArray(data.members) || typeof data.hasMore !== "boolean") {
        throw new Error("Senarai ahli tidak dapat dibaca.");
      }
      const list = $("member-list");
      list.replaceChildren();
      if (!data.members.length) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 8;
        cell.className = "no-member-data";
        cell.textContent = "Tiada ahli ditemui.";
        row.append(cell);
        list.append(row);
      }
      for (const member of data.members) {
        const row = document.createElement("tr");
        for (const value of [
          member.member_no, member.name, member.identity_no, member.phone, member.bank, "—", member.status,
        ]) {
          const cell = document.createElement("td");
          cell.textContent = value || "—";
          row.append(cell);
        }
        const actions = document.createElement("td");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "text-button";
        button.textContent = canEdit() ? "Lihat / Kemas kini" : "Lihat";
        button.addEventListener("click", () => { void openMember(member.id); });
        actions.append(button);
        row.append(actions);
        list.append(row);
      }
      hasMore = data.hasMore;
      $("member-page").textContent = `Halaman ${Math.floor(offset / 50) + 1}`;
      $("member-previous").disabled = offset === 0;
      $("member-next").disabled = !hasMore;
      $("member-message").textContent = "Plan dan pembelian ahli belum disambungkan.";
      return true;
    } catch (error) {
      if (generation === current && version === listVersion) {
        $("member-message").textContent = error.message;
        $("member-previous").disabled = offset === 0;
        $("member-next").disabled = !hasMore;
      }
      return false;
    }
  }
  $("member-add").addEventListener("click", () => {
    if (!canEdit() || saving) return;
    setForm(null, true);
    $("member-dialog").showModal();
  });
  $("member-close").addEventListener("click", () => {
    if (!saving) $("member-dialog").close();
  });
  $("member-dialog").addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });
  $("member-dialog").addEventListener("close", () => {
    $("member-form").reset();
    $("member-record-id").value = "";
    $("member-form-message").textContent = "";
  });
  $("member-search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!ready) return;
    search = $("member-search").value.trim();
    offset = 0;
    void loadList();
  });
  $("member-previous").addEventListener("click", () => {
    if (!ready || offset === 0) return;
    offset -= 50;
    void loadList();
  });
  $("member-next").addEventListener("click", () => {
    if (!ready || !hasMore) return;
    offset += 50;
    void loadList();
  });
  $("member-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!canEdit() || saving) return;
    const current = generation;
    const member = Object.fromEntries(Object.entries(fields).map(([field, id]) => [field, $(id).value]));
    if ($("member-record-id").value) member.id = $("member-record-id").value;
    saving = true;
    $("member-save").disabled = true;
    $("member-close").disabled = true;
    for (const id of Object.values(fields)) $(id).disabled = true;
    try {
      const result = await invoke({ action: "save", member });
      if (generation !== current) return;
      $("member-dialog").close();
      const loaded = await loadList();
      if (generation === current) $("member-message").textContent = loaded
        ? `Ahli ${result.member_no} berjaya disimpan.`
        : "Ahli berjaya disimpan, tetapi senarai tidak dapat dimuat semula.";
    } catch (error) {
      if (generation === current) $("member-form-message").textContent = error.message;
    } finally {
      if (generation === current) {
        saving = false;
        $("member-save").disabled = false;
        $("member-close").disabled = false;
        for (const id of Object.values(fields)) $(id).disabled = !canEdit();
      }
    }
  });
  return {
    clear,
    resetIfDifferent: (id) => { if (userId && userId !== id) clear(); },
    async setUser(id, nextRole) {
      if (id === userId && nextRole === role && ready) return;
      clear();
      if (!roles.includes(nextRole)) {
        $("member-message").textContent = "Akaun ini tidak mempunyai akses kepada maklumat ahli.";
        return;
      }
      userId = id;
      role = nextRole;
      const current = generation;
      try {
        const capabilities = await invoke({ action: "capabilities" });
        if (generation !== current) return;
        if (capabilities?.members !== true) throw new Error("Modul ahli belum disediakan pada pelayan.");
        ready = true;
        $("member-search").disabled = false;
        $("member-search-submit").disabled = false;
        $("member-add").disabled = !canEdit();
        await loadList();
      } catch (error) {
        if (generation === current) $("member-message").textContent = error.message;
      }
    },
  };
};
