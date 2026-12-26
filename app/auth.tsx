"use client";
import { type FormEvent, type ReactNode, useState, useEffect } from "react";
import {
  BookOpen,
  ArrowRight,
  UserRound,
  KeyRound,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { api, account } from "../lib/diary";
const problem = "아이디 또는 비밀번호를 확인해 주세요.";
const network = "서버에 연결되지 않았습니다. 잠시 후 다시 시도하세요.";
const validSize = (p: string) =>
  p.length >= 10 && new TextEncoder().encode(p).length <= 72;
export function AuthGate({ children }: { children: ReactNode }) {
  const [name, setName] = useState(""),
    [joining, join] = useState(false),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [blocked, lock] = useState(false);
  useEffect(() => {
    if (!name) return;
    const timer = window.setTimeout(() => logout(), 8 * 60 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [name]);
  useEffect(() => {
    const end = () => {
      setName("");
      say("세션이 끝났습니다. 다시 로그인해 주세요.");
    };
    const { data } = api.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setName("");
    });
    const logout = async () => {
      setName("");
      lock(true);
      say("로그아웃 중입니다.");
      try {
        const { error } = await api.auth.signOut({ scope: "global" });
        if (error) throw error;
        lock(false);
        say("로그아웃했습니다.");
      } catch {
        say("서버 로그아웃을 확인하지 못했습니다. 연결 후 다시 시도하세요.");
      }
    };
    const pageShow = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("study-expired", end);
    window.addEventListener("study-logout", logout);
    window.addEventListener("pageshow", pageShow);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("study-expired", end);
      window.removeEventListener("study-logout", logout);
      window.removeEventListener("pageshow", pageShow);
    };
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      fields = new FormData(form);
    const username = String(fields.get("name")).trim().toLowerCase(),
      password = String(fields.get("password"));
    if (!/^[a-z][a-z0-9_]{3,23}$/.test(username))
      return say("아이디는 영문으로 시작하는 영문·숫자·밑줄 4~24자입니다.");
    if (joining && (!validSize(password) || password !== fields.get("repeat")))
      return say(
        "비밀번호는 10자 이상, 72바이트 이내로 두 번 동일하게 입력하세요.",
      );
    wait(true);
    say("");
    try {
      if (joining) {
        const { status } = await account("register", {
          name: username,
          password,
        });
        if (status !== 201)
          return say(
            status === 409
              ? "가입할 수 없는 아이디입니다. 다른 아이디를 선택하세요."
              : status === 429
                ? "가입 요청이 많습니다. 잠시 후 다시 시도하세요."
                : network,
          );
        form.reset();
        join(false);
        say("가입이 완료됐습니다. 새 아이디로 로그인하세요.");
        return;
      }
      const { data, error } = await api.auth.signInWithPassword({
        email: username + "@study7.invalid",
        password,
      });
      if (error || !data.session)
        return say(
          error?.status === 429
            ? "로그인 요청이 많습니다. 잠시 후 다시 시도하세요."
            : error?.status === 0
              ? network
              : problem,
        );
      setName(username);
    } catch {
      say(network);
    } finally {
      wait(false);
    }
  }
  if (name) return <div key={name}>{children}</div>;
  return (
    <main className="gate">
      <div className="spread">
        <section className="cover">
          <div className="logo">
            <i>
              <BookOpen size={23} />
            </i>
            공부결
          </div>
          <div>
            <p className="kicker">
              PLAN &nbsp; / &nbsp; DO &nbsp; / &nbsp; SEE
            </p>
            <h1>
              하루의 공부가
              <br />한 권의 기록으로.
            </h1>
            <p className="lead">
              계획을 세우고, 공부한 시간을 기록하고,
              <br />
              나에게 맞는 공부법을 찾아보세요.
            </p>
          </div>
          <img
            src={process.env.NEXT_PUBLIC_BASE_PATH + "/study.svg"}
            alt="책과 연필, 작은 화분이 놓인 공부 노트"
          />
        </section>
        <section className="entrySide">
          <h2>{joining ? "회원가입" : "로그인"}</h2>
          <p>
            {joining
              ? "개인정보가 없는 새 아이디를 사용하세요."
              : "나의 학습 다이어리를 열어보세요."}
          </p>
          {blocked ? (
            <button className="primary" onClick={logout}>
              로그아웃 다시 시도
            </button>
          ) : (
            <form onSubmit={submit} key={String(joining)}>
              <label>
                아이디
                <span>
                  <UserRound size={17} />
                  <input
                    required
                    name="name"
                    autoCapitalize="none"
                    autoComplete="username"
                    maxLength={24}
                    placeholder={
                      joining
                        ? "영문으로 시작하는 4~24자"
                        : "아이디를 입력하세요"
                    }
                  />
                </span>
              </label>
              <label>
                비밀번호
                <span>
                  <KeyRound size={17} />
                  <input
                    required
                    name="password"
                    type="password"
                    autoComplete={joining ? "new-password" : "current-password"}
                    placeholder={
                      joining
                        ? "10자 이상 · 72바이트 이내"
                        : "비밀번호를 입력하세요"
                    }
                  />
                </span>
              </label>
              {joining && (
                <>
                  <label>
                    비밀번호 확인
                    <span>
                      <LockKeyhole size={17} />
                      <input
                        required
                        type="password"
                        name="repeat"
                        placeholder="한 번 더 입력하세요"
                        autoComplete="new-password"
                      />
                    </span>
                  </label>
                  <small>
                    이메일을 수집하지 않아 잊어버린 비밀번호는 찾을 수 없습니다.
                  </small>
                </>
              )}
              <button className="primary" disabled={busy}>
                {busy ? "확인 중…" : joining ? "가입하기" : "로그인"}{" "}
                <ArrowRight size={17} />
              </button>
            </form>
          )}
          {notice && (
            <p role="status" className="feedback">
              {notice}
            </p>
          )}
          {!blocked && (
            <div className="switcher">
              {joining ? "이미 계정이 있나요?" : "처음 방문하셨나요?"}
              <button
                disabled={busy}
                onClick={() => {
                  say("");
                  join(!joining);
                }}
              >
                {joining ? "로그인" : "회원가입"}
              </button>
            </div>
          )}
          <div className="privateLine">
            <ShieldCheck size={16} />
            새로고침하면 다시 로그인해야 합니다.
          </div>
        </section>
      </div>
    </main>
  );
}
export function logout() {
  window.dispatchEvent(new Event("study-logout"));
}
export function AccountPanel() {
  const [mode, setMode] = useState(""),
    [note, say] = useState(""),
    [busy, wait] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const next = String(d.get("next") || ""),
      password = String(d.get("password"));
    if (
      mode === "change" &&
      (!validSize(next) || next === password || next !== d.get("again"))
    )
      return say(
        "기존과 다른 새 비밀번호를 10자 이상 72바이트 이내로 두 번 입력하세요.",
      );
    if (
      mode === "delete" &&
      !confirm("저장된 공부결 7번 자료와 계정을 영구 삭제할까요?")
    )
      return;
    wait(true);
    say("");
    try {
      const r = await account(mode, { password, next });
      if (r.status !== 200) {
        say(
          r.status === 401
            ? "비밀번호와 로그인 상태를 확인하세요."
            : "요청을 처리하지 못했습니다. 다시 확인하세요.",
        );
        return;
      }
      await api.auth.signOut({ scope: "local" }).catch(() => {});
      location.reload();
    } catch {
      say(network);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="account7">
      <p>
        이 기기에 인증 정보를 계속 저장하지 않습니다. 로그아웃하면 모든 기기에서
        다시 로그인해야 합니다.
      </p>
      {!mode ? (
        <>
          <button className="outline" onClick={() => setMode("change")}>
            <LockKeyhole size={17} />
            비밀번호 변경
          </button>
          <button className="outline" onClick={logout}>
            <LogOut size={17} />
            로그아웃
          </button>
          <button className="danger7" onClick={() => setMode("delete")}>
            계정 삭제
          </button>
        </>
      ) : (
        <form onSubmit={send}>
          <h2>{mode === "change" ? "비밀번호 변경" : "계정 삭제"}</h2>
          {mode === "delete" && (
            <p>
              7번의 계획과 할 일, 공부 기록, 5일 관찰이 모두 삭제됩니다. 복구할
              수 없으니 먼저 내보내기를 이용하세요. 6번 공개본은 유지됩니다.
            </p>
          )}
          <label>
            현재 비밀번호
            <input
              required
              name="password"
              type="password"
              autoComplete="current-password"
            />
          </label>
          {mode === "change" && (
            <>
              <label>
                새 비밀번호
                <input
                  name="next"
                  type="password"
                  autoComplete="new-password"
                  required
                  placeholder="10자 이상 · 72바이트 이내"
                />
              </label>
              <label>
                새 비밀번호 확인
                <input
                  name="again"
                  type="password"
                  autoComplete="new-password"
                  required
                />
              </label>
            </>
          )}
          {note && <p role="alert">{note}</p>}
          <button
            className={mode === "delete" ? "danger7" : "primary"}
            disabled={busy}
          >
            {mode === "delete"
              ? "모든 자료와 계정 삭제"
              : "변경 후 다시 로그인"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              say("");
              setMode("");
            }}
          >
            돌아가기
          </button>
        </form>
      )}
    </section>
  );
}
export function ImportPanel({
  save,
}: {
  save: (data: Record<string, unknown>) => void;
}) {
  const [msg, say] = useState("");
  return (
    <div className="account7">
      <p>
        6번에서 내보낸 JSON 파일을 선택하세요. 모의 계획과 연결된 자료는
        제외됩니다. 이관은 관찰 시작 전에 한 번만 가능합니다.
      </p>
      <label>
        <Upload size={16} /> 6번 JSON 선택
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              if (f.size > 1000000) throw Error();
              const db = JSON.parse(await f.text());
              const plans = db.plans.filter(
                (p: { id: string; title: string }) =>
                  !p.title.startsWith("[모의]") &&
                  p.id !== "60000000-0000-4000-8000-000000000085",
              );
              const pids = new Set(plans.map((p: { id: string }) => p.id));
              const tasks = db.tasks.filter((t: { plan_id: string }) =>
                pids.has(t.plan_id),
              );
              const tids = new Set(tasks.map((t: { id: string }) => t.id));
              const taskLink = (t: { task_id: string }) => tids.has(t.task_id);
              const logs = db.logs.filter(taskLink);
              if (!plans.length) throw Error();
              if (
                confirm(
                  "현재 계정에 계획 " +
                    plans.length +
                    "개, 할 일 " +
                    tasks.length +
                    "개, 실행 " +
                    logs.length +
                    "건을 가져올까요?",
                )
              )
                save({
                  plans,
                  tasks,
                  logs,
                  events: db.events.filter(taskLink),
                  versions: db.versions.filter((v: { plan_id: string }) =>
                    pids.has(v.plan_id),
                  ),
                  reviews: db.reviews.filter(
                    (r: { plan_id: string; next_id: string }) =>
                      pids.has(r.plan_id) && pids.has(r.next_id),
                  ),
                });
            } catch {
              say("6번 내보내기 파일과 용량(1MB 이하)을 확인해 주세요.");
            }
          }}
        />
      </label>
      <p role="status">{msg}</p>
    </div>
  );
}
