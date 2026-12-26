import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_STUDY_URL!;
const key = process.env.NEXT_PUBLIC_STUDY_KEY!;
export const api = createClient(url, key, {
  auth: {
    persistSession: false,
    detectSessionInUrl: false,
    autoRefreshToken: true,
  },
});
export async function account(
  action: string,
  fields: Record<string, unknown> = {},
) {
  const token = (await api.auth.getSession()).data.session?.access_token;
  const res = await fetch(url + "/functions/v1/study-account", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ action, ...fields }),
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  return { status: res.status, data: await res.json() };
}
export async function requestDiary(
  op: string,
  data: Record<string, unknown> = {},
) {
  let status: number, state;
  if (op === "read") {
    const result = await account("list");
    status = result.status;
    state = result.data;
  } else {
    const result = await api
      .rpc("study7_diary", { op, data })
      .abortSignal(AbortSignal.timeout(20000));
    status = result.status;
    state = result.data;
  }
  if (status === 401 || status === 403) {
    window.dispatchEvent(new Event("study-expired"));
    return { error: "다시 로그인해 주세요." };
  }
  if (status !== 200 || !state)
    return {
      error:
        status === 404
          ? "자료를 찾을 수 없습니다."
          : status === 409 && op === "complete"
            ? "5일 관찰에서 계획 규칙을 한 번 변경한 뒤 3일차 공부를 시작하세요."
            : status === 409
              ? "이미 처리되었거나 날짜·집계가 변경됐습니다. 새로 고침 후 다시 확인하세요."
              : status === 400
                ? "입력한 내용과 시간 범위를 확인하세요."
                : "저장소에 연결할 수 없습니다. 잠시 후 다시 시도하세요.",
    };
  return { ...state, source: "Supabase" };
}
