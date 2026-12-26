// Public signup is restricted to app usernames. All private operations verify the user session.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
const url = Deno.env.get("SUPABASE_URL")!;
const adminKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const options = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
};
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, x-display-user",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "cache-control": "no-store",
};
const send = (value: unknown, status = 200) =>
  Response.json(value, { status, headers });
const denied = () => send({ error: "Unauthorized" }, 401);
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return send({}, 405);
  try {
    if (Number(req.headers.get("content-length")) > 4096) return send({}, 413);
    const body = await req.json();
    const admin = createClient(url, adminKey, options);
    if (body.action === "register") {
      const name = String(body.name).trim().toLowerCase();
      if (
        !/^[a-z][a-z0-9_]{3,23}$/.test(name) ||
        typeof body.password !== "string" ||
        body.password.length < 10 ||
        new TextEncoder().encode(body.password).length > 72
      )
        return send({ error: "Invalid details" }, 400);
      const ip = (req.headers.get("x-forwarded-for") || "shared")
        .split(",")[0]
        .trim();
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(ip + adminKey),
      );
      const k = Array.from(new Uint8Array(bytes)).slice(0, 16).join("-");
      const { data: allowed, error: dbError } = await admin.rpc(
        "study7_register_budget",
        { k },
      );
      if (dbError) return send({ error: "Unavailable" }, 503);
      if (!allowed) return send({ error: "Try later" }, 429);
      const { error } = await admin.auth.admin.createUser({
        email: name + "@study7.invalid",
        email_confirm: true,
        password: body.password,
      });
      if (error)
        return send(
          { error: "Registration failed" },
          error.status === 422 || error.status === 400 ? 409 : 503,
        );
      return send({ created: true }, 201);
    }
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return denied();
    const client = createClient(url, publicKey, {
      ...options,
      global: { headers: { Authorization: auth } },
    });
    const { data: state, error } = await client.rpc("study7_diary", {
      op: "read",
      data: {},
    });
    if (error)
      return error.code === "PT401" ||
        error.code === "42501" ||
        error.code.startsWith("PGRST3")
        ? denied()
        : send({ error: "Unavailable" }, 503);
    if (body.action === "list") return send(state);
    if (body.action !== "delete" && body.action !== "change")
      return send({}, 400);
    const {
      data: { user },
    } = await client.auth.getUser(auth.slice(7));
    if (!user?.email || typeof body.password !== "string") return denied();
    const proof = createClient(url, publicKey, options);
    const { data: verified, error: bad } = await proof.auth.signInWithPassword({
      email: user.email,
      password: body.password,
    });
    if (bad || verified.user?.id !== user.id) return denied();
    if (body.action === "delete") {
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) {
        await proof.auth.signOut({ scope: "local" });
        return send({}, 503);
      }
    } else {
      if (
        typeof body.next !== "string" ||
        body.next === body.password ||
        body.next.length < 10 ||
        new TextEncoder().encode(body.next).length > 72
      ) {
        await proof.auth.signOut({ scope: "local" });
        return send({}, 400);
      }
      const { error } = await proof.auth.updateUser({ password: body.next });
      await proof.auth.signOut({ scope: error ? "local" : "global" });
      if (error) return send({}, 400);
    }
    return send({ ok: true });
  } catch {
    return send({ error: "Request failed" }, 400);
  }
});
