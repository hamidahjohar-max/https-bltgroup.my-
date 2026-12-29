const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const assignableRoles = ["super_admin", "campaign_admin", "data_admin", "finance_controller"];
const roleLimits = { super_admin: 4, campaign_admin: 1, data_admin: 5, finance_controller: 2 };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const passcodeRoles = ["master_admin", "super_admin"];

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}
async function authEmail(url, headers, id, fetcher) {
  const response = await fetcher(`${url}/auth/v1/admin/users/${encodeURIComponent(id)}`, { headers });
  if (!response.ok) throw new Error("Unable to read admin account");
  return (await response.json()).email;
}

function sendRecovery(url, headers, email, redirect, captchaToken, fetcher) {
  return fetcher(`${url}/auth/v1/recover?redirect_to=${encodeURIComponent(redirect)}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ email, gotrue_meta_security: { captcha_token: captchaToken } }),
  });
}

export async function handleRequest(request, env, fetcher = fetch) {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply(405, { error: "Kaedah tidak dibenarkan." });
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, ADMIN_INVITE_REDIRECT_URL: redirect } = env;
  if (!url || !key) return reply(500, { error: "Pelayan belum dikonfigurasikan." });

  let body;
  try { body = await request.json(); } catch { body = null; }
  const apiHeaders = { apikey: key, Authorization: `Bearer ${key}` };

  const authorization = request.headers.get("Authorization");
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
    return reply(401, { error: "Sila log masuk semula." });
  }
  try {
    const userResponse = await fetcher(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: authorization },
    });
    if (!userResponse.ok) return reply(401, { error: "Sesi tidak sah. Sila log masuk semula." });
    const user = await userResponse.json();
    if (typeof user.id !== "string") return reply(401, { error: "Sesi tidak sah." });
    const roleResponse = await fetcher(
      `${url}/rest/v1/admin_users?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      { headers: apiHeaders },
    );
    if (!roleResponse.ok) return reply(500, { error: "Akses tidak dapat disemak." });
    const roles = await roleResponse.json();
    const role = roles.length === 1 ? roles[0].role : null;
    if (!passcodeRoles.includes(role)) {
      return reply(403, { error: "Hanya master dan super admin dibenarkan." });
    }
    if (!body || typeof body !== "object") return reply(400, { error: "Permintaan tidak sah." });
    if (role !== "master_admin" && !["list", "reset-passcode"].includes(body.action)) {
      return reply(403, { error: "Hanya master admin boleh mengurus admin." });
    }

    if (body.action === "reset-passcode") {
      if (typeof body.id !== "string" || !uuid.test(body.id)) return reply(400, { error: "ID admin tidak sah." });
      if (typeof body.captchaToken !== "string" || !body.captchaToken.trim() || body.captchaToken.length > 2048) {
        return reply(400, { error: "Sila lengkapkan semakan keselamatan." });
      }
      if (!redirect) return reply(500, { error: "Alamat reset belum dikonfigurasikan." });
      const target = await fetcher(
        `${url}/rest/v1/admin_users?select=role&id=eq.${encodeURIComponent(body.id)}&limit=1`,
        { headers: apiHeaders },
      );
      if (!target.ok) return reply(500, { error: "Admin tidak dapat disemak." });
      const targets = await target.json();
      if (targets.length !== 1) return reply(404, { error: "Admin tidak ditemui." });
      if (targets[0].role === "master_admin" && role !== "master_admin") {
        return reply(403, { error: "Hanya master boleh reset paskod master." });
      }
      const email = await authEmail(url, apiHeaders, body.id, fetcher);
      const sent = await sendRecovery(url, apiHeaders, email, redirect, body.captchaToken, fetcher);
      if (!sent.ok) return reply(502, { error: "E-mel reset gagal dihantar. Cuba lagi sebentar." });
      return reply(200, { ok: true });
    }

    if (body.action === "list") {
      const response = await fetcher(`${url}/rest/v1/admin_users?select=id,name,role&order=created_at.asc`, {
        headers: apiHeaders,
      });
      if (!response.ok) return reply(500, { error: "Senarai admin tidak dapat dimuatkan." });
      return reply(200, { admins: await response.json() });
    }

    if (["capabilities", "invite", "set-role"].includes(body.action)) {
      const ready = await fetcher(`${url}/rest/v1/rpc/admin_roles_ready`, {
        method: "POST",
        headers: { ...apiHeaders, "Content-Type": "application/json" },
        body: "{}",
      });
      if (!ready.ok || await ready.json() !== true) {
        return reply(503, { error: "Pengurusan peranan belum disediakan pada pangkalan data." });
      }
      if (body.action === "capabilities") return reply(200, { roles: true });
    }

    if (body.action === "invite") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          !assignableRoles.includes(body.role)) {
        return reply(400, { error: "Masukkan nama, emel dan peranan yang sah." });
      }
      if (!redirect) return reply(500, { error: "Alamat jemputan belum dikonfigurasikan." });
      const countResponse = await fetcher(
        `${url}/rest/v1/admin_users?select=id&role=eq.${encodeURIComponent(body.role)}`,
        { headers: apiHeaders },
      );
      if (!countResponse.ok) return reply(500, { error: "Had peranan tidak dapat disemak." });
      if ((await countResponse.json()).length >= roleLimits[body.role]) {
        return reply(409, { error: "Had untuk peranan ini telah penuh." });
      }
      const inviteResponse = await fetcher(`${url}/auth/v1/invite?redirect_to=${encodeURIComponent(redirect)}`, {
        method: "POST",
        headers: { ...apiHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!inviteResponse.ok) {
        return reply(400, { error: "Jemputan gagal. Semak emel, tetapan penghantaran emel atau sama ada akaun sudah wujud." });
      }
      const invited = await inviteResponse.json();
      if (typeof invited.id !== "string") return reply(500, { error: "Jemputan dihantar tetapi akaun tidak dapat disahkan. Semak Authentication dalam Supabase." });
      const insert = await fetcher(`${url}/rest/v1/admin_users`, {
        method: "POST",
        headers: { ...apiHeaders, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ id: invited.id, name, role: body.role }),
      });
      if (!insert.ok) return reply(500, { error: "Jemputan dihantar tetapi akses admin gagal disimpan. Semak had peranan dan akaun dalam Supabase." });
      return reply(200, { ok: true });
    }

    if (body.action === "set-role") {
      if (typeof body.id !== "string" || !uuid.test(body.id) || !assignableRoles.includes(body.role)) {
        return reply(400, { error: "ID atau peranan tidak sah." });
      }
      const response = await fetcher(
        `${url}/rest/v1/admin_users?id=eq.${encodeURIComponent(body.id)}&role=neq.master_admin`,
        {
          method: "PATCH",
          headers: { ...apiHeaders, "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ role: body.role }),
        },
      );
      if (!response.ok) {
        const detail = await response.json();
        if (detail.message === "ADMIN_ROLE_LIMIT_REACHED") return reply(409, { error: "Had untuk peranan ini telah penuh." });
        return reply(500, { error: "Peranan admin tidak dapat disimpan." });
      }
      const updated = await response.json();
      if (updated.length !== 1) return reply(404, { error: "Admin tidak ditemui atau ialah master admin." });
      return reply(200, { ok: true });
    }

    if (body.action === "remove") {
      if (typeof body.id !== "string" || !uuid.test(body.id)) {
        return reply(400, { error: "ID admin tidak sah." });
      }
      const response = await fetcher(
        `${url}/rest/v1/admin_users?id=eq.${encodeURIComponent(body.id)}&role=neq.master_admin`,
        { method: "DELETE", headers: { ...apiHeaders, Prefer: "return=representation" } },
      );
      if (!response.ok) return reply(500, { error: "Akses admin tidak dapat dibuang." });
      const deleted = await response.json();
      if (deleted.length !== 1) return reply(404, { error: "Admin tidak ditemui atau ialah master admin." });
      return reply(200, { ok: true });
    }
    return reply(400, { error: "Tindakan tidak dikenali." });
  } catch (error) {
    console.error("manage-admins request failed:", error);
    return reply(500, { error: "Pelayan tidak dapat memproses permintaan. Sila cuba lagi." });
  }
}
