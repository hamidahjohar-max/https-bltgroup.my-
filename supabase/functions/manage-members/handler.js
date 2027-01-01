const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const roles = ["master_admin", "super_admin", "campaign_admin", "data_admin", "finance_controller"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const lengths = {
  member_no: 50, name: 150, identity_no: 50, phone: 50, email: 254,
  bank: 100, account_no: 80, heir_name: 150, heir_identity_no: 50, heir_phone: 50,
};
function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
async function json(response) {
  try { return await response.json(); } catch { return null; }
}

export async function handleRequest(request, env, fetcher = fetch) {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply(405, { error: "Kaedah tidak dibenarkan." });
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = env;
  if (!url || !key) return reply(500, { error: "Pelayan belum dikonfigurasikan." });
  const authorization = request.headers.get("Authorization");
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return reply(401, { error: "Sila log masuk semula." });
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  try {
    const userResponse = await fetcher(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: authorization },
    });
    if (!userResponse.ok) return reply(401, { error: "Sesi tidak sah. Sila log masuk semula." });
    const user = await json(userResponse);
    if (!uuid.test(user?.id || "")) return reply(401, { error: "Sesi tidak sah." });
    const roleResponse = await fetcher(
      `${url}/rest/v1/admin_users?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      { headers },
    );
    if (!roleResponse.ok) return reply(500, { error: "Akses tidak dapat disemak." });
    const admins = await json(roleResponse);
    if (!Array.isArray(admins) || admins.length !== 1 || !roles.includes(admins[0].role)) {
      return reply(403, { error: "Anda tidak mempunyai akses kepada maklumat ahli." });
    }
    let body;
    try { body = await request.json(); } catch { return reply(400, { error: "Permintaan tidak sah." }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, { error: "Permintaan tidak sah." });
    if (body.action === "capabilities") {
      const ready = await fetcher(`${url}/rest/v1/rpc/admin_members_ready`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
      });
      return reply(200, { members: ready.ok && await json(ready) === true });
    }
    let payload;
    if (body.action === "list") {
      if (typeof body.search !== "string" || body.search.length > 150 ||
          !Number.isInteger(body.offset) || body.offset < 0 || body.offset > 1000000) {
        return reply(400, { error: "Carian tidak sah." });
      }
      payload = { search: body.search.trim(), offset: body.offset };
    } else if (body.action === "get") {
      if (typeof body.id !== "string" || !uuid.test(body.id)) return reply(400, { error: "ID ahli tidak sah." });
      payload = { id: body.id };
    } else if (body.action === "save") {
      if (!["master_admin", "super_admin"].includes(admins[0].role)) {
        return reply(403, { error: "Hanya Master dan Super Admin boleh mengurus ahli." });
      }
      if (!body.member || typeof body.member !== "object" || Array.isArray(body.member)) {
        return reply(400, { error: "Maklumat ahli tidak sah." });
      }
      payload = {};
      for (const [field, max] of Object.entries(lengths)) {
        const value = body.member[field] ?? "";
        if (typeof value !== "string" || value.trim().length > max) {
          return reply(400, { error: "Semak panjang maklumat ahli." });
        }
        payload[field] = value.trim();
      }
      if (!payload.name || !/[a-zA-Z0-9]/.test(payload.identity_no) ||
          !["AKTIF", "ARWAH"].includes(body.member.status) ||
          !["", "SIMPANAN", "SEMASA", "BERSAMA"].includes(body.member.account_type)) {
        return reply(400, { error: "Nama, No. KP/Pasport, status atau jenis akaun tidak sah." });
      }
      payload.status = body.member.status;
      payload.account_type = body.member.account_type;
      if (body.member.id !== undefined) {
        if (typeof body.member.id !== "string" || !uuid.test(body.member.id) || !payload.member_no) {
          return reply(400, { error: "ID ahli tidak sah." });
        }
        payload.id = body.member.id;
      }
    } else {
      return reply(400, { error: "Tindakan tidak dikenali." });
    }
    const response = await fetcher(`${url}/rest/v1/rpc/manage_members`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ p_action: body.action, p_actor_id: user.id, p_payload: payload }),
    });
    if (!response.ok) {
      const detail = await json(response);
      if (detail?.code === "23505") {
        return reply(409, { error: detail.message?.includes("members_identity_no_unique")
          ? "No. KP/Pasport sudah didaftarkan."
          : "No. ID ahli sudah digunakan." });
      }
      if (detail?.code === "P0002") return reply(404, { error: "Ahli tidak ditemui." });
      if (detail?.code === "42501") return reply(403, { error: "Anda tidak mempunyai kebenaran." });
      if (["22023", "22P02", "23502", "23514"].includes(detail?.code)) {
        return reply(400, { error: "Maklumat ahli tidak sah." });
      }
      if (detail?.code === "PGRST202") return reply(503, { error: "Modul ahli belum disediakan." });
      console.error("manage-members database request failed:", detail?.code || response.status);
      return reply(500, { error: "Maklumat ahli tidak dapat diproses." });
    }
    const result = await json(response);
    if (body.action === "list") {
      if (!Array.isArray(result)) return reply(500, { error: "Senarai ahli tidak dapat dibaca." });
      return reply(200, { members: result.slice(0, 50), hasMore: result.length > 50 });
    }
    if (!result || typeof result.id !== "string") return reply(500, { error: "Maklumat ahli tidak dapat dibaca." });
    return reply(200, result);
  } catch (error) {
    console.error("manage-members request failed:", error?.name || "Error");
    return reply(500, { error: "Pelayan tidak dapat memproses permintaan. Sila cuba lagi." });
  }
}
