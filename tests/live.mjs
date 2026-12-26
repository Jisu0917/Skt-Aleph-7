import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
const base = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!base || !key || !process.argv.includes("--confirm-test-users"))
  throw Error("Only run in T07 with --confirm-test-users");
const password = randomUUID() + "aB2!",
  accounts = ["A", "B"].map((alias) => ({
    alias,
    name: "test" + randomUUID().replaceAll("-", "").slice(0, 16),
    password,
  }));
const edge = "/functions/v1/study-account",
  rpc = "/rest/v1/rpc/study7_diary";
const log = [];
async function post(path, body, who, expected, label, headers = {}) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(who?.token ? { Authorization: "Bearer " + who.token } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const r = response.status === 204 ? {} : await response.json();
  if (JSON.stringify(r).includes(password))
    throw Error("Unexpected password echo");
  const msg = {
    label,
    method: "POST",
    path:
      path.split("?user_id=")[0] +
      (path.includes("?user_id=") ? "?user_id=[other]" : ""),
    body: body.op
      ? {
          op: body.op,
          target: body.data.id
            ? accounts.find((x) => x.t === body.data.id)?.alias || "fixture"
            : undefined,
        }
      : body.action || "credentials masked",
    response:
      ([
        "Session ended",
        "Not found",
        "Invalid login credentials",
        "Check observation order",
        "Change before day three",
      ].includes(r.message)
        ? r.message
        : null) ||
      (r.plans
        ? {
            plans: r.plans.length,
            tasks: r.tasks.length,
            foreignRows: r.plans
              .concat(r.tasks)
              .filter((x) => x.owner_id !== who?.uid).length,
          }
        : undefined),
    actor: who?.alias || "anonymous",
    op: body.op || body.action || "auth",
    status: response.status,
    code: r.code || r.error_code || r.error || "ok",
  };
  console.log(label, response.status, msg.code);
  if (![expected].flat().includes(response.status))
    throw Error(
      label + " " + response.status + " " + (r.message || "").slice(0, 100),
    );
  log.push(msg);
  return r;
}
const act = (w, op, data = {}, code = 200, label = op) =>
  post(rpc, { op, data }, w, code, label);
const cred = (w) => ({
  email: w.name + "@study7.invalid",
  password: w.password,
});
const login = async (w) => {
  const r = await post(
    "/auth/v1/token?grant_type=password",
    cred(w),
    null,
    200,
    "login " + w.alias,
  );
  w.token = r.access_token;
  w.uid = r.user.id;
  w.ttl = r.expires_in;
};
const [a, b] = accounts;
try {
  for (const w of accounts) {
    await post(
      edge,
      { action: "register", name: w.name, password },
      null,
      201,
      "register " + w.alias,
    );
    w.created = true;
    await login(w);
    const init = await post(edge, { action: "list" }, w, 200, "initial list");
    assert.equal(init.plans.length, 0);
    const plan = await act(w, "plan", {
      title: "test " + w.alias,
      priority: 2,
      minutes: 90,
      goal: "study",
      starts: "2026-12-01",
      ends: "2027-12-30",
    });
    w.p = plan.made;
    const st = await act(w, "task", {
      plan_id: w.p,
      title: "task " + w.alias,
      due: "2026-12-30",
      priority: 2,
      minutes: 20,
    });
    w.t = st.tasks[0].id;
  }
  if (process.env.TEST_HASH_CHECK === "1")
    await new Promise((resolve) => setTimeout(resolve, 16000));
  await post(
    edge,
    { action: "register", name: a.name, password },
    null,
    409,
    "duplicate",
  );
  for (const user of [a.name, "unknown" + a.name])
    await post(
      "/auth/v1/token?grant_type=password",
      { email: user + "@study7.invalid", password: randomUUID() },
      null,
      400,
      "invalid credentials",
    );
  await act(null, "read", {}, 401, "no login");
  for (const [w, x] of [
    [a, b],
    [b, a],
  ]) {
    const details = {
      title: "edited",
      due: "2026-12-30",
      priority: 2,
      minutes: 30,
    };
    await act(w, "getTask", { id: w.t });
    await act(w, "task", { ...details, id: w.t });
    const created = await act(w, "task", { ...details, plan_id: w.p });
    await act(w, "delete", {
      id: created.tasks.find((t) => t.id !== w.t && !t.deleted).id,
    });
    const before = await act(x, "export");
    for (const op of ["getTask", "task", "delete"])
      await act(
        w,
        op,
        { ...(op === "task" ? details : {}), id: x.t },
        404,
        w.alias + " to " + x.alias + " " + op,
      );
    await act(w, "task", { ...details, plan_id: x.p }, 404, "foreign parent");
    const after = await act(x, "export");
    assert.deepEqual(after, before);
    log.push({
      unchanged: x.alias,
      plans: after.plans.length,
      tasks: after.tasks.length,
      newRows: 0,
    });
    const mine = await act(w, "export");
    for (const place of ["query", "header", "body"]) {
      const list = await post(
        edge + (place === "query" ? "?user_id=" + x.uid : ""),
        { action: "list", ...(place === "body" ? { user_id: x.uid } : {}) },
        w,
        200,
        place,
        place === "header" ? { "x-display-user": x.uid } : {},
      );
      assert.deepEqual(mine, list);
      assert(!JSON.stringify(list).includes(x.uid));
    }
  }
  await act(a, "startTimer", { id: a.t });
  await act(a, "cancelTimer");
  await act(a, "log", {
    id: a.t,
    started: new Date(Date.now() - 3600000).toISOString(),
    ended: new Date(Date.now() - 60000).toISOString(),
    request_id: randomUUID(),
    note: "test",
  });
  const inspect = await act(a, "observe", {
    plan_id: a.p,
    question: "test",
    before_rule: "before",
  });
  const id = inspect.observations[0].id;
  await act(a, "changeRule", { id, after_rule: "after", reason: "test" }, 409);
  await act(a, "complete", { id: a.t, request_id: randomUUID() });
  const closed = await act(a, "closeDay", {
    id,
    day: inspect.server_day,
    expected: 1,
    memo: "test",
  });
  assert.equal(closed.days[0].total, 1);
  await act(
    a,
    "closeDay",
    { id, day: inspect.server_day, expected: 1, memo: "test" },
    409,
    "same day",
  );
  await act(a, "read", {}, 200, "same session before");
  await post("/auth/v1/logout?scope=global", {}, a, 204, "logout");
  await act(a, "read", {}, 401, "same session after");
  await login(a);
  const next = randomUUID() + "aA1!";
  await post(edge, { action: "change", password, next }, b, 200, "rotate");
  b.password = next;
  await act(b, "read", {}, 401, "old session after change");
  await login(b);
  console.log("JWT lifetime seconds", a.ttl);
  log.push({ ttl: a.ttl });
  console.log("checks passed");
} finally {
  for (const w of accounts.filter((w) => w.created)) {
    try {
      if (!w.token) await login(w);
      await post(
        edge,
        { action: "delete", password: w.password },
        w,
        200,
        "remove fixture " + w.alias,
      );
      await act(w, "read", {}, 401, "deleted user");
      if (w === a && b.token)
        await act(b, "read", {}, 200, "other user survives");
    } catch {
      console.log("cleanup needs attention", w.alias);
      process.exitCode = 1;
    }
  }
  mkdirSync("artifacts", { recursive: true });
  writeFileSync("artifacts/live.json", JSON.stringify(log, null, 2));
}
