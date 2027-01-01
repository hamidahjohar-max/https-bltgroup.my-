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
const purchaseRoles = ["master_admin", "super_admin", "campaign_admin", "data_admin"];
const purchaseCheckRoles = ["master_admin", "super_admin"];
const purchaseStatuses = ["AKTIF", "BATAL", "DIPERIKSA"];
const receiptTypes = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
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
      const purchasesReady = await fetcher(`${url}/rest/v1/rpc/admin_member_purchases_ready`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
      });
      return reply(200, {
        members: ready.ok && await json(ready) === true,
        purchases: purchasesReady.ok && await json(purchasesReady) === true,
      });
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
    } else if (body.action === "purchase-list") {
      if (!purchaseCheckRoles.includes(admins[0].role)) {
        return reply(403, { error: "Hanya Master dan Super Admin boleh menyemak pembelian." });
      }
      if (typeof body.reference !== "string" || body.reference.length > 80) {
        return reply(400, { error: "No. Rujukan tidak sah." });
      }
      payload = { reference: body.reference.trim() };
    } else if (body.action === "purchase-get") {
      if (!purchaseCheckRoles.includes(admins[0].role)) {
        return reply(403, { error: "Hanya Master dan Super Admin boleh menyemak pembelian." });
      }
      if (typeof body.id !== "string" || !uuid.test(body.id)) return reply(400, { error: "ID pembelian tidak sah." });
      payload = { id: body.id };
    } else if (body.action === "purchase-set-status") {
      if (!purchaseCheckRoles.includes(admins[0].role)) {
        return reply(403, { error: "Hanya Master dan Super Admin boleh menukar status pembelian." });
      }
      if (typeof body.id !== "string" || !uuid.test(body.id) ||
          !purchaseStatuses.includes(body.status)) {
        return reply(400, { error: "ID atau status pembelian tidak sah." });
      }
      payload = { id: body.id, status: body.status };
    } else if (body.action === "purchase-save") {
      if (!purchaseRoles.includes(admins[0].role)) {
        return reply(403, { error: "Anda tidak mempunyai akses untuk key-in pembelian." });
      }
      if (!body.purchase || typeof body.purchase !== "object" || Array.isArray(body.purchase)) {
        return reply(400, { error: "Maklumat pembelian tidak sah." });
      }
      const purchase = body.purchase;
      if (typeof purchase.memberId !== "string" || !uuid.test(purchase.memberId) ||
          typeof purchase.planId !== "string" || !uuid.test(purchase.planId) ||
          typeof purchase.reference !== "string" || !purchase.reference.trim() ||
          purchase.reference.trim().length > 80 ||
          typeof purchase.amount !== "string" ||
          !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(purchase.amount) ||
          Number(purchase.amount.replaceAll(",", "")) <= 0 ||
          typeof purchase.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(purchase.date) ||
          typeof purchase.note !== "string" || purchase.note.length > 500 ||
          !["AKTIF", "BATAL", "DIPERIKSA"].includes(purchase.status || "AKTIF")) {
        return reply(400, { error: "Maklumat pembelian tidak sah." });
      }
      if (purchase.noReceipt && !purchaseCheckRoles.includes(admins[0].role)) {
        return reply(403, { error: "Simpan tanpa resit hanya untuk Master atau Super Admin." });
      }
      if ((purchase.status || "AKTIF") !== "AKTIF" &&
          !purchaseCheckRoles.includes(admins[0].role)) {
        return reply(403, { error: "Hanya Master atau Super Admin boleh menetapkan status Batal atau Diperiksa." });
      }
      const noReceipt = purchase.noReceipt === true;
      if (!noReceipt) {
        if (typeof purchase.receiptBase64 !== "string" || !purchase.receiptBase64 ||
            typeof purchase.receiptMime !== "string" || !receiptTypes[purchase.receiptMime] ||
            typeof purchase.receiptName !== "string" || !purchase.receiptName ||
            purchase.receiptName.length > 255) {
          return reply(400, { error: "Lampiran resit tidak sah." });
        }
      }
      payload = {
        member_id: purchase.memberId,
        catalog_plan_id: purchase.planId,
        reference_no: purchase.reference.trim(),
        amount: purchase.amount,
        purchase_date: purchase.date,
        note: purchase.note.trim(),
        status: purchase.status || "AKTIF",
        no_receipt: noReceipt,
        receipt_path: "",
        receipt_name: noReceipt ? "" : purchase.receiptName,
      };
      if (typeof purchase.id === "string" && uuid.test(purchase.id)) payload.id = purchase.id;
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
    let receiptPath = null;
    const purchaseSave = body.action === "purchase-save";
    const purchaseAction = ["purchase-save", "purchase-list", "purchase-get", "purchase-set-status"].includes(body.action);
    let response;
    if (purchaseSave && !payload.no_receipt) {
      const safeReference = payload.reference_no.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
      receiptPath = `purchases/${payload.member_id}/${crypto.randomUUID()}_${safeReference}${receiptTypes[body.purchase.receiptMime]}`;
      let bytes;
      try {
        bytes = Uint8Array.from(atob(body.purchase.receiptBase64), (character) => character.charCodeAt(0));
      } catch {
        return reply(400, { error: "Fail resit tidak dapat dibaca." });
      }
      if (!bytes.length || bytes.length > 10 * 1024 * 1024) {
        return reply(400, { error: "Fail resit mesti antara 1 byte dan 10 MB." });
      }
      const upload = await fetcher(`${url}/storage/v1/object/member-purchase-receipts/${receiptPath}`, {
        method: "PUT",
        headers: {
          ...headers,
          "Content-Type": body.purchase.receiptMime,
          "x-upsert": "false",
        },
        body: bytes,
      });
      if (!upload.ok) {
        const detail = await json(upload);
        if (detail?.statusCode === "409" || upload.status === 409) {
          return reply(409, { error: "Nama fail resit sudah digunakan. Cuba nombor rujukan lain." });
        }
        return reply(500, { error: "Resit tidak dapat dimuat naik." });
      }
      payload.receipt_path = receiptPath;
    }
    const rpcAction = purchaseAction ? "manage_member_purchase" : "manage_members";
    const rpcPayload = purchaseAction
      ? { p_action: body.action.replace(/^purchase-/, "").replace("set-status", "set-status"),
          p_actor_id: user.id, p_payload: payload }
      : { p_action: body.action, p_actor_id: user.id, p_payload: payload };
    if (purchaseSave) rpcPayload.p_action =
      typeof body.purchase.id === "string" && uuid.test(body.purchase.id) ? "update" : "create";
    if (body.action === "purchase-list") rpcPayload.p_action = "list";
    if (body.action === "purchase-get") rpcPayload.p_action = "get";
    if (body.action === "purchase-set-status") rpcPayload.p_action = "set-status";
    response = await fetcher(`${url}/rest/v1/rpc/${rpcAction}`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(rpcPayload),
    });
    if (!response.ok) {
      const detail = await json(response);
      if (receiptPath) {
        await fetcher(`${url}/storage/v1/object/member-purchase-receipts`, {
          method: "DELETE",
          headers,
          body: JSON.stringify({ prefixes: [receiptPath] }),
        }).catch(() => null);
      }
      if (detail?.code === "23505") {
        return reply(409, { error: detail.message?.includes("members_identity_no_unique")
          ? "No. KP/Pasport sudah didaftarkan."
          : detail.message?.includes("member_purchases_reference_unique")
          ? "No. Rujukan pembelian sudah digunakan."
          : "No. ID atau rujukan sudah digunakan." });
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
    if (body.action === "purchase-list") {
      if (!Array.isArray(result)) return reply(500, { error: "Senarai pembelian tidak dapat dibaca." });
      return reply(200, { purchases: result.slice(0, 50), hasMore: result.length > 50 });
    }
    if (body.action === "purchase-get") {
      if (!result || typeof result.id !== "string") return reply(404, { error: "Pembelian tidak ditemui." });
      return reply(200, result);
    }
    if (body.action === "purchase-set-status") {
      if (!result || typeof result.id !== "string") return reply(500, { error: "Status pembelian tidak dapat dibaca." });
      return reply(200, result);
    }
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
