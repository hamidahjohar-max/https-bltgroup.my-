import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "@e965/xlsx";
import files from "../catalog-files.js";

const payers = [{ id: "payer-1", name: "BILLION" }];
const plans = [{ id: "plan-1", payer_id: "payer-1", name: "Plan A" }];
const config = {
  columns: [{ id: "a", label: "Modal" }, { id: "b", label: "Bonus" }],
  modalColumnId: "a",
  tiers: [
    { id: "one", amounts: { a: "50", b: "20.25" }, additionalReward: "Hadiah" },
    { id: "two", amounts: { a: "100", b: "40" }, additionalReward: "" },
  ],
};

function roundtrip(rows, format) {
  const safe = format === "csv" ? rows.map((row) => row.map(files.escapeCsvCell)) : rows;
  const sheet = XLSX.utils.aoa_to_sheet(safe);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  const data = format === "csv" ? XLSX.utils.sheet_to_csv(sheet)
    : XLSX.write(book, { type: "buffer", bookType: format === "xls" ? "biff8" : format });
  const read = XLSX.read(data, {
    type: format === "csv" ? "string" : "buffer", cellDates: true, raw: format === "csv",
  });
  const result = XLSX.utils.sheet_to_json(read.Sheets[read.SheetNames[0]], {
    header: 1, raw: true, defval: "", blankrows: true,
  });
  return format === "csv" ? result.map((row) => row.map(files.unescapeCsvCell)) : result;
}

for (const format of ["csv", "xlsx", "xls"]) {
  for (const kind of ["plan", "reward"]) {
    test(`${kind} roundtrips tiers and metadata through ${format}`, () => {
      const record = {
        id: "new", payer_id: "payer-1", name: "New", starts_on: "2026-03-01",
        ends_on: "2026-04-01", is_active: false, tier_config: config,
        catalog_plan_ids: ["plan-1"],
      };
      const rows = roundtrip(files.recordsToRows(kind, [record], payers, plans), format);
      const result = files.rowsToRecords(kind, rows, payers, plans, []);
      assert.deepEqual(result.errors, []);
      assert.equal(result.records.length, 1);
      assert.equal(result.records[0].startsOn, "2026-03-01");
      assert.equal(result.records[0].endsOn, "2026-04-01");
      assert.equal(result.records[0].tierConfig.tiers.length, 2);
      assert.equal(result.records[0].tierConfig.tiers[0].amounts["amount-2"], "20.25");
      assert.equal(result.records[0].tierConfig.tiers[0].additionalReward, "Hadiah");
      assert.equal(result.records[0].isActive, false);
      if (kind === "reward") assert.deepEqual(result.records[0].catalogPlanIds, ["plan-1"]);
    });
  }
}

test("older reward templates without a status column remain importable as automatic", () => {
  const rows = files.recordsToRows("reward", [{
    payer_id: "payer-1", name: "New", starts_on: "", ends_on: "", is_active: true,
    tier_config: config, catalog_plan_ids: ["plan-1"],
  }], payers, plans);
  const column = rows[0].indexOf("status");
  rows.forEach((row) => row.splice(column, 1));
  const result = files.rowsToRecords("reward", rows, payers, plans, []);
  assert.deepEqual(result.errors, []);
  assert.equal(result.records[0].isActive, true);
});

test("plan codes roundtrip and reward links accept plan codes", () => {
  const codedPlan = {
    id: "plan-rbo-1", payer_id: "payer-1", plan_code: "RBO-01", name: "GLOWING SNOW 1",
  };
  const planRows = files.recordsToRows("plan", [{
    ...codedPlan, starts_on: "2026-03-01", is_active: true, tier_config: config,
  }], payers, []);
  assert.equal(planRows[0][1], "kod_plan");
  assert.equal(planRows[1][1], "RBO-01");
  const importedPlan = files.rowsToRecords("plan", planRows, payers, [], []);
  assert.deepEqual(importedPlan.errors, []);
  assert.equal(importedPlan.records[0].planCode, "RBO-01");
  const legacyPlanRows = planRows.map((row) => row.filter((_, index) => index !== 1));
  const importedLegacyPlan = files.rowsToRecords("plan", legacyPlanRows, payers, [], []);
  assert.deepEqual(importedLegacyPlan.errors, []);
  assert.equal(importedLegacyPlan.records[0].planCode, "");

  const rewardRows = files.recordsToRows("reward", [{
    payer_id: "payer-1", name: "Reward", is_active: true, tier_config: config,
    catalog_plan_ids: [codedPlan.id],
  }], payers, [codedPlan]);
  assert.equal(rewardRows[1][4], "RBO-01");
  const importedReward = files.rowsToRecords("reward", rewardRows, payers, [codedPlan], []);
  assert.deepEqual(importedReward.errors, []);
  assert.deepEqual(importedReward.records[0].catalogPlanIds, [codedPlan.id]);
});

test("plan codes can be used for other payers but must be globally unique", () => {
  const allPayers = [...payers, { id: "payer-2", name: "VVIP LBO" }];
  const plan = {
    payer_id: "payer-2", plan_code: "LBO-01", name: "LBO ONE OFF 2",
    starts_on: "2026-10-22", is_active: true, tier_config: config,
  };
  const rows = files.recordsToRows("plan", [plan], allPayers, []);
  const imported = files.rowsToRecords("plan", rows, allPayers, [], []);
  assert.deepEqual(imported.errors, []);
  assert.equal(imported.records[0].planCode, "LBO-01");
  const duplicate = files.rowsToRecords("plan", rows, allPayers, [
    { id: "other", payer_id: "payer-1", plan_code: "LBO-01", name: "Other" },
  ], []);
  assert.match(duplicate.errors[0], /Kod Plan sudah digunakan/);
});

test("duplicate and invalid records are reported while valid records remain importable", () => {
  const rows = files.recordsToRows("plan", [
    { ...plans[0], starts_on: "2026-01-01", is_active: true, tier_config: config },
    { payer_id: "payer-1", name: "Good", starts_on: "2026-01-01", is_active: true, tier_config: config },
    { payer_id: "payer-1", name: "Missing tiers", starts_on: "2026-01-01", is_active: true, tier_config: null },
  ], payers, plans);
  const result = files.rowsToRecords("plan", rows, payers, plans, []);
  assert.deepEqual(result.records.map((record) => record.name), ["Good"]);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /sudah wujud/);
  assert.match(result.errors[1], /modal wajib/);
});

test("inconsistent tiers and rewards linked to a different payer are rejected", () => {
  const plan = { payer_id: "payer-1", name: "New", starts_on: "2026-01-01", is_active: true, tier_config: config };
  const rows = files.recordsToRows("plan", [plan], payers, plans);
  rows[2][3] = "2026-02-01";
  assert.match(files.rowsToRecords("plan", rows, payers, plans, []).errors[0], /mesti sama/);
  const reward = { ...plan, catalog_plan_ids: ["plan-1"] };
  const rewardRows = files.recordsToRows("reward", [reward], payers, plans);
  assert.match(files.rowsToRecords("reward", rewardRows, payers, [], []).errors[0], /tidak dijumpai/);
});

test("CSV escapes formula-like values and recovers exported values", () => {
  for (const value of ["=1+1", "'=1+1", "  @cmd", "-10", "ordinary"]) {
    assert.equal(files.unescapeCsvCell(files.escapeCsvCell(value)), value);
  }
});

test("invalid dates and missing template headers are rejected", () => {
  const rows = files.recordsToRows("plan", [{
    payer_id: "payer-1", name: "New", starts_on: "2026-02-30", is_active: true, tier_config: config,
  }], payers, plans);
  assert.match(files.rowsToRecords("plan", rows, payers, plans, []).errors[0], /Tarikh tidak sah/);
  assert.throws(() => files.rowsToRecords("plan", [["wrong"], ["value"]], payers, plans, []), /templat/);
});

test("Excel date cells are imported as calendar dates", () => {
  const rows = files.recordsToRows("plan", [{
    payer_id: "payer-1", name: "New", starts_on: "2026-03-01", is_active: true, tier_config: config,
  }], payers, plans);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet.C2 = { t: "n", v: 46082, z: "yyyy-mm-dd" };
  sheet.C3 = { t: "n", v: 46082, z: "yyyy-mm-dd" };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  const read = XLSX.read(XLSX.write(book, { type: "buffer", bookType: "xlsx" }), {
    type: "buffer", cellDates: true,
  });
  const imported = XLSX.utils.sheet_to_json(read.Sheets.Data, { header: 1, raw: true, defval: "" });
  assert.equal(files.rowsToRecords("plan", imported, payers, plans, []).records[0].startsOn, "2026-03-01");
});
