import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

test("a successful invitation clears the form and reports success", async () => {
  const handlers = {};
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        hidden: true,
        value: "",
        textContent: "",
        classList: { toggle() {} },
        addEventListener(type, handler) { handlers[`${id}:${type}`] = handler; },
        querySelector() { return { disabled: false }; },
        replaceChildren() {},
        reset() { this.resetCalled = true; }
      });
    }
    return elements.get(id);
  }
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "master" } } }, error: null }),
      onAuthStateChange() {}
    },
    from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { name: "Master", role: "master_admin" }, error: null })
    }) }) }),
    functions: {
      invoke: async (_name, { body }) => ({
        data: body.action === "list" ? { admins: [] } : body.action === "capabilities" ? { roles: true } : {},
        error: null
      })
    }
  };
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: element,
    querySelectorAll: () => [],
    querySelector: () => ({ hidden: true })
  };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
    document,
    window: { supabase: { createClient: () => client } },
    location: { hash: "" },
    sessionStorage: { getItem: () => null, removeItem() {} },
    URLSearchParams,
    setTimeout
  });
  element("invite-name").value = "Admin";
  element("invite-email").value = "admin@example.test";
  element("invite-role").value = "data_admin";
  await new Promise((resolve) => setImmediate(resolve));
  const event = { currentTarget: element("invite-form"), preventDefault() {} };
  const submitted = handlers["invite-form:submit"](event);
  event.currentTarget = null;
  await submitted;

  assert.equal(element("invite-form").resetCalled, true);
  assert.match(element("message").textContent, /Jemputan dihantar/);
});
test("catalog tabs switch between plan, campaign and settings panels", async () => {
  function tab(name) {
    return {
      dataset: { catalogTab: name },
      classList: { toggle(_name, active) { this.active = active; } },
      setAttribute(_name, value) { this.pressed = value; },
      addEventListener(_type, handler) { this.click = handler; }
    };
  }
  const tabs = [tab("catalog"), tab("campaign"), tab("settings")];
  const panels = [
    { dataset: { catalogPanel: "catalog" }, hidden: false },
    { dataset: { catalogPanel: "campaign" }, hidden: true },
    { dataset: { catalogPanel: "settings" }, hidden: true },
  ];
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: () => ({ addEventListener() {}, textContent: "" }),
    querySelectorAll: (selector) => selector === "[data-catalog-tab]" ? tabs :
      selector === "[data-catalog-panel]" ? panels : []
  };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
    document, window: {}
  });

  tabs[1].click();
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, false);
  assert.equal(panels[2].hidden, true);
  assert.equal(tabs[0].pressed, "false");
  assert.equal(tabs[1].pressed, "true");

  tabs[2].click();
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, true);
  assert.equal(panels[2].hidden, false);
  assert.equal(tabs[2].pressed, "true");
});

test("catalog remains hidden until the server confirms tier-total support", async () => {
    for (const [capabilities, visible] of [
      [{ catalog: true }, false],
      [{ catalog: true, tierTotals: true }, true],
    ]) {
      const elements = new Map();
      const element = (id) => {
        if (!elements.has(id)) elements.set(id, {
          hidden: true, value: "", textContent: "",
          classList: { toggle() {} },
          addEventListener() {},
          querySelector() { return { disabled: false }; },
          replaceChildren() {},
        });
        return elements.get(id);
      };
      const client = {
        auth: {
          getSession: async () => ({ data: { session: { user: { id: "master" } } }, error: null }),
          onAuthStateChange() {},
        },
        from: () => ({ select: () => ({ eq: () => ({
          maybeSingle: async () => ({ data: { name: "Master", role: "master_admin" }, error: null }),
        }) }) }),
        functions: {
          invoke: async (name, { body }) => ({
            data: name === "manage-catalog" ? capabilities :
              body.action === "list" ? { admins: [] } : { roles: true },
            error: null,
          }),
        },
      };
      const document = {
        body: { classList: { toggle() {} } },
        getElementById: element,
        querySelectorAll: () => [],
        querySelector: () => ({ hidden: true }),
      };
      runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
        document, window: { supabase: { createClient: () => client } },
        location: { hash: "" }, sessionStorage: { getItem: () => null, removeItem() {} },
        URLSearchParams, setTimeout,
      });
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(element("catalog-content").hidden, !visible);
    }
  });
