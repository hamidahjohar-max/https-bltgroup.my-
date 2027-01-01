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
    }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    reset() {}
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
      if (body.action === "capabilities") return { data: { members: true }, error: null };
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
