import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../supabase/functions/manage-catalog/handler.js";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
};
const id = "12345678-1234-4234-8234-123456789abc";
const json = (body, status = 200) => Response.json(body, { status });
const request = (body, token = "user-token") => new Request("https://example.com", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function mockApi(role = "campaign_admin") {
  const calls = [];
  const fetcher = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith("/auth/v1/user")) return json({ id });
    if (url.includes("select=role")) return json([{ role }]);
    if (url.includes("/rpc/admin_catalog_ready")) return json(true);
    if (url.includes("/rpc/manage_catalog_record")) return json({ id });
    if (url.includes("/catalog_payers?")) return json([{ id, name: "Billion" }]);
    if (url.includes("/catalog_plans?")) return json([]);
    if (url.includes("/reward_plans?")) return json([]);
    if (url.includes("/reward_plan_catalog_plans?")) return json([]);
    return json({});
  };
  return { calls, fetcher };
}

test("catalog access is limited to master, super and campaign admins", async () => {
  for (const role of ["admin", "data_admin", "finance_controller"]) {
    const api = mockApi(role);
    const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
    assert.equal(result.status, 403);
    assert.equal(api.calls.length, 2);
  }
});

test("campaign admins can list catalog data", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { payers: [{ id, name: "Billion" }], catalogPlans: [], rewardPlans: [] });
});

test("listing reward plans includes their catalog plan relationships", async () => {
  const api = mockApi();
  const fetcher = async (url, options) => {
    if (url.includes("/catalog_plans?")) return json([{ id, payer_id: id, name: "Plan", starts_on: null, ends_on: null }]);
    if (url.includes("/reward_plans?")) return json([{ id, payer_id: id, name: "Reward", starts_on: null, ends_on: null }]);
    if (url.includes("/reward_plan_catalog_plans?")) return json([{ reward_plan_id: id, catalog_plan_id: id }]);
    return api.fetcher(url, options);
  };
  const result = await handleRequest(request({ action: "list" }), env, fetcher);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).rewardPlans[0].catalog_plan_ids, [id]);
});

test("saving a reward plan sends its payer, dates and catalog relationships atomically", async () => {
  const api = mockApi();
  const result = await handleRequest(request({
    action: "save-reward-plan", name: "Ramadan", payerId: id,
    startsOn: "2026-01-01", endsOn: "2026-01-31", catalogPlanIds: [id],
  }), env, api.fetcher);
  assert.equal(result.status, 200);
  const mutation = api.calls.find((call) => call.url.includes("/rpc/manage_catalog_record"));
  assert.deepEqual(JSON.parse(mutation.options.body), {
    p_action: "save-reward-plan",
    p_payload: {
      name: "Ramadan", payerId: id, startsOn: "2026-01-01",
      endsOn: "2026-01-31", catalogPlanIds: [id],
    },
    p_actor_id: id,
  });
});

test("invalid dates and duplicate reward plan links are rejected before database access", async () => {
  const invalidDateApi = mockApi();
  const invalidDate = await handleRequest(request({
    action: "save-catalog-plan", name: "Plan", payerId: id,
    startsOn: "2026-02-30", endsOn: "2026-03-01",
  }), env, invalidDateApi.fetcher);
  assert.equal(invalidDate.status, 400);
  assert.equal(invalidDateApi.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);

  const duplicateApi = mockApi();
  const duplicate = await handleRequest(request({
    action: "save-reward-plan", name: "Reward", payerId: id,
    catalogPlanIds: [id, id],
  }), env, duplicateApi.fetcher);
  assert.equal(duplicate.status, 400);
  assert.equal(duplicateApi.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
});

test("catalog updates fail closed until the migration is ready", async () => {
  const api = mockApi();
  const fetcher = (url, options) => url.includes("/rpc/admin_catalog_ready")
    ? json({ error: "missing function" }, 404) : api.fetcher(url, options);
  const result = await handleRequest(request({ action: "save-payer", name: "Billion" }), env, fetcher);
  assert.equal(result.status, 503);
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
});
