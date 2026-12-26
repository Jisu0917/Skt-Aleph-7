import { useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import { kst } from "../lib/study.mjs";
import { statistics } from "../lib/observe.mjs";
export type StudyTrack = {
  observations: {
    id: string;
    plan_id: string;
    question: string;
    before_rule: string;
    started: string;
  }[];
  days: {
    id: string;
    run_id: string;
    local_day: string;
    task_ids: string[];
    seq: number;
    total: number;
    memo: string;
    closed: string;
  }[];
  changes: {
    run_id: string;
    d1: string;
    d2: string;
    after_rule: string;
    reason: string;
    changed: string;
  }[];
  imports: unknown[];
  events: { task_id: string; created: string; undone: string | null }[];
  timer?: { task_id: string; started: string };
  server_day: string;
  tasks: {
    id: string;
    title: string;
    plan_id: string;
    deleted: string | null;
  }[];
  plans: { id: string; title: string }[];
};
export function Observe({
  db,
  pid,
  call,
  busy,
}: {
  db: StudyTrack;
  pid: string;
  call: (op: string, d?: Record<string, unknown>) => void;
  busy: boolean;
}) {
  const [selected, set] = useState("");
  const active = db.observations[0],
    run = db.observations.find((o) => o.id === selected) || active;
  const days = db.days.filter((d) => d.run_id === run?.id),
    change = db.changes.find((c) => c.run_id === run?.id);
  const past = new Set(days.flatMap((d) => d.task_ids)),
    plan = db.plans.find((p) => p.id === (run?.plan_id || pid));
  const taskNames = (ids: string[]) =>
    ids
      .map((id) => db.tasks.find((t) => t.id === id)?.title || "삭제한 항목")
      .join(" · ");
  const start = Date.parse(change?.changed || run?.started || "");
  const valid = db.events.filter(
    (e) =>
      !e.undone &&
      Date.parse(e.created) >= start &&
      kst(Date.parse(e.created)).slice(0, 10) === db.server_day,
  );
  const today = db.tasks
    .filter(
      (t) =>
        !past.has(t.id) &&
        !t.deleted &&
        t.plan_id === run?.plan_id &&
        valid.some((e) => e.task_id === t.id),
    )
    .map((t) => t.id);
  const done = days.length === 5,
    stored = days.some((d) => d.local_day === db.server_day);
  const stats = statistics(days.map((d) => d.total));
  return (
    <section className="card observe">
      <div className="between">
        <h2>
          <CalendarDays size={19} />
          5일 관찰
        </h2>
        <button className="soft" disabled={busy} onClick={() => call("read")}>
          <RefreshCw size={15} />
          집계 갱신
        </button>
      </div>
      <p>
        서울 {db.server_day} · 완료 과제 수(개) · ALEPH 과정 기록도 같은 날
        별도로 남겨 주세요.
      </p>
      {db.observations.length > 1 && (
        <select
          aria-label="관찰 선택"
          value={run.id}
          onChange={(e) => set(e.target.value)}
        >
          {db.observations.map((o) => (
            <option key={o.id} value={o.id}>
              {kst(Date.parse(o.started)).slice(0, 10)} · {o.question}
            </option>
          ))}
        </select>
      )}
      {run && (
        <>
          <h3>{run.question}</h3>
          <p>
            {plan?.title} · 시작{" "}
            {kst(Date.parse(run.started)).replace("T", " ")}
            <br />
            변경 전 · {run.before_rule}
          </p>
          <div className="dayGrid">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className={days[i] ? "filled" : ""}>
                {i + 1}일차<b>{days[i] ? days[i].total + "개" : "—"}</b>
                {days[i]?.local_day.slice(5) || "미기록"}
              </div>
            ))}
          </div>
          {days.map((d) => (
            <details key={d.id}>
              <summary>
                {d.seq}일차 · {d.total}개 · {d.memo}
              </summary>
              <p>
                {kst(Date.parse(d.closed)).replace("T", " ")} 마감 ·{" "}
                {taskNames(d.task_ids) || "완료 없음"}
              </p>
            </details>
          ))}
          {change && (
            <p className="switchNote">
              1·2일차 근거로 {kst(Date.parse(change.changed)).replace("T", " ")}{" "}
              변경
              <br />
              변경 후 · {change.after_rule}
              <br />
              이유 · {change.reason}
            </p>
          )}
          {done ? (
            <h3>
              5일 합계 {stats?.total}개 · 일평균 {stats?.average}개<br />
              변경 전 {stats?.before}개 → 변경 후 {stats?.after}개 (차이{" "}
              {stats?.delta}개)
            </h3>
          ) : days.length === 2 && !change ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (confirm("한 번만 변경할 수 있습니다. 규칙을 확정할까요?"))
                  call("changeRule", {
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                    id: run.id,
                  });
              }}
            >
              <h3>3일차 공부 전, 계획 규칙 하나 바꾸기</h3>
              <label>
                변경 후 규칙
                <input
                  name="after_rule"
                  maxLength={300}
                  required
                  placeholder="예) 전날 첫 할 일을 정한다."
                />
              </label>
              <label>
                1일차 {days[0].total}개와 2일차 {days[1].total}개에서 확인한
                변경 이유
                <textarea name="reason" maxLength={500} required />
              </label>
              <button className="primary" disabled={busy}>
                규칙 1회 변경
              </button>
            </form>
          ) : stored ? (
            <p className="switchNote">
              오늘 기록을 마감했습니다. 다음 서울 날짜에 이어서 기록하세요.
            </p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  confirm(
                    "오늘 " +
                      today.length +
                      "개로 마감합니다. 마감 후에는 수정할 수 없습니다.",
                  )
                )
                  call("closeDay", {
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                    id: run.id,
                    day: db.server_day,
                    expected: today.length,
                  });
              }}
            >
              <h3>
                {days.length + 1}일차 · 오늘 완료 {today.length}개
              </h3>
              <p>
                {taskNames(today) ||
                  "관찰 중인 계획에서 오늘 완료한 과제가 없습니다."}
              </p>
              <label>
                오늘의 관찰
                <textarea
                  name="memo"
                  maxLength={500}
                  required
                  placeholder="오늘 실제로 해 본 일과 느낀 점을 남겨 주세요."
                />
              </label>
              <button disabled={busy} className="primary">
                {days.length + 1}일차 마감
              </button>
            </form>
          )}
        </>
      )}
      {(!run || (done && run === active)) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm("질문과 측정 규칙을 고정하고 지금부터 관찰할까요?")) {
              set("");
              call("observe", {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                plan_id: pid,
              });
            }
          }}
        >
          <h3>관찰 시작 · {db.plans.find((p) => p.id === pid)?.title}</h3>
          <p>
            현재 선택한 계획에서만 집계합니다. 관찰할 할 일을 미리 준비하세요.
          </p>
          <label>
            관찰 질문
            <textarea
              name="question"
              required
              maxLength={300}
              defaultValue="첫 할 일을 미리 정해 두면 하루에 완료하는 공부 과제 수가 늘어나는가?"
            />
          </label>
          <label>
            변경 전 계획 규칙
            <input
              name="before_rule"
              required
              maxLength={300}
              defaultValue="공부를 시작할 때 첫 할 일을 고른다."
            />
          </label>
          <button className="primary" disabled={busy}>
            5일 관찰 시작
          </button>
        </form>
      )}
      <details>
        <summary>집계 규칙과 기록 순서</summary>
        <p>
          서울 날짜의 관찰 시작 이후 마감 시점까지 유효한 완료만 셉니다. 한 할
          일은 한 번만 세고, 누락과 0개를 구분합니다. 마감 전 취소·삭제는
          제외합니다. 이상값은 갱신 후 근거를 확인하세요. 월요일에 한 주가
          시작됩니다. 5일 평균과 차이는 마지막에 소수 한 자리로 반올림합니다.
        </p>
        <p>
          1·2일차 → 규칙 변경 1회 → 3·4·5일차 순서입니다. 서버 시각으로 저장되어
          소급할 수 없습니다.
        </p>
      </details>
    </section>
  );
}
