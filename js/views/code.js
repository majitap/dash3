// 코드: 리뷰가 어디서 멈춰 있는지, 변경이 얼마나 빨리 흘러가는지

import { esc, st, tag, num, fix1, ago, bullet, who, legend, segbar, icon } from "../ui.js";
import { SERIES, dataTable, seqLegend } from "../charts.js";
import { THROUGHPUT, CONTRIBUTORS, COMMITS, TEAMS, MIX_KINDS, BUS, PEOPLE } from "../data.js";
import { blockHead, seg, tableToggle, mrTag, approvals, diffStat } from "../parts.js";

const WAIT_CAP = 120; // 대기 시간 막대의 오른쪽 끝(시간)

function aging(m) {
  const level = m.ageHours >= 72 ? "crit" : m.ageHours >= 24 ? "warn" : "";
  const done = m.status === "merged";
  return `<span class="aging"${level && !done ? ` data-level="${level}"` : ""} role="img" aria-label="열린 지 ${m.ageHours}시간${level === "crit" ? ", 72시간 초과" : ""}">
    <span class="aging-track"><i style="width:${Math.min(100, (m.ageHours / WAIT_CAP) * 100)}%"></i><em style="left:${(24 / WAIT_CAP) * 100}%"></em><em style="left:${(72 / WAIT_CAP) * 100}%"></em></span>
    <span class="num aging-val">${m.ageHours}시간</span>
  </span>`;
}

function mrList(s) {
  const f = s.ui.mrFilter;
  const rows = s.mrs
    .filter((m) => (f === "all" ? true : f === "review" ? m.status === "open" || m.status === "draft" : m.status === f))
    .sort((a, b) => (a.status === "merged") - (b.status === "merged") || b.ageHours - a.ageHours);
  if (!rows.length) {
    const msg = f === "approved" ? ["머지를 기다리는 MR이 없습니다", "승인이 모두 모인 MR이 생기면 여기에 나타납니다."] : ["조건에 맞는 MR이 없습니다", "다른 조건을 골라 보세요."];
    return `<div class="plate"><div class="empty"><strong>${msg[0]}</strong>${msg[1]}</div></div>`;
  }
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>머지 리퀘스트</th><th>상태</th><th>열린 지</th><th>승인</th><th>파이프라인</th><th class="r">변경</th><th>리뷰어</th><th><span class="sr-only">동작</span></th></tr></thead>
    <tbody>${rows
      .map((m) => {
        let act = "";
        if (m.status === "approved") act = `<button class="btn btn-sm btn-primary" type="button" data-action="mr-merge" data-arg="${m.iid}">머지</button>`;
        else if (m.status === "open") act = m.ageHours >= 48 && !m.nudged ? `<button class="btn btn-sm" type="button" data-action="mr-nudge" data-arg="${m.iid}">리뷰 요청</button>` : m.nudged && m.approvals === 0 ? `<span class="cell-sub" style="margin:0">요청함</span>` : `<button class="btn btn-sm" type="button" data-action="mr-approve" data-arg="${m.iid}">승인</button>`;
        return `<tr class="is-link" data-open="mr:${m.iid}" tabindex="0">
          <td style="max-width:420px">
            <div class="cell-main clip">${esc(m.title)}</div>
            <div class="cell-sub clip">${bullet(m.project, true)} <span class="num">!${m.iid}</span> ${esc(m.project)}, ${esc(m.author)}</div>
          </td>
          <td>${mrTag(m.status)}</td>
          <td style="min-width:170px">${aging(m)}</td>
          <td>${approvals(m.approvals, m.required)}</td>
          <td>${st(m.pipeline)}</td>
          <td class="r">${diffStat(m.added, m.removed)}</td>
          <td>${who(m.reviewer)}</td>
          <td class="r">${act}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>
    <p class="block-note" style="margin-top:10px">막대의 두 눈금은 24시간과 72시간입니다. 72시간을 넘긴 리뷰는 관제 화면의 확인할 일에 올라갑니다.</p>`;
}

function commits() {
  return `<ul class="plate rows">${COMMITS.map(
    (c) => `<li>
      <span class="avatar" aria-hidden="true">${esc(c.author.slice(-2))}</span>
      <div class="row-body">
        <div class="cell-main clip">${esc(c.message)}</div>
        <div class="cell-sub clip"><span class="mono">${esc(c.sha)}</span> ${esc(c.project)} <span class="mono">${esc(c.branch)}</span>, ${esc(c.author)}${c.verified ? "" : ", 서명 없음"}</div>
      </div>
      <div style="text-align:right;white-space:nowrap">${diffStat(c.added, c.removed)}<div class="cell-sub num">${ago(c.minutesAgo)}</div></div>
    </li>`
  ).join("")}</ul>`;
}

function teams() {
  const maxDeploy = Math.max(...TEAMS.map((t) => t.deploys));
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>팀</th><th class="r">인원</th><th>주간 배포</th><th class="r">변경 실패율</th><th class="r">리드타임</th><th style="min-width:220px">변경 구성</th></tr></thead>
    <tbody>${TEAMS.map(
      (t) => `<tr>
        <td class="cell-main">${esc(t.team)}</td>
        <td class="r num">${t.members}명</td>
        <td style="min-width:150px"><span class="inbar"><span class="inbar-track"><i style="width:${(t.deploys / maxDeploy) * 100}%"></i></span><span class="num">${t.deploys}회</span></span></td>
        <td class="r num">${t.failPct >= 7 ? `<span class="flag">${icon("bang", 12, 3)}</span>` : ""}${fix1(t.failPct)}%</td>
        <td class="r num">${fix1(t.leadHr)}시간</td>
        <td>${segbar(MIX_KINDS.map((k) => ({ label: k.label, value: t.mix[k.key], color: k.color })))}</td>
      </tr>`
    ).join("")}</tbody></table></div>
    <div style="margin-top:10px">${legend(MIX_KINDS)}</div>`;
}

function contributors() {
  const max = Math.max(...CONTRIBUTORS.map((c) => c.commitsWeek));
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>사람</th><th>이번 주 커밋</th><th class="r">리뷰</th><th class="r">연속</th><th class="r">변경</th></tr></thead>
    <tbody>${CONTRIBUTORS.map(
      (c) => `<tr>
        <td><div class="who"><span class="avatar" aria-hidden="true">${esc(c.name.slice(-2))}</span><div><div class="cell-main">${esc(c.name)}</div><div class="cell-sub">${esc(PEOPLE[c.name]?.dept || "")}</div></div></div></td>
        <td style="min-width:150px"><span class="inbar"><span class="inbar-track"><i style="width:${(c.commitsWeek / max) * 100}%"></i></span><span class="num">${c.commitsWeek}건</span></span></td>
        <td class="r num">${c.reviewsWeek}건</td>
        <td class="r num">${c.streak}일</td>
        <td class="r">${diffStat(c.added, c.removed)}</td>
      </tr>`
    ).join("")}</tbody></table></div>`;
}

function busFactor() {
  return `<ul class="plate rows">${BUS.map(
    (b) => `<li style="align-items:flex-start">
      ${st(b.level === "high" ? "crit" : "warn", "")}
      <div class="row-body">
        <div class="cell-main">${bullet(b.project, true)} ${esc(b.project)}</div>
        <div class="share" role="img" aria-label="${esc(b.owner)} 한 사람의 커밋 비중 ${b.share}%"><span class="share-track"><i style="width:${b.share}%"></i></span><span class="num"><b>${b.share}%</b> ${esc(b.owner)}</span></div>
        <p class="cell-sub" style="font-size:var(--t-small);margin-top:6px;max-width:54ch">${esc(b.note)}</p>
      </div>
    </li>`
  ).join("")}</ul>`;
}

export function render(s) {
  const waiting = s.mrs.filter((m) => m.status === "open" || m.status === "draft");
  const oldest = waiting.reduce((a, m) => Math.max(a, m.ageHours), 0);
  const ready = s.mrs.filter((m) => m.status === "approved").length;
  const last = THROUGHPUT[THROUGHPUT.length - 1];
  const tpTable = s.ui.tables.throughput;
  return `
  <div class="page-head">
    <div data-live="cd-head">
      <h1 class="page-title">코드</h1>
      <p class="page-sub">리뷰를 기다리는 MR이 <span class="num">${waiting.length}</span>건이고, 가장 오래된 것은 <span class="num">${oldest}</span>시간째입니다. 지난주에는 <span class="num">${last.merged}</span>건이 머지됐고 리드타임은 <span class="num">${last.lead}</span>시간이었습니다.</p>
    </div>
  </div>

  <section class="block">
    <div class="block-head">
      <h2 class="block-title">머지 리퀘스트</h2>
      <div class="block-tools" data-live="cd-filter">${seg("mrFilter", s.ui.mrFilter, [
        { value: "review", label: "리뷰 대기", count: waiting.length },
        { value: "approved", label: "머지 가능", count: ready },
        { value: "merged", label: "머지됨" },
        { value: "all", label: "전체" },
      ])}</div>
    </div>
    <div data-live="cd-mrs">${mrList(s)}</div>
  </section>

  <div class="cols cols-even" style="margin-top:48px">
    <section class="block">
      <div data-live="cd-tp-head">${blockHead("주간 처리량", "최근 6주", tableToggle("throughput", tpTable))}</div>
      <div data-live="cd-tp">${tpTable
        ? `<div class="plate">${dataTable(THROUGHPUT, [{ key: "label", label: "주" }, { key: "opened", label: "열림" }, { key: "merged", label: "머지됨" }, { key: "lead", label: "리드타임(시간)" }])}</div>`
        : `<div class="chart" data-chart="throughput"></div><div style="margin-top:10px">${legend(SERIES.throughput)}</div>`}</div>
    </section>
    <section class="block">
      ${blockHead("머지 리드타임", "MR을 열고 머지하기까지, 주간 중앙값")}
      <div class="chart" data-chart="lead"></div>
    </section>
  </div>

  <div class="cols cols-2" style="margin-top:48px">
    <section class="block">
      ${blockHead("커밋이 몰리는 시간", "최근 4주, 요일과 시간대별", seqLegend())}
      <div class="chart" data-chart="hourly"></div>
      <p class="block-note" style="margin-top:10px">평일 15시와 16시에 가장 많이 올라옵니다. 이 시간대에 러너 대기가 길어집니다.</p>
    </section>
    <section class="block">
      ${blockHead("최근 커밋", "")}
      ${commits()}
    </section>
  </div>

  <section class="block" style="margin-top:48px">
    ${blockHead("팀별 흐름", "최근 30일")}
    ${teams()}
  </section>

  <div class="cols cols-2" style="margin-top:48px">
    <section class="block">
      ${blockHead("이번 주 기여", "커밋 수 순")}
      ${contributors()}
    </section>
    <section class="block">
      ${blockHead("한 사람에게 몰린 저장소", "최근 6개월 커밋 비중")}
      ${busFactor()}
    </section>
  </div>`;
}
