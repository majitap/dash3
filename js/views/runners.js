// 러너: 슬롯이 얼마나 차 있는지, 어느 러너를 손봐야 하는지

import { esc, st, tag, fix1, meter, icon, num } from "../ui.js";
import { runnerTotals } from "../store.js";
import { spark } from "../charts.js";
import { EXECUTOR_LABEL } from "../data.js";
import { blockHead, RUNNER_STATUS } from "../parts.js";

function contact(sec) {
  if (sec < 60) return `${sec}초 전`;
  if (sec < 3600) return `${Math.round(sec / 60)}분 전`;
  return `${Math.round(sec / 3600)}시간 전`;
}

// 슬롯 벽: 칸 하나가 동시 실행 슬롯 하나다. 켜진 칸이 지금 잡을 돌리고 있다.
function slotWall(s) {
  return `
  <section class="board board-slots" aria-label="러너별 슬롯 사용 현황">
    <header class="board-head">
      <div>
        <h2 class="board-title">슬롯 현황</h2>
        <p class="board-sub">칸 하나가 동시 실행 슬롯 하나입니다. 켜진 칸에서 지금 잡이 돌고 있습니다.</p>
      </div>
      <ul class="board-legend"><li><i class="key key-slot-on"></i>사용 중</li><li><i class="key key-slot-off"></i>비어 있음</li></ul>
    </header>
    <div class="slotwall">
      ${s.runners
        .map((r) => {
          const off = r.status !== "online";
          const cells = Array.from({ length: r.max }, (_, i) => `<i${!off && i < r.active ? ' class="on"' : ""}></i>`).join("");
          const util = r.max ? Math.round((r.active / r.max) * 100) : 0;
          return `<div class="slotrow${off ? " is-off" : ""}">
            <div class="slotrow-name"><b>${esc(r.name)}</b><span>${esc(EXECUTOR_LABEL[r.executor])}</span></div>
            <div class="slots" role="img" aria-label="${esc(r.name)}: 슬롯 ${r.max}개 중 ${off ? 0 : r.active}개 사용">${cells}</div>
            <div class="slotrow-val num">${off ? `<span class="slot-state" data-s="${r.status}">${RUNNER_STATUS[r.status].label}</span>` : `<b>${r.active}</b>/${r.max} <span>${util}%</span>`}</div>
          </div>`;
        })
        .join("")}
    </div>
  </section>`;
}

function table(s) {
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>러너</th><th>상태</th><th>버전</th><th>CPU</th><th>메모리</th><th class="r">평균 대기</th><th>최근 7일 잡</th><th><span class="sr-only">동작</span></th></tr></thead>
    <tbody>${s.runners
      .map((r) => {
        const rs = RUNNER_STATUS[r.status];
        const act =
          r.status === "offline"
            ? `<button class="btn btn-sm" type="button" data-action="runner-restart" data-arg="${r.id}">${icon("retry", 13)}재시작</button>`
            : `<button class="btn btn-sm${r.status === "online" ? " btn-quiet" : ""}" type="button" data-action="runner-toggle" data-arg="${r.id}">${r.status === "online" ? "일시 중지" : "다시 켜기"}</button>`;
        const week = r.jobs7d.reduce((a, b) => a + b, 0);
        return `<tr>
          <td>
            <div class="cell-main mono" style="font-size:.8125rem">${esc(r.name)}</div>
            <div class="cell-sub">${esc(EXECUTOR_LABEL[r.executor])}, ${esc(r.region)}, 마지막 응답 ${contact(r.contactSec)}</div>
          </td>
          <td>${st(rs.kind, rs.label, rs.ico)}</td>
          <td><span class="mono">${esc(r.version)}</span> ${r.current ? "" : tag("구버전", "warn")}</td>
          <td style="min-width:130px">${r.status === "offline" ? '<span style="color:var(--ink-3)">측정 없음</span>' : meter(r.cpu, { label: "CPU" })}</td>
          <td style="min-width:130px">${r.status === "offline" ? '<span style="color:var(--ink-3)">측정 없음</span>' : meter(r.mem, { label: "메모리" })}</td>
          <td class="r num">${r.status === "offline" ? "" : `${fix1(r.queueSec)}초`}</td>
          <td><span style="display:inline-flex;align-items:center;gap:10px">${spark(r.jobs7d, { w: 80, h: 26, color: "var(--chart-neutral)", label: "최근 7일 잡 수 추이" })}<span class="num" style="color:var(--ink-2)">${num(week)}건</span></span></td>
          <td class="r">${act}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>`;
}

function byExecutor(s) {
  const groups = {};
  for (const r of s.runners) {
    const g = (groups[r.executor] ||= { online: 0, total: 0, active: 0, max: 0 });
    g.total++;
    if (r.status === "online") {
      g.online++;
      g.active += r.active;
      g.max += r.max;
    }
  }
  return `<div class="plate"><table>
    <thead><tr><th>실행기</th><th class="r">온라인</th><th class="r">슬롯</th><th>사용률</th></tr></thead>
    <tbody>${Object.entries(groups)
      .map(([k, g]) => `<tr><td class="cell-main">${esc(EXECUTOR_LABEL[k])}</td><td class="r num">${g.online}/${g.total}</td><td class="r num">${g.active}/${g.max}</td><td style="min-width:150px">${g.max ? meter((g.active / g.max) * 100, { label: "사용률" }) : '<span style="color:var(--ink-3)">꺼져 있음</span>'}</td></tr>`)
      .join("")}</tbody></table></div>`;
}

function versions(s) {
  const stale = s.runners.filter((r) => !r.current);
  if (!stale.length) return `<div class="plate"><div class="empty"><strong>모든 러너가 최신 버전입니다</strong>GitLab 코어와 같은 17.8 계열을 쓰고 있습니다.</div></div>`;
  return `<ul class="plate rows">${stale
    .map((r) => `<li>${st("warn", "")}<div class="row-body"><div class="cell-main mono" style="font-size:.8125rem">${esc(r.name)}</div><div class="cell-sub"><span class="mono">${esc(r.version)}</span>에서 <span class="mono">17.8.2</span>로 올려야 합니다</div></div>${tag(RUNNER_STATUS[r.status].label)}</li>`)
    .join("")}</ul>
    <p class="block-note" style="margin-top:10px">18.2로 올리기 전에 구 등록 토큰을 쓰는 러너를 모두 인증 토큰으로 다시 등록해야 합니다.</p>`;
}

export function render(s) {
  const t = runnerTotals(s);
  return `
  <div class="page-head">
    <div data-live="rn-head">
      <h1 class="page-title">러너</h1>
      <p class="page-sub">러너 <span class="num">${s.runners.length}</span>대 중 <span class="num">${t.online}</span>대가 온라인입니다. 슬롯 <span class="num">${t.max}</span>개 중 <span class="num">${t.active}</span>개를 쓰고 있고, 잡은 평균 <span class="num">${fix1(t.queue)}</span>초를 기다립니다.</p>
    </div>
  </div>
  <div data-live="rn-wall">${slotWall(s)}</div>
  <section class="block" style="margin-top:44px">
    ${blockHead("러너 목록", "")}
    <div data-live="rn-table">${table(s)}</div>
  </section>
  <div class="cols cols-even" style="margin-top:44px">
    <section class="block">
      ${blockHead("실행기별 사용", "")}
      <div data-live="rn-exec">${byExecutor(s)}</div>
    </section>
    <section class="block">
      ${blockHead("버전이 뒤처진 러너", "")}
      <div data-live="rn-ver">${versions(s)}</div>
    </section>
  </div>`;
}
