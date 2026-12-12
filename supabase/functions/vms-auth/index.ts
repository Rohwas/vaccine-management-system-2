import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-vms-bootstrap",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function normaliseUsername(value: unknown) { return String(value ?? "").trim().toLowerCase(); }
function validUsername(value: string) { return /^[a-z0-9._-]{3,32}$/.test(value); }
function validPin(value: unknown): value is string { return typeof value === "string" && /^[0-9]{4}$/.test(value); }
function base64url(bytes: Uint8Array) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function authPassword(username: string, pin: string, pepper: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(username + ":" + pin + ":vms-login-v1"));
  return "Vms!" + base64url(new Uint8Array(sig)) + "9#";
}
async function syntheticEmail(username: string) { return "u-" + await sha256(username) + "@login.vms.invalid"; }
function getBearer(req: Request) {
  const value = req.headers.get("authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7) : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const pepper = Deno.env.get("VMS_AUTH_PEPPER");
  const bootstrapSecret = Deno.env.get("VMS_BOOTSTRAP_SECRET");
  if (!url || !serviceKey || !pepper || !bootstrapSecret) {
    return reply({ error: "Server setup is incomplete. Ask the administrator to finish VMS authentication setup." }, 503);
  }
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const body = await req.json();
    const action = String(body.action || "");
    const username = normaliseUsername(body.username);
    const pin = body.pin;

    if (action === "bootstrap_admin") {
      const supplied = req.headers.get("x-vms-bootstrap") || "";
      if (supplied.length !== bootstrapSecret.length || supplied !== bootstrapSecret) {
        return reply({ error: "Initial setup authorization failed." }, 403);
      }
      const { count, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true });
      if (countError) throw countError;
      if ((count ?? 0) !== 0) return reply({ error: "Initial administrator has already been created." }, 409);
      if (username !== "rohan" || !validPin(pin)) return reply({ error: "Use the agreed admin username Rohan and a four-digit PIN." }, 400);
      const email = await syntheticEmail(username);
      const password = await authPassword(username, pin, pepper);
      const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username } });
      if (createError || !created.user) throw createError || new Error("Could not create administrator.");
      const { error: profileError } = await admin.from("profiles").insert({
        id: created.user.id, username: "rohan", display_name: "Rohan", role: "admin", active: true,
      });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw profileError;
      }
      return reply({ ok: true, message: "Administrator created. You can now sign in with username Rohan." });
    }

    if (action === "login") {
      if (!validUsername(username) || !validPin(pin)) return reply({ error: "Enter a valid username and four-digit PIN." }, 400);
      const ip = req.headers.get("cf-connecting-ip") || "unknown";
      const attemptKey = await sha256("ip|" + ip + "|" + username);
      const accountAttemptKey = await sha256("account|" + username);
      const [ipLock, accountLock] = await Promise.all([
        admin.rpc("vms_auth_is_locked", { p_attempt_key: attemptKey }),
        admin.rpc("vms_auth_is_locked", { p_attempt_key: accountAttemptKey }),
      ]);
      if (ipLock.error) throw ipLock.error;
      if (accountLock.error) throw accountLock.error;
      if (ipLock.data === true || accountLock.data === true) {
        return reply({ error: "Too many incorrect attempts. Please wait before trying again." }, 429);
      }
      const { data: profile, error: profileError } = await admin.from("profiles")
        .select("id, username, display_name, role, cvd, staff_name, active")
        .eq("username", username).maybeSingle();
      if (profileError) throw profileError;
      if (!profile || !profile.active) {
        await Promise.all([
          admin.rpc("vms_auth_record_failure", { p_attempt_key: attemptKey }),
          admin.rpc("vms_auth_record_account_failure", { p_attempt_key: accountAttemptKey }),
        ]);
        return reply({ error: "Incorrect username or PIN, or account is inactive." }, 401);
      }
      const email = await syntheticEmail(username);
      const password = await authPassword(username, pin, pepper);
      const { data: signedIn, error: signInError } = await admin.auth.signInWithPassword({ email, password });
      if (signInError || !signedIn.session) {
        await Promise.all([
          admin.rpc("vms_auth_record_failure", { p_attempt_key: attemptKey }),
          admin.rpc("vms_auth_record_account_failure", { p_attempt_key: accountAttemptKey }),
        ]);
        return reply({ error: "Incorrect username or PIN." }, 401);
      }
      await Promise.all([
        admin.rpc("vms_auth_clear_failures", { p_attempt_key: attemptKey }),
        admin.rpc("vms_auth_clear_failures", { p_attempt_key: accountAttemptKey }),
      ]);
      return reply({ ok: true, session: signedIn.session, profile });
    }

    const token = getBearer(req);
    if (!token) return reply({ error: "Please sign in first." }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Your session has expired. Please sign in again." }, 401);
    const { data: actor, error: actorError } = await admin.from("profiles")
      .select("id, role, active").eq("id", authData.user.id).maybeSingle();
    if (actorError) throw actorError;
    if (!actor || !actor.active || actor.role !== "admin") return reply({ error: "Only the active administrator can manage staff accounts." }, 403);

    if (action === "list_staff") {
      const { data, error } = await admin.from("profiles")
        .select("id, username, display_name, role, cvd, staff_name, active, created_at")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return reply({ ok: true, accounts: data || [] });
    }
    if (action === "create_staff") {
      const displayName = String(body.display_name || "").trim();
      const cvd = String(body.cvd || "").trim();
      const staffName = String(body.staff_name || "").trim();
      if (!validUsername(username) || !validPin(pin) || !displayName || !cvd || !staffName) {
        return reply({ error: "Enter username, four-digit PIN, CVD and staff name." }, 400);
      }
      const { data: existingCvd, error: cvdError } = await admin.from("cvds").select("name").eq("name", cvd).maybeSingle();
      if (cvdError) throw cvdError;
      if (!existingCvd) return reply({ error: "Select a valid CVD / hospital." }, 400);
      const email = await syntheticEmail(username);
      const password = await authPassword(username, pin, pepper);
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { username, display_name: displayName },
      });
      if (createError || !created.user) throw createError || new Error("Could not create staff account.");
      const { error: profileError } = await admin.from("profiles").insert({
        id: created.user.id, username, display_name: displayName, role: "staff", cvd, staff_name: staffName, active: true,
      });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw profileError;
      }
      return reply({ ok: true, message: "Staff account created." });
    }
    if (action === "update_staff") {
      const displayName = String(body.display_name || "").trim();
      const cvd = String(body.cvd || "").trim();
      const staffName = String(body.staff_name || "").trim();
      if (!validUsername(username) || !displayName || !cvd || !staffName) {
        return reply({ error: "Enter the account username, display name, CVD and staff name." }, 400);
      }
      const { data: existingCvd, error: cvdError } = await admin.from("cvds").select("name").eq("name", cvd).maybeSingle();
      if (cvdError) throw cvdError;
      if (!existingCvd) return reply({ error: "Select a valid CVD / hospital." }, 400);
      const { data: target, error: targetError } = await admin.from("profiles")
        .select("id, role").eq("username", username).maybeSingle();
      if (targetError) throw targetError;
      if (!target || target.role !== "staff") return reply({ error: "Staff account not found." }, 404);
      const { error } = await admin.from("profiles").update({
        display_name: displayName, staff_name: staffName, cvd,
      }).eq("id", target.id);
      if (error) throw error;
      return reply({ ok: true, message: "Staff account details updated." });
    }
    if (action === "set_pin") {
      if (!validUsername(username) || !validPin(pin)) return reply({ error: "Enter the account username and a new four-digit PIN." }, 400);
      const { data: target, error: targetError } = await admin.from("profiles").select("id, username").eq("username", username).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return reply({ error: "Account not found." }, 404);
      const password = await authPassword(username, pin, pepper);
      const { error } = await admin.auth.admin.updateUserById(target.id, { password });
      if (error) throw error;
      return reply({ ok: true, message: "PIN reset successfully." });
    }
    if (action === "set_active") {
      if (!validUsername(username) || typeof body.active !== "boolean") return reply({ error: "Select an account and valid active status." }, 400);
      const { data: target, error: targetError } = await admin.from("profiles").select("id, role").eq("username", username).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return reply({ error: "Account not found." }, 404);
      if (target.role === "admin" && body.active === false) return reply({ error: "The administrator account cannot be deactivated here." }, 400);
      const { error } = await admin.from("profiles").update({ active: body.active }).eq("id", target.id);
      if (error) throw error;
      return reply({ ok: true, message: body.active ? "Account activated." : "Account deactivated." });
    }
    return reply({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("VMS authentication request failed:", error instanceof Error ? error.message : "unknown error");
    return reply({ error: "The request could not be completed. Check the account details and try again." }, 500);
  }
});