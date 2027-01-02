import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest, validateTierConfig } from "../supabase/functions/manage-catalog/handler.js";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
};
const id = "12345678-1234-4234-8234-123456789abc";
const tierConfig = {
  columns: [
    { id: "amount-1", label: "Modal" },
    { id: "amount-2", label: "Imbuhan" },
    { id: "amount-3", label: "One-Off RBO" },
  ],
  tiers: [{
    id: "tier-1",
    amounts: { "amount-1": "50", "amount-2": "8,000,000", "amount-3": "300,000" },
    additionalReward: "Hadiah A, Hadiah B",
  }],
  modalColumnId: "amount-1",
};

test("RBO plan-code migration contains all seventy supplied codes", async () => {
  const migration = await readFile(new URL(
    "../supabase/migrations/20270102101500_catalog_plan_codes.sql", import.meta.url,
  ), "utf8");
  const codes = [...migration.matchAll(/\('(RBO-\d{2})',\s*'[^']+'\)/g)].map((match) => match[1]);
  assert.equal(codes.length, 70);
  assert.deepEqual(codes, Array.from({ length: 70 }, (_, index) =>
    `RBO-${String(index + 1).padStart(2, "0")}`));
});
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
    if (url.includes("/rpc/admin_catalog_import_ready")) return json(true);
    if (url.includes("/rpc/admin_reward_delete_ready")) return json(true);
    if (url.includes("/rpc/admin_catalog_super_delete_ready")) return json(true);
    if (url.includes("/rpc/admin_catalog_auto_status_ready")) return json(true);
    if (url.includes("/rpc/import_catalog_plan")) return json({ id });
    if (url.includes("/rpc/import_reward_plan")) return json({ id });
    if (url.includes("/rpc/manage_catalog_record")) return json({ id });
    if (url.includes("/rpc/manage_catalog_record_with_tiers")) return json({ id });
    if (url.includes("/rpc/manage_catalog_lifecycle")) return json({ id });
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
  for (const role of ["admin"]) {
    const api = mockApi(role);
    const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
    assert.equal(result.status, 403);
    assert.equal(api.calls.length, 2);
  }
});

test("data admins can read plans for purchase entry but cannot manage catalog", async () => {
  const api = mockApi("data_admin");
  const fetcher = (url, options) => url.includes("/catalog_plans?")
    ? json([{ id, payer_id: id, plan_code: "RBO-01", name: "Plan", is_active: true }])
    : api.fetcher(url, options);
  const listed = await handleRequest(request({ action: "list" }), env, fetcher);
  assert.equal(listed.status, 200);
  assert.deepEqual((await listed.json()).catalogPlans, [
    { id, payer_id: id, plan_code: "RBO-01", name: "Plan", is_active: true },
  ]);
  assert.equal(api.calls.some((call) => call.url.includes("/reward_plans?")), false);
  const update = await handleRequest(request({
    action: "save-catalog-plan", name: "Plan", payerId: id,
    startsOn: "2026-01-01", tierConfig,
  }), env, api.fetcher);
  assert.equal(update.status, 403);
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record_with_tiers")), false);
});

test("finance can list catalog plans but cannot change them", async () => {
  const api = mockApi("finance_controller");
  assert.equal((await handleRequest(request({ action: "list" }), env, api.fetcher)).status, 200);
  for (const action of [
    "save-payer", "save-catalog-plan", "save-reward-plan", "import-catalog-plan", "delete-reward-plan",
    "import-reward-plan", "set-reward-plan-status",
    "set-catalog-plan-status", "set-catalog-plan-category", "delete-catalog-plan", "delete-payer",
  ]) {
    const response = await handleRequest(request({
      action, id, isActive: false, categoryId: id, name: "Plan", payerId: id, tierConfig,
    }), env, api.fetcher);
    assert.equal(response.status, 403);
  }
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);
  assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_lifecycle")), false);
});

test("campaign admins can list catalog data", async () => {
  const api = mockApi();
  const result = await handleRequest(request({ action: "list" }), env, api.fetcher);
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.deepEqual(data.payers, [{ id, name: "Billion" }]);
  assert.deepEqual(data.catalogPlans, []);
  assert.deepEqual(data.rewardPlans, []);
  assert.equal(typeof data.serverTime, "number");
  assert.ok(api.calls.some((call) =>
    call.url.includes("/catalog_plans?select=id,payer_id,plan_code,name")));
});

test("master, super and campaign admins can edit catalog plans", async () => {
  for (const role of ["master_admin", "super_admin", "campaign_admin"]) {
    const api = mockApi(role);
    const response = await handleRequest(request({
      action: "save-catalog-plan", id, name: "Plan", payerId: id,
      startsOn: "2026-01-01", tierConfig,
    }), env, api.fetcher);
    assert.equal(response.status, 200);
    assert.ok(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_record_with_tiers")));
  }
});

test("catalog plan codes are normalized and validated before save", async () => {
  const api = mockApi();
  const response = await handleRequest(request({
    action: "save-catalog-plan", name: "Plan", planCode: "rbo-01", payerId: id,
    startsOn: "2026-01-01", tierConfig,
  }), env, api.fetcher);
  assert.equal(response.status, 200);
  const mutation = api.calls.find((call) =>
    call.url.includes("/rpc/manage_catalog_record_with_tiers"));
  assert.equal(JSON.parse(mutation.options.body).p_payload.planCode, "RBO-01");

  const invalid = await handleRequest(request({
    action: "save-catalog-plan", name: "Plan", planCode: "RBO ONE", payerId: id,
    startsOn: "2026-01-01", tierConfig,
  }), env, api.fetcher);
  assert.equal(invalid.status, 400);
});

test("catalog reports computed tier-total support", async () => {
  const api = mockApi();
  const response = await handleRequest(request({ action: "capabilities" }), env, api.fetcher);
  assert.deepEqual(await response.json(), {
    catalog: true, tierTotals: true, masterOnlyDelete: false, catalogDeleteRoles: true,
    catalogImports: true, rewardDelete: true, autoStatus: true,
  });
});

test("import capability remains disabled when its migration is missing", async () => {
  const api = mockApi();
  const response = await handleRequest(request({ action: "capabilities" }), env, (url, options) =>
    url.includes("/rpc/admin_catalog_import_ready") ? json({}, 404) : api.fetcher(url, options));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).catalogImports, false);
});

test("reward deletion remains disabled when its migration is missing", async () => {
  const api = mockApi();
  const response = await handleRequest(request({ action: "capabilities" }), env, (url, options) =>
    url.includes("/rpc/admin_reward_delete_ready") ? json({}, 404) : api.fetcher(url, options));
  assert.equal(response.status, 200);
  const capabilities = await response.json();
  assert.equal(capabilities.rewardDelete, false);
  assert.equal(capabilities.catalogImports, true);
});

test("super deletion is advertised only when its database migration is ready", async () => {
  const api = mockApi();
  const response = await handleRequest(request({ action: "capabilities" }), env, (url, options) =>
    url.includes("/rpc/admin_catalog_super_delete_ready") ? json({}, 404) : api.fetcher(url, options));
  assert.equal(response.status, 200);
  const capabilities = await response.json();
  assert.equal(capabilities.catalogDeleteRoles, false);
  assert.equal(capabilities.masterOnlyDelete, true);
});

test("automatic status is unavailable until its migration is installed", async () => {
  const api = mockApi();
  const response = await handleRequest(request({ action: "capabilities" }), env, (url, options) =>
    url.includes("/rpc/admin_catalog_auto_status_ready") ? json({}, 404) : api.fetcher(url, options));
  assert.equal((await response.json()).autoStatus, false);
});

test("reward manual status and inactive import use the privileged RPCs", async () => {
  for (const role of ["master_admin", "super_admin", "campaign_admin"]) {
    const api = mockApi(role);
    const status = await handleRequest(request({ action: "set-reward-plan-status", id, isActive: false }), env, api.fetcher);
    assert.equal(status.status, 200);
    const invalid = await handleRequest(request({ action: "set-reward-plan-status", id, isActive: "false" }), env, api.fetcher);
    assert.equal(invalid.status, 400);
    const imported = await handleRequest(request({
      action: "import-reward-plan", name: "Reward", payerId: id, startsOn: "", endsOn: "",
      catalogPlanIds: [id], isActive: false, tierConfig,
    }), env, api.fetcher);
    assert.equal(imported.status, 200);
    const rpc = api.calls.find((call) => call.url.endsWith("/rpc/import_reward_plan"));
    assert.equal(JSON.parse(rpc.options.body).p_is_active, false);
    assert.equal((await handleRequest(request({
      action: "import-reward-plan", id, name: "Reward", payerId: id,
      catalogPlanIds: [id], isActive: false, tierConfig,
    }), env, api.fetcher)).status, 400);
  }
});

test("plan import creates a new record with its status atomically", async () => {
  for (const role of ["master_admin", "super_admin", "campaign_admin"]) {
    const api = mockApi(role);
    const body = { action: "import-catalog-plan", name: "Plan", payerId: id,
      startsOn: "2026-01-01", endsOn: "", isActive: false, tierConfig };
    const response = await handleRequest(request(body), env, api.fetcher);
    assert.equal(response.status, 200);
    const call = api.calls.find((item) => item.url.endsWith("/rpc/import_catalog_plan"));
    const payload = JSON.parse(call.options.body);
    assert.equal(payload.p_is_active, false);
    assert.equal(payload.p_payload.id, undefined);
    assert.equal(payload.p_tier_config.tiers.length, 1);
    assert.equal((await handleRequest(request({ ...body, id }), env, api.fetcher)).status, 400);
  }
});

test("catalog payout total is calculated from all non-modal columns", async () => {
  const api = mockApi();
  const decimalTier = {
    id: "tier-decimal",
    amounts: { "amount-1": "100", "amount-2": "0.25", "amount-3": "0.75" },
    additionalReward: "",
  };
  const fetcher = async (url, options) => {
    if (url.includes("/catalog_plans?")) return json([
      { id, payer_id: id, name: "RBO SI", starts_on: null, ends_on: null },
    ]);
    if (url.includes("entity=eq.catalog_plan")) return json([{
      record_id: id, tier_columns: tierConfig.columns, tiers: [...tierConfig.tiers, decimalTier],
      modal_column_id: tierConfig.modalColumnId,
    }]);
    return api.fetcher(url, options);
  };
  const response = await handleRequest(request({ action: "list" }), env, fetcher);
  const data = await response.json();
  assert.equal(data.catalogPlans[0].tier_config.tiers[0].payoutTotal, "8,300,000");
  assert.equal(data.catalogPlans[0].tier_config.tiers[1].payoutTotal, "1");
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
    }]);
    return api.fetcher(url, options);
  };
  const result = await handleRequest(request({ action: "list" }), env, fetcher);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).catalogPlans[0].tier_config, {
    ...tierConfig,
    tiers: [{ ...tierConfig.tiers[0], payoutTotal: "8,300,000" }],
  });
});

test("listing catalog plans includes their manually managed status", async () => {
  const api = mockApi();
  const requestedUrls = [];
  const fetcher = async (url, options) => {
    requestedUrls.push(url);
    if (url.includes("/catalog_plans?")) return json([{
      id, payer_id: id, name: "Plan", starts_on: null, ends_on: null, is_active: false,
    }]);
    return api.fetcher(url, options);
  };
  const result = await handleRequest(request({ action: "list" }), env, fetcher);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).catalogPlans[0].is_active, false);
  assert.ok(requestedUrls.some((url) => url.includes("select=id,payer_id,name,starts_on,ends_on,is_active")));
});

test("catalog lifecycle actions are validated and sent to the privileged RPC", async () => {
  const api = mockApi();
  const status = await handleRequest(request({
    action: "set-catalog-plan-status", id, isActive: false,
  }), env, api.fetcher);
  assert.equal(status.status, 200);
  const mutation = api.calls.find((call) => call.url.includes("/rpc/manage_catalog_lifecycle"));
  assert.deepEqual(JSON.parse(mutation.options.body), {
    p_action: "set-catalog-plan-status", p_record_id: id, p_actor_id: id,
    p_is_active: false, p_category_id: null,
  });

  const invalidApi = mockApi();
  const invalid = await handleRequest(request({
    action: "set-catalog-plan-status", id, isActive: "false",
  }), env, invalidApi.fetcher);
  assert.equal(invalid.status, 400);
  assert.equal(invalidApi.calls.some((call) => call.url.includes("/rpc/manage_catalog_lifecycle")), false);
});

test("master and super admins can delete catalog data, but other roles cannot", async () => {
  for (const role of ["campaign_admin", "finance_controller"]) {
    const api = mockApi(role);
    for (const action of ["delete-catalog-plan", "delete-payer", "delete-reward-plan"]) {
      const response = await handleRequest(request({ action, id }), env, api.fetcher);
      assert.equal(response.status, 403);
    }
    assert.equal(api.calls.some((call) => call.url.includes("/rpc/manage_catalog_lifecycle")), false);
  }
  for (const role of ["master_admin", "super_admin"]) {
    const api = mockApi(role);
    for (const action of ["delete-catalog-plan", "delete-payer", "delete-reward-plan"]) {
      const response = await handleRequest(request({ action, id }), env, api.fetcher);
      assert.equal(response.status, 200);
    }
    const rewardDelete = api.calls.find((call) =>
      call.url.includes("/rpc/manage_catalog_lifecycle") &&
      JSON.parse(call.options.body).p_action === "delete-reward-plan");
    assert.deepEqual(JSON.parse(rewardDelete.options.body), {
      p_action: "delete-reward-plan", p_record_id: id, p_actor_id: id,
      p_is_active: null, p_category_id: null,
    });
    assert.equal((await handleRequest(request({ action: "delete-reward-plan", id: "invalid" }),
      env, api.fetcher)).status, 400);
  }
});

test("deleting a category in use returns a conflict", async () => {
  const api = mockApi("master_admin");
  const fetcher = async (url, options) => url.includes("/rpc/manage_catalog_lifecycle")
    ? json({ code: "23503", message: "CATEGORY_IN_USE" }, 409)
    : api.fetcher(url, options);
  const response = await handleRequest(request({ action: "delete-payer", id }), env, fetcher);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /masih digunakan/);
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
      columns: tierConfig.columns, tiers: tierConfig.tiers,
      modalColumnId: "amount-1",
      payoutColumnId: null,
    },
  });
});

test("tier validation clears obsolete per-column payout selection", () => {
  assert.deepEqual(validateTierConfig({ ...tierConfig, payoutColumnId: "obsolete-id" }), {
    ...tierConfig, payoutColumnId: null,
  });
});

test("tier tables require unique columns, valid amounts and a positive selected modal", () => {
  assert.ok(validateTierConfig(tierConfig));
  assert.ok(validateTierConfig({
    ...tierConfig, tiers: [{
      ...tierConfig.tiers[0],
      amounts: { "amount-1": "1,000.50", "amount-2": "500", "amount-3": "0" },
    }],
  }));
  assert.equal(validateTierConfig({
    ...tierConfig, tiers: [{
      ...tierConfig.tiers[0],
      amounts: { "amount-1": "0,000.00", "amount-2": "500", "amount-3": "0" },
    }],
  }), null);
  assert.equal(validateTierConfig({
    ...tierConfig, columns: [tierConfig.columns[0], { ...tierConfig.columns[0] }],
  }), null);
  assert.equal(validateTierConfig({
    ...tierConfig, tiers: [{
      ...tierConfig.tiers[0],
      amounts: { "amount-1": "", "amount-2": "500", "amount-3": "0" },
    }],
  }), null);
  assert.equal(validateTierConfig({
    ...tierConfig, tiers: [{
      ...tierConfig.tiers[0],
      amounts: { "amount-1": "0", "amount-2": "500", "amount-3": "0" },
    }],
  }), null);
});

test("invalid dates and duplicate reward plan links are rejected before database access", async () => {
  const missingStartDateApi = mockApi();
  const missingStartDate = await handleRequest(request({
    action: "save-catalog-plan", name: "Plan", payerId: id, endsOn: "2026-03-01", tierConfig,
  }), env, missingStartDateApi.fetcher);
  assert.equal(missingStartDate.status, 400);
  assert.match((await missingStartDate.json()).error, /Tarikh buka plan wajib diisi/);
  assert.equal(missingStartDateApi.calls.some((call) => call.url.includes("/rpc/manage_catalog_record")), false);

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
    action: "save-catalog-plan", name: "Plan", payerId: id, startsOn: "2026-01-01",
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
