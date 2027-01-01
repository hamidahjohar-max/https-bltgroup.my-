import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

async function setup(role = "master_admin") {
  const elements = new Map();
  class Element {
    constructor(id) {
      this.id = id;
      this.value = "";
      this.textContent = "";
      this.children = [];
      this.listeners = {};
      this.open = false;
      this.disabled = false;
      this.classList = { add() {}, remove() {} };
    }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    reset() {}
    querySelector() { return new Element("drop-child"); }
    showModal() { this.open = true; }
    close() { this.open = false; this.listeners.close?.(); }
  }
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const document = { getElementById: element, createElement: (tag) => new Element(tag) };
  const calls = [];
  const client = {
    functions: { invoke: async (_name, { body }) => {
      calls.push(body);
      if (body.action === "capabilities") return { data: { members: true, purchases: true }, error: null };
      if (body.action === "list" && _name === "manage-catalog") return { data: { catalogPlans: [
        { id: "closed-plan", name: "Plan Closed", is_active: false },
        { id: "open-plan", name: "Plan Active", is_active: true },
      ] }, error: null };
      if (body.action === "list") return { data: { members: [{
        id: "record", member_no: "BLJ-0001", name: "Test", identity_no: "0000123",
        phone: "0123", bank: "Bank", status: "ARWAH",
      }], hasMore: false }, error: null };
      if (body.action === "get") return { data: {
        id: "record", member_no: "BLJ-0001", name: "Test", identity_no: "0000123",
        account_no: "000456", account_type: "BERSAMA", status: "ARWAH",
      }, error: null };
      return { data: { id: "record", member_no: "BLJ-0001" }, error: null };
    } },
  };
  const context = { window: {}, document };
  runInNewContext(await readFile(new URL("../members.js", import.meta.url), "utf8"), context);
  const controller = context.window.initMembers(client);
  await controller.setUser("user", role);
  return { element, controller, calls };
}

test("master can add and edit members, preserving textual numbers", async () => {
  const { element, calls } = await setup();
  assert.equal(element("member-add").disabled, false);
  element("member-add").listeners.click();
  assert.equal(element("member-dialog-title").textContent, "Tambah Ahli Baru");
  assert.equal(element("member-status").value, "AKTIF");
  assert.equal(element("member-no").value, "");
  element("member-name").value = "Test";
  element("member-identity").value = "0000123";
  element("member-account").value = "000456";
  element("member-account-type").value = "BERSAMA";
  await element("member-form").listeners.submit({ preventDefault() {} });
  const save = calls.find((call) => call.action === "save");
  assert.equal(save.member.identity_no, "0000123");
  assert.equal(save.member.account_no, "000456");
  assert.equal(element("member-dialog").open, false);
  assert.match(element("member-message").textContent, /berjaya disimpan/);
});

test("finance can view member details but not edit, and logout clears them", async () => {
  const { element, controller } = await setup("finance_controller");
  assert.equal(element("member-add").disabled, true);
  const row = element("member-list").children[0];
  row.children[7].children[0].listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(element("member-dialog").open, true);
  assert.equal(element("member-account").value, "000456");
  assert.equal(element("member-account").disabled, true);
  assert.equal(element("member-save").hidden, true);
  controller.clear();
  assert.equal(element("member-list").children.length, 0);
  assert.equal(element("member-dialog").open, false);
});

test("profile check is available to all approved roles but plan check is master/super only", async () => {
  const master = await setup("master_admin");
  assert.equal(master.element("member-profile-check").disabled, false);
  assert.equal(master.element("member-plan-check").disabled, false);
  master.element("member-profile-check").listeners.click();
  assert.equal(master.element("member-profile-check-dialog").open, true);
  master.element("member-profile-check-query").value = "Test";
  master.element("member-profile-check-search").listeners.submit({ preventDefault() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(master.element("member-profile-check-results").children.length, 1);
  master.element("member-profile-check-results").children[0].listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(master.element("member-profile-check-detail").children.length, 1);

  const finance = await setup("finance_controller");
  assert.equal(finance.element("member-profile-check").disabled, false);
  assert.equal(finance.element("member-plan-check").disabled, true);
  finance.element("member-plan-check").listeners.click();
  assert.equal(finance.element("member-plan-check-dialog").open, false);

  const campaign = await setup("campaign_admin");
  assert.equal(campaign.element("member-profile-check").disabled, false);
  assert.equal(campaign.element("member-plan-check").disabled, true);
});

test("purchase UI exposes closed-plan entry fields and receipt controls", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  assert.match(html, /id="member-purchase"/);
  assert.match(html, /id="member-purchase-plan"/);
  assert.match(html, /id="member-purchase-amount"/);
  assert.match(html, /id="member-purchase-date"/);
  assert.match(html, /id="member-purchase-reference"/);
  assert.match(html, /id="member-purchase-file"/);
  assert.match(html, /id="member-purchase-no-receipt"/);
  assert.match(html, /id="member-purchase-check"/);
  assert.match(html, /id="member-purchase-check-query"/);
  assert.match(html, /id="purchase-import-data"/);
  assert.match(html, /id="purchase-import-receipts"/);
  assert.match(html, /id="purchase-import-template"/);
  assert.match(html, /id="member-purchase-status"/);
  assert.match(html, /<option value="DIPERIKSA">Diperiksa<\/option>/);
  assert.match(html, /<option value="BATAL">Batal<\/option>/);
});

test("purchase reference check is only enabled for master and super", async () => {
  const master = await setup("master_admin");
  assert.equal(master.element("member-purchase-check").disabled, false);
  master.element("member-purchase-check").listeners.click();
  assert.equal(master.element("member-purchase-check-dialog").open, true);

  const superAdmin = await setup("super_admin");
  assert.equal(superAdmin.element("member-purchase-check").disabled, false);

  for (const role of ["campaign_admin", "data_admin", "finance_controller"]) {
    const restricted = await setup(role);
    assert.equal(restricted.element("member-purchase-check").disabled, true);
  }
});
