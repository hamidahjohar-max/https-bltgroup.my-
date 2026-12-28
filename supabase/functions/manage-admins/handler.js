const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}
export async function handleRequest(request, env, fetcher = fetch) {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply(405, { error: "Kaedah tidak dibenarkan." });
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, ADMIN_INVITE_REDIRECT_URL: redirect } = env;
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
    const user = await userResponse.json();
    if (typeof user.id !== "string") return reply(401, { error: "Sesi tidak sah." });
    const roleResponse = await fetcher(
      `${url}/rest/v1/admin_users?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      { headers: apiHeaders },
    );
    if (!roleResponse.ok) return reply(500, { error: "Akses tidak dapat disemak." });
    const roles = await roleResponse.json();
    if (roles.length !== 1 || roles[0].role !== "master_admin") {
      return reply(403, { error: "Hanya master admin boleh mengurus admin." });
    }

    let body;
    try { body = await request.json(); } catch { return reply(400, { error: "Permintaan tidak sah." }); }
    if (!body || typeof body !== "object") return reply(400, { error: "Permintaan tidak sah." });

    if (body.action === "list") {
      const response = await fetcher(`${url}/rest/v1/admin_users?select=id,name,role&order=created_at.asc`, {
        headers: apiHeaders,
      });
      if (!response.ok) return reply(500, { error: "Senarai admin tidak dapat dimuatkan." });
      return reply(200, { admins: await response.json() });
    }

    if (body.action === "invite") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return reply(400, { error: "Masukkan nama dan emel yang sah." });
      }
      if (!redirect) return reply(500, { error: "Alamat jemputan belum dikonfigurasikan." });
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
        body: JSON.stringify({ id: invited.id, name, role: "admin" }),
      });
      if (!insert.ok) return reply(500, { error: "Jemputan dihantar tetapi akses admin gagal disimpan. Semak akaun dalam Supabase." });
      return reply(200, { ok: true });
    }

    if (body.action === "remove") {
      if (typeof body.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)) {
        return reply(400, { error: "ID admin tidak sah." });
      }
      const response = await fetcher(
        `${url}/rest/v1/admin_users?id=eq.${encodeURIComponent(body.id)}&role=eq.admin`,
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
