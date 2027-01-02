(function (root) {
  "use strict";
  const headers = ["no_id", "nama_ahli", "no_rujukan", "pembayar", "nama_plan", "amaun", "tarikh_pembelian", "catatan", "kod_plan"];
  const requiredHeaders = headers.filter((header) => header !== "kod_plan");
  function dateText(value) {
    if (Object.prototype.toString.call(value) === "[object Date]" && !Number.isNaN(value.valueOf())) {
      const month = String(value.getMonth() + 1).padStart(2, "0");
      const day = String(value.getDate()).padStart(2, "0");
      return `${value.getFullYear()}-${month}-${day}`;
    }
    const text = String(value ?? "").trim();
    const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
    return text;
  }
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }
  function normalized(value) {
    return String(value ?? "").trim().toLocaleLowerCase();
  }
  function rowsToPurchases(rows, members, plans, existing = []) {
    if (!Array.isArray(rows) || rows.length < 2) throw new Error("Fail kosong atau tiada baris data.");
    if (rows.length > 5001) throw new Error("Fail melebihi had 5,000 baris.");
    const headings = rows[0].map((value) => normalized(value).replace(/^\uFEFF/, "").replaceAll("-", "_"));
    const missing = requiredHeaders.filter((header) => !headings.includes(header));
    if (missing.length) throw new Error(`Lajur wajib tiada: ${missing.join(", ")}.`);
    const index = Object.fromEntries(headers.map((header) => [header, headings.indexOf(header)]));
    const records = [];
    const errors = [];
    const money = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
    rows.slice(1).forEach((row, lineIndex) => {
      if (!row.some((value) => String(value ?? "").trim())) return;
      const line = lineIndex + 2;
      try {
        const item = Object.fromEntries(headers.map((header) => [header, row[index[header]] ?? ""]));
        const memberNo = String(item.no_id).trim();
        const memberName = String(item.nama_ahli).trim();
        const member = members.find((value) =>
          (memberNo && normalized(value.member_no) === normalized(memberNo)) ||
          (memberName && normalized(value.name) === normalized(memberName)));
        if (!member) throw new Error("Ahli tidak dijumpai.");
        const payer = String(item.pembayar).trim();
        const planName = String(item.nama_plan).trim();
        const planCode = String(item.kod_plan ?? "").trim();
        const plan = plans.find((value) =>
          (normalized(value.plan_code) === normalized(planCode || planName) ||
            normalized(value.name) === normalized(planName)) &&
          (!payer || !value.payerName || normalized(value.payerName) === normalized(payer)));
        if (!plan) throw new Error("Plan atau pembayar tidak dijumpai.");
        const reference = String(item.no_rujukan).trim();
        if (!reference || reference.length > 80) throw new Error("No. Rujukan wajib dan tidak boleh melebihi 80 aksara.");
        if (existing.some((value) => normalized(value.reference) === normalized(reference))) {
          throw new Error("No. Rujukan sudah digunakan dalam sesi ini.");
        }
        const amount = String(item.amaun).trim();
        if (!money.test(amount) || Number(amount.replaceAll(",", "")) <= 0) {
          throw new Error("Amaun tidak sah.");
        }
        const date = dateText(item.tarikh_pembelian);
        if (!validDate(date)) throw new Error("Tarikh pembelian tidak sah.");
        records.push({
          id: `import-${line}-${Math.random().toString(36).slice(2)}`,
          memberId: member.id,
          memberName: member.name,
          planId: plan.id,
          planCode: plan.plan_code || "",
          planName: plan.name,
          amount,
          date,
          reference,
          note: String(item.catatan).trim().slice(0, 500),
          receiptName: "",
          noReceipt: false,
          line,
        });
      } catch (error) {
        errors.push(`Baris ${line}: ${error.message}`);
      }
    });
    return { records, errors };
  }
  function receiptFilesFromZip(entries) {
    const allowed = /\.(jpg|jpeg|png|webp|pdf)$/i;
    return Object.keys(entries.files)
      .filter((name) => allowed.test(name) && !entries.files[name].dir)
      .map((name) => {
        const base = name.split("/").pop();
        const reference = base.replace(/\.(jpg|jpeg|png|webp|pdf)$/i, "");
        return { name, base, reference };
      });
  }
  root.purchaseImports = { headers, rowsToPurchases, receiptFilesFromZip, dateText };
  if (typeof module !== "undefined" && module.exports) module.exports = root.purchaseImports;
})(typeof globalThis !== "undefined" ? globalThis : this);
