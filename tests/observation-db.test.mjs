import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { statistics } from "../lib/observe.mjs";
// Local synthetic dates only. No credentials, HTTP calls or writes to Supabase.
test("T07 private SQL: five different days with a single change, no backfill", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const uid = randomUUID(),
    sid = randomUUID();
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key,encrypted_password text);
 create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,not_after timestamptz);
 insert into auth.users values ('${uid}',null);
 insert into auth.sessions values ('${sid}','${uid}',now(),null);
 create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id','${sid}','exp',extract(epoch from now()+interval '1 hour')::bigint)$$;
 create function public.sim_time() returns timestamptz language sql as $$select current_setting('test.clock')::timestamptz$$;`);
  const sql = readFileSync(
    "supabase/migrations/20261226120038_private_diary.sql",
    "utf8",
  )
    .replaceAll("clock_timestamp()", "public.sim_time()")
    .replaceAll("default now()", "default public.sim_time()");
  await db.exec("begin;" + sql + "commit;set role authenticated;");
  const call = async (op, data = {}) =>
    (
      await db.query("select public.study7_diary($1,$2) as v", [
        op,
        JSON.stringify(data),
      ])
    ).rows[0].v;
  const clock = async (d, h) =>
    db.exec(`set test.clock='2026-12-0${d} ${h}:00:00+09';`);
  await clock(1, 8);
  const plan_id = (
    await call("plan", {
      title: "sample",
      goal: "test",
      starts: "2026-12-01",
      ends: "2026-12-07",
      minutes: 100,
      priority: 1,
    })
  ).made;
  const id = (
    await call("observe", {
      plan_id,
      question: "question",
      before_rule: "rule one",
    })
  ).observations[0].id;
  const change = () =>
    call("changeRule", {
      id,
      reason: "day one and two",
      after_rule: "rule two",
    });
  let state;
  for (const [index, expected] of [1, 2, 0, 1, 1].entries()) {
    const d = index + 1;
    await clock(d, 10);
    for (let i = 0; i < expected; i++) {
      const s = await call("task", {
        plan_id,
        title: "day" + d + i,
        priority: 1,
        due: "2026-12-05",
        minutes: 20,
      });
      const task = s.tasks.find((a) => a.title === "day" + d + i);
      await call("complete", { id: task.id, request_id: randomUUID() });
    }
    await clock(d, 15);
    const close = () =>
      call("closeDay", { id, day: "2026-12-0" + d, memo: "fixture", expected });
    state = await close();
    await assert.rejects(close(), (e) => e.code === "PT409");
    await clock(d, 18);
    if (d === 2) {
      const temp = await call("task", {
        plan_id,
        title: "blocked",
        priority: 1,
        due: "2026-12-07",
        minutes: 20,
      });
      await assert.rejects(
        call("complete", {
          id: temp.tasks.find((a) => a.title === "blocked").id,
          request_id: randomUUID(),
        }),
        (e) => e.code === "PT409",
      );
      await change();
    }
    await assert.rejects(change(), (e) => e.code === "PT409");
  }
  assert.equal(state.changes.length, 1);
  assert.equal(state.changes[0].d1, state.days[0].id);
  assert.equal(state.changes[0].d2, state.days[1].id);
  assert.deepEqual(statistics(state.days.map((d) => d.total)), {
    total: 5,
    average: 1,
    before: 1.5,
    after: 0.7,
    delta: -0.8,
  });
});
