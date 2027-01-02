import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "@e965/xlsx";
import JSZip from "jszip";
import imports from "../purchase-imports.js";

test("CSV/XLS/XLSX purchase rows validate and normalize", () => {
  const members = [{ id: "m1", member_no: "BLJ-0001", name: "Test Ahli" }];
  const plans = [{ id: "p1", name: "Plan A" }];
  const rows = [
    ["no_id", "nama_ahli", "no_rujukan", "pembayar", "nama_plan", "amaun", "tarikh_pembelian", "catatan"],
    ["BLJ-0001", "Test Ahli", "R-001", "BILLION", "Plan A", "100.25", "01/01/2027", "Catatan"],
  ];
  const result = imports.rowsToPurchases(rows, members, plans, []);
  assert.equal(result.errors.length, 0);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].date, "2027-01-01");
  assert.equal(result.records[0].amount, "100.25");

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  for (const format of ["xlsx", "xls"]) {
    const data = XLSX.write(book, { type: "buffer", bookType: format === "xls" ? "biff8" : "xlsx" });
    const read = XLSX.read(data, { type: "buffer", cellDates: true });
    const imported = XLSX.utils.sheet_to_json(read.Sheets[read.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const roundtrip = imports.rowsToPurchases(imported, members, plans, []);
    assert.equal(roundtrip.errors.length, 0);
    assert.equal(roundtrip.records.length, 1);
  }
});

test("purchase imports can match a plan using its code", () => {
  const rows = [
    imports.headers,
    ["BLT-001", "Test Ahli", "R-002", "RBO", "", "100", "2027-01-02", "", "RBO-01"],
  ];
  const result = imports.rowsToPurchases(rows,
    [{ id: "m1", member_no: "BLT-001", name: "Test Ahli" }],
    [{ id: "p1", name: "GLOWING SNOW 1", plan_code: "RBO-01", payerName: "RBO" }]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.records[0].planId, "p1");
  assert.equal(result.records[0].planCode, "RBO-01");
});

test("invalid purchase rows report failures and preserve valid rows", () => {
  const headers = imports.headers;
  const rows = [headers,
    ["", "Unknown", "R-2", "", "Missing", "100", "2027-01-01", ""],
    ["BLJ-1", "Ahli", "R-3", "", "Plan", "abc", "2027-01-01", ""],
  ];
  const result = imports.rowsToPurchases(rows, [{ id: "m", member_no: "BLJ-1", name: "Ahli" }],
    [{ id: "p", name: "Plan" }], []);
  assert.equal(result.records.length, 0);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /Ahli tidak dijumpai/);
  assert.match(result.errors[1], /Amaun tidak sah/);
});

test("duplicate reference and malformed date are rejected", () => {
  const rows = [
    imports.headers,
    ["BLJ-1", "Ahli", "R-001", "", "Plan", "50", "2027-02-30", ""],
  ];
  const result = imports.rowsToPurchases(rows, [{ id: "m", member_no: "BLJ-1", name: "Ahli" }],
    [{ id: "p", name: "Plan" }], [{ reference: "R-001" }]);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /Rujukan|tarikh/i);
});

test("ZIP receipt filenames are matched to references", async () => {
  const zip = new JSZip();
  zip.file("R-001.jpg", "image");
  zip.file("folder/R-002.pdf", "pdf");
  zip.file("not-a-receipt.txt", "text");
  const entries = await zip.generateAsync({ type: "nodebuffer" }).then((buffer) => JSZip.loadAsync(buffer));
  const receipts = imports.receiptFilesFromZip(entries);
  assert.deepEqual(receipts.map((item) => item.reference).sort(), ["R-001", "R-002"]);
});
