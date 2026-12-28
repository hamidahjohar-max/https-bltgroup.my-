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
