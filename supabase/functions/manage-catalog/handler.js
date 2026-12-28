const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const catalogRoles = ["master_admin", "super_admin", "campaign_admin"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;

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
    if (!Array.isArray(admins) || admins.length !== 1 || !catalogRoles.includes(admins[0].role)) {
      return reply(403, { error: "Akses Katalog Plan hanya untuk master, super admin dan admin khas." });
    }

    let body;
    try { body = await request.json(); } catch { return reply(400, { error: "Permintaan tidak sah." }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply(400, { error: "Permintaan tidak sah." });
    }

    const ready = await fetcher(`${url}/rest/v1/rpc/admin_catalog_ready`, {
      method: "POST",
      headers: { ...apiHeaders, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!ready.ok || await responseJson(ready) !== true) {
      return reply(503, { error: "Modul katalog belum disediakan pada pangkalan data." });
    }

    if (body.action === "capabilities") return reply(200, { catalog: true });

    if (body.action === "list") {
      const [payersResponse, plansResponse, rewardsResponse, linksResponse] = await Promise.all([
        fetcher(`${url}/rest/v1/catalog_payers?select=id,name&order=name.asc`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/catalog_plans?select=id,payer_id,name,starts_on,ends_on&order=name.asc`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/reward_plans?select=id,payer_id,name,starts_on,ends_on&order=name.asc`, { headers: apiHeaders }),
        fetcher(`${url}/rest/v1/reward_plan_catalog_plans?select=reward_plan_id,catalog_plan_id`, { headers: apiHeaders }),
      ]);
      if (![payersResponse, plansResponse, rewardsResponse, linksResponse].every((response) => response.ok)) {
        return reply(500, { error: "Data katalog tidak dapat dimuatkan." });
      }
      const [payers, plans, rewards, links] = await Promise.all(
        [payersResponse, plansResponse, rewardsResponse, linksResponse].map(responseJson),
      );
      if (![payers, plans, rewards, links].every(Array.isArray)) {
        return reply(500, { error: "Data katalog tidak dapat dibaca." });
      }
      const planIdsByReward = new Map();
      for (const link of links) {
        const ids = planIdsByReward.get(link.reward_plan_id) || [];
        ids.push(link.catalog_plan_id);
        planIdsByReward.set(link.reward_plan_id, ids);
      }
      return reply(200, {
        payers,
        catalogPlans: plans,
        rewardPlans: rewards.map((reward) => ({
          ...reward, catalog_plan_ids: planIdsByReward.get(reward.id) || [],
        })),
      });
    }

    const fields = {
      "save-payer": ["name"],
      "save-catalog-plan": ["name", "payerId", "startsOn", "endsOn"],
      "save-reward-plan": ["name", "payerId", "startsOn", "endsOn", "catalogPlanIds"],
    };
    const acceptedFields = fields[body.action];
    if (!acceptedFields) return reply(400, { error: "Tindakan tidak dikenali." });
    const payload = {};
    for (const field of acceptedFields) payload[field] = body[field];
    if (body.id !== undefined) payload.id = body.id;
    if (typeof payload.name !== "string" || !payload.name.trim() ||
        payload.name.trim().length > (body.action === "save-payer" ? 100 : 150)) {
      return reply(400, { error: "Nama wajib diisi dan tidak melebihi had." });
    }
    payload.name = payload.name.trim();

    if (body.action !== "save-payer") {
      if (typeof payload.payerId !== "string" || !uuid.test(payload.payerId) ||
          !validDate(payload.startsOn) || !validDate(payload.endsOn) ||
          (payload.startsOn && payload.endsOn && payload.endsOn < payload.startsOn)) {
        return reply(400, { error: "Pembayar atau julat tarikh tidak sah." });
      }
      if (body.action === "save-reward-plan" &&
          (!Array.isArray(payload.catalogPlanIds) || payload.catalogPlanIds.length > 100 ||
           payload.catalogPlanIds.some((id) => typeof id !== "string" || !uuid.test(id)) ||
           new Set(payload.catalogPlanIds).size !== payload.catalogPlanIds.length)) {
        return reply(400, { error: "Senarai Katalog Plan tidak sah." });
      }
    }
    if (payload.id !== undefined && (typeof payload.id !== "string" || !uuid.test(payload.id))) {
      return reply(400, { error: "ID rekod tidak sah." });
    }

    const mutation = await fetcher(`${url}/rest/v1/rpc/manage_catalog_record`, {
      method: "POST",
      headers: { ...apiHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ p_action: body.action, p_payload: payload, p_actor_id: user.id }),
    });
    if (!mutation.ok) {
      const detail = await responseJson(mutation);
      if (detail?.code === "23505") return reply(409, { error: "Nama ini sudah digunakan." });
      if (detail?.code === "23503") return reply(400, { error: "Semak pembayar dan Katalog Plan yang dipilih." });
      if (detail?.code === "P0002") return reply(404, { error: "Rekod tidak ditemui." });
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
