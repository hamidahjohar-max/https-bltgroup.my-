import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest, validateTierConfig } from "../supabase/functions/manage-catalog/handler.js";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
};
const id = "12345678-1234-4234-8234-123456789abc";
const tierConfig = {
  columns: [{ id: "amount-1", label: "Modal" }, { id: "amount-2", label: "Tab 1" }],
  tiers: [{ id: "tier-1", amounts: { "amount-1": "50", "amount-2": "500,000" }, additionalReward: "Hadiah A, Hadiah B" }],
  modalColumnId: "amount-1",
  payoutColumnId: "amount-2",
};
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
    if (url.includes("/rpc/manage_catalog_record_with_tiers")) return json({ id });
    if (url.includes("/catalog_payers?")) return json([{ id, name: "Billion" }]);
    if (url.includes("/catalog_plans?")) return json([]);
    if (url.includes("/reward_plans?")) return json([]);
    if (url.includes("/reward_plan_catalog_plans?")) return json([]);
    if (url.includes("/catalog_tier_configs?")) return json([]);
    return json({});
  };
  return { calls, fetcher };
}

test("catalog access is denied to unrelated admin roles", async () => {
  for (const role of ["admin", "data_admin"]) {
    const api = mockApi(role);
    const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
    assert.equal(result.status, 403);
    assert.equal(api.calls.length, 2);
  }
});

test("finance can list catalog plans but cannot change them", async () => {
  const api = mockApi("finance_controller");
  assert.equal((await handleRequest(request({ action: "list" }), env, api.fetcher)).status, 200);
  for (const action of ["save-payer", "save-catalog-plan", "save-reward-plan"]) {
    const response = await handleRequest(request({ action, name: "Plan", payerId: id, tierConfig }), env, api.fetcher);
    assert.equal(response.status, 403);
  }
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
});

test("campaign admins can list catalog data", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { payers: [{ id, name: "Billion" }], catalogPlans: [], rewardPlans: [] });
});

test("payout capability is reported only when the migration is available", async () => {
  const api = mockApi();
  const response = await handleRequest(request({ action: "capabilities" }), env, api.fetcher);
  assert.deepEqual(await response.json(), { catalog: true, payoutColumn: true });
  const unavailable = (url, options) => url.includes("select=payout_column_id&limit=1")
    ? json({ error: "missing column" }, 400) : api.fetcher(url, options);
  assert.equal((await handleRequest(request({ action: "capabilities" }), env, unavailable)).status, 503);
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

test("listing catalog plans includes saved tier configuration", async () => {
  const api = mockApi();
  const fetcher = async (url, options) => {
    if (url.includes("/catalog_plans?")) return json([{ id, payer_id: id, name: "Plan", starts_on: null, ends_on: null }]);
    if (url.includes("entity=eq.catalog_plan")) return json([{
      record_id: id, tier_columns: tierConfig.columns, tiers: tierConfig.tiers,
      modal_column_id: tierConfig.modalColumnId,
      payout_column_id: tierConfig.payoutColumnId,
    }]);
    return api.fetcher(url, options);
  };
  const result = await handleRequest(request({ action: "list" }), env, fetcher);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).catalogPlans[0].tier_config, tierConfig);
});

test("saving a reward plan sends its tier table and catalog relationships atomically", async () => {
  const api = mockApi();
  const result = await handleRequest(request({
    action: "save-reward-plan", name: "Ramadan", payerId: id,
    startsOn: "2026-01-01", endsOn: "2026-01-31", catalogPlanIds: [id], tierConfig,
  }), env, api.fetcher);
  assert.equal(result.status, 200);
  const mutation = api.calls.find((call) => call.url.includes("/rpc/manage_catalog_record_with_tiers"));
  assert.deepEqual(JSON.parse(mutation.options.body), {
    p_action: "save-reward-plan",
    p_payload: {
      name: "Ramadan", payerId: id, startsOn: "2026-01-01",
      endsOn: "2026-01-31", catalogPlanIds: [id],
    },
    p_actor_id: id,
    p_tier_config: {
      columns: tierConfig.columns, tiers: [{ ...tierConfig.tiers[0], amounts: { "amount-1": "50", "amount-2": "500,000" } }],
      modalColumnId: "amount-1",
      payoutColumnId: "amount-2",
    },
  });
});

test("payout must refer to an existing column and legacy plans may omit it", () => {
  assert.equal(validateTierConfig({ ...tierConfig, payoutColumnId: "missing" }), null);
  assert.equal(validateTierConfig({ ...tierConfig, payoutColumnId: 12 }), null);
  assert.equal(validateTierConfig({ ...tierConfig, payoutColumnId: null }).payoutColumnId, null);
  const { payoutColumnId, ...legacyConfig } = tierConfig;
  assert.deepEqual(validateTierConfig(legacyConfig), legacyConfig);
});

test("catalog access fails closed if the payout migration is missing", async () => {
  const api = mockApi();
  const fetcher = (url, options) => url.includes("select=payout_column_id&limit=1")
    ? json({ error: "missing column" }, 400) : api.fetcher(url, options);
  const result = await handleRequest(request({ action: "list" }), env, fetcher);
  assert.equal(result.status, 503);
});

test("tier tables require unique columns, valid amounts and a positive selected modal", () => {
  assert.ok(validateTierConfig(tierConfig));
  assert.ok(validateTierConfig({
    ...tierConfig, tiers: [{ ...tierConfig.tiers[0], amounts: { "amount-1": "1,000.50", "amount-2": "500" } }],
  }));
  assert.equal(validateTierConfig({
    ...tierConfig, tiers: [{ ...tierConfig.tiers[0], amounts: { "amount-1": "0,000.00", "amount-2": "500" } }],
  }), null);
  assert.equal(validateTierConfig({
    ...tierConfig, columns: [tierConfig.columns[0], { ...tierConfig.columns[0] }],
  }), null);
  assert.equal(validateTierConfig({
    ...tierConfig, tiers: [{ ...tierConfig.tiers[0], amounts: { "amount-1": "", "amount-2": "500" } }],
  }), null);
  assert.equal(validateTierConfig({
    ...tierConfig, tiers: [{ ...tierConfig.tiers[0], amounts: { "amount-1": "0", "amount-2": "500" } }],
  }), null);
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
    action: "save-reward-plan", name: "Reward", payerId: id, tierConfig,
    catalogPlanIds: [id, id],
  }), env, duplicateApi.fetcher);
  assert.equal(duplicate.status, 400);
  assert.equal(duplicateApi.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
});

test("reward plans require at least one linked catalog plan", async () => {
  for (const catalogPlanIds of [[], undefined]) {
    const api = mockApi();
    const result = await handleRequest(request({
      action: "save-reward-plan", name: "Reward", payerId: id, tierConfig, catalogPlanIds,
    }), env, api.fetcher);
    assert.equal(result.status, 400);
    assert.match((await result.json()).error, /sekurang-kurangnya satu Katalog Plan/);
    assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
  }
});

test("plan saves cannot skip the tier configuration", async () => {
  const api = mockApi();
  const result = await handleRequest(request({
    action: "save-catalog-plan", name: "Plan", payerId: id,
  }), env, api.fetcher);
  assert.equal(result.status, 400);
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
});

test("catalog updates fail closed until the migration is ready", async () => {
  const api = mockApi();
  const fetcher = (url, options) => url.includes("/rpc/admin_catalog_ready")
    ? json({ error: "missing function" }, 404) : api.fetcher(url, options);
  const result = await handleRequest(request({ action: "save-payer", name: "Billion" }), env, fetcher);
  assert.equal(result.status, 503);
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
});
