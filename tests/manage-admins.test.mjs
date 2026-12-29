import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../supabase/functions/manage-admins/handler.js";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  ADMIN_INVITE_REDIRECT_URL: "https://example.com/admin.html",
};
const id = "12345678-1234-4234-8234-123456789abc";
const json = (body, status = 200) => Response.json(body, { status });
const request = (body, token = "user-token") => new Request("https://example.com", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function mockApi(role = "master_admin") {
  const calls = [];
  const fetcher = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith("/auth/v1/user")) return json({ id });
    if (url.includes("select=role")) return json([{ role }]);
    if (url.includes("/rpc/admin_roles_ready")) return json(true);
    if (url.includes("select=id&role=eq.")) return json([]);
    if (url.includes("/auth/v1/invite")) return json({ id });
    if (options.method === "DELETE") return json([{ id }]);
    if (options.method === "PATCH") return json([{ id }]);
    if (options.method === "POST") return new Response(null, { status: 201 });
    return json([{ id, name: "Test", role }]);
  };
  return { calls, fetcher };
}

test("requires a user token before querying data", async () => {
  const result = await handleRequest(new Request("https://example.com", { method: "POST" }), env, () => {
    assert.fail("must not query data without a token");
  });
  assert.equal(result.status, 401);
});

test("non-master roles cannot list or manage admins", async () => {
  for (const role of ["admin", "campaign_admin", "data_admin", "finance_controller"]) {
    const api = mockApi(role);
    const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
    assert.equal(result.status, 403);
    assert.equal(api.calls.length, 2);
  }
});

test("master admin can invite an admin using the configured redirect", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "invite", name: "  Hana  ", email: "hana@example.com", role: "data_admin" }), env, api.fetcher);
  assert.equal(result.status, 200);
  const invite = api.calls.find((call) => call.url.includes("/auth/v1/invite"));
  assert.equal(new URL(invite.url).searchParams.get("redirect_to"), env.ADMIN_INVITE_REDIRECT_URL);
  const insert = api.calls.find((call) => call.url.endsWith("/rest/v1/admin_users"));
  assert.deepEqual(JSON.parse(insert.options.body), { id, name: "Hana", role: "data_admin" });
});

test("invite cannot be sent without a configured redirect", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "invite", name: "Hana", email: "hana@example.com", role: "data_admin" }), {
    ...env, ADMIN_INVITE_REDIRECT_URL: "",
  }, api.fetcher);
  assert.equal(result.status, 500);
  assert.equal(api.calls.length, 3);
});

test("removal is restricted to regular admins and does not delete the auth user", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "remove", id }), env, api.fetcher);
  assert.equal(result.status, 200);
  const deletion = api.calls.find((call) => call.options.method === "DELETE");
  assert.match(deletion.url, /\/rest\/v1\/admin_users\?/);
  assert.match(deletion.url, /role=neq\.master_admin/);
  assert.equal(api.calls.filter((call) => call.options.method === "DELETE").length, 1);
});

test("only permitted roles can be assigned and master admin cannot be targeted", async () => {
  const api = mockApi();
  const invalid = await handleRequest(request({ action: "set-role", id, role: "master_admin" }), env, api.fetcher);
  assert.equal(invalid.status, 400);
  assert.equal(api.calls.some((call) => call.options.method === "PATCH"), false);
  const valid = await handleRequest(request({ action: "set-role", id, role: "super_admin" }), env, api.fetcher);
  assert.equal(valid.status, 200);
  const patch = api.calls.find((call) => call.options.method === "PATCH");
  assert.match(patch.url, /role=neq\.master_admin/);
  assert.deepEqual(JSON.parse(patch.options.body), { role: "super_admin" });
});

test("role operations fail closed until the database migration is ready", async () => {
  const api = mockApi();
  const fetcher = (url, options) => url.includes("/rpc/admin_roles_ready")
    ? json({ error: "missing function" }, 404) : api.fetcher(url, options);
  const result = await handleRequest(request({ action: "invite", name: "Hana", email: "hana@example.com", role: "data_admin" }), env, fetcher);
  assert.equal(result.status, 503);
  assert.equal(api.calls.some((call) => call.url.includes("/auth/v1/invite")), false);
});

test("full roles are rejected before sending an invitation", async () => {
  const api = mockApi();
  const fetcher = (url, options) => url.includes("select=id&role=eq.")
    ? json([{ id }, { id }]) : api.fetcher(url, options);
  const result = await handleRequest(request({
    action: "invite", name: "Hana", email: "hana@example.com", role: "finance_controller"
  }), env, fetcher);
  assert.equal(result.status, 409);
  assert.equal(api.calls.some((call) => call.url.includes("/auth/v1/invite")), false);
});

test("role limit violations are surfaced when assigning a role", async () => {
  const api = mockApi();
  const fetcher = (url, options) => options?.method === "PATCH"
    ? json({ message: "ADMIN_ROLE_LIMIT_REACHED" }, 400) : api.fetcher(url, options);
  const result = await handleRequest(request({ action: "set-role", id, role: "data_admin" }), env, fetcher);
  assert.equal(result.status, 409);
});

test("an invalid target cannot be used to alter the deletion filter", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "remove", id: `${id}&role=eq.master_admin` }), env, api.fetcher);
  assert.equal(result.status, 400);
  assert.equal(api.calls.length, 2);
});

function passcodeApi(callerRole, targetRole = "data_admin") {
  const api = mockApi(callerRole);
  let roleReads = 0;
  const fetcher = async (url, options = {}) => {
    if (url.includes("select=role")) return json([{ role: roleReads++ ? targetRole : callerRole }]);
    if (url.endsWith("admin_users?select=id")) { api.calls.push({ url, options }); return json([{ id }]); }
    if (url.includes("/auth/v1/admin/users/")) return json({ email: "boss@example.com" });
    if (url.includes("/auth/v1/recover")) { api.calls.push({ url, options }); return json({}); }
    return api.fetcher(url, options);
  };
  return { fetcher, sent: () => api.calls.filter((call) => call.url.includes("/auth/v1/recover")) };
}

test("super admin can reset another admin's passcode but not the master's", async () => {
  const allowed = passcodeApi("super_admin");
  assert.equal((await handleRequest(request({ action: "reset-passcode", id, captchaToken: "test-captcha" }), env, allowed.fetcher)).status, 200);
  assert.equal(allowed.sent().length, 1);
  assert.equal(JSON.parse(allowed.sent()[0].options.body).gotrue_meta_security.captcha_token, "test-captcha");
  const blocked = passcodeApi("super_admin", "master_admin");
  assert.equal((await handleRequest(request({ action: "reset-passcode", id, captchaToken: "test-captcha" }), env, blocked.fetcher)).status, 403);
  assert.equal(blocked.sent().length, 0);
});

test("other roles cannot reset passcodes and super admin cannot manage admins", async () => {
  const api = passcodeApi("data_admin");
  assert.equal((await handleRequest(request({ action: "reset-passcode", id }), env, api.fetcher)).status, 403);
  const superApi = passcodeApi("super_admin");
  assert.equal((await handleRequest(request({ action: "remove", id }), env, superApi.fetcher)).status, 403);
});

test("admin-triggered reset rejects missing captcha", async () => {
  const api = passcodeApi("super_admin");
  assert.equal((await handleRequest(request({ action: "reset-passcode", id }), env, api.fetcher)).status, 400);
  assert.equal(api.sent().length, 0);
});

test("removed unauthenticated recovery route cannot send email", async () => {
  const api = passcodeApi("super_admin");
  const result = await handleRequest(new Request("https://example.com", {
    method: "POST",
    body: JSON.stringify({ action: "forgot-passcode", email: "boss@example.com" })
  }), env, api.fetcher);
  assert.equal(result.status, 401);
  assert.equal(api.sent().length, 0);
});
