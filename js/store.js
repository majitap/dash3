// 상태, 실시간 시뮬레이션, 사용자 동작

import * as D from "./data.js";
import { toast, hhmmss, dur } from "./ui.js";

const clone = (v) => JSON.parse(JSON.stringify(v));
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
const MIN = 60000;

// 화면의 1초 동안 파이프라인 시계는 6초 흐른다. 흐름이 눈에 보이도록 압축한 값이다.
export const SIM_SPEED = 6;

const listeners = new Set();
let queued = false;
export function subscribe(fn) {
  listeners.add(fn);
}
export function emit() {
  if (queued) return;
  queued = true;
  const run = () => {
    if (!queued) return;
    queued = false;
    listeners.forEach((fn) => fn(state));
  };
  // 탭이 가려져 있으면 rAF가 멈추므로 타이머로도 한 번 건다. 먼저 오는 쪽이 그린다.
  requestAnimationFrame(run);
  setTimeout(run, 80);
}

const now0 = Date.now();

export const state = {
  now: now0,
  live: true,
  route: "overview",
  drawer: null,
  ui: {
    pipeStatus: "all",
    pipeGroup: "all",
    pipeQuery: "",
    trendRange: 30,
    tables: {},
    projSort: { key: "commits30d", dir: -1 },
    projQuery: "",
    mrFilter: "review",
    auditCat: "all",
    vulnFilter: "open",
    upgradeOpen: "18.2.8",
  },
  daily: D.buildDaily(now0),
  year: D.buildYear(now0),
  pipelines: [],
  arrivals: {},
  runners: clone(D.RUNNERS),
  incidents: clone(D.INCIDENTS).map((i) => ({
    ...i,
    startedAt: now0 - i.minutesAgo * MIN,
    timeline: i.timeline.map((t) => ({ ...t, ts: now0 - t.minutesAgo * MIN })),
  })),
  mrs: clone(D.MRS),
  projects: clone(D.PROJECTS),
  users: clone(D.USERS),
  access: clone(D.ACCESS).map((a) => ({ ...a, ts: now0 - a.minutesAgo * MIN })),
  vulns: clone(D.VULNS),
  audit: clone(D.AUDIT).map((a) => ({ ...a, ts: now0 - a.minutesAgo * MIN })),
  cleanup: clone(D.CLEANUP),
  upgrade: clone(D.UPGRADE),
  cluster: clone(D.CLUSTER),
  activities: clone(D.ACTIVITIES).map((a, i) => ({ ...a, id: `seed-${i}`, ts: now0 - a.minutesAgo * MIN })),
  nextId: 48936,
  nextAudit: 8813,
};

// ---------- 파이프라인 만들기 ----------

function makeStages(def, r) {
  return D.STAGES.map((s, i) => ({
    key: s.key,
    label: s.label,
    status: "pending",
    dur: 0,
    est: Math.round(def.est[i] * (0.88 + r() * 0.3)),
    jobs: def.jobs[i].map((name, j, all) => ({ name, frac: all.length === 1 ? 1 : (j + 1) / all.length - (j < all.length - 1 ? 0.12 : 0) })),
  }));
}

const FAIL_ODDS = [0.01, 0.028, 0.016, 0.004, 0.006];

function planFailure(def, r) {
  for (let i = 0; i < FAIL_ODDS.length; i++) {
    if (r() < FAIL_ODDS[i]) return { stage: i, p: 0.3 + r() * 0.6 };
  }
  return null;
}

const sha = (r) => Array.from({ length: 7 }, () => "0123456789abcdef"[Math.floor(r() * 16)]).join("");

function newPipeline(def, r, over = {}) {
  const group = def.path.split("/")[0];
  const author = over.author || pick(def.people, r);
  const title = over.title || pick(def.titles, r);
  const onMain = r() < 0.45;
  const slug = title.split(":")[0];
  const p = {
    id: over.id ?? state.nextId++,
    group,
    project: def.path,
    ref: over.ref || (onMain ? "main" : `${slug}/${def.path.split("/")[1].split("-")[0]}-${Math.floor(100 + r() * 900)}`),
    sha: over.sha || sha(r),
    title,
    author,
    dept: D.PEOPLE[author]?.dept || "",
    trigger: over.trigger || (onMain ? "push" : pick(["merge_request", "merge_request", "push", "schedule"], r)),
    runner: def.runner,
    status: "waiting",
    stages: makeStages(def, r),
    stageIdx: 0,
    wait: 3 + r() * 10,
    queuedAt: state.now,
    startedAt: null,
    finishedAt: null,
    failAt: planFailure(def, r),
    lane: Math.floor(r() * 3),
    onBoard: true,
    retried: false,
  };
  return Object.assign(p, over.patch || {});
}

const defOf = (path) => D.PROJECT_DEFS.find((d) => d.path === path);

function finishAs(p, status, at) {
  p.status = status;
  p.finishedAt = at;
}

// 과거 기록 한 건
function pastPipeline(def, r, minutesAgo, outcome, over = {}) {
  const p = newPipeline(def, r, over);
  p.failAt = null;
  p.wait = 0;
  let total = 0;
  const failStage = outcome === "failed" ? (over.failStage ?? def.fail.stage) : -1;
  p.stages.forEach((s, i) => {
    if (outcome === "canceled" && i > 0) {
      s.status = "skipped";
      return;
    }
    if (failStage >= 0 && i > failStage) {
      s.status = "skipped";
      return;
    }
    if (i === failStage) {
      s.status = "failed";
      s.dur = Math.round(s.est * (0.5 + r() * 0.45));
    } else {
      s.status = "success";
      s.dur = s.est;
    }
    total += s.dur;
  });
  p.stageIdx = failStage >= 0 ? failStage : outcome === "canceled" ? 0 : p.stages.length - 1;
  p.finishedAt = state.now - minutesAgo * MIN;
  p.startedAt = p.finishedAt - (total / SIM_SPEED) * 1000;
  p.queuedAt = p.startedAt - 6000;
  p.status = outcome;
  p.onBoard = false;
  return p;
}

// 지금 흐르고 있는 한 건
function livePipeline(def, r, stageIdx, progress, over = {}) {
  const p = newPipeline(def, r, over);
  p.status = "running";
  p.wait = 0;
  let total = 0;
  p.stages.forEach((s, i) => {
    if (i < stageIdx) {
      s.status = "success";
      s.dur = s.est;
    } else if (i === stageIdx) {
      s.status = "running";
      s.dur = Math.round(s.est * progress);
    }
    total += s.dur;
  });
  p.stageIdx = stageIdx;
  p.startedAt = state.now - (total / SIM_SPEED) * 1000;
  p.queuedAt = p.startedAt - 5000;
  if (p.failAt && (p.failAt.stage < stageIdx || (p.failAt.stage === stageIdx && p.failAt.p <= progress))) p.failAt = null;
  return p;
}

function seedPipelines() {
  const r = D.rng(4242);
  const list = [];
  let id = 48921;

  // 지금 멈춰 있는 두 건
  const pay = defOf("backend/payment-service");
  const f1 = pastPipeline(pay, r, 7, "failed", { id: id--, title: pay.titles[0], author: "김도현", ref: "main", sha: "8f3c91a", trigger: "push" });
  f1.onBoard = true;
  f1.sticky = true;
  list.push(f1);
  const fs = defOf("data/feature-store");
  const f2 = pastPipeline(fs, r, 52, "failed", { id: 48917, title: fs.titles[0], author: "정우성", ref: "feat/vector-ranker", sha: "5e7b2a9", trigger: "merge_request" });
  f2.onBoard = true;
  f2.sticky = true;
  list.push(f2);

  // 지금 흐르는 것들
  const liveSeeds = [
    ["frontend/web-console", 2, 0.55, { id: 48920, title: defOf("frontend/web-console").titles[0], author: "박서연", sha: "c41b02e" }],
    ["backend/order-service", 1, 0.3],
    ["backend/search-indexer", 0, 0.7],
    ["backend/payment-service", 3, 0.4],
    ["backend/order-service", 4, 0.2],
    ["frontend/design-system", 1, 0.75],
    ["frontend/web-console", 0, 0.25],
    ["platform/gateway-api", 4, 0.6],
    ["platform/auth-service", 2, 0.15],
    ["platform/k8s-manifests", 1, 0.45],
    ["data/etl-pipelines", 1, 0.62],
    ["mobile/ios-app", 0, 0.5],
    ["mobile/android-app", 2, 0.7],
    ["infra/ci-templates", 3, 0.35],
  ];
  let liveId = 48922;
  liveSeeds.forEach(([path, s, pr, over]) => {
    const p = livePipeline(defOf(path), r, s, pr, over || { id: liveId++ });
    list.push(p);
  });

  // 대기 중 두 건
  ["backend/payment-service", "infra/terraform-modules"].forEach((path) => {
    const p = newPipeline(defOf(path), r, { id: liveId++ });
    p.wait = 4 + r() * 8;
    list.push(p);
  });

  // 지난 여섯 시간의 기록
  let ago = 14;
  id = 48916;
  for (let i = 0; i < 38; i++) {
    const def = pick(D.PROJECT_DEFS, r);
    const roll = r();
    const outcome = roll < 0.07 ? "failed" : roll < 0.11 ? "canceled" : "success";
    if (id === 48917) id--;
    list.push(pastPipeline(def, r, ago, outcome, { id: id-- }));
    ago += 4 + r() * 13;
  }
  state.nextId = liveId;
  return list;
}

state.pipelines = seedPipelines();
D.GROUPS.forEach((g, i) => {
  state.arrivals[g.key] = [46, 38, 31, 17, 11, 14][i];
});

// ---------- 파생 값 ----------

export const pipelineElapsed = (p) => p.stages.reduce((a, s) => a + s.dur, 0);
export const pipelineEst = (p) => p.stages.reduce((a, s) => a + s.est, 0);
export const stageProgress = (p) => {
  const s = p.stages[p.stageIdx];
  return s ? Math.min(1, s.dur / s.est) : 1;
};
export const boardPipelines = (s = state) => s.pipelines.filter((p) => p.status === "running" || p.status === "waiting" || (p.status === "failed" && p.onBoard));
export const getPipeline = (id) => state.pipelines.find((p) => p.id === Number(id));
export const activeIncident = (s = state) => s.incidents.find((i) => i.status === "investigating") || null;

export function counts(s = state) {
  let running = 0, waiting = 0, stopped = 0;
  for (const p of s.pipelines) {
    if (p.status === "running") running++;
    else if (p.status === "waiting") waiting++;
    else if (p.status === "failed" && p.onBoard) stopped++;
  }
  return { running, waiting, stopped };
}

export function successRate(s = state, days = 7) {
  const slice = s.daily.slice(-days);
  const ok = slice.reduce((a, d) => a + d.success, 0);
  const all = slice.reduce((a, d) => a + d.success + d.failed + d.canceled, 0);
  return all ? (ok / all) * 100 : 0;
}

export function runnerTotals(s = state) {
  let active = 0, max = 0, online = 0, paused = 0, offline = 0, stale = 0, queue = 0, qn = 0;
  for (const r of s.runners) {
    if (r.status === "online") {
      online++;
      active += r.active;
      max += r.max;
      queue += r.queueSec;
      qn++;
    } else if (r.status === "paused") paused++;
    else offline++;
    if (!r.current) stale++;
  }
  return { active, max, online, paused, offline, stale, util: max ? (active / max) * 100 : 0, queue: qn ? queue / qn : 0 };
}

export function jobLabel(p) {
  const s = p.stages[p.stageIdx];
  const def = defOf(p.project);
  if (p.status === "failed") return def?.fail.stage === p.stageIdx ? def.fail.job : s.jobs[s.jobs.length - 1].name;
  return s?.jobs.find((j) => s.dur / s.est < j.frac)?.name || s?.jobs[s.jobs.length - 1].name;
}

export function jobStatus(stage, job, idx) {
  if (stage.status === "success") return "success";
  if (stage.status === "pending" || stage.status === "skipped") return stage.status;
  const prog = stage.dur / stage.est;
  const last = idx === stage.jobs.length - 1;
  if (stage.status === "failed") return last ? "failed" : "success";
  return prog >= job.frac && !last ? "success" : "running";
}

// 지금 확인할 일: 사람이 손을 대야 풀리는 것만 모은다.
export function attention(s = state) {
  const out = [];
  s.pipelines
    .filter((p) => p.status === "failed" && p.onBoard)
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .slice(0, 4)
    .forEach((p) => {
      out.push({
        key: `p${p.id}`, tone: "crit", rank: 1,
        title: `#${p.id} ${p.project.split("/")[1]}, ${p.stages[p.stageIdx].label} 단계에서 실패`,
        sub: `${jobLabel(p)} 잡`, who: p.author, ts: p.finishedAt,
        open: `pipeline:${p.id}`,
        act: { label: "재시도", action: "retry", arg: p.id },
      });
    });
  s.vulns.filter((v) => v.severity === "critical" && v.status === "open").forEach((v) => {
    out.push({ key: v.id, tone: "crit", rank: 0, title: `${v.cve} 치명적 취약점 미조치`, sub: `${v.project}, ${v.pkg}`, ts: s.now - v.days * 1440 * MIN, open: `vuln:${v.id}`, act: { label: "검토 시작", action: "vuln-review", arg: v.id } });
  });
  s.runners.filter((r) => r.status === "offline").forEach((r) => {
    out.push({ key: r.id, tone: "warn", rank: 2, title: `${r.name} 러너 응답 없음`, sub: `${r.region}, 마지막 응답 ${Math.round(r.contactSec / 3600)}시간 전`, route: "runners", act: { label: "재시작", action: "runner-restart", arg: r.id } });
  });
  s.mrs.filter((m) => (m.status === "open" || m.status === "draft") && m.ageHours >= 72).forEach((m) => {
    out.push({ key: `mr${m.iid}`, tone: "warn", rank: 3, title: `!${m.iid} 리뷰가 ${m.ageHours}시간째 멈춰 있음`, sub: m.title, who: m.reviewer, open: `mr:${m.iid}`, act: { label: "리뷰 요청", action: "mr-nudge", arg: m.iid } });
  });
  const pend = s.access.filter((a) => a.status === "pending");
  if (pend.length) out.push({ key: "access", tone: "warn", rank: 4, title: `권한 요청 ${pend.length}건이 결재를 기다림`, sub: pend.map((a) => a.requester).join(", "), route: "security", act: { label: "결재하기", nav: "security" } });
  const no2fa = s.users.filter((u) => !u.twoFactor && u.status !== "blocked");
  if (no2fa.length) out.push({ key: "2fa", tone: "warn", rank: 5, title: `2단계 인증을 켜지 않은 계정 ${no2fa.length}개`, sub: no2fa.map((u) => u.name).join(", "), route: "security", act: { label: "계정 보기", nav: "security" } });
  return out.sort((a, b) => a.rank - b.rank);
}

export function routeCounts(s = state) {
  const c = counts(s);
  return {
    pipelines: c.stopped,
    runners: s.runners.filter((r) => r.status === "offline").length,
    code: s.mrs.filter((m) => (m.status === "open" || m.status === "draft") && m.ageHours >= 72).length,
    infra: s.incidents.filter((i) => i.status === "investigating").length,
    security: s.vulns.filter((v) => v.severity === "critical" && v.status === "open").length + s.access.filter((a) => a.status === "pending").length,
  };
}

// 서랍에 보여 줄 잡 로그
export function pipelineLog(p) {
  const def = defOf(p.project);
  const lines = [];
  let t = p.startedAt || p.queuedAt;
  const stamp = () => `[${hhmmss(t)}]`;
  if (p.status === "waiting") return [{ t: `[${hhmmss(p.queuedAt)}]`, text: `러너 ${p.runner} 슬롯을 기다리는 중` }];
  lines.push({ t: stamp(), text: `Running with gitlab-runner 17.8.2 on ${p.runner}` });
  t += 2000;
  lines.push({ t: stamp(), text: `Fetching ${p.project} @ ${p.sha} (${p.ref})` });
  p.stages.forEach((s, i) => {
    if (s.status === "pending" || s.status === "skipped") return;
    s.jobs.forEach((j, ji) => {
      const js = jobStatus(s, j, ji);
      const jt = t + ((s.dur * j.frac) / SIM_SPEED) * 1000;
      if (js === "success") lines.push({ t: `[${hhmmss(jt)}]`, text: `✓ ${j.name} (${dur(s.est * (ji === 0 ? j.frac : j.frac - s.jobs[ji - 1].frac))})`, cls: "ok" });
      else if (js === "running") lines.push({ t: `[${hhmmss(state.now)}]`, text: `▸ ${j.name} 실행 중…` });
      else if (js === "failed") {
        const tpl = def.fail.stage === i ? def.fail : { job: j.name, lines: [`${j.name}: exit status 1`] };
        tpl.lines.forEach((l) => lines.push({ t: `[${hhmmss(jt)}]`, text: l, cls: "err" }));
        lines.push({ t: `[${hhmmss(jt + 1000)}]`, text: `ERROR: Job failed: ${tpl.job} exited with code 1`, cls: "err" });
      }
    });
    t += (s.dur / SIM_SPEED) * 1000;
  });
  if (p.status === "success") lines.push({ t: `[${hhmmss(p.finishedAt)}]`, text: "Pipeline succeeded.", cls: "ok" });
  if (p.status === "canceled") lines.push({ t: `[${hhmmss(p.finishedAt)}]`, text: "Pipeline canceled: superseded by newer commit." });
  return lines;
}

// ---------- 기록 남기기 ----------

function audit(category, action, target) {
  state.audit.unshift({ id: state.nextAudit++, ts: state.now, actor: "나", role: "Owner", category, action, target, ip: "10.24.10.21", ok: true, mine: true });
}

function activity(tone, actor, title, target, link) {
  state.activities.unshift({ id: `a${state.now}-${Math.random().toString(36).slice(2, 6)}`, tone, actor, title, target, ts: state.now, link });
  if (state.activities.length > 14) state.activities.length = 14;
}

// ---------- 시뮬레이션 한 걸음 ----------

function spawn(over) {
  const totalW = D.GROUPS.reduce((a, g) => a + g.weight, 0);
  let roll = Math.random() * totalW;
  let group = D.GROUPS[0];
  for (const g of D.GROUPS) {
    roll -= g.weight;
    if (roll <= 0) {
      group = g;
      break;
    }
  }
  const defs = D.PROJECT_DEFS.filter((d) => d.path.startsWith(group.key + "/"));
  const p = newPipeline(over?.def || pick(defs), Math.random, over);
  p.queuedAt = state.now;
  state.pipelines.unshift(p);
  return p;
}

function speedFor(p) {
  const inc = activeIncident();
  if (inc && inc.group === p.group) return 0.5;
  return 1;
}

let jitterClock = 0;

export function step(dt) {
  state.now = Date.now();
  if (!state.live) return;
  const today = state.daily[state.daily.length - 1];

  for (const p of state.pipelines) {
    if (p.status === "waiting") {
      p.wait -= dt;
      if (p.wait <= 0) {
        p.status = "running";
        p.startedAt = state.now;
        p.stages[0].status = "running";
      }
    } else if (p.status === "running") {
      const s = p.stages[p.stageIdx];
      s.dur += SIM_SPEED * speedFor(p) * dt;
      if (p.failAt && p.failAt.stage === p.stageIdx && s.dur >= s.est * p.failAt.p) {
        s.status = "failed";
        s.dur = Math.round(s.dur);
        for (let i = p.stageIdx + 1; i < p.stages.length; i++) p.stages[i].status = "skipped";
        finishAs(p, "failed", state.now);
        p.onBoard = true;
        p.boardUntil = state.now + 5 * MIN;
        today.failed++;
        activity("crit", p.author, `파이프라인 #${p.id} ${s.label} 실패`, p.project, "pipelines");
      } else if (s.dur >= s.est) {
        s.dur = s.est;
        s.status = "success";
        p.stageIdx++;
        if (p.stageIdx >= p.stages.length) {
          p.stageIdx = p.stages.length - 1;
          finishAs(p, "success", state.now);
          p.arrivedAt = state.now;
          state.arrivals[p.group] = (state.arrivals[p.group] || 0) + 1;
          today.success++;
          if (p.ref === "main" && Math.random() < 0.5) activity("good", p.author, `#${p.id} 배포 완료`, p.project, "pipelines");
        } else {
          p.stages[p.stageIdx].status = "running";
        }
      }
    } else if (p.status === "failed" && p.onBoard && !p.sticky && p.boardUntil && state.now > p.boardUntil) {
      p.onBoard = false;
    }
  }

  const c = counts();
  const flowing = c.running + c.waiting;
  const odds = flowing < 11 ? 0.55 : flowing < 15 ? 0.3 : flowing < 19 ? 0.12 : 0.02;
  if (Math.random() < odds * dt) spawn();

  if (state.pipelines.length > 90) {
    state.pipelines = state.pipelines.filter((p, i) => i < 80 || p.status === "running" || p.status === "waiting" || p.onBoard);
  }

  // 러너와 클러스터 수치의 잔 움직임
  jitterClock += dt;
  if (jitterClock >= 2) {
    jitterClock = 0;
    const j = (v, amp, lo, hi) => Math.min(hi, Math.max(lo, v + (Math.random() - 0.5) * amp));
    for (const r of state.runners) {
      if (r.status === "online") {
        if (Math.random() < 0.6) r.active = Math.round(Math.min(r.max, Math.max(Math.ceil(r.max * 0.25), r.active + (Math.random() < 0.5 ? -1 : 1))));
        r.cpu = j(r.cpu, 6, 20, 96);
        r.mem = j(r.mem, 3, 20, 94);
        r.contactSec = 1 + Math.floor(Math.random() * 6);
      } else if (r.status === "paused") {
        r.active = Math.max(0, r.active - 1);
        r.cpu = j(r.cpu, 2, 3, 15);
        r.contactSec = 1 + Math.floor(Math.random() * 14);
      } else {
        r.contactSec += 2;
      }
    }
    const cl = state.cluster;
    const hot = !!activeIncident();
    cl.cpu = j(cl.cpu, 3, 40, 88);
    cl.mem = j(cl.mem, 1.500, 55, 86);
    cl.iops = j(cl.iops, 4, hot ? 76 : 38, hot ? 95 : 62);
    cl.pgPool = j(cl.pgPool, 4, 35, 80);
    cl.redisMem = j(cl.redisMem, 1.500, 40, 62);
    cl.network = j(cl.network, 90, 900, 1900);
    cl.sidekiq = Math.round(j(cl.sidekiq, 3, 0, 14));
    for (const n of cl.nodes) {
      const g2 = n.name === "gitaly-02";
      n.cpu = j(n.cpu, 4, g2 && hot ? 80 : 25, g2 && hot ? 96 : g2 ? 68 : 78);
      n.mem = j(n.mem, 2, 40, g2 && hot ? 92 : 82);
    }
  }
}

// ---------- 사용자 동작 ----------

export const actions = {
  navigate(route) {
    state.route = route;
    state.drawer = null;
    emit();
  },
  open(ref) {
    const [type, id] = String(ref).split(":");
    state.drawer = { type, id };
    emit();
  },
  close() {
    state.drawer = null;
    emit();
  },
  ui(key, value) {
    state.ui[key] = value;
    emit();
  },
  toggleTable(key) {
    state.ui.tables[key] = !state.ui.tables[key];
    emit();
  },
  toggleLive() {
    state.live = !state.live;
    toast({ title: state.live ? "실시간 갱신을 다시 시작했습니다" : "실시간 갱신을 멈췄습니다", desc: state.live ? "" : "화면의 값은 지금 시점에 고정됩니다.", tone: state.live ? "good" : "warn" });
    emit();
  },
  retry(id) {
    const old = getPipeline(id);
    if (!old) return;
    old.onBoard = false;
    old.retried = true;
    const p = spawn({ def: defOf(old.project), title: old.title, author: old.author, ref: old.ref, sha: old.sha, trigger: old.trigger });
    p.failAt = null;
    p.wait = 2.500;
    p.retryOf = old.id;
    audit("pipeline", "실패한 파이프라인 재시도", `#${old.id} → #${p.id} ${old.project}`);
    activity("run", "나", `#${old.id} 재시도, #${p.id}로 다시 실행`, old.project, "pipelines");
    toast({ title: `#${p.id} 재시도를 시작했습니다`, desc: `${old.project}, #${old.id}에서 이어받음`, tone: "run" });
    if (state.drawer?.type === "pipeline" && Number(state.drawer.id) === old.id) state.drawer = { type: "pipeline", id: String(p.id) };
    emit();
  },
  cancel(id) {
    const p = getPipeline(id);
    if (!p || (p.status !== "running" && p.status !== "waiting")) return;
    const s = p.stages[p.stageIdx];
    if (s.status === "running") s.status = "skipped";
    p.stages.forEach((x) => {
      if (x.status === "pending") x.status = "skipped";
    });
    finishAs(p, "canceled", state.now);
    if (!p.startedAt) p.startedAt = state.now;
    state.daily[state.daily.length - 1].canceled++;
    audit("pipeline", "파이프라인 취소", `#${p.id} ${p.project}`);
    toast({ title: `#${p.id}를 취소했습니다`, desc: p.project, tone: "warn" });
    emit();
  },
  run() {
    const p = spawn();
    p.wait = 2;
    p.trigger = "manual";
    audit("pipeline", "파이프라인 수동 실행", `#${p.id} ${p.project}`);
    toast({ title: `#${p.id}를 실행했습니다`, desc: `${p.project} (${p.ref})`, tone: "run" });
    emit();
  },
  "runner-toggle"(id) {
    const r = state.runners.find((x) => x.id === id);
    if (!r || r.status === "offline") return;
    r.status = r.status === "online" ? "paused" : "online";
    audit("runner", r.status === "paused" ? "러너 일시 중지" : "러너 재개", r.name);
    toast({ title: r.status === "paused" ? `${r.name}을 일시 중지했습니다` : `${r.name}을 다시 켰습니다`, desc: r.status === "paused" ? "실행 중인 잡이 끝나면 새 잡을 받지 않습니다." : "새 잡을 다시 받습니다.", tone: r.status === "paused" ? "warn" : "good" });
    emit();
  },
  "runner-restart"(id) {
    const r = state.runners.find((x) => x.id === id);
    if (!r) return;
    r.status = "online";
    r.contactSec = 1;
    r.active = 1;
    r.cpu = 22;
    r.mem = 31;
    audit("runner", "러너 재시작", r.name);
    activity("good", "나", `${r.name} 러너 재시작`, r.region, "runners");
    toast({ title: `${r.name}이 다시 응답합니다`, desc: "재시작 후 온라인 상태로 돌아왔습니다." });
    emit();
  },
  "incident-status"(arg) {
    const [id, status] = String(arg).split("|");
    const inc = state.incidents.find((i) => i.id === id);
    if (!inc) return;
    inc.status = status;
    const label = status === "mitigated" ? "완화" : status === "resolved" ? "복구 완료" : "조사 중";
    if (status !== "investigating" && !inc.durationMin) inc.durationMin = Math.round((state.now - inc.startedAt) / MIN);
    inc.timeline.push({ ts: state.now, actor: "나", message: `상태를 '${label}'(으)로 바꿈` });
    if (status === "resolved" || status === "mitigated") {
      const n = state.cluster.nodes.find((x) => x.name === "gitaly-02");
      if (n && inc.id === "INC-2026-114") {
        n.status = status === "resolved" ? "healthy" : "degraded";
        n.cpu = 62;
        n.mem = 70;
      }
    }
    audit("system", `인시던트 상태 변경: ${label}`, `${inc.id} ${inc.service}`);
    activity(status === "resolved" ? "good" : "warn", "나", `${inc.id} ${label}로 전환`, inc.service, "infra");
    toast({ title: `${inc.id}를 '${label}'로 바꿨습니다`, desc: inc.title, tone: status === "resolved" ? "good" : "warn" });
    emit();
  },
  "mr-approve"(iid) {
    const m = state.mrs.find((x) => x.iid === Number(iid));
    if (!m || m.approvals >= m.required) return;
    m.approvals++;
    if (m.approvals >= m.required && m.status === "open") m.status = "approved";
    audit("permission", "MR 승인", `!${m.iid} ${m.project}`);
    toast({ title: `!${m.iid}를 승인했습니다`, desc: `승인 ${m.approvals}/${m.required}${m.status === "approved" ? ", 이제 머지할 수 있습니다" : ""}` });
    emit();
  },
  "mr-merge"(iid) {
    const m = state.mrs.find((x) => x.iid === Number(iid));
    if (!m || m.status !== "approved") return;
    m.status = "merged";
    audit("pipeline", "MR 머지", `!${m.iid} ${m.project} → ${m.target}`);
    activity("good", "나", `MR !${m.iid} 머지`, m.project, "code");
    toast({ title: `!${m.iid}를 머지했습니다`, desc: `${m.source} → ${m.target}` });
    emit();
  },
  "mr-nudge"(iid) {
    const m = state.mrs.find((x) => x.iid === Number(iid));
    if (!m) return;
    m.nudged = true;
    toast({ title: `${m.reviewer} 님에게 리뷰를 요청했습니다`, desc: `!${m.iid} ${m.title}`, tone: "run" });
    emit();
  },
  "access-approve"(id) {
    const a = state.access.find((x) => x.id === id);
    if (!a || a.status !== "pending") return;
    a.approvals++;
    a.myApproval = true;
    const need = a.twoPerson ? 2 : 1;
    if (a.approvals >= need) {
      a.status = "approved";
      audit("permission", `${a.to} 권한 부여`, `${a.requester}, ${a.target}`);
      toast({ title: `${a.requester} 님의 요청을 승인했습니다`, desc: `${a.target}, ${a.to}${a.expiresDays ? ` (${a.expiresDays}일)` : ""}` });
    } else {
      audit("permission", "권한 요청 1차 승인", `${a.requester}, ${a.target}`);
      toast({ title: "1차 승인을 남겼습니다", desc: "다른 Owner 한 명이 더 승인해야 권한이 부여됩니다.", tone: "run" });
    }
    emit();
  },
  "access-reject"(id) {
    const a = state.access.find((x) => x.id === id);
    if (!a || a.status !== "pending") return;
    a.status = "rejected";
    audit("permission", "권한 요청 반려", `${a.requester}, ${a.target}`);
    toast({ title: `${a.requester} 님의 요청을 반려했습니다`, desc: a.target, tone: "warn" });
    emit();
  },
  "vuln-review"(id) {
    const v = state.vulns.find((x) => x.id === id);
    if (!v) return;
    v.status = "in-review";
    audit("security", "취약점 검토 시작", `${v.cve} ${v.project}`);
    toast({ title: `${v.cve} 검토를 시작했습니다`, desc: v.project, tone: "run" });
    emit();
  },
  "vuln-resolve"(id) {
    const v = state.vulns.find((x) => x.id === id);
    if (!v) return;
    v.status = "resolved";
    audit("security", "취약점 조치 완료 처리", `${v.cve} ${v.project}`);
    toast({ title: `${v.cve}를 조치 완료로 표시했습니다`, desc: v.project });
    emit();
  },
  cleanup(id) {
    const c = state.cleanup.find((x) => x.id === id);
    if (!c || c.cleaned) return;
    c.cleaned = true;
    audit("system", `스토리지 정리: ${c.kind}`, `${c.project} (${Math.round(c.sizeMb / 1024)} GB)`);
    toast({ title: `${Math.round(c.sizeMb / 1024)} GB를 정리했습니다`, desc: `${c.project}, ${c.kind}` });
    emit();
  },
  "cleanup-all"() {
    const left = state.cleanup.filter((c) => !c.cleaned);
    if (!left.length) return;
    const gb = Math.round(left.reduce((a, c) => a + c.sizeMb, 0) / 1024);
    left.forEach((c) => (c.cleaned = true));
    audit("system", "스토리지 일괄 정리", `${left.length}건, ${gb} GB`);
    toast({ title: `${gb} GB를 한 번에 정리했습니다`, desc: `정리 대상 ${left.length}건` });
    emit();
  },
  check(id) {
    for (const stepItem of state.upgrade) {
      const item = stepItem.checklist.find((c) => c.id === id);
      if (item) {
        item.done = !item.done;
        audit("system", item.done ? "업그레이드 점검 항목 완료" : "업그레이드 점검 항목 되돌림", `${stepItem.version}: ${item.label}`);
        break;
      }
    }
    emit();
  },
  "user-2fa"(name) {
    const u = state.users.find((x) => x.name === name);
    if (!u) return;
    u.reminded = true;
    toast({ title: `${u.name} 님에게 2단계 인증 안내를 보냈습니다`, desc: "7일 안에 설정하지 않으면 계정이 잠깁니다.", tone: "run" });
    emit();
  },
};
