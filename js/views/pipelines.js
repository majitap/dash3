// 파이프라인: 추이, 실패가 나는 곳, 실행 목록

import { esc, st, num, fix1, dur, agoTs, bullet, who, legend, icon, dateShort } from "../ui.js";
import { pipelineElapsed, successRate, counts } from "../store.js";
import { SERIES, dataTable } from "../charts.js";
import { GROUPS, FAILURE_BY_STAGE } from "../data.js";
import { blockHead, seg, tableToggle, stageMini, TRIGGER } from "../parts.js";

function filtered(s) {
  const q = s.ui.pipeQuery.trim().toLowerCase();
  return s.pipelines
    .filter((p) => s.ui.pipeStatus === "all" || p.status === s.ui.pipeStatus)
    .filter((p) => s.ui.pipeGroup === "all" || p.group === s.ui.pipeGroup)
    .filter((p) => !q || `${p.id} ${p.title} ${p.project} ${p.author} ${p.ref} ${p.sha}`.toLowerCase().includes(q))
    .sort((a, b) => (b.startedAt || b.queuedAt) - (a.startedAt || a.queuedAt));
}

function runsTable(s) {
  const rows = filtered(s);
  if (!rows.length) {
    return `<div class="plate"><div class="empty"><strong>조건에 맞는 파이프라인이 없습니다</strong>상태나 그룹 조건을 풀거나 검색어를 지워 보세요.</div></div>`;
  }
  const shown = rows.slice(0, 40);
  return `<div class="plate plate-scroll"><table class="runs">
    <thead><tr><th>상태</th><th>파이프라인</th><th>단계</th><th class="r">소요</th><th>작성자</th><th class="r">시작</th><th><span class="sr-only">동작</span></th></tr></thead>
    <tbody>${shown
      .map((p) => {
        const act =
          p.status === "failed" && !p.retried
            ? `<button class="btn btn-sm" type="button" data-action="retry" data-arg="${p.id}">${icon("retry", 13)}재시도</button>`
            : p.status === "running" || p.status === "waiting"
              ? `<button class="btn btn-sm btn-quiet" type="button" data-action="cancel" data-arg="${p.id}">취소</button>`
              : "";
        return `<tr class="is-link" data-open="pipeline:${p.id}" tabindex="0">
          <td>${st(p.status)}</td>
          <td style="max-width:440px">
            <div class="cell-main clip">${esc(p.title)}</div>
            <div class="cell-sub clip">${bullet(p.project, true)} <span class="num">#${p.id}</span> ${esc(p.project)} <span class="mono">${esc(p.ref)}</span> <span class="mono">${esc(p.sha)}</span> ${esc(TRIGGER[p.trigger] || "")}${p.retryOf ? `, #${p.retryOf} 재시도` : ""}</div>
          </td>
          <td>${stageMini(p)}</td>
          <td class="r num">${p.status === "waiting" ? "" : dur(pipelineElapsed(p))}</td>
          <td>${who(p.author)}</td>
          <td class="r num" style="color:var(--ink-3);white-space:nowrap">${agoTs(p.startedAt || p.queuedAt, s.now)}</td>
          <td class="r">${act}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>
    ${rows.length > shown.length ? `<p class="block-note" style="margin-top:10px">최근 ${shown.length}건만 보여 줍니다. 전체 ${rows.length}건.</p>` : ""}`;
}

function failBars() {
  const max = Math.max(...FAILURE_BY_STAGE.map((f) => f.count));
  const total = FAILURE_BY_STAGE.reduce((a, f) => a + f.count, 0);
  return `<ul class="hbars">${FAILURE_BY_STAGE.map(
    (f) => `<li><span class="hbar-label">${esc(f.stage)}</span><span class="hbar-track"><i style="width:${(f.count / max) * 100}%"></i></span><span class="hbar-val num">${f.count}건 <span>${Math.round((f.count / total) * 100)}%</span></span></li>`
  ).join("")}</ul>`;
}

export function render(s) {
  const today = s.daily[s.daily.length - 1];
  const todayAll = today.success + today.failed + today.canceled;
  const range = s.ui.trendRange;
  const c = counts(s);
  const byStatus = (k) => s.pipelines.filter((p) => p.status === k).length;
  const slice = s.daily.slice(-range);
  const trendTable = s.ui.tables.trend;
  const durTable = s.ui.tables.duration;
  return `
  <div class="page-head">
    <div data-live="pl-head">
      <h1 class="page-title">파이프라인</h1>
      <p class="page-sub">오늘 <span class="num">${num(todayAll)}</span>건이 끝났고 <span class="num">${c.running}</span>건이 실행 중입니다. 최근 7일 성공률은 <span class="num">${fix1(successRate(s, 7))}%</span>, 실패 열 건 중 네 건은 통합 테스트에서 납니다.</p>
    </div>
    <button class="btn btn-primary" type="button" data-action="run">${icon("play", 14)}파이프라인 실행</button>
  </div>

  <div class="cols cols-3">
    <section class="block">
      <div data-live="pl-trend-head">${blockHead("하루 실행 수", "", seg("trendRange", range, [{ value: 14, label: "14일" }, { value: 30, label: "30일" }, { value: 90, label: "90일" }]) + tableToggle("trend", trendTable))}</div>
      <div data-live="pl-trend">
        ${trendTable
          ? `<div class="plate">${dataTable([...slice].reverse(), [{ key: "ts", label: "날짜", fmt: (v) => dateShort(v) }, { key: "success", label: "성공" }, { key: "failed", label: "실패" }, { key: "canceled", label: "취소" }])}</div>`
          : `<div class="chart" data-chart="trend" data-range="${range}" data-v="${today.success + today.failed}"></div><div style="margin-top:10px">${legend(SERIES.trend)}</div>`}
      </div>
    </section>
    <section class="block">
      <div data-live="pl-dur-head">${blockHead("소요 시간", `최근 ${range}일`, tableToggle("duration", durTable))}</div>
      <div data-live="pl-dur">
        ${durTable
          ? `<div class="plate">${dataTable([...slice].reverse(), [{ key: "ts", label: "날짜", fmt: (v) => dateShort(v) }, { key: "p50", label: "중앙값(분)" }, { key: "p95", label: "p95(분)" }])}</div>`
          : `<div class="chart" data-chart="duration" data-range="${range}"></div><div style="margin-top:10px">${legend(SERIES.duration.map((x) => ({ ...x, line: true })))}</div>`}
      </div>
    </section>
    <section class="block">
      ${blockHead("실패가 나는 단계", "최근 30일, 실패 93건")}
      ${failBars()}
    </section>
  </div>

  <section class="block" style="margin-top:48px">
    <div class="block-head">
      <h2 class="block-title">실행 목록</h2>
      <div class="block-tools">
        <span data-live="pl-filter">${seg("pipeStatus", s.ui.pipeStatus, [
          { value: "all", label: "전체" },
          { value: "running", label: "실행 중", count: byStatus("running") },
          { value: "failed", label: "실패", count: byStatus("failed") },
          { value: "success", label: "성공" },
          { value: "canceled", label: "취소" },
        ])}</span>
        <select class="field" data-ui="pipeGroup" aria-label="그룹">
          <option value="all">모든 그룹</option>
          ${GROUPS.map((g) => `<option value="${g.key}"${s.ui.pipeGroup === g.key ? " selected" : ""}>${esc(g.label)}</option>`).join("")}
        </select>
        <input class="field" type="search" data-ui="pipeQuery" value="${esc(s.ui.pipeQuery)}" placeholder="제목, 프로젝트, 작성자" aria-label="파이프라인 검색" style="width:210px" />
      </div>
    </div>
    <div data-live="pl-runs">${runsTable(s)}</div>
  </section>`;
}
