"use strict";

window.initMembers = (client) => {
  const $ = (id) => document.getElementById(id);
  const roles = ["master_admin", "super_admin", "campaign_admin", "data_admin", "finance_controller"];
  const editors = ["master_admin", "super_admin"];
  const planCheckers = ["master_admin", "super_admin"];
  const purchaseRoles = ["master_admin", "super_admin", "campaign_admin", "data_admin"];
  const purchaseCheckRoles = ["master_admin", "super_admin"];
  const purchaseImportRoles = ["master_admin", "super_admin", "campaign_admin", "data_admin"];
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
  let selectedPurchaseMember = null;
  let purchasePlans = [];
  let purchaseFile = null;
  let purchasesReady = false;
  const localPurchases = [];
  const canEdit = () => ready && editors.includes(role);
  const clear = () => {
    generation++;
    listVersion++;
    userId = null;
    role = null;
    ready = false;
    saving = false;
    purchasesReady = false;
    selectedPurchaseMember = null;
    purchaseFile = null;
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
    $("member-profile-check").disabled = true;
    $("member-plan-check").disabled = true;
    $("member-purchase").disabled = true;
    $("member-purchase-check").disabled = true;
    $("purchase-import-data").disabled = true;
    $("purchase-import-receipts").disabled = true;
    $("purchase-import-template").disabled = true;
    $("member-previous").disabled = true;
    $("member-next").disabled = true;
    $("member-page").textContent = "";
    $("member-message").textContent = "Modul ahli belum disediakan.";
    $("member-form-message").textContent = "";
    $("member-close").disabled = false;
    $("member-save").disabled = false;
    if ($("member-dialog").open) $("member-dialog").close();
    if ($("member-profile-check-dialog").open) $("member-profile-check-dialog").close();
    if ($("member-plan-check-dialog").open) $("member-plan-check-dialog").close();
    if ($("member-purchase-dialog").open) $("member-purchase-dialog").close();
    if ($("member-purchase-check-dialog").open) $("member-purchase-check-dialog").close();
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
      if (field === "bank" && member?.bank) {
        const select = $(id);
        if ([...select.options].every((option) => option.value !== member.bank)) {
          const custom = document.createElement("option");
          custom.value = member.bank;
          custom.textContent = member.bank;
          select.append(custom);
        }
        select.value = member.bank;
      }
      $(id).disabled = !editable;
    }
    $("member-save").hidden = !editable;
    $("member-form-message").textContent = "";
    if (member) {
      $("member-dialog-title").textContent = editable ? "Kemas kini Ahli" : "Maklumat Ahli";
    } else {
      $("member-dialog-title").textContent = "Tambah Ahli Baru";
    }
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
  async function openMemberCheck(kind) {
    if (!ready) return;
    if (kind === "plan" && !planCheckers.includes(role)) {
      $("member-message").textContent = "Semak Plan Ahli hanya untuk Master dan Super Admin.";
      return;
    }
    const prefix = kind === "profile" ? "member-profile-check" : "member-plan-check";
    $(prefix + "-query").value = "";
    $(prefix + "-results").replaceChildren();
    $(prefix + "-message").textContent = "Cari nama atau nombor ahli.";
    $(prefix + "-detail").textContent = kind === "profile"
      ? "Pilih seorang ahli untuk melihat profil."
      : "Pilih seorang ahli untuk menyemak plan.";
    $(prefix + "-dialog").showModal();
  }
  function malaysiaToday() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const value = (type) => parts.find((item) => item.type === type)?.value;
    return `${value("year")}-${value("month")}-${value("day")}`;
  }
  async function loadPurchasePlans() {
    if (purchasePlans.length) return purchasePlans;
    const result = await client.functions.invoke("manage-catalog", { body: { action: "list" } });
    if (result.error) throw new Error("Senarai Plan tidak dapat dimuatkan.");
    purchasePlans = Array.isArray(result.data?.catalogPlans) ? result.data.catalogPlans : [];
    return purchasePlans;
  }
  function renderPurchasePlans(query = "") {
    const select = $("member-purchase-plan");
    const selected = select.value;
    select.replaceChildren();
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "Pilih plan";
    select.append(empty);
    const needle = query.trim().toLocaleLowerCase();
    for (const plan of purchasePlans) {
      if (needle && !`${plan.plan_code || ""} ${plan.name}`.toLocaleLowerCase().includes(needle)) continue;
      const option = document.createElement("option");
      option.value = plan.id;
      option.textContent = `${plan.plan_code ? `${plan.plan_code} · ` : ""}${plan.name}${plan.is_active === false ? " · TUTUP MANUAL" : ""}`;
      select.append(option);
    }
    if ([...select.options].some((option) => option.value === selected)) select.value = selected;
  }
  function clearPurchaseMember() {
    selectedPurchaseMember = null;
    $("member-purchase-selected-member").textContent = "";
    $("member-purchase-member-section").hidden = false;
  }
  function renderPurchaseCheck(purchase) {
    const detail = $("member-purchase-check-detail");
    detail.replaceChildren();
    if (!purchase) {
      detail.textContent = "Pembelian tidak ditemui dalam sesi ini.";
      return;
    }
    const grid = document.createElement("div");
    grid.className = "purchase-check-grid";
    const items = [
      ["NO. RUJUKAN", purchase.reference],
      ["AHLI", purchase.memberName],
      ["PLAN", `${purchase.planCode ? `${purchase.planCode} · ` : ""}${purchase.planName}`],
      ["AMAUN (RM)", purchase.amount],
      ["TARIKH", purchase.date.split("-").reverse().join("/")],
      ["RESIT", purchase.noReceipt ? "Simpan tanpa resit" : purchase.receiptName],
      ["CATATAN", purchase.note],
    ];
    for (const [label, value] of items) {
      const item = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = label;
      const span = document.createElement("span");
      span.textContent = value || "—";
      item.append(strong, span);
      grid.append(item);
    }
    detail.append(grid);
  }
  function openPurchaseCheck() {
    if (!purchaseCheckRoles.includes(role)) {
      $("member-message").textContent = "Semak Pembelian hanya untuk Master dan Super Admin.";
      return;
    }
    $("member-purchase-check-query").value = "";
    $("member-purchase-check-message").textContent = "Masukkan No. Rujukan pembelian.";
    $("member-purchase-check-detail").textContent = "Belum ada carian.";
    $("member-purchase-check-dialog").showModal();
  }
  async function openPurchase() {
    if (!ready || !purchasesReady || !purchaseRoles.includes(role)) {
      $("member-message").textContent = "Anda tidak mempunyai akses untuk key-in pembelian.";
      return;
    }
    clearPurchaseMember();
    $("member-purchase-member-results").replaceChildren();
    $("member-purchase-member-query").value = "";
    $("member-purchase-form").reset();
    $("member-purchase-selected-member").textContent = "";
    $("member-purchase-date").value = malaysiaToday();
    $("member-purchase-no-receipt").disabled = !["master_admin", "super_admin"].includes(role);
    $("member-purchase-no-receipt").checked = false;
    $("member-purchase-status").value = "AKTIF";
    $("member-purchase-status").disabled = !purchaseCheckRoles.includes(role);
    $("member-purchase-drop").classList.remove("is-ready");
    $("member-purchase-drop").querySelector("span").textContent = "+ Tampal tangkapan skrin atau pilih fail";
    purchaseFile = null;
    $("member-purchase-message").textContent = "";
    try {
      await loadPurchasePlans();
      renderPurchasePlans();
      $("member-purchase-dialog").showModal();
    } catch (error) {
      $("member-message").textContent = error.message;
    }
  }
  async function searchPurchaseMembers() {
    const query = $("member-purchase-member-query").value.trim();
    const results = $("member-purchase-member-results");
    results.replaceChildren();
    if (!query) {
      $("member-purchase-message").textContent = "Masukkan nama atau nombor ahli.";
      return;
    }
    async function loadAllMembersForImport() {
      const members = [];
      let offset = 0;
      while (offset < 5000) {
        const data = await invoke({ action: "list", search: "", offset });
        if (!data || !Array.isArray(data.members)) throw new Error("Senarai ahli tidak dapat dibaca.");
        members.push(...data.members);
        if (!data.hasMore) break;
        offset += 50;
      }
      return members;
    }
    async function importPurchaseFile(file) {
      const result = $("purchase-import-result");
      result.textContent = "Membaca fail pembelian...";
      try {
        if (!ready || !purchaseImportRoles.includes(role)) throw new Error("Anda tidak mempunyai akses import pembelian.");
        if (!file || file.size > 5 * 1024 * 1024) throw new Error("Saiz fail pembelian maksimum ialah 5 MB.");
        if (!window.purchaseImports) throw new Error("Pembaca fail pembelian belum dimuatkan.");
        if (!window.XLSX) throw new Error("Pustaka Excel belum dimuatkan.");
        const extension = file.name.split(".").pop().toLocaleLowerCase();
        if (!["csv", "xlsx", "xls"].includes(extension)) throw new Error("Pilih CSV, XLSX atau XLS.");
        let rows;
        if (extension === "csv") {
          const text = await file.text();
          rows = window.XLSX.utils.sheet_to_json(window.XLSX.read(text, { type: "string", raw: true }).Sheets[
            window.XLSX.read(text, { type: "string", raw: true }).SheetNames[0]
          ], { header: 1, raw: true, defval: "" });
        } else {
          const data = await file.arrayBuffer();
          const book = window.XLSX.read(data, { type: "array", cellDates: true, raw: true });
          if (book.SheetNames.length !== 1) throw new Error("Fail mesti mempunyai satu helaian sahaja.");
          rows = window.XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], {
            header: 1, raw: true, defval: "", blankrows: true,
          });
        }
        const members = await loadAllMembersForImport();
        const plans = await loadPurchasePlans();
        const parsed = window.purchaseImports.rowsToPurchases(rows, members, plans, localPurchases);
        let added = 0;
        for (const purchase of parsed.records) {
          if (localPurchases.some((item) => item.reference.toLocaleLowerCase() === purchase.reference.toLocaleLowerCase())) continue;
          localPurchases.push(purchase);
          added++;
        }
        $("purchase-import-dialog").showModal();
        result.textContent = `${added} pembelian diproses sementara; ${parsed.errors.length} baris gagal.\n${parsed.errors.join("\n") || "Tiada ralat."}`;
      } catch (error) {
        $("purchase-import-dialog").showModal();
        result.textContent = `Import gagal: ${error.message}`;
      }
    }
    async function importReceiptFiles(files) {
      const result = $("purchase-import-result");
      result.textContent = "Membaca resit...";
      $("purchase-import-dialog").showModal();
      try {
        if (!ready || !purchaseImportRoles.includes(role)) throw new Error("Anda tidak mempunyai akses import resit.");
        const received = [...(files || [])];
        if (!received.length) throw new Error("Pilih fail resit atau ZIP.");
        const receipts = [];
        for (const file of received) {
          if (file.size > 20 * 1024 * 1024) throw new Error(`Fail ${file.name} melebihi 20 MB.`);
          if (file.name.toLocaleLowerCase().endsWith(".zip")) {
            if (!window.JSZip) throw new Error("Pembaca ZIP belum dimuatkan.");
            if (file.size > 50 * 1024 * 1024) throw new Error("ZIP maksimum ialah 50 MB.");
            const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
            const entries = window.purchaseImports.receiptFilesFromZip(zip);
            for (const entry of entries) {
              if (!entry.reference) continue;
              const blob = await zip.file(entry.name).async("blob");
              receipts.push({ name: entry.base, reference: entry.reference, blob });
            }
          } else {
            const allowed = /\.(jpg|jpeg|png|webp|pdf)$/i.test(file.name);
            if (!allowed) continue;
            const reference = file.name.replace(/\.(jpg|jpeg|png|webp|pdf)$/i, "").split("/").pop();
            receipts.push({ name: file.name, reference, blob: file });
          }
        }
        let matched = 0;
        for (const receipt of receipts) {
          const purchase = localPurchases.find((item) =>
            item.reference.toLocaleLowerCase() === receipt.reference.toLocaleLowerCase());
          if (purchase) {
            purchase.receiptName = receipt.name;
            purchase.noReceipt = false;
            matched++;
          }
        }
        result.textContent = `${receipts.length} resit dibaca; ${matched} dipautkan kepada pembelian sementara. Belum dihantar ke Supabase.`;
      } catch (error) {
        result.textContent = `Import resit gagal: ${error.message}`;
      }
    }
    try {
      const data = await invoke({ action: "list", search: query, offset: 0 });
      if (!data || !Array.isArray(data.members) || !data.members.length) {
        $("member-purchase-message").textContent = "Ahli tidak ditemui.";
        return;
      }
      for (const member of data.members) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "light-button member-check-result";
        const name = document.createElement("strong");
        name.textContent = member.name;
        const meta = document.createElement("span");
        meta.textContent = `${member.member_no || "—"} · ${member.identity_no || "—"}`;
        button.append(name, meta);
        button.addEventListener("click", () => {
          selectedPurchaseMember = member;
          $("member-purchase-selected-member").replaceChildren();
          const nameText = document.createElement("strong");
          nameText.textContent = member.name;
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "text-button";
          remove.textContent = "× Tukar ahli";
          remove.addEventListener("click", clearPurchaseMember);
          $("member-purchase-selected-member").append(nameText, remove);
          $("member-purchase-member-section").hidden = true;
        });
        results.append(button);
      }
      $("member-purchase-message").textContent = `${data.members.length} ahli ditemui.`;
    } catch (error) {
      $("member-purchase-message").textContent = error.message;
    }
  }
  function addProfileDetail(detail, member) {
    detail.replaceChildren();
    const grid = document.createElement("div");
    grid.className = "member-profile-grid";
    const items = [
      ["NO. ID", member.member_no],
      ["NAMA", member.name],
      ["NO. KP / PASPORT", member.identity_no],
      ["NO. HP", member.phone],
      ["E-MEL", member.email],
      ["BANK", member.bank],
      ["NO. AKAUN", member.account_no],
      ["JENIS AKAUN", member.account_type],
      ["NAMA WARIS", member.heir_name],
      ["NO. KP WARIS", member.heir_identity_no],
      ["NO. HP WARIS", member.heir_phone],
      ["STATUS", member.status],
    ];
    for (const [label, value] of items) {
      const item = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = label;
      const text = document.createElement("span");
      text.textContent = value || "—";
      item.append(strong, text);
      grid.append(item);
    }
    detail.append(grid);
  }
  async function selectCheckMember(kind, id) {
    const prefix = kind === "profile" ? "member-profile-check" : "member-plan-check";
    const detail = $(prefix + "-detail");
    const message = $(prefix + "-message");
    const current = generation;
    try {
      message.textContent = "Memuatkan maklumat ahli...";
      const member = await invoke({ action: "get", id });
      if (generation !== current) return;
      if (kind === "profile") {
        addProfileDetail(detail, member);
        message.textContent = "";
        return;
      }
      detail.replaceChildren();
      const heading = document.createElement("h3");
      heading.textContent = member.name;
      const profile = document.createElement("p");
      profile.textContent = `${member.member_no || "—"} · ${member.status || "—"} · No. KP/Pasport: ${member.identity_no || "—"}`;
      const plans = document.createElement("p");
      plans.textContent = "Belum ada rekod pembelian. Modul pembelian akan disambungkan pada fasa seterusnya.";
      detail.append(heading, profile, plans);
      message.textContent = "";
    } catch (error) {
      if (generation === current) message.textContent = error.message;
    }
  }
  async function searchCheckMembers(kind, query) {
    if (!ready) return;
    if (kind === "plan" && !planCheckers.includes(role)) return;
    const prefix = kind === "profile" ? "member-profile-check" : "member-plan-check";
    const message = $(prefix + "-message");
    const results = $(prefix + "-results");
    const detail = $(prefix + "-detail");
    const current = generation;
    try {
      message.textContent = "Mencari...";
      const data = await invoke({ action: "list", search: query.trim(), offset: 0 });
      if (generation !== current) return;
      if (!data || !Array.isArray(data.members)) throw new Error("Senarai ahli tidak dapat dibaca.");
      results.replaceChildren();
      detail.textContent = kind === "profile"
        ? "Pilih seorang ahli untuk melihat profil."
        : "Pilih seorang ahli untuk menyemak plan.";
      if (!data.members.length) {
        message.textContent = "Tiada ahli ditemui.";
        return;
      }
      for (const member of data.members) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "light-button member-check-result";
        const name = document.createElement("strong");
        name.textContent = member.name;
        const meta = document.createElement("span");
        meta.textContent = `${member.member_no || "—"} · ${member.identity_no || "—"} · ${member.status || "—"}`;
        button.append(name, meta);
        button.addEventListener("click", () => { void selectCheckMember(kind, member.id); });
        results.append(button);
      }
      message.textContent = `${data.members.length} hasil${data.hasMore ? " atau lebih" : ""}.`;
    } catch (error) {
      if (generation === current) message.textContent = error.message;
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
  $("member-profile-check").addEventListener("click", () => { void openMemberCheck("profile"); });
  $("member-plan-check").addEventListener("click", () => { void openMemberCheck("plan"); });
  $("member-profile-check-close").addEventListener("click", () => $("member-profile-check-dialog").close());
  $("member-plan-check-close").addEventListener("click", () => $("member-plan-check-dialog").close());
  $("member-profile-check-search").addEventListener("submit", (event) => {
    event.preventDefault();
    void searchCheckMembers("profile", $("member-profile-check-query").value);
  });
  $("member-plan-check-search").addEventListener("submit", (event) => {
    event.preventDefault();
    void searchCheckMembers("plan", $("member-plan-check-query").value);
  });
  $("member-purchase").addEventListener("click", () => { void openPurchase(); });
  $("member-purchase-check").addEventListener("click", openPurchaseCheck);
  $("member-purchase-check-close").addEventListener("click", () => $("member-purchase-check-dialog").close());
  $("member-purchase-check-search").addEventListener("submit", (event) => {
    event.preventDefault();
    const reference = $("member-purchase-check-query").value.trim();
    if (!reference) {
      $("member-purchase-check-message").textContent = "Masukkan No. Rujukan.";
      return;
    }
    void (async () => {
      try {
        const data = await invoke({ action: "purchase-list", reference });
        const purchase = data?.purchases?.find((item) =>
          item.reference_no?.toLocaleLowerCase() === reference.toLocaleLowerCase());
        if (!purchase) {
          $("member-purchase-check-message").textContent = "Pembelian tidak ditemui.";
          renderPurchaseCheck(null);
          return;
        }
        await loadPurchasePlans();
        const plan = purchasePlans.find((item) => item.id === purchase.catalog_plan_id);
        $("member-purchase-check-message").textContent = "Pembelian ditemui.";
        renderPurchaseCheck({
          id: purchase.id,
          reference: purchase.reference_no,
          memberName: purchase.member_name,
          planName: purchase.plan_name,
          planCode: plan?.plan_code || "",
          amount: purchase.amount,
          date: purchase.purchase_date,
          receiptName: purchase.receipt_name,
          noReceipt: purchase.no_receipt,
          note: purchase.note,
          status: purchase.status,
        });
        if (purchaseCheckRoles.includes(role)) {
          const detail = $("member-purchase-check-detail");
          const status = document.createElement("label");
          status.style.display = "grid";
          status.style.gap = "6px";
          status.style.marginTop = "12px";
          const label = document.createElement("span");
          label.textContent = "STATUS PEMBELIAN";
          const select = document.createElement("select");
          for (const value of ["AKTIF", "DIPERIKSA", "BATAL"]) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = value[0] + value.slice(1).toLocaleLowerCase();
            option.selected = purchase.status === value;
            select.append(option);
          }
          select.addEventListener("change", async () => {
            select.disabled = true;
            try {
              await invoke({ action: "purchase-set-status", id: purchase.id, status: select.value });
              $("member-purchase-check-message").textContent = "Status pembelian berjaya dikemas kini.";
            } catch (error) {
              $("member-purchase-check-message").textContent = error.message;
            } finally {
              select.disabled = false;
            }
          });
          status.append(label, select);
          detail.append(status);
        }
      } catch (error) {
        $("member-purchase-check-message").textContent = error.message;
      }
    })();
  });
  $("member-purchase-close").addEventListener("click", () => $("member-purchase-dialog").close());
  $("member-purchase-member-search").addEventListener("click", () => { void searchPurchaseMembers(); });
  $("member-purchase-member-query").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void searchPurchaseMembers();
    }
  });
  $("member-purchase-plan-search").addEventListener("input", () => {
    renderPurchasePlans($("member-purchase-plan-search").value);
  });
  $("member-purchase-drop").addEventListener("click", () => $("member-purchase-file").click());
  $("member-purchase-file").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type);
    if (!allowed) {
      $("member-purchase-message").textContent = "Jenis resit mesti JPG, PNG, WEBP atau PDF.";
      event.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      $("member-purchase-message").textContent = "Saiz fail resit maksimum ialah 10 MB.";
      event.target.value = "";
      return;
    }
    purchaseFile = file;
    $("member-purchase-drop").classList.add("is-ready");
    $("member-purchase-drop").querySelector("span").textContent = file.name;
    $("member-purchase-message").textContent = "Resit siap dilampirkan.";
  });
  $("member-purchase-dialog").addEventListener("paste", (event) => {
    const item = [...(event.clipboardData?.items || [])].find((entry) => entry.type.startsWith("image/"));
    if (!item) return;
    event.preventEventDefault?.();
    event.preventDefault();
    const file = item.getAsFile();
    if (!file) return;
    purchaseFile = file;
    $("member-purchase-drop").classList.add("is-ready");
    $("member-purchase-drop").querySelector("span").textContent = "Tangkapan layar ditampal";
    $("member-purchase-message").textContent = "Resit dari papan klip siap.";
  });
  $("member-purchase-no-receipt").addEventListener("change", () => {
    const allowed = ["master_admin", "super_admin"].includes(role);
    if (!allowed) $("member-purchase-no-receipt").checked = false;
  });
  $("member-purchase-reference").addEventListener("input", () => {
    const value = $("member-purchase-reference").value.trim();
    const duplicate = localPurchases.some((purchase) => purchase.reference.toLocaleLowerCase() === value.toLocaleLowerCase());
    $("member-purchase-reference-status").textContent = duplicate
      ? "No. rujukan sudah digunakan dalam sesi ini."
      : "No. rujukan wajib diisi.";
  });
  $("member-purchase-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = $("member-purchase-message");
    if (!selectedPurchaseMember) {
      message.textContent = "Pilih ahli dahulu.";
      return;
    }
    const planId = $("member-purchase-plan").value;
    const plan = purchasePlans.find((item) => item.id === planId);
    if (!plan) {
      message.textContent = "Pilih Plan.";
      return;
    }
    const amount = $("member-purchase-amount").value.trim();
    const date = $("member-purchase-date").value;
    const reference = $("member-purchase-reference").value.trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount) ||
        Number(amount.replaceAll(",", "")) <= 0) {
      message.textContent = "Amaun pembelian tidak sah.";
      return;
    }
    if (!date) {
      message.textContent = "Tarikh pembelian wajib diisi.";
      return;
    }
    if (!reference) {
      message.textContent = "No. rujukan wajib diisi.";
      return;
    }
    if (localPurchases.some((purchase) => purchase.reference.toLocaleLowerCase() === reference.toLocaleLowerCase())) {
      message.textContent = "No. rujukan sudah digunakan.";
      return;
    }
    const noReceipt = $("member-purchase-no-receipt").checked;
    if (!purchaseFile && !noReceipt) {
      message.textContent = "Lampiran resit wajib, atau berikan kebenaran Simpan tanpa resit.";
      return;
    }
    if (noReceipt && !["master_admin", "super_admin"].includes(role)) {
      message.textContent = "Simpan tanpa resit hanya untuk Master atau Super Admin.";
      return;
    }
    const status = $("member-purchase-status").value;
    if (!purchaseCheckRoles.includes(role) && status !== "AKTIF") {
      message.textContent = "Hanya Master atau Super Admin boleh menetapkan status Batal atau Diperiksa.";
      return;
    }
    const purchase = {
      memberId: selectedPurchaseMember.id,
      planId: plan.id,
      amount,
      date,
      reference,
      note: $("member-purchase-note").value.trim(),
      receiptName: purchaseFile?.name || "",
      noReceipt,
      status,
    };
    if (!noReceipt && purchaseFile) {
      purchase.receiptMime = purchaseFile.type;
      purchase.receiptBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
        reader.onerror = () => reject(new Error("Fail resit tidak dapat dibaca."));
        reader.readAsDataURL(purchaseFile);
      });
    }
    $("member-purchase-save").disabled = true;
    try {
      const result = await invoke({ action: "purchase-save", purchase });
      if (!result?.id) throw new Error("Pembelian berjaya dihantar tetapi ID tidak diterima.");
      localPurchases.push({
        id: result.id,
        memberId: selectedPurchaseMember.id,
        memberName: selectedPurchaseMember.name,
        planId: plan.id,
        planName: plan.name,
        amount,
        date,
        reference,
        note: purchase.note,
        receiptName: purchase.receiptName,
        noReceipt,
        status,
      });
      $("member-purchase-dialog").close();
      $("member-message").textContent = `Pembelian ${reference} berjaya disimpan.`;
    } catch (error) {
      message.textContent = error.message;
    } finally {
      $("member-purchase-save").disabled = false;
    }
  });
  $("purchase-import-close").addEventListener("click", () => $("purchase-import-dialog").close());
  $("purchase-import-data").addEventListener("click", () => $("purchase-import-data-file").click());
  $("purchase-import-data-file").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (file) void importPurchaseFile(file);
    event.target.value = "";
  });
  $("purchase-import-receipts").addEventListener("click", () => $("purchase-import-receipts-file").click());
  $("purchase-import-receipts-file").addEventListener("change", (event) => {
    void importReceiptFiles([...event.target.files]);
    event.target.value = "";
  });
  $("purchase-import-template").addEventListener("click", () => {
    if (!window.purchaseImports) {
      $("purchase-import-result").textContent = "Templat belum dapat dimuatkan.";
      $("purchase-import-dialog").showModal();
      return;
    }
    const rows = [window.purchaseImports.headers];
    rows.push(["BLJ-0001", "Nama Ahli", "R-001", "BILLION", "Nama Plan", "100.00", "01/01/2027", "Catatan"]);
    const sheet = window.XLSX.utils.aoa_to_sheet(rows);
    const book = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(book, sheet, "Pembelian");
    const content = window.XLSX.write(book, { type: "array", bookType: "xlsx" });
    const url = URL.createObjectURL(new Blob([content], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "templat-pembelian.xlsx";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });
  $("member-close").addEventListener("click", () => {
    if (!saving) $("member-dialog").close();
  });
  $("member-cancel").addEventListener("click", () => {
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
        purchasesReady = capabilities.purchases === true;
        $("member-search").disabled = false;
        $("member-search-submit").disabled = false;
        $("member-add").disabled = !canEdit();
        $("member-profile-check").disabled = false;
        $("member-plan-check").disabled = !planCheckers.includes(nextRole);
        $("member-purchase").disabled = !purchaseRoles.includes(nextRole);
        $("member-purchase-check").disabled = !purchaseCheckRoles.includes(nextRole);
        $("purchase-import-data").disabled = !purchaseImportRoles.includes(nextRole);
        $("purchase-import-receipts").disabled = !purchaseImportRoles.includes(nextRole);
        $("purchase-import-template").disabled = !purchaseImportRoles.includes(nextRole);
        await loadList();
      } catch (error) {
        if (generation === current) $("member-message").textContent = error.message;
      }
    },
  };
};
