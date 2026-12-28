import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

test("display-card preferences are account-specific and can be reset", async () => {
  const handlers = {};
  const keys = ["memberCount", "capacity", "activePlans", "passcode", "incompleteReceipts"];
  const toggles = keys.map((key) => ({
    dataset: { displayCardToggle: key },
    checked: true,
    addEventListener(type, handler) { handlers[`toggle:${key}:${type}`] = handler; }
  }));
  const cards = keys.map((key) => ({
    dataset: { displayCard: key },
    hidden: false
  }));
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        hidden: true,
        value: "",
        textContent: "",
        classList: { toggle() {} },
        addEventListener(type, handler) { handlers[`${id}:${type}`] = handler; },
        setAttribute() {},
        querySelector() { return { disabled: false }; }
      });
    }
    return elements.get(id);
  }
  const stored = new Map([["admin-display-cards:account-a", JSON.stringify({
    memberCount: false,
    capacity: true,
    activePlans: true,
    passcode: false,
    incompleteReceipts: false
  })]]);
  const localStorage = {
    getItem(key) { return stored.get(key) ?? null; },
    setItem(key, value) { stored.set(key, value); }
  };
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "account-a" } } }, error: null }),
      onAuthStateChange() {}
    },
    from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { name: "Admin", role: "data_admin" }, error: null })
    }) }) })
  };
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: element,
    querySelectorAll(selector) {
      if (selector === "[data-display-card-toggle]") return toggles;
      if (selector === "[data-display-card]") return cards;
      return [];
    },
    querySelector: () => ({ hidden: true })
  };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
    document,
    window: { supabase: { createClient: () => client }, localStorage },
    location: { hash: "" },
    sessionStorage: { getItem: () => null, removeItem() {} },
    URLSearchParams,
    setTimeout
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(toggles.map((toggle) => toggle.checked), [false, true, true, false, false]);
  assert.deepEqual(cards.map((card) => card.hidden), [true, false, false, true, true]);

  toggles[0].checked = true;
  handlers["toggle:memberCount:change"]();
  assert.equal(JSON.parse(stored.get("admin-display-cards:account-a")).memberCount, true);

  handlers["display-settings-reset:click"]();
  assert.deepEqual(toggles.map((toggle) => toggle.checked), [true, true, false, false, true]);
});
