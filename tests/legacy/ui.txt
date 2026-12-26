import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = process.env.STUDY_TEST_URL || "http://127.0.0.1:3266";
const readonly = process.argv.includes("--readonly");
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 940 },
    acceptDownloads: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
  const role = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => role(name).click();
  const save = async (name = "저장하기") => {
    await click(name);
    await page.locator("dialog").waitFor({ state: "detached" });
  };
  await page.goto(base);
  await page.locator("h1").waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  const get = async () =>
    await (await page.request.get(base + "/api/diary")).json();
  const initial = await get();
  console.log(initial.source, initial.tasks?.length);
  assert.ok(initial.tasks.length >= 7);
  await mkdir("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/board.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "artifacts/mobile.png", fullPage: true });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await page.setViewportSize({ width: 1360, height: 940 });
  await click("주간 회고");
  await page.locator(".metrics button").nth(4).click();
  await page.locator(".evidence article").first().waitFor();
  await page.screenshot({ path: "artifacts/review.png", fullPage: true });
  await click("학습 보드");
  if (!readonly) {
    assert.equal(initial.source, "로컬 PostgreSQL", "로컬 테스트 전용");
    await click("수정");
    await page.locator("[name=title]").fill("공부 계획 변경");
    await save();
    await click("이력");
    assert.ok(
      (await page.locator("dialog").innerText()).includes(
        initial.plans[0].title,
      ),
    );
    await click("닫기");
    await click("할 일 추가");
    const payload = "<script>window.bad=1</script>";
    await page.locator("[name=title]").fill(payload);
    await save();
    await page.getByLabel("검색", { exact: true }).fill("window.bad");
    assert.equal(await page.locator(".task").count(), 1);
    assert.equal(await page.locator(".task b").innerText(), payload);
    assert.equal(await page.evaluate(() => window.bad), undefined);
    await page.locator(".taskBody").first().click();
    await page.locator("dialog").getByText("수정").click();
    await page.locator("[name=title]").fill("수정된 할 일");
    await save();
    await page.getByLabel("검색", { exact: true }).fill("수정된");
    await page.locator(".taskBody").first().click();
    await click("삭제");
    await save("삭제하기");
    await page.getByLabel("검색", { exact: true }).fill("");
    await page.getByLabel("정렬").selectOption({ label: "예상 시간순" });
    assert.ok(
      (await page.locator(".task").first().innerText()).includes("35분"),
    );
    await page.locator(".check").first().click();
    await page.locator(".checked").waitFor();
    await page.getByLabel("상태 필터").selectOption({ label: "완료" });
    assert.equal(await page.locator(".task").count(), 1);
    await page.locator(".check").first().click();
    await page.locator(".checked").waitFor({ state: "detached" });
    await page.getByLabel("상태 필터").selectOption({ label: "전체" });
    await click("공부 시작");
    await click("타이머 시작");
    await page.waitForTimeout(1400);
    await page.locator(".timerLive .primary").click();
    await page.locator("[name=reason]").fill("테스트 막힘");
    await save();
    await click("직접 기록하기");
    await save();
    await page.reload();
    await page.locator("h1").waitFor();
    assert.equal((await get()).logs.length, 2);
    await click("주간 회고");
    await page.locator(".metrics button").nth(3).click();
    assert.equal(await page.locator(".evidence article").count(), 1);
    await click("다음 계획");
    await page.locator("[name=improvement]").fill("오답 분석");
    await page.locator("[name=title]").fill("2주차");
    await page.locator("[name=goal]").fill("오답 정리");
    await save("개선점 반영하고 저장");
    await page.getByText("지난 회고에서 반영 · 오답 분석").waitFor();
    const download = page.waitForEvent("download");
    await click("전체 내보내기");
    const file = await download;
    const bundle = JSON.parse(
      await (
        await import("node:fs/promises")
      ).readFile(await file.path(), "utf8"),
    );
    assert.equal(bundle.logs.length, 2);
    assert.equal(bundle.reviews.length, 1);
  }
  assert.deepEqual(errors, []);
  console.log("UI PASS");
} finally {
  await browser.close();
}
