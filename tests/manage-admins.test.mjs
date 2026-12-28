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
    if (url.includes("/auth/v1/invite")) return json({ id });
    if (options.method === "DELETE") return json([{ id }]);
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

test("ordinary admins cannot list or manage admins", async () => {
  const api = mockApi("admin");
  const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
  assert.equal(result.status, 403);
  assert.equal(api.calls.length, 2);
});

test("master admin can invite an admin using the configured redirect", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "invite", name: "  Hana  ", email: "hana@example.com" }), env, api.fetcher);
  assert.equal(result.status, 200);
  const invite = api.calls.find((call) => call.url.includes("/auth/v1/invite"));
  assert.equal(new URL(invite.url).searchParams.get("redirect_to"), env.ADMIN_INVITE_REDIRECT_URL);
  const insert = api.calls.find((call) => call.url.endsWith("/rest/v1/admin_users"));
  assert.deepEqual(JSON.parse(insert.options.body), { id, name: "Hana", role: "admin" });
});

test("invite cannot be sent without a configured redirect", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "invite", name: "Hana", email: "hana@example.com" }), {
    ...env, ADMIN_INVITE_REDIRECT_URL: "",
  }, api.fetcher);
  assert.equal(result.status, 500);
  assert.equal(api.calls.length, 2);
});

test("removal is restricted to regular admins and does not delete the auth user", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "remove", id }), env, api.fetcher);
  assert.equal(result.status, 200);
  const deletion = api.calls.find((call) => call.options.method === "DELETE");
  assert.match(deletion.url, /\/rest\/v1\/admin_users\?/);
  assert.match(deletion.url, /role=eq\.admin/);
  assert.equal(api.calls.filter((call) => call.options.method === "DELETE").length, 1);
});

test("an invalid target cannot be used to alter the deletion filter", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "remove", id: `${id}&role=eq.master_admin` }), env, api.fetcher);
  assert.equal(result.status, 400);
  assert.equal(api.calls.length, 2);
});
