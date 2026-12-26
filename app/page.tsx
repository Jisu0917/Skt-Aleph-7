"use client";
import { useEffect, useState, useRef, FormEvent } from "react";
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  History,
  LayoutDashboard,
  ListFilter,
  NotebookPen,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Timer,
  Trash2,
  X,
  ArrowRight,
  Flag,
  CheckCheck,
  BookMarked,
  Database,
  UserRound,
  LogOut,
  RotateCcw,
} from "lucide-react";
import { day, duration, kst, stamp, summarize } from "../lib/study.mjs";
import { AuthGate, AccountPanel, ImportPanel, logout } from "./auth";
import { Observe, type StudyTrack } from "./observe";
import { requestDiary } from "../lib/diary";

type Plan = {
  id: string;
  title: string;
  starts: string;
  ends: string;
  priority: number;
  goal: string;
  minutes: number;
};
type Task = {
  id: string;
  plan_id: string;
  title: string;
  due: string;
  priority: number;
  tag: string;
  minutes: number;
  done: boolean;
  deleted: string | null;
};
type Log = {
  id: string;
  task_id: string;
  started: string;
  ended: string;
  minutes: number;
  reason: string;
  note: string;
};
type Row = Task & {
  logs: Log[];
  late: boolean;
  blocked: boolean;
  actual: number;
};
type Diary = Omit<StudyTrack, "tasks" | "plans"> & {
  plans: Plan[];
  tasks: Task[];
  logs: Log[];
  reviews: { plan_id: string; next_id: string; improvement: string }[];
  versions: { plan_id: string; original: Plan; created: string }[];
  source: string;
  made?: string;
};
type Draft = {
  kind: string;
  task?: Task;
  first?: number;
  last?: number;
  request?: string;
};
type Running = { id: string; start: number };
const pr = ["", "낮음", "보통", "높음"];
const tabs = ["학습 보드", "실행 기록", "주간 회고", "5일 관찰"];
const labels = [
  "계획 수",
  "완료 수",
  "지연 수",
  "막힘 수",
  "예상 시간",
  "실제 시간",
  "시간 차이",
];
const fmt = (d: string) => d.slice(5).replace("-", ".");
const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const titles: Record<string, string> = {
  account: "계정 관리",
  import: "6번 자료 가져오기",
  plan: "계획 수정",
  new: "새 계획",
  task: "할 일",
  history: "계획 수정 이력",
  log: "공부 기록하기",
  next: "다음 계획 만들기",
  delete: "할 일 삭제",
  timer: "공부 시작",
  detail: "학습 내역",
};
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <div className="between">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="닫기">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Entries({ logs, tasks }: { logs: Log[]; tasks: Task[] }) {
  return (
    <div>
      {logs.length ? (
        logs.map((l) => (
          <article className="entry" key={l.id}>
            <div className="between">
              <b>{tasks.find((t) => t.id === l.task_id)?.title}</b>
              <strong>{l.minutes}분</strong>
            </div>
            <small>
              {stamp(l.started)} – {stamp(l.ended)} · 서울
            </small>
            {l.note && <p>{l.note}</p>}
            {l.reason && <p className="warn">막힘 · {l.reason}</p>}
          </article>
        ))
      ) : (
        <div className="empty">아직 실행 기록이 없습니다.</div>
      )}
    </div>
  );
}
export default function Page() {
  return (
    <AuthGate>
      <DiaryBoard />
    </AuthGate>
  );
}
function DiaryBoard() {
  const [db, setDb] = useState<Diary>(),
    [current, choose] = useState(""),
    [tab, setTab] = useState(0),
    [draft, open] = useState<Draft>();
  const [q, query] = useState(""),
    [filter, setFilter] = useState("전체"),
    [sort, setSort] = useState("마감일순");
  const [from, F] = useState(""),
    [to, T] = useState(""),
    [metric, M] = useState<number>();
  const [error, fail] = useState(""),
    [busy, B] = useState(false),
    [toast, show] = useState("");
  const [now, tick] = useState(0),
    [running, run] = useState<Running>();
  const lock = useRef(false);
  useEffect(() => {
    tick(Date.now());
    const i = setInterval(() => tick(Date.now()), 1000);
    void call();
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const i = setTimeout(() => show(""), 2500);
    return () => clearTimeout(i);
  }, [toast]);
  function reset(id: string) {
    choose(id);
    F("");
    T("");
    M(undefined);
    query("");
    setFilter("전체");
    setTab(0);
  }
  function stop() {
    void call("cancelTimer");
  }
  async function call(op = "read", data: Record<string, unknown> = {}) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    fail("");
    try {
      const state = await requestDiary(op, data);
      if (state.error) {
        fail(state.error);
        return;
      }
      setDb(state);
      run(
        state.timer
          ? { id: state.timer.task_id, start: Date.parse(state.timer.started) }
          : undefined,
      );
      if (op === "import" && state.plans.length)
        reset(
          state.plans.find((plan: Plan) => plan.title.includes("첫걸음"))?.id ||
            state.plans[0].id,
        );
      if (state.made) reset(state.made);

      if (op !== "read") {
        open(undefined);
        show(op === "delete" ? "삭제했습니다." : "저장했습니다.");
      }
    } catch {
      fail("연결을 확인하고 다시 시도하세요.");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  const close = () => {
    if (!busy) {
      open(undefined);
      fail("");
    }
  };
  if (!db || !now)
    return (
      <div className="loading">
        <BookOpen size={40} />
        {error || "학습 계획을 불러오고 있어요."}
        {error && <button onClick={() => call()}>다시 시도</button>}
      </div>
    );
  const p = db.plans.find((x) => x.id === current) ||
    db.plans[0] || {
      id: "",
      title: "",
      goal: "",
      priority: 2,
      minutes: 0,
      starts: db.server_day,
      ends: db.server_day,
    };
  const today = kst(now).slice(0, 10);
  const all = summarize(db, p.id, today),
    a = summarize(db, p.id, today, from, to);
  const rows: Row[] = all.rows;
  const visible = rows
    .filter(
      (t) =>
        (t.title + " " + t.tag)
          .toLowerCase()
          .includes(q.trim().toLowerCase()) &&
        (filter === "전체" ||
          (filter === "완료"
            ? t.done
            : filter === "진행 중"
              ? !t.done
              : filter === "지연"
                ? t.late
                : t.blocked)),
    )
    .sort(
      (x, y) =>
        (sort === "우선순위순"
          ? y.priority - x.priority
          : sort === "예상 시간순"
            ? x.minutes - y.minutes
            : 0) ||
        x.due.localeCompare(y.due) ||
        x.id.localeCompare(y.id),
    );
  const logs = db.logs.filter((l) => rows.some((t) => t.id === l.task_id));
  const percent = rows.length ? Math.round((all.done * 100) / rows.length) : 0;
  const chosen = draft?.task,
    k = draft?.kind,
    edit = k === "plan",
    next = k === "next";
  const active = db.tasks.find((t) => t.id === running?.id && !t.deleted);
  const sample = rows.find((t) => !t.done) || rows[0];
  const source = db.reviews.find((r) => r.next_id === p.id);
  const detail: Row[] = a.rows.filter((t: Row) =>
    metric === 1
      ? t.done
      : metric === 2
        ? t.late
        : metric === 3
          ? t.blocked
          : metric === 5
            ? t.logs.length
            : true,
  );
  function record(t?: Task) {
    open({ kind: "log", task: t, request: crypto.randomUUID() });
  }
  function finish() {
    if (active && running)
      open({
        kind: "log",
        task: active,
        first: running.start,
        last: Date.now(),
        request: crypto.randomUUID(),
      });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft) return;
    const d: Record<string, string> = Object.fromEntries(
      new FormData(e.currentTarget),
    ) as Record<string, string>;
    fail("");
    if (k === "timer") {
      void call("startTimer", { id: d.id });
      return;
    }
    if (k === "log") {
      const start = Date.parse(d.started + "+09:00"),
        end = Date.parse(d.ended + "+09:00");
      if (end <= start || end > Date.now() + 1000 || end - start > 86400000) {
        fail("종료는 시작 후 24시간 이내이며 현재 시각보다 늦을 수 없습니다.");
        return;
      }
      void call("log", {
        ...d,
        started: new Date(start).toISOString(),
        ended: new Date(end).toISOString(),
        request_id: draft.request,
        finish: Boolean(draft.first),
      });
      return;
    }
    if (k === "delete" || k === "task") {
      void call(k, { ...d, id: chosen?.id, plan_id: p.id });
      return;
    }
    if (d.ends < d.starts) {
      fail("종료일은 시작일 이후로 정해 주세요.");
      return;
    }
    void call(next ? "next" : "plan", {
      ...d,
      id: edit ? p.id : undefined,
      plan_id: p.id,
      from_day: from,
      to_day: to,
    });
  }
  async function backup() {
    const latest = await requestDiary("export").catch(() => null);
    if (!latest || latest.error) {
      fail("내보내기 전에 연결을 확인하세요.");
      return;
    }
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              ...latest,
              unit: "minutes",
              timezone: "Asia/Seoul",
              exportedAt: new Date().toISOString(),
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const el = document.createElement("a");
    el.href = url;
    el.download = "study7-" + today + ".json";
    el.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const priority = (value = 2) => (
    <label>
      우선순위
      <select name="priority" defaultValue={value}>
        {[3, 2, 1].map((n) => (
          <option key={n} value={n}>
            {pr[n]}
          </option>
        ))}
      </select>
    </label>
  );
  const mins = (value: number, max = 10080) => (
    <label>
      예상 시간 (분)
      <input
        name="minutes"
        type="number"
        min={1}
        max={max}
        defaultValue={value}
        required
      />
    </label>
  );
  const startDay = next ? day(p.ends, 1) : today;
  const timerBtn = running ? (
    <div className="timerLive">
      <button className="primary" onClick={finish} disabled={!active}>
        <Pause size={15} />
        {clock(Math.max(0, Math.floor((now - running.start) / 1000)))} · 기록
      </button>
      <button
        className="icon"
        aria-label="타이머 취소"
        onClick={() => {
          if (confirm("저장하지 않고 타이머를 취소할까요?")) stop();
        }}
      >
        <X size={16} />
      </button>
    </div>
  ) : (
    <button
      className="primary"
      disabled={!rows.length}
      onClick={() => open({ kind: "timer" })}
    >
      <Play fill="currentColor" size={14} />
      공부 시작
    </button>
  );
  return (
    <>
      <header>
        <div className="wrap heading">
          <div className="logo">
            <i>
              <BookOpen size={22} />
            </i>
            공부결
          </div>
          <nav>
            {[
              LayoutDashboard,
              NotebookPen,
              ChartNoAxesColumn,
              CalendarDays,
            ].map((Icon, i) => (
              <button
                key={i}
                disabled={!p.id}
                onClick={() => setTab(i)}
                className={tab === i ? "selected" : ""}
              >
                <Icon size={17} />
                {tabs[i]}
              </button>
            ))}
          </nav>
          <div className="actions">
            <button
              className="outline"
              aria-label="계정 관리"
              title="계정 관리"
              onClick={() => open({ kind: "account" })}
            >
              <UserRound size={16} />
            </button>
            <button
              className="outline export"
              onClick={backup}
              aria-label="전체 내보내기"
            >
              <Download size={16} />
              <span>내보내기</span>
            </button>
            <button className="primary" onClick={() => open({ kind: "new" })}>
              <Plus size={17} />새 계획
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="notice">
          <ShieldCheck size={16} />내 계정 전용 · 서울 시간
          {!db.imports.length && !db.observations.length && (
            <button className="link" onClick={() => open({ kind: "import" })}>
              6번 자료 가져오기
            </button>
          )}
          <button style={{ marginLeft: "auto" }} onClick={logout}>
            <LogOut size={14} />
            로그아웃
          </button>
        </div>
        {error && !draft && (
          <p role="alert" className="warn">
            {error} <button onClick={() => call()}>다시 불러오기</button>
          </p>
        )}
        {!p.id ? (
          <section className="card starter7">
            <img
              src={process.env.NEXT_PUBLIC_BASE_PATH + "/study.svg"}
              alt=""
            />
            <h2>첫 학습 계획을 준비해 보세요</h2>
            <p>
              계획을 직접 만들거나 6번에서 내보낸 JSON 파일을 불러올 수
              있습니다.
            </p>
            <div>
              <button className="primary" onClick={() => open({ kind: "new" })}>
                첫 계획 만들기
              </button>
              <button
                className="outline"
                onClick={() => open({ kind: "import" })}
              >
                6번 JSON 불러오기
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="hero">
              <div className="heroContent">
                <div className="tools">
                  <label className="pick">
                    <BookMarked size={15} />내 학습 계획
                    <ChevronDown size={14} />
                    <select
                      aria-label="계획 선택"
                      value={p.id}
                      onChange={(e) => reset(e.target.value)}
                    >
                      {db.plans.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="level">
                    <Flag size={13} />
                    우선순위 {pr[p.priority]}
                  </span>
                </div>
                <h1>{p.title}</h1>
                <p>{p.goal}</p>
                {source && <p>지난 회고에서 반영 · {source.improvement}</p>}
                <div className="tools meta">
                  <span>
                    <CalendarDays />
                    {p.starts.replaceAll("-", ".")} – {fmt(p.ends)}
                  </span>
                  <span>
                    <Clock3 />
                    목표 {duration(p.minutes)}
                  </span>
                  <button onClick={() => open({ kind: "plan" })}>
                    <Pencil />
                    수정
                  </button>
                  <button onClick={() => open({ kind: "history" })}>
                    <History />
                    이력
                  </button>
                </div>
              </div>
              <img
                src={process.env.NEXT_PUBLIC_BASE_PATH + "/study.svg"}
                alt=""
                className="art"
              />
            </section>
            {tab === 3 ? (
              <Observe db={db} pid={p.id} call={call} busy={busy} />
            ) : (
              <div className="columns">
                <div className="card mainCard">
                  {tab === 0 && (
                    <>
                      <div className="between">
                        <h2>
                          공부할 일 <em>{rows.length}</em>
                        </h2>
                        <button
                          className="soft"
                          onClick={() => open({ kind: "task" })}
                        >
                          <Plus size={17} />할 일 추가
                        </button>
                      </div>
                      <div className="filters">
                        <label className="search">
                          <Search size={17} />
                          <input
                            aria-label="검색"
                            type="search"
                            placeholder="할 일 또는 태그 검색"
                            value={q}
                            onChange={(e) => query(e.target.value)}
                          />
                        </label>
                        <label className="filter">
                          <ListFilter size={15} />
                          <select
                            aria-label="상태 필터"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                          >
                            {["전체", "진행 중", "완료", "지연", "막힘"].map(
                              (v) => (
                                <option key={v}>{v}</option>
                              ),
                            )}
                          </select>
                        </label>
                        <select
                          aria-label="정렬"
                          value={sort}
                          onChange={(e) => setSort(e.target.value)}
                        >
                          {["마감일순", "우선순위순", "예상 시간순"].map(
                            (v) => (
                              <option key={v}>{v}</option>
                            ),
                          )}
                        </select>
                      </div>
                      {visible.map((t) => (
                        <div
                          className={"task " + (t.done ? "checked" : "")}
                          key={t.id}
                        >
                          <button
                            disabled={busy}
                            className="check"
                            aria-label={
                              t.title + (t.done ? " 완료 취소" : " 완료")
                            }
                            onClick={() =>
                              call(t.done ? "undo" : "complete", {
                                id: t.id,
                                request_id: crypto.randomUUID(),
                              })
                            }
                          >
                            {t.done && <Check size={16} />}
                          </button>
                          <button
                            className="taskBody"
                            onClick={() => open({ kind: "detail", task: t })}
                          >
                            <b>{t.title}</b>
                            <span className="info">
                              {t.tag && (
                                <span className={"tag c" + t.priority}>
                                  {t.tag}
                                </span>
                              )}
                              <span className={t.late ? "warn" : ""}>
                                {t.due === today ? "오늘" : fmt(t.due)} 마감
                              </span>
                              <span>{pr[t.priority]}</span>
                              {t.blocked && <span className="warn">막힘</span>}
                            </span>
                          </button>
                          <small>
                            <Clock3 size={14} />
                            {t.minutes}분
                          </small>
                          <button
                            className="icon addLog"
                            aria-label={t.title + " 기록 추가"}
                            title="기록 추가"
                            onClick={() => record(t)}
                          >
                            <Timer size={19} />
                          </button>
                        </div>
                      ))}
                      {!visible.length && (
                        <div className="empty">
                          {rows.length
                            ? "검색이나 필터 조건을 바꿔 보세요."
                            : "첫 할 일을 추가해 주세요."}
                        </div>
                      )}
                    </>
                  )}
                  {tab === 1 && (
                    <>
                      <div className="between">
                        <h2>
                          실행 기록 <em>{logs.length}</em>
                        </h2>
                        <button
                          className="soft"
                          disabled={!rows.length}
                          onClick={() => record()}
                        >
                          <Plus size={16} />
                          기록 추가
                        </button>
                      </div>
                      <Entries logs={logs} tasks={rows} />
                    </>
                  )}
                  {tab === 2 && (
                    <>
                      <div className="between">
                        <h2>학습 회고</h2>
                        <button
                          className="soft"
                          onClick={() => open({ kind: "next" })}
                        >
                          다음 계획 <ArrowRight size={15} />
                        </button>
                      </div>
                      <div className="dates">
                        <label>
                          마감일 기준 시작
                          <input
                            type="date"
                            value={from}
                            max={to}
                            onChange={(e) => F(e.target.value)}
                          />
                        </label>
                        <label>
                          종료
                          <input
                            type="date"
                            value={to}
                            min={from}
                            onChange={(e) => T(e.target.value)}
                          />
                        </label>
                        <button
                          onClick={() => {
                            F("");
                            T("");
                          }}
                        >
                          <RotateCcw size={15} />
                          전체
                        </button>
                      </div>
                      <p className="caption">
                        숫자를 선택해 근거를 확인하세요. 시간 차이는 실제
                        시간에서 예상 시간을 뺀 값입니다.
                      </p>
                      <div className="metrics">
                        {[
                          a.rows.length,
                          a.done,
                          a.late,
                          a.blocked,
                          a.expected,
                          a.actual,
                          a.delta,
                        ].map((n, i) => (
                          <button
                            key={i}
                            className={metric === i ? "active" : ""}
                            onClick={() => M(i)}
                          >
                            {labels[i]}
                            <b>
                              {i === 6 && n > 0 ? "+" : ""}
                              {n}
                              {i < 4 ? "건" : "분"}
                            </b>
                          </button>
                        ))}
                      </div>
                      {metric !== undefined && (
                        <div className="evidence">
                          <h3>{labels[metric]} · 근거 기록</h3>
                          {detail.map((t) => (
                            <article key={t.id} className="entry">
                              <b>{t.title}</b>
                              <p>
                                {fmt(t.due)} 마감 ·{" "}
                                {t.done ? "완료" : "진행 중"} · 예상 {t.minutes}
                                분 / 실제 {t.actual}분 / 차이{" "}
                                {t.actual - t.minutes}분
                              </p>
                              {t.logs.map((l) => (
                                <p key={l.id}>
                                  {stamp(l.started)} · {l.minutes}분 {l.note}{" "}
                                  {l.reason && " · 막힘 " + l.reason}
                                </p>
                              ))}
                            </article>
                          ))}
                          {!detail.length && (
                            <div className="empty">
                              조건에 맞는 기록이 없습니다.
                            </div>
                          )}
                        </div>
                      )}
                      {db.reviews
                        .filter((r) => r.plan_id === p.id)
                        .map((r) => (
                          <button
                            key={r.next_id}
                            className="follow"
                            onClick={() => reset(r.next_id)}
                          >
                            다음 계획에 반영 · {r.improvement}
                            <ChevronRight />
                          </button>
                        ))}
                    </>
                  )}
                </div>
                <aside>
                  <div className="card">
                    <div className="between">
                      <h2>계획 진행률</h2>
                      <button className="link" onClick={() => setTab(2)}>
                        회고 보기
                        <ChevronRight size={15} />
                      </button>
                    </div>
                    <div className="progress">
                      <div
                        className="ring"
                        style={{
                          background:
                            "conic-gradient(var(--green) " +
                            percent +
                            "%,#e8eee9 0)",
                        }}
                      >
                        <b>{percent}%</b>
                      </div>
                      <div>
                        <small>완료한 할 일</small>
                        <h3>
                          {all.done} <span>/ {rows.length}개</span>
                        </h3>
                        <small>남은 할 일 {rows.length - all.done}개</small>
                      </div>
                    </div>
                    <div className="between sum">
                      <span>누적 공부 시간</span>
                      <b>{duration(all.actual)}</b>
                    </div>
                    <div className="between sum">
                      <span>전체 예상 시간</span>
                      <b>{duration(all.expected)}</b>
                    </div>
                  </div>
                  <div className="card focus">
                    <div className="between">
                      <h2>
                        <Timer size={21} />
                        집중 타이머
                      </h2>
                      <span className="dot">
                        {running ? "진행 중" : "대기 중"}
                      </span>
                    </div>
                    <p>
                      {active?.title ||
                        sample?.title ||
                        "계획에 할 일을 추가해 주세요."}
                    </p>
                    {timerBtn}
                    <button
                      className="manual"
                      onClick={() => record()}
                      disabled={!rows.length}
                    >
                      <Pencil size={15} />
                      직접 기록하기
                    </button>
                  </div>
                  <div className="card recent">
                    <div className="between">
                      <h2>최근 기록</h2>
                      <button className="link" onClick={() => setTab(1)}>
                        모두 보기
                        <ChevronRight size={15} />
                      </button>
                    </div>
                    {logs.length ? (
                      <Entries logs={logs.slice(0, 2)} tasks={rows} />
                    ) : (
                      <p>첫 공부를 마치면 여기에 기록이 쌓여요.</p>
                    )}
                  </div>
                </aside>
              </div>
            )}
          </>
        )}
        <footer>
          <Database size={14} />
          {db.source} · 서울 시간 기준
        </footer>
      </main>
      {draft && (
        <Modal title={titles[draft.kind]} close={close}>
          {k === "account" ? (
            <AccountPanel />
          ) : k === "import" ? (
            <>
              <ImportPanel save={(data) => void call("import", data)} />
              {error && <p role="alert">{error}</p>}
            </>
          ) : k === "history" ? (
            <>
              <article className="entry">
                <b>현재 · {p.title}</b>
                <p>{p.goal}</p>
                <small>
                  {p.starts} ~ {p.ends} · {pr[p.priority]} · {p.minutes}분
                </small>
              </article>
              {db.versions
                .filter((v) => v.plan_id === p.id)
                .map(({ original: v, created }) => (
                  <article className="entry" key={created}>
                    <small>{stamp(created)} 수정 전</small>
                    <h3>{v.title}</h3>
                    <p>{v.goal}</p>
                    <small>
                      {v.starts} ~ {v.ends} · {pr[v.priority]} · {v.minutes}분
                    </small>
                  </article>
                ))}
              {!db.versions.some((v) => v.plan_id === p.id) && (
                <p>수정 전 계획이 여기에 보관됩니다.</p>
              )}
            </>
          ) : k === "detail" && chosen ? (
            <>
              <h3>{chosen.title}</h3>
              <p>
                {chosen.due} 마감 · 예상 {chosen.minutes}분
              </p>
              <div className="tools">
                <button className="soft" onClick={() => record(chosen)}>
                  기록 추가
                </button>
                <button onClick={() => open({ kind: "task", task: chosen })}>
                  수정
                </button>
                <button
                  className="warn"
                  disabled={active?.id === chosen.id}
                  onClick={() => open({ kind: "delete", task: chosen })}
                >
                  <Trash2 size={15} />
                  삭제
                </button>
              </div>
              <Entries
                tasks={rows}
                logs={logs.filter((l) => l.task_id === chosen.id)}
              />
            </>
          ) : (
            <form onSubmit={submit}>
              {(k === "new" || edit || next) && (
                <>
                  {next && (
                    <label>
                      이번 회고에서 반영할 개선점
                      <textarea
                        name="improvement"
                        required
                        maxLength={500}
                        placeholder="다음 계획에서 다르게 시도할 점 한 가지"
                      />
                    </label>
                  )}
                  <label>
                    계획 이름
                    <input
                      required
                      maxLength={120}
                      name="title"
                      defaultValue={edit ? p.title : ""}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      시작일
                      <input
                        type="date"
                        name="starts"
                        required
                        defaultValue={edit ? p.starts : startDay}
                      />
                    </label>
                    <label>
                      종료일
                      <input
                        type="date"
                        name="ends"
                        required
                        defaultValue={edit ? p.ends : day(startDay, 6)}
                      />
                    </label>
                  </div>
                  <label>
                    성공 기준
                    <textarea
                      required
                      name="goal"
                      maxLength={500}
                      defaultValue={edit ? p.goal : ""}
                    />
                  </label>
                  <div className="pair">
                    {priority(edit ? p.priority : 2)}
                    {mins(edit ? p.minutes : 300, 100000)}
                  </div>
                </>
              )}
              {k === "task" && (
                <>
                  <label>
                    할 일 이름
                    <input
                      name="title"
                      maxLength={160}
                      required
                      defaultValue={chosen?.title}
                    />
                  </label>
                  <label>
                    태그
                    <input
                      name="tag"
                      maxLength={50}
                      defaultValue={chosen?.tag}
                    />
                  </label>
                  <label>
                    마감일
                    <input
                      name="due"
                      type="date"
                      required
                      defaultValue={chosen?.due || p.ends}
                    />
                  </label>
                  <div className="pair">
                    {priority(chosen?.priority)}
                    {mins(chosen?.minutes || 40)}
                  </div>
                </>
              )}
              {k === "delete" && (
                <p>‘{chosen?.title}’을 목록과 회고 집계에서 제외할까요?</p>
              )}
              {(k === "log" || k === "timer") && (
                <label>
                  공부할 일
                  <select
                    required
                    name="id"
                    defaultValue={chosen?.id || sample?.id}
                  >
                    {(draft.first && chosen ? [chosen] : rows).map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {k === "log" && (
                <>
                  <label>
                    시작 시각 (서울)
                    <input
                      type="datetime-local"
                      step="1"
                      required
                      name="started"
                      defaultValue={
                        draft.first
                          ? new Date(draft.first + 32400000)
                              .toISOString()
                              .slice(0, 19)
                          : kst(now - 1800000)
                      }
                    />
                  </label>
                  <label>
                    종료 시각 (서울)
                    <input
                      type="datetime-local"
                      step="1"
                      name="ended"
                      required
                      defaultValue={
                        draft.last
                          ? new Date(draft.last + 32400000)
                              .toISOString()
                              .slice(0, 19)
                          : kst(now)
                      }
                    />
                  </label>
                  <small>
                    시작과 종료 사이의 시간을 분 단위로 계산합니다. 최소
                    1분입니다.
                  </small>
                  <label>
                    공부 내용
                    <input
                      name="note"
                      maxLength={500}
                      placeholder="오늘 정리한 개념이나 문제"
                    />
                  </label>
                  <label>
                    막힘 사유 (선택)
                    <input
                      name="reason"
                      maxLength={500}
                      placeholder="막힌 부분이 없다면 비워 두세요."
                    />
                  </label>
                </>
              )}
              {error && (
                <div className="warn" role="alert">
                  {error}
                </div>
              )}
              <button disabled={busy} className="primary">
                {busy
                  ? "저장 중…"
                  : k === "timer"
                    ? "타이머 시작"
                    : k === "delete"
                      ? "삭제하기"
                      : next
                        ? "개선점 반영하고 저장"
                        : "저장하기"}
              </button>
            </form>
          )}
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCheck size={16} />
          {toast}
        </div>
      )}
    </>
  );
}
