import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../supabase/functions/manage-members/handler.js";

const id = "12345678-1234-4234-8234-123456789abc";
const env = { SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: "test-service-key" };
const json = (body, status = 200) => Response.json(body, { status });
const request = (body, token = "test-token") => new Request("https://example.test", {
  method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
});
const sample = {
  member_no: "", name: "Test", identity_no: "0000123456", phone: "0123000", email: "",
  bank: "Bank", account_no: "0000456", account_type: "SIMPANAN", heir_name: "",
  heir_identity_no: "", heir_phone: "", status: "AKTIF",
};
function mockApi(role) {
  const calls = [];
  return {
    calls,
    fetcher: async (url, options = {}) => {
      calls.push({ url, options });
      if (url.endsWith("/auth/v1/user")) return json({ id });
      if (url.includes("/admin_users?")) return json([{ role }]);
      if (url.endsWith("/rpc/admin_members_ready")) return json(true);
      if (url.endsWith("/rpc/admin_member_purchases_ready")) return json(true);
      if (url.endsWith("/rpc/manage_members")) {
        const action = JSON.parse(options.body).p_action;
        return json(action === "list" ? [] : { id, member_no: "BLJ-0001" });
      }
      if (url.endsWith("/rpc/manage_member_purchase")) {
        const action = JSON.parse(options.body).p_action;
        return json(action === "list" ? [] : { id });
      }
      return json({}, 404);
    },
  };
}

test("members access requires a valid session and an allowed role", async () => {
  const api = mockApi("master_admin");
  assert.equal((await handleRequest(new Request("https://example.test", { method: "POST" }), env, api.fetcher)).status, 401);
  assert.equal(api.calls.length, 0);
  for (const role of ["admin", "unknown"]) {
    const denied = mockApi(role);
    assert.equal((await handleRequest(request({ action: "list", search: "", offset: 0 }), env, denied.fetcher)).status, 403);
    assert.equal(denied.calls.some((call) => call.url.includes("/rpc/manage_members")), false);
  }
});

test("all approved roles can list and view but only master and super can save", async () => {
  for (const role of ["master_admin", "super_admin", "campaign_admin", "data_admin", "finance_controller"]) {
    const api = mockApi(role);
    assert.equal((await handleRequest(request({ action: "list", search: "", offset: 0 }), env, api.fetcher)).status, 200);
    assert.equal((await handleRequest(request({ action: "get", id }), env, api.fetcher)).status, 200);
    const save = await handleRequest(request({ action: "save", member: sample }), env, api.fetcher);
    assert.equal(save.status, ["master_admin", "super_admin"].includes(role) ? 200 : 403);
    const saveCalls = api.calls.filter((call) => call.url.endsWith("/rpc/manage_members") &&
      JSON.parse(call.options.body).p_action === "save");
    assert.equal(saveCalls.length, ["master_admin", "super_admin"].includes(role) ? 1 : 0);
  }
});

test("save preserves numeric-looking fields and allows manual old IDs and Arwah status", async () => {
  const api = mockApi("super_admin");
  const result = await handleRequest(request({ action: "save", member: {
    ...sample, member_no: "BLJ-1906", status: "ARWAH", account_type: "BERSAMA",
  } }), env, api.fetcher);
  assert.equal(result.status, 200);
  const call = api.calls.find((item) => item.url.endsWith("/rpc/manage_members"));
  const payload = JSON.parse(call.options.body);
  assert.equal(payload.p_actor_id, id);
  assert.equal(payload.p_payload.identity_no, "0000123456");
  assert.equal(payload.p_payload.account_no, "0000456");
  assert.equal(payload.p_payload.member_no, "BLJ-1906");
  assert.equal(payload.p_payload.status, "ARWAH");
});

test("invalid inputs and duplicate identity numbers return explicit errors", async () => {
  const api = mockApi("master_admin");
  for (const member of [
    { ...sample, name: "" }, { ...sample, identity_no: "---" },
    { ...sample, status: "OTHER" }, { ...sample, account_type: "OTHER" },
    { ...sample, id: "invalid" },
  ]) {
    assert.equal((await handleRequest(request({ action: "save", member }), env, api.fetcher)).status, 400);
  }
  assert.equal(api.calls.some((call) => call.url.endsWith("/rpc/manage_members")), false);
  const duplicate = async (url, options) => url.endsWith("/rpc/manage_members")
    ? json({ code: "23505", message: 'duplicate key violates unique constraint "members_identity_no_unique"' }, 409)
    : api.fetcher(url, options);
  const result = await handleRequest(request({ action: "save", member: sample }), env, duplicate);
  assert.equal(result.status, 409);
  assert.match((await result.json()).error, /sudah didaftarkan/);
});

test("list uses bounded pagination and does not cache member data", async () => {
  const api = mockApi("data_admin");
  const fetcher = async (url, options) => url.endsWith("/rpc/manage_members")
    ? json(Array.from({ length: 51 }, (_, n) => ({ id: String(n) })))
    : api.fetcher(url, options);
  const response = await handleRequest(request({ action: "list", search: "", offset: 0 }), env, fetcher);
  const result = await response.json();
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(result.members.length, 50);
  assert.equal(result.hasMore, true);
  assert.equal((await handleRequest(request({ action: "list", search: "", offset: -1 }), env, api.fetcher)).status, 400);
});

test("purchase save validates role, reference, amount and receipt choice", async () => {
  for (const role of ["master_admin", "super_admin"]) {
    const api = mockApi(role);
    const purchase = {
      memberId: id, planId: id, reference: "R-001", amount: "100.50",
      date: "2027-01-01", note: "", status: "AKTIF", noReceipt: true,
    };
    const response = await handleRequest(request({ action: "purchase-save", purchase }), env, api.fetcher);
    assert.equal(response.status, 200);
  }
  for (const role of ["finance_controller", "campaign_admin"]) {
    const api = mockApi(role);
    const response = await handleRequest(request({
      action: "purchase-save",
      purchase: {
        memberId: id, planId: id, reference: "R-001", amount: "100",
        date: "2027-01-01", note: "", status: "BATAL", noReceipt: true,
      },
    }), env, api.fetcher);
    if (role === "finance_controller") assert.equal(response.status, 403);
    else assert.equal(response.status, 403);
  }
  const invalid = mockApi("master_admin");
  assert.equal((await handleRequest(request({
    action: "purchase-save",
    purchase: {
      memberId: id, planId: id, reference: "", amount: "0",
      date: "invalid", note: "", status: "AKTIF", noReceipt: true,
    },
  }), env, invalid.fetcher)).status, 400);
});

test("purchase checks and status changes are master/super only", async () => {
  for (const role of ["master_admin", "super_admin"]) {
    const api = mockApi(role);
    assert.equal((await handleRequest(request({ action: "purchase-list", reference: "R-" }), env, api.fetcher)).status, 200);
    assert.equal((await handleRequest(request({ action: "purchase-get", id }), env, api.fetcher)).status, 200);
    assert.equal((await handleRequest(request({ action: "purchase-set-status", id, status: "DIPERIKSA" }), env, api.fetcher)).status, 200);
  }
  for (const role of ["campaign_admin", "data_admin", "finance_controller"]) {
    const api = mockApi(role);
    assert.equal((await handleRequest(request({ action: "purchase-list", reference: "" }), env, api.fetcher)).status, 403);
  }
});
