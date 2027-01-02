(function (root) {
  "use strict";
  const optionalColumns = Array.from({ length: 7 }, (_, i) => [`lajur_${i + 1}`, `amaun_${i + 1}`]).flat();
  const headers = (kind) => [
    "pembayar", ...(kind === "plan" ? ["kod_plan"] : []),
    kind === "plan" ? "nama_plan" : "nama_reward", "tarikh_buka", "tarikh_tutup",
    kind === "plan" ? "status" : "plan_ditag",
    ...(kind === "reward" ? ["status"] : []),
    "nama_modal", "modal", ...optionalColumns, "ganjaran_tambahan",
  ];
  function dateText(value) {
    if (value == null || value === "") return "";
    if (Object.prototype.toString.call(value) === "[object Date]") {
      if (Number.isNaN(value.valueOf())) return "invalid";
      const month = String(value.getMonth() + 1).padStart(2, "0");
      const day = String(value.getDate()).padStart(2, "0");
      return `${value.getFullYear()}-${month}-${day}`;
    }
    const text = String(value).trim();
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : text;
  }
  function validDate(value) {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }
  const text = (value) => String(value ?? "").trim();
  const key = (value) => text(value).toLocaleLowerCase();
  function escapeCsvCell(value) {
    const raw = String(value ?? "");
    return /^[']*[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  }
  function unescapeCsvCell(value) {
    const raw = String(value ?? "");
    return /^'[']*[\u0000-\u0020]*[=+\-@]/.test(raw) ? raw.slice(1) : raw;
  }
  function rowsToRecords(kind, rows, payers, plans, rewards) {
    if (!Array.isArray(rows) || rows.length < 2) throw new Error("Fail kosong atau tiada baris data.");
    if (rows.length > 5001) throw new Error("Fail melebihi had 5,000 baris.");
    const expected = headers(kind);
    const heading = rows[0].map((cell) => text(cell).replace(/^\uFEFF/, "").toLowerCase());
    const optional = new Set(["kod_plan", ...(kind === "reward" ? ["status"] : [])]);
    if (new Set(heading).size !== heading.length ||
        expected.some((column) => !heading.includes(column) && !optional.has(column))) {
      throw new Error("Lajur fail tidak sepadan dengan templat. Muat turun templat baharu.");
    }
    const indexes = Object.fromEntries(expected.map((column) => [column, heading.indexOf(column)]));
    const groups = new Map();
    rows.slice(1).forEach((row, index) => {
      if (!row.some((cell) => text(cell))) return;
      const item = Object.fromEntries(expected.map((column) => [
        column, indexes[column] < 0
          ? column === "status" ? "AKTIF" : ""
          : row[indexes[column]] ?? "",
      ]));
      const payer = text(item.pembayar);
      const name = text(item[kind === "plan" ? "nama_plan" : "nama_reward"]);
      const planCode = text(item.kod_plan).toUpperCase();
      const groupKey = `${key(payer)}\u0000${key(name)}`;
      if (!groups.has(groupKey)) groups.set(groupKey, { payer, name, planCode, rows: [], line: index + 2 });
      groups.get(groupKey).rows.push(item);
    });
    const payerMap = new Map(payers.map((payer) => [key(payer.name), payer]));
    const existing = kind === "plan" ? plans : rewards;
    const records = [];
    const errors = [];
    const money = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
    for (const group of groups.values()) {
      try {
        const first = group.rows[0];
        const payer = payerMap.get(key(group.payer));
        if (!group.payer || !group.name || group.name.length > 150) throw new Error("Nama pembayar dan nama rekod wajib diisi.");
        if (!payer) throw new Error(`Pembayar "${group.payer}" tidak dijumpai.`);
        if (group.planCode && !/^[A-Z0-9]+-\d{2,}$/.test(group.planCode)) {
          throw new Error("Kod Plan mesti menggunakan format seperti RBO-01.");
        }
        if (kind === "plan" && group.planCode && plans.some((plan) =>
          plan.payer_id === payer.id && key(plan.plan_code) === key(group.planCode))) {
          throw new Error("Kod Plan sudah digunakan.");
        }
        if (existing.some((item) => item.payer_id === payer.id && key(item.name) === key(group.name))) {
          throw new Error("Rekod sudah wujud; tidak diubah.");
        }
        if (group.rows.length > 50) throw new Error("Maksimum 50 tier bagi setiap rekod.");
        const startsOn = dateText(first.tarikh_buka);
        const endsOn = dateText(first.tarikh_tutup);
        if (!validDate(startsOn) || !validDate(endsOn) ||
            (kind === "plan" && !startsOn) || (startsOn && endsOn && endsOn < startsOn)) {
          throw new Error("Tarikh tidak sah; guna YYYY-MM-DD dan pastikan tarikh tutup tidak sebelum tarikh buka.");
        }
        const status = text(first.status).toUpperCase();
        if (!["AKTIF", "TIDAK AKTIF"].includes(status)) {
          throw new Error("Status mesti AKTIF atau TIDAK AKTIF.");
        }
        const planNames = kind === "reward" ? text(first.plan_ditag).split("|").map((name) => name.trim()).filter(Boolean) : [];
        const linked = planNames.map((name) => {
          const eligible = plans.filter((plan) => plan.payer_id === payer.id);
          const found = eligible.find((plan) => key(plan.plan_code) === key(name)) ||
            eligible.find((plan) => key(plan.name) === key(name));
          if (!found) throw new Error(`Plan atau kod "${name}" tidak dijumpai untuk pembayar ini.`);
          return found.id;
        });
        if (kind === "reward" && (!linked.length || new Set(linked).size !== linked.length)) {
          throw new Error("Pilih sekurang-kurangnya satu plan ditag tanpa pendua.");
        }
        const labels = [text(first.nama_modal), ...Array.from({ length: 7 }, (_, i) => text(first[`lajur_${i + 1}`]))];
        if (!labels[0] || labels.some((label) => label.length > 50)) throw new Error("Nama lajur modal wajib diisi.");
        const nonempty = labels.filter(Boolean);
        if (new Set(nonempty.map(key)).size !== nonempty.length) throw new Error("Nama lajur mesti unik.");
        const columns = labels.map((label, index) => label ? { id: `amount-${index + 1}`, label } : null).filter(Boolean);
        const tiers = group.rows.map((row, index) => {
          if (dateText(row.tarikh_buka) !== startsOn || dateText(row.tarikh_tutup) !== endsOn ||
              text(row.kod_plan).toUpperCase() !== group.planCode ||
              text(row[kind === "plan" ? "status" : "plan_ditag"]) !== text(first[kind === "plan" ? "status" : "plan_ditag"]) ||
              (kind === "reward" && text(row.status).toUpperCase() !== status) ||
              labels.some((label, i) => label !== text(i === 0 ? row.nama_modal : row[`lajur_${i}`]))) {
            throw new Error("Tarikh, status/pautan dan nama lajur mesti sama bagi semua tier rekod.");
          }
          const amounts = {};
          labels.forEach((label, i) => {
            const amount = text(i === 0 ? row.modal : row[`amaun_${i}`]);
            if (!label && amount) throw new Error("Nama lajur diperlukan untuk setiap amaun.");
            if (label) {
              if (!money.test(amount) || amount.length > 24) throw new Error("Isi amaun RM yang sah bagi setiap lajur.");
              amounts[`amount-${i + 1}`] = amount;
            }
          });
          if (!/[1-9]/.test(amounts["amount-1"])) throw new Error("Modal mesti lebih besar daripada sifar.");
          const additionalReward = text(row.ganjaran_tambahan);
          if (additionalReward.length > 500) throw new Error("Ganjaran tambahan melebihi 500 aksara.");
          return { id: `tier-${index + 1}`, amounts, additionalReward };
        });
        records.push({
          action: kind === "plan" ? "import-catalog-plan" : "import-reward-plan",
          name: group.name, ...(kind === "plan" ? { planCode: group.planCode } : {}),
          payerId: payer.id, startsOn, endsOn,
          isActive: status === "AKTIF",
          ...(kind === "reward" ? { catalogPlanIds: linked } : {}),
          tierConfig: { columns, tiers, modalColumnId: "amount-1" }, line: group.line,
        });
      } catch (error) {
        errors.push(`Baris ${group.line} (${group.name || "tanpa nama"}): ${error.message}`);
      }
    }
    if (!groups.size) throw new Error("Fail tidak mengandungi data.");
    return { records, errors };
  }
  function recordsToRows(kind, records, payers, plans) {
    const payerNames = new Map(payers.map((item) => [item.id, item.name]));
    const planNames = new Map(plans.map((item) => [
      item.id, item.plan_code || item.name,
    ]));
    const rows = [headers(kind)];
    for (const record of records) {
      const config = record.tier_config;
      let links = "";
      if (kind === "reward") {
        const names = record.catalog_plan_ids.map((id) => {
          const name = planNames.get(id);
          if (!name || name.includes("|")) throw new Error(`Pautan plan "${record.name}" tidak boleh dieksport; semak nama plan.`);
          return name;
        });
        links = names.join(" | ");
      }
      if (!config) {
        rows.push([
          payerNames.get(record.payer_id) || "",
          ...(kind === "plan" ? [record.plan_code || ""] : []),
          record.name, record.starts_on || "", record.ends_on || "",
          kind === "plan" ? (record.is_active ? "AKTIF" : "TIDAK AKTIF") : links,
          ...(kind === "reward" ? [record.is_active === false ? "TIDAK AKTIF" : "AKTIF"] : []),
          "", "", ...Array(14).fill(""), "",
        ]);
        continue;
      }
      const modal = config.columns.find((column) => column.id === config.modalColumnId);
      if (!modal) throw new Error(`Lajur modal "${record.name}" tidak dijumpai.`);
      const others = config.columns.filter((column) => column.id !== modal.id);
      for (const tier of config.tiers) {
        const values = [
          payerNames.get(record.payer_id) || "",
          ...(kind === "plan" ? [record.plan_code || ""] : []),
          record.name, record.starts_on || "", record.ends_on || "",
          kind === "plan" ? (record.is_active ? "AKTIF" : "TIDAK AKTIF") : links,
          ...(kind === "reward" ? [record.is_active === false ? "TIDAK AKTIF" : "AKTIF"] : []),
          modal.label, tier.amounts[modal.id],
        ];
        for (let i = 0; i < 7; i++) {
          values.push(others[i]?.label || "", others[i] ? tier.amounts[others[i].id] : "");
        }
        values.push(tier.additionalReward || "");
        rows.push(values);
      }
    }
    return rows;
  }
  root.catalogFiles = { headers, rowsToRecords, recordsToRows, escapeCsvCell, unescapeCsvCell };
  if (typeof module !== "undefined" && module.exports) module.exports = root.catalogFiles;
})(typeof globalThis !== "undefined" ? globalThis : this);
