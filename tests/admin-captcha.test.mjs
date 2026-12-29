import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

async function setup() {
  const handlers = {};
  const elements = new Map();
  const widgets = {};
  const requests = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      hidden: true, value: "", textContent: "", disabled: false,
      classList: { toggle() {} },
      addEventListener(type, handler) { handlers[`${id}:${type}`] = handler; },
      querySelector() { return element(`${id}-button`); }
    });
    return elements.get(id);
  }
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange() {},
      signInWithPassword: async (args) => { requests.push({ action: "login", args }); return { error: new Error() }; },
      resetPasswordForEmail: async (email, options) => { requests.push({ action: "reset", email, options }); return { error: null }; }
    }
  };
  const turnstile = {
    render(selector, options) { widgets[selector] = options; return selector; },
    reset(id) { requests.push({ action: "clear", id }); }
  };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
    document: {
      body: { classList: { toggle() {} } },
      getElementById: element,
      querySelectorAll: () => []
    },
    window: { turnstile, supabase: { createClient: () => client } },
    location: { hash: "", origin: "https://bltgroup.my", pathname: "/admin.html" },
    sessionStorage: { getItem: () => null, removeItem() {} },
    URLSearchParams, setTimeout
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { handlers, element, widgets, requests };
}

test("login requires a fresh challenge and passes it to Supabase", async () => {
  const { handlers, element, widgets, requests } = await setup();
  const submit = () => handlers["login-form:submit"]({
    preventDefault() {}, currentTarget: element("login-form")
  });
  element("login-email").value = "admin@example.test";
  element("login-password").value = "123456";
  await submit();
  assert.equal(requests.length, 0);
  widgets["#login-captcha"].callback("challenge");
  await submit();
  assert.equal(requests[0].action, "login");
  assert.equal(requests[0].args.options.captchaToken, "challenge");
  assert.equal(requests[1].action, "clear");
  await submit();
  assert.equal(requests.length, 2);
});

test("self reset sends a challenge directly to Supabase and refreshes it", async () => {
  const { handlers, element, widgets, requests } = await setup();
  element("login-email").value = "admin@example.test";
  widgets["#login-captcha"].callback("reset-challenge");
  await handlers["forgot-passcode:click"]({ currentTarget: element("forgot-passcode") });
  assert.equal(requests[0].action, "reset");
  assert.equal(requests[0].email, "admin@example.test");
  assert.equal(requests[0].options.captchaToken, "reset-challenge");
  assert.equal(requests[0].options.redirectTo, "https://bltgroup.my/admin.html");
  assert.equal(requests[1].action, "clear");
});
