const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const catalogRoles = ["master_admin", "super_admin", "campaign_admin"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tierId = /^[a-zA-Z0-9_-]{1,60}$/;
const date = /^\d{4}-\d{2}-\d{2}$/;
const money = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}

function validDate(value) {
  if (value === "" || value == null) return true;
  if (typeof value !== "string" || !date.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

async function responseJson(response) {
  try { return await response.json(); } catch { return null; }
}

function payoutTotal(config, tier) {
  let cents = 0n;
  for (const column of config.columns) {
    if (column.id === config.modalColumnId) continue;
    const [ringgit, sen = ""] = tier.amounts[column.id].replaceAll(",", "").split(".");
    cents += BigInt(ringgit) * 100n + BigInt(sen.padEnd(2, "0"));
  }
  const whole = String(cents / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fractional = String(cents % 100n).padStart(2, "0");
  return `${whole}${fractional === "00" ? "" : `.${fractional}`}`;
}

export function validateTierConfig(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !Array.isArray(value.columns) || value.columns.length < 1 || value.columns.length > 8 ||
      !Array.isArray(value.tiers) || value.tiers.length < 1 || value.tiers.length > 50 ||
      typeof value.modalColumnId !== "string") return null;

  const columnIds = new Set();
  const columnNames = new Set();
  const columns = [];
  for (const column of value.columns) {
    if (!column || typeof column !== "object" || !tierId.test(column.id || "") ||
        typeof column.label !== "string" || !column.label.trim() || column.label.trim().length > 50 ||
        columnIds.has(column.id) || columnNames.has(column.label.trim().toLocaleLowerCase())) return null;
    columnIds.add(column.id);
    columnNames.add(column.label.trim().toLocaleLowerCase());
    columns.push({ id: column.id, label: column.label.trim() });
  }
  if (!columnIds.has(value.modalColumnId)) return null;

  const rowIds = new Set();
  const tiers = [];
  for (const tier of value.tiers) {
    if (!tier || typeof tier !== "object" || !tierId.test(tier.id || "") || rowIds.has(tier.id) ||
        !tier.amounts || typeof tier.amounts !== "object" || Array.isArray(tier.amounts) ||
        typeof (tier.additionalReward ?? "") !== "string" || (tier.additionalReward ?? "").length > 500) return null;
    const amountIds = Object.keys(tier.amounts);
    if (amountIds.length !== columnIds.size || amountIds.some((id) => !columnIds.has(id))) return null;
    const amounts = {};
    for (const id of columnIds) {
      const amount = tier.amounts[id];
      if (typeof amount !== "string" || amount.length > 24 || !money.test(amount)) return null;
      amounts[id] = amount;
    }
    const [ringgit, sen = ""] = amounts[value.modalColumnId].replaceAll(",", "").split(".");
    if (BigInt(ringgit) * 100n + BigInt(sen.padEnd(2, "0")) <= 0n) return null;
    rowIds.add(tier.id);
    tiers.push({ id: tier.id, amounts, additionalReward: tier.additionalReward ?? "" });
  }
  return { columns, tiers, modalColumnId: value.modalColumnId, payoutColumnId: null };
}

export async function handleRequest(request, env, fetcher = fetch) {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply(405, { error: "Kaedah tidak dibenarkan." });
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = env;
  if (!url || !key) return reply(500, { error: "Pelayan belum dikonfigurasikan." });

  const authorization = request.headers.get("Authorization");
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
    return reply(401, { error: "Sila log masuk semula." });
  }
  const apiHeaders = { apikey: key, Authorization: `Bearer ${key}` };
  try {
    const userResponse = await fetcher(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: authorization },
    });
    if (!userResponse.ok) return reply(401, { error: "Sesi tidak sah. Sila log masuk semula." });
    const user = await responseJson(userResponse);
    if (typeof user?.id !== "string") return reply(401, { error: "Sesi tidak sah." });
    const roleResponse = await fetcher(
      `${url}/rest/v1/admin_users?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      { headers: apiHeaders },
    );
    if (!roleResponse.ok) return reply(500, { error: "Akses tidak dapat disemak." });
    const admins = await responseJson(roleResponse);
    if (!Array.isArray(admins) || admins.length !== 1 ||
        ![...catalogRoles, "finance_controller", "data_admin"].includes(admins[0].role)) {
      return reply(403, { error: "Anda tidak mempunyai akses kepada Katalog Plan." });
    }

    let body;
    try { body = await request.json(); } catch { return reply(400, { error: "Permintaan tidak sah." }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply(400, { error: "Permintaan tidak sah." });
    }
    if (["finance_controller", "data_admin"].includes(admins[0].role) &&
        !["capabilities", "list"].includes(body.action)) {
      return reply(403, { error: "Peranan ini hanya boleh membaca senarai Katalog Plan." });
    }
    if (["delete-catalog-plan", "delete-payer", "delete-reward-plan"].includes(body.action) &&
        !["master_admin", "super_admin"].includes(admins[0].role)) {
      return reply(403, { error: "Hanya Master Admin atau Super Admin boleh memadam plan, reward atau pembayar." });
    }

    const ready = await fetcher(`${url}/rest/v1/rpc/admin_catalog_ready`, {
      method: "POST",
      headers: { ...apiHeaders, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!ready.ok || await responseJson(ready) !== true) {
      return reply(503, { error: "Modul katalog belum disediakan pada pangkalan data." });
    }
    if (body.action === "capabilities") {
      let importReady = false;
      try {
        const response = await fetcher(`${url}/rest/v1/rpc/admin_catalog_import_ready`, {
          method: "POST",
          headers: { ...apiHeaders, "Content-Type": "application/json" },
          body: "{}",
        });
        importReady = response.ok && await responseJson(response) === true;
      } catch (error) {
        console.error("manage-catalog import readiness failed:", error);
      }
      let rewardDeleteReady = false;
      try {
        const response = await fetcher(`${url}/rest/v1/rpc/admin_reward_delete_ready`, {
          method: "POST",
          headers: { ...apiHeaders, "Content-Type": "application/json" },
          body: "{}",
        });
        rewardDeleteReady = response.ok && await responseJson(response) === true;
      } catch (error) {
        console.error("manage-catalog reward delete readiness failed:", error);
      }
      let superDeleteReady = false;
      try {
        const response = await fetcher(`${url}/rest/v1/rpc/admin_catalog_super_delete_ready`, {
          method: "POST",
          headers: { ...apiHeaders, "Content-Type": "application/json" },
          body: "{}",
        });
        superDeleteReady = response.ok && await responseJson(response) === true;
      } catch (error) {
        console.error("manage-catalog super delete readiness failed:", error);
      }
      let autoStatusReady = false;
      try {
        const response = await fetcher(`${url}/rest/v1/rpc/admin_catalog_auto_status_ready`, {
          method: "POST",
          headers: { ...apiHeaders, "Content-Type": "application/json" },
          body: "{}",
        });
        autoStatusReady = response.ok && await responseJson(response) === true;
      } catch (error) {
        console.error("manage-catalog auto status readiness failed:", error);
      }
      return reply(200, {
        catalog: true, tierTotals: true, masterOnlyDelete: !superDeleteReady,
        catalogDeleteRoles: superDeleteReady, catalogImports: importReady, rewardDelete: rewardDeleteReady,
        autoStatus: autoStatusReady,
      });
    }

    if (body.action === "list") {
      if (admins[0].role === "data_admin") {
        const plansResponse = await fetcher(
          `${url}/rest/v1/catalog_plans?select=id,payer_id,plan_code,name,starts_on,ends_on,is_active&order=name.asc`,
          { headers: apiHeaders },
        );
        if (!plansResponse.ok) return reply(500, { error: "Senarai Plan tidak dapat dimuatkan." });
        const plans = await responseJson(plansResponse);
        if (!Array.isArray(plans)) return reply(500, { error: "Senarai Plan tidak dapat dibaca." });
        return reply(200, {
          payers: [],
          serverTime: Date.now(),
          catalogPlans: plans,
          rewardPlans: [],
        });
      }
      const [payersResponse, plansResponse, rewardsResponse, linksResponse, planTiersResponse, rewardTiersResponse] = await Promise.all([
        fetcher(`${url}/rest/v1/catalog_payers?select=id,name&order=name.asc`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/catalog_plans?select=id,payer_id,plan_code,name,starts_on,ends_on,is_active&order=name.asc`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/reward_plans?select=id,payer_id,name,starts_on,ends_on,is_active&order=name.asc`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/reward_plan_catalog_plans?select=reward_plan_id,catalog_plan_id`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/catalog_tier_configs?select=record_id,tier_columns,tiers,modal_column_id&entity=eq.catalog_plan`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/catalog_tier_configs?select=record_id,tier_columns,tiers,modal_column_id&entity=eq.reward_plan`, { headers: apiHeaders }),
      ]);
      if (![payersResponse, plansResponse, rewardsResponse, linksResponse, planTiersResponse, rewardTiersResponse].every((response) => response.ok)) {
        return reply(500, { error: "Data katalog tidak dapat dimuatkan." });
      }
      const [payers, plans, rewards, links, planTiers, rewardTiers] = await Promise.all(
        [payersResponse, plansResponse, rewardsResponse, linksResponse, planTiersResponse, rewardTiersResponse].map(responseJson),
      );
      if (![payers, plans, rewards, links, planTiers, rewardTiers].every(Array.isArray)) {
        return reply(500, { error: "Data katalog dan jadual tier tidak dapat dibaca." });
      }
      const planTierMap = new Map(planTiers.map((config) => [config.record_id, {
        columns: config.tier_columns, tiers: config.tiers.map((tier) => ({
          ...tier, payoutTotal: payoutTotal({
            columns: config.tier_columns, modalColumnId: config.modal_column_id,
          }, tier),
        })), modalColumnId: config.modal_column_id,
      }]));
      const rewardTierMap = new Map(rewardTiers.map((config) => [config.record_id, {
        columns: config.tier_columns, tiers: config.tiers.map((tier) => ({
          ...tier, payoutTotal: payoutTotal({
            columns: config.tier_columns, modalColumnId: config.modal_column_id,
          }, tier),
        })), modalColumnId: config.modal_column_id,
      }]));
      const planIdsByReward = new Map();
      for (const link of links) {
        const ids = planIdsByReward.get(link.reward_plan_id) || [];
        ids.push(link.catalog_plan_id);
        planIdsByReward.set(link.reward_plan_id, ids);
      }
      return reply(200, {
        payers, serverTime: Date.now(),
        catalogPlans: plans.map((plan) => ({
          ...plan, tier_config: planTierMap.get(plan.id) || null,
        })),
        rewardPlans: rewards.map((reward) => ({
          ...reward, catalog_plan_ids: planIdsByReward.get(reward.id) || [],
          tier_config: rewardTierMap.get(reward.id) || null,
        })),
      });
    }

    const lifecycleActions = [
      "set-catalog-plan-status", "set-catalog-plan-category", "delete-catalog-plan", "delete-payer",
      "delete-reward-plan", "set-reward-plan-status",
    ];
    if (lifecycleActions.includes(body.action)) {
      if (typeof body.id !== "string" || !uuid.test(body.id) ||
          (["set-catalog-plan-status", "set-reward-plan-status"].includes(body.action) &&
            typeof body.isActive !== "boolean") ||
          (body.action === "set-catalog-plan-category" &&
            (typeof body.categoryId !== "string" || !uuid.test(body.categoryId)))) {
        return reply(400, { error: "Rekod atau status plan tidak sah." });
      }
      const mutation = await fetcher(`${url}/rest/v1/rpc/manage_catalog_lifecycle`, {
        method: "POST",
        headers: { ...apiHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          p_action: body.action,
          p_record_id: body.id,
          p_actor_id: user.id,
          p_is_active: body.isActive ?? null,
          p_category_id: body.categoryId ?? null,
        }),
      });
      if (!mutation.ok) {
        const detail = await responseJson(mutation);
        if (detail?.code === "23503" && detail?.message === "PLAN_LINKED_TO_CAMPAIGN") {
          return reply(409, { error: "Plan ini masih ditag kepada Reward. Nyahpaut atau padam Reward dahulu." });
        }
        if (detail?.code === "23503" && detail?.message === "CATEGORY_IN_USE") {
          return reply(409, { error: "Kategori ini masih digunakan oleh plan atau kempen." });
        }
        if (detail?.code === "23503") {
          return reply(409, { error: "Semak kategori dan pautan kempen sebelum mengubah plan ini." });
        }
        if (detail?.code === "P0002") return reply(404, { error: "Rekod tidak ditemui." });
        if (detail?.code === "42501") {
          return reply(403, { error: "Anda tidak mempunyai kebenaran untuk tindakan ini." });
        }
        if (detail?.message === "PLAN_CODE_REQUIRES_RBO_PAYER") {
          return reply(400, { error: "Kod Plan RBO hanya boleh digunakan pada Pembayar RBO." });
        }
        if (detail?.code === "22023" || detail?.code === "22P02") {
          return reply(400, { error: "Maklumat katalog tidak sah." });
        }
        console.error("manage-catalog lifecycle failed:", detail?.message || mutation.status);
        return reply(500, { error: "Perubahan katalog tidak dapat disimpan." });
      }
      const result = await responseJson(mutation);
      if (!result || typeof result.id !== "string") {
        return reply(500, { error: "Perubahan berjaya tetapi ID rekod tidak dapat dibaca." });
      }
      return reply(200, { id: result.id });
    }

    const fields = {
      "save-payer": ["name"],
      "save-catalog-plan": ["name", "payerId", "planCode", "startsOn", "endsOn"],
      "import-catalog-plan": ["name", "payerId", "planCode", "startsOn", "endsOn"],
      "save-reward-plan": ["name", "payerId", "startsOn", "endsOn", "catalogPlanIds"],
      "import-reward-plan": ["name", "payerId", "startsOn", "endsOn", "catalogPlanIds"],
    };
    const acceptedFields = fields[body.action];
    if (!acceptedFields) return reply(400, { error: "Tindakan tidak dikenali." });
    const payload = {};
    for (const field of acceptedFields) payload[field] = body[field];
    if (body.tierConfig !== undefined) {
      const config = validateTierConfig(body.tierConfig);
      if (!config) return reply(400, { error: "Jadual tier tidak sah. Semak lajur, modal dan semua amaun." });
      payload.tierConfig = config;
    }
    if (["save-catalog-plan", "import-catalog-plan", "save-reward-plan", "import-reward-plan"].includes(body.action) && !payload.tierConfig) {
      return reply(400, { error: "Jadual tier wajib diisi sebelum plan disimpan." });
    }
    if (["import-catalog-plan", "import-reward-plan"].includes(body.action) &&
        (typeof body.isActive !== "boolean" || body.id !== undefined)) {
      return reply(400, { error: "Status atau ID import plan tidak sah." });
    }
    if (body.id !== undefined) payload.id = body.id;
    if (typeof payload.name !== "string" || !payload.name.trim() ||
        payload.name.trim().length > (body.action === "save-payer" ? 100 : 150)) {
      return reply(400, { error: "Nama wajib diisi dan tidak melebihi had." });
    }
    payload.name = payload.name.trim();
    if (["save-catalog-plan", "import-catalog-plan"].includes(body.action)) {
      if (payload.planCode !== undefined && typeof payload.planCode !== "string") {
        return reply(400, { error: "Kod Plan tidak sah." });
      }
      payload.planCode = typeof payload.planCode === "string" ? payload.planCode.trim().toUpperCase() : "";
      if (payload.planCode.length > 30 ||
          (payload.planCode && !/^[A-Z0-9]+-\d{2,}$/.test(payload.planCode))) {
        return reply(400, { error: "Kod Plan mesti menggunakan format seperti RBO-01." });
      }
    }

    if (body.action !== "save-payer") {
      if (typeof payload.payerId !== "string" || !uuid.test(payload.payerId) ||
          !validDate(payload.startsOn) || !validDate(payload.endsOn) ||
          (["save-catalog-plan", "import-catalog-plan"].includes(body.action) && !payload.startsOn) ||
          (payload.startsOn && payload.endsOn && payload.endsOn < payload.startsOn)) {
        return reply(400, {
          error: ["save-catalog-plan", "import-catalog-plan"].includes(body.action) && !payload.startsOn
            ? "Tarikh buka plan wajib diisi."
            : "Kategori atau julat tarikh tidak sah.",
        });
      }
      if (["save-reward-plan", "import-reward-plan"].includes(body.action) &&
          (!Array.isArray(payload.catalogPlanIds) || payload.catalogPlanIds.length < 1 ||
           payload.catalogPlanIds.length > 100 ||
           payload.catalogPlanIds.some((id) => typeof id !== "string" || !uuid.test(id)) ||
           new Set(payload.catalogPlanIds).size !== payload.catalogPlanIds.length)) {
        return reply(400, { error: "Pilih sekurang-kurangnya satu Katalog Plan yang sah." });
      }
    }
    if (payload.id !== undefined && (typeof payload.id !== "string" || !uuid.test(payload.id))) {
      return reply(400, { error: "ID rekod tidak sah." });
    }

    const hasTierConfig = payload.tierConfig !== undefined;
    const recordPayload = { ...payload };
    delete recordPayload.tierConfig;
    const importPlan = body.action === "import-catalog-plan";
    const importReward = body.action === "import-reward-plan";
    const mutation = await fetcher(`${url}/rest/v1/rpc/${importPlan ? "import_catalog_plan" : importReward ? "import_reward_plan" : hasTierConfig ? "manage_catalog_record_with_tiers" : "manage_catalog_record"}`, {
      method: "POST",
      headers: { ...apiHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(importPlan || importReward
        ? { p_payload: recordPayload, p_actor_id: user.id, p_tier_config: payload.tierConfig, p_is_active: body.isActive }
        : hasTierConfig
        ? { p_action: body.action, p_payload: recordPayload, p_actor_id: user.id, p_tier_config: payload.tierConfig }
        : { p_action: body.action, p_payload: recordPayload, p_actor_id: user.id }),
    });
    if (!mutation.ok) {
      const detail = await responseJson(mutation);
      if ((importPlan || importReward) && detail?.code === "PGRST202") {
        return reply(503, { error: "Import belum disediakan pada pangkalan data." });
      }
      if (detail?.code === "23505") return reply(409, { error: "Kod Plan atau nama ini sudah digunakan." });
      if (detail?.message === "INVALID_PLAN_CODE") {
        return reply(400, { error: "Kod Plan mesti menggunakan format seperti RBO-01." });
      }
      if (detail?.message === "PLAN_CODE_REQUIRES_RBO_PAYER") {
        return reply(400, { error: "Kod Plan RBO hanya boleh digunakan pada Pembayar RBO." });
      }
      if (detail?.code === "23503") return reply(400, { error: "Semak pembayar dan Katalog Plan yang dipilih." });
      if (detail?.code === "P0002") return reply(404, { error: "Rekod tidak ditemui." });
      if (detail?.message === "START_DATE_REQUIRED") {
        return reply(400, { error: "Tarikh buka plan wajib diisi." });
      }
      if (detail?.code === "22023" || detail?.code === "22P02") {
        return reply(400, { error: "Maklumat katalog tidak sah." });
      }
      console.error("manage-catalog mutation failed:", detail?.message || mutation.status);
      return reply(500, { error: "Perubahan katalog tidak dapat disimpan." });
    }
    const result = await responseJson(mutation);
    if (!result || typeof result.id !== "string") {
      return reply(500, { error: "Perubahan berjaya tetapi ID rekod tidak dapat dibaca." });
    }
    return reply(200, { id: result.id });
  } catch (error) {
    console.error("manage-catalog request failed:", error);
    return reply(500, { error: "Pelayan tidak dapat memproses permintaan. Sila cuba lagi." });
  }
}
