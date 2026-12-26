import { NextResponse } from "next/server";
import { openLocal, rpc } from "../../../lib/local.mjs";
export const runtime = "nodejs";
const g = globalThis as typeof globalThis & {
  studyDb?: ReturnType<typeof openLocal>;
};
const error = (msg: string, status = 400) =>
  NextResponse.json({ error: msg }, { status });
async function handle(op: string, data: Record<string, unknown>) {
  const url = process.env.SUPABASE_URL?.trim(),
    key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  let state, source;
  try {
    if (url || key) {
      if (
        !url ||
        !key ||
        !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
        !key.startsWith("sb_publishable_")
      )
        return error("Supabase 주소와 공개 키 설정을 확인하세요.", 503);
      const r = await fetch(
        url.replace(/\/$/, "") + "/rest/v1/rpc/study6_diary",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: key },
          body: JSON.stringify({ op, data }),
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!r.ok)
        return error(
          r.status === 400
            ? "입력값과 시간 범위를 확인하세요."
            : "Supabase 연결과 SQL 적용 상태를 확인하세요.",
          r.status === 400 ? 400 : 503,
        );
      state = await r.json();
      source = "Supabase";
    } else {
      g.studyDb ??= openLocal().catch((e) => {
        delete g.studyDb;
        throw e;
      });
      state = await rpc(await g.studyDb, op, data);
      source = "로컬 PostgreSQL";
    }
    return NextResponse.json(
      { ...state, source },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code && /^(22|23|P0)/.test(code))
      return error("입력값과 날짜, 할 일 상태를 확인하세요.");
    return error(
      "데이터베이스와 연결할 수 없습니다. 잠시 후 다시 시도하세요.",
      503,
    );
  }
}
export async function GET() {
  return handle("read", {});
}
export async function POST(req: Request) {
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return error("요청 형식 오류", 403);
  if (Number(req.headers.get("content-length")) > 16000)
    return error("내용이 너무 깁니다.", 413);
  try {
    const { op, data } = await req.json();
    if (
      typeof op !== "string" ||
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    )
      return error("요청 형식 오류");
    return handle(op, data);
  } catch {
    return error("입력값을 확인하세요.");
  }
}
