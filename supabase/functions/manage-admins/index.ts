import { handleRequest } from "./handler.js";

Deno.serve((request) => handleRequest(request, {
  SUPABASE_URL: Deno.env.get("SUPABASE_URL"),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  ADMIN_INVITE_REDIRECT_URL: Deno.env.get("ADMIN_INVITE_REDIRECT_URL"),
}));
