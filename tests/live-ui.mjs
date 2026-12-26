import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { migrate, rpc } from "../lib/local.mjs";
if (!process.argv.includes("--confirm-test-users"))
  throw Error("Provide --confirm-test-users for the dedicated T07 deployment");
const root = "https://jisu0917.github.io/Skt-Aleph-7/";
const api = process.env.SUPABASE_URL;
const username = "uitest" + randomUUID().slice(0, 8),
  password = randomUUID() + "aB2!";
const db = new PGlite();
await migrate(db);
const initial = await rpc(db);
const plan = initial.plans[0];
await rpc(db, "plan", { ...plan, title: "학습 계획 테스트" });
const fixture = await rpc(db, "next", {
  plan_id: plan.id,
  starts: "2026-12-31",
  ends: "2027-01-21",
  title: "다음 주",
  priority: 2,
  goal: "test",
  minutes: 50,
  improvement: "복습",
});
fixture.plans.push({ id: randomUUID(), title: "[모의] 제외" });
await db.close();
mkdirSync("artifacts", { recursive: true });
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1366, height: 790 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.name));
let privateCalls = 0;
page.on("request", (r) => {
  if (r.url().startsWith(api)) privateCalls++;
});
page.on("dialog", (d) => d.accept());
const shot = (name) => page.screenshot({ path: "artifacts/" + name + ".png" });
const btn = (name) => page.getByRole("button", { name, exact: true });
const click = async (name) => btn(name).click();
const login = async () => {
  await page.locator("input[name=name]").fill(username);
  await page.locator("input[name=password]").fill(password);
  await click("로그인");
  await btn("로그아웃").waitFor();
};
const fit = async (width) => {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 790 });
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
};
let created = false;
page.setDefaultTimeout(15000);
try {
  const response = await page.goto(root, { waitUntil: "networkidle" });
  assert.equal(response.status(), 200);
  await btn("로그인").waitFor();
  assert.equal(privateCalls, 0);
  await fit(1366);
  await shot("login");
  await fit(375);
  await shot("mobile");
  console.log("Login page public & no private requests");
  await click("회원가입");
  await page.locator("input[name=name]").fill(username);
  await page.locator("input[name=password]").fill(password);
  await page.locator("input[name=repeat]").fill(password);
  await click("가입하기");
  await page.getByText(/가입이 완료/).waitFor();
  created = true;
  await login();
  console.log("signup and login ok");
  await click("6번 JSON 불러오기");
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "t06.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(fixture)),
    });
  await page.locator('select[aria-label="계획 선택"]').waitFor();
  await page.locator('select[aria-label="계획 선택"]').selectOption(plan.id);
  await fit(375);
  await shot("board-mobile");
  await fit(1366);
  await shot("board");
  const downloadPromise = page.waitForEvent("download");
  await click("전체 내보내기");
  const dl = await downloadPromise;
  const snapshot = JSON.parse(readFileSync(await dl.path(), "utf8"));
  assert.equal(snapshot.plans.length, 2);
  assert.equal(snapshot.tasks.length, 7);
  assert.equal(snapshot.reviews.length, 1);
  assert.equal(snapshot.versions.length, 1);
  assert(!JSON.stringify(snapshot).includes(password));
  console.log("T06 import filtered and export checked");
  await click("5일 관찰");
  await click("5일 관찰 시작");
  await page.getByText(/1일차 · 오늘 완료/).waitFor();
  await click("학습 보드");
  await click(initial.tasks[0].title + " 완료");
  await btn(initial.tasks[0].title + " 완료 취소").waitFor();
  await click("5일 관찰");
  await page.getByText(/오늘 완료 1개/).waitFor();
  await page.locator("textarea[name=memo]").fill("시험 계정 검증용");
  await click("1일차 마감");
  await page.getByText(/오늘 기록을 마감/).waitFor();
  await shot("observe");
  await fit(375);
  await page.reload({ waitUntil: "networkidle" });
  await btn("로그인").waitFor();
  await login();
  await click("5일 관찰");
  await page.getByText(/오늘 기록을 마감/).waitFor();
  await click("로그아웃");
  await btn("로그인").waitFor();
  assert.equal(await page.getByText("시험 계정 검증용").count(), 0);
  assert.deepEqual(errors, []);
  console.log("observation, reload, login, logout ok");
} catch (e) {
  console.log(
    "UI failed",
    e.name,
    e.message.replaceAll(password, "***").slice(0, 380),
  );
  await shot("ui-error");
  process.exitCode = 1;
} finally {
  await browser.close();
  if (created) {
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    const auth = await fetch(api + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: username + "@study7.invalid", password }),
    });
    const { access_token } = await auth.json();
    assert(access_token);
    const result = await fetch(api + "/functions/v1/study-account", {
      method: "POST",
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        Authorization: "Bearer " + access_token,
      },
      body: JSON.stringify({ action: "delete", password }),
    });
    assert.equal(result.status, 200);
    console.log("temporary UI account removed");
  }
}
