// 인프라: 노드, 가용성, 인시던트, 스토리지, 업그레이드 경로

import { esc, st, tag, num, fix1, meter, agoTs, bullet, legend, size, icon } from "../ui.js";
import { SERIES, dataTable } from "../charts.js";
import { INSTANCE, SERVICES, STORAGE_TREND, MTTR } from "../data.js";
import { blockHead, tableToggle, INC_STATUS, NODE_STATUS } from "../parts.js";

function gauges(s) {
  const c = s.cluster;
  const g = (label, pct, foot, warn, crit) => `
    <div class="vital">
      <div class="vital-label">${label}</div>
      <div class="vital-row"><div class="vital-value">${Math.round(pct)}<small>%</small></div></div>
      <div style="margin-top:10px">${meter(pct, { warn, crit, label }).replace('<span class="meter-val">', '<span class="meter-val" hidden>')}</div>
      <div class="vital-foot">${foot}</div>
    </div>`;
  return `<div class="vitals">
    ${g("CPU", c.cpu, `네트워크 <span class="num">${num(c.network)}</span> Mbps`)}
    ${g("메모리", c.mem, `Redis 메모리 <span class="num">${Math.round(c.redisMem)}</span>%`)}
    ${g("Gitaly NVMe IOPS", c.iops, c.iops >= 80 ? "포화에 가깝습니다" : "여유 있음", 70, 80)}
    ${g("PostgreSQL 커넥션 풀", c.pgPool, `Sidekiq 대기 <span class="num">${c.sidekiq}</span>건`)}
  </div>`;
}

function nodes(s) {
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>노드</th><th>상태</th><th>CPU</th><th>메모리</th><th>디스크</th></tr></thead>
    <tbody>${s.cluster.nodes
      .map((n) => {
        const ns = NODE_STATUS[n.status];
        return `<tr>
          <td><div class="cell-main mono" style="font-size:.8125rem">${esc(n.name)}</div><div class="cell-sub">${esc(n.role)}</div></td>
          <td>${st(ns.kind, ns.label)}</td>
          <td style="min-width:120px">${meter(n.cpu, { label: "CPU" })}</td>
          <td style="min-width:120px">${meter(n.mem, { label: "메모리" })}</td>
          <td style="min-width:120px">${meter(n.disk, { label: "디스크" })}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>`;
}

function uptime(s) {
  const DAY = 86400000;
  const today = new Date(s.now);
  today.setHours(0, 0, 0, 0);
  const names = ["정상", "성능 저하", "중단"];
  return `<ul class="plate rows uptime">${SERVICES.map(
    (sv) => `<li>
      <div class="row-body">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline">
          <div class="cell-main">${esc(sv.name)} <span class="cell-sub" style="font-weight:400">${esc(sv.tier)}</span></div>
          <div class="num" style="white-space:nowrap"><b>${sv.uptime.toFixed(2)}%</b> <span class="cell-sub">${sv.latency}ms</span></div>
        </div>
        <div class="days" role="img" aria-label="${esc(sv.name)} 최근 90일 가용성 ${sv.uptime}%, 성능 저하 ${sv.days.filter((d) => d === 1).length}일">${sv.days
          .map((d, i) => {
            const date = new Date(today.getTime() - (89 - i) * DAY);
            return `<i data-d="${d}" data-tip="${date.getMonth() + 1}월 ${date.getDate()}일\n${names[d]}"></i>`;
          })
          .join("")}</div>
      </div>
    </li>`
  ).join("")}</ul>
  <div class="block-note" style="display:flex;justify-content:space-between;margin-top:10px"><span>90일 전</span><span class="legend"><span><i style="background:var(--good)"></i>정상</span><span><i style="background:var(--warn)"></i>성능 저하</span><span><i style="background:var(--crit)"></i>중단</span></span><span>오늘</span></div>`;
}

function incidents(s) {
  return `<ul class="plate rows">${s.incidents
    .map((i) => {
      const is = INC_STATUS[i.status];
      const mins = i.status === "investigating" ? Math.round((s.now - i.startedAt) / 60000) : i.durationMin;
      return `<li class="todo-link" data-open="incident:${i.id}" tabindex="0" role="link" style="align-items:flex-start">
        <span style="padding-top:1px">${tag(i.severity, i.severity === "S1" ? "crit" : i.severity === "S2" ? "warn" : "")}</span>
        <div class="row-body">
          <div class="cell-main">${esc(i.title)}</div>
          <div class="cell-sub">${esc(i.service)}, ${esc(i.owner)}, ${agoTs(i.startedAt, s.now)} 시작, <span class="num">${mins}분</span>${i.status === "investigating" ? "째" : " 걸림"}</div>
        </div>
        ${st(is.kind, is.label)}
      </li>`;
    })
    .join("")}</ul>`;
}

function cleanup(s) {
  const left = s.cleanup.filter((c) => !c.cleaned);
  const gb = left.reduce((a, c) => a + c.sizeMb, 0);
  if (!left.length) return `<div class="plate"><div class="empty"><strong>정리할 것이 남아 있지 않습니다</strong>보존 기간을 넘긴 아티팩트와 쓰지 않는 태그가 생기면 다시 나타납니다.</div></div>`;
  return `<ul class="plate rows">${s.cleanup
    .map(
      (c) => `<li${c.cleaned ? ' style="opacity:.55"' : ""}>
        ${bullet(c.project)}
        <div class="row-body">
          <div class="cell-main clip">${esc(c.project)}</div>
          <div class="cell-sub">${esc(c.kind)}, ${c.ageDays}일 지남</div>
        </div>
        <span class="num" style="font-weight:600;white-space:nowrap">${size(c.sizeMb)}</span>
        ${c.cleaned ? st("good", "정리함") : `<button class="btn btn-sm" type="button" data-action="cleanup" data-arg="${c.id}">정리</button>`}
      </li>`
    )
    .join("")}</ul>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:12px;flex-wrap:wrap">
      <span class="block-note">남은 ${left.length}건을 정리하면 <b class="num" style="color:var(--ink)">${size(gb)}</b>가 비워집니다.</span>
      <button class="btn" type="button" data-action="cleanup-all">남은 ${left.length}건 모두 정리</button>
    </div>`;
}

// 업그레이드 경로: 실제로 순서가 있는 여정이라 노선과 역으로 그린다.
function upgrade(s) {
  const steps = s.upgrade;
  const doneOf = (st2) => st2.checklist.filter((c) => c.done).length;
  const open = steps.find((x) => x.version === s.ui.upgradeOpen) || steps[1];
  const stations = [
    { version: INSTANCE.version, kind: "현재", state: "now" },
    ...steps.map((x) => ({ version: x.version, kind: x.kind, state: doneOf(x) === x.checklist.length ? "done" : doneOf(x) > 0 ? "doing" : "todo", count: `${doneOf(x)}/${x.checklist.length}`, pick: true })),
  ];
  return `
  <div class="plate plate-pad">
    <div class="upline" role="group" aria-label="업그레이드 경로">
      ${stations
        .map((x, i) => {
          const inner = `<span class="up-dot" data-s="${x.state}">${x.state === "done" ? icon("check", 11, 3.500) : ""}</span><span class="up-ver mono">${esc(x.version)}</span><span class="up-kind">${esc(x.kind)}${x.count ? `, 점검 ${x.count}` : ""}</span>`;
          const node = x.pick
            ? `<button type="button" class="up-stop" data-ui="upgradeOpen" data-value="${x.version}" aria-pressed="${open.version === x.version}">${inner}</button>`
            : `<div class="up-stop">${inner}</div>`;
          return `${i ? `<span class="up-rail" data-s="${stations[i].state === "done" ? "done" : ""}"></span>` : ""}${node}`;
        })
        .join("")}
    </div>
    <div class="up-detail">
      <div>
        <h3 class="up-title"><span class="mono">${esc(open.version)}</span> ${tag(open.kind === "목표" ? "목표 버전" : "필수 경유")}</h3>
        <p class="prose" style="margin-top:6px">${esc(open.notes)}</p>
        <ul class="up-high">${open.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
      </div>
      <ul class="checks">${open.checklist
        .map((c) => `<li><button type="button" class="check" data-action="check" data-arg="${c.id}" role="checkbox" aria-checked="${c.done}"><span class="check-box">${c.done ? icon("check", 12, 3.500) : ""}</span><span>${esc(c.label)}</span></button></li>`)
        .join("")}</ul>
    </div>
  </div>
  <p class="block-note" style="margin-top:10px">다음 점검 시간은 ${esc(INSTANCE.maintenance)}입니다. 경유 버전을 건너뛰면 배치 마이그레이션이 깨질 수 있습니다.</p>`;
}

export function render(s) {
  const healthy = s.cluster.nodes.filter((n) => n.status === "healthy").length;
  const used = STORAGE_TREND[STORAGE_TREND.length - 1];
  const usedGb = used.repo + used.artifacts + used.registry + used.other;
  const stTable = s.ui.tables.storage;
  return `
  <div class="page-head">
    <div data-live="in-head">
      <h1 class="page-title">인프라</h1>
      <p class="page-sub">코어 노드 <span class="num">${s.cluster.nodes.length}</span>개 중 <span class="num">${healthy}</span>개가 정상입니다. 스토리지는 <span class="num">${num(INSTANCE.storageQuotaGb)}</span> GB 중 <span class="num">${num(usedGb)}</span> GB를 쓰고 있습니다.</p>
    </div>
  </div>

  <div data-live="in-gauges">${gauges(s)}</div>

  <div class="cols cols-even" style="margin-top:48px">
    <section class="block">
      ${blockHead("노드", "")}
      <div data-live="in-nodes">${nodes(s)}</div>
    </section>
    <section class="block">
      ${blockHead("서비스 가용성", "최근 90일, 하루 한 칸")}
      ${uptime(s)}
    </section>
  </div>

  <div class="cols cols-2" style="margin-top:48px">
    <section class="block">
      ${blockHead("인시던트", "")}
      <div data-live="in-inc">${incidents(s)}</div>
    </section>
    <section class="block">
      ${blockHead("평균 복구 시간", "월별, 분")}
      <div class="chart" data-chart="mttr"></div>
      <p class="block-note" style="margin-top:10px">여섯 달 사이 ${MTTR[0].mttr}분에서 ${MTTR[MTTR.length - 1].mttr}분으로 절반이 됐습니다.</p>
    </section>
  </div>

  <div class="cols cols-2" style="margin-top:48px">
    <section class="block">
      <div data-live="in-st-head">${blockHead("스토리지", "월별 사용량, GB", tableToggle("storage", stTable))}</div>
      <div data-live="in-st">${stTable
        ? `<div class="plate">${dataTable(STORAGE_TREND, [{ key: "label", label: "월" }, { key: "repo", label: "저장소" }, { key: "artifacts", label: "CI 아티팩트" }, { key: "registry", label: "컨테이너" }, { key: "other", label: "패키지·LFS" }])}</div>`
        : `<div class="chart" data-chart="storage"></div><div style="margin-top:10px">${legend(SERIES.storage)}</div>`}</div>
    </section>
    <section class="block">
      ${blockHead("정리할 수 있는 것", "보존 기간을 넘겼거나 쓰이지 않는 데이터")}
      <div data-live="in-clean">${cleanup(s)}</div>
    </section>
  </div>

  <section class="block" style="margin-top:48px">
    ${blockHead("업그레이드 경로", `${INSTANCE.version}에서 ${INSTANCE.targetVersion}까지`)}
    <div data-live="in-up">${upgrade(s)}</div>
  </section>`;
}
