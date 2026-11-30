// 관제: 지금 무슨 일이 벌어지고 있는지 한 문장과 한 장의 보드로 말한다.

import { esc, st, tag, num, fix1, dateLong, agoTs, delta, meter, icon, who } from "../ui.js";
import { counts, activeIncident, successRate, runnerTotals, attention } from "../store.js";
import { boardHtml } from "../board.js";
import { spark, seqLegend } from "../charts.js";
import { DORA, SERVICES, MTTR } from "../data.js";
import { blockHead } from "../parts.js";

function banner(inc, s) {
  const mins = Math.max(1, Math.round((s.now - inc.startedAt) / 60000));
  return `
  <section class="signal" aria-label="진행 중인 장애">
    <div class="signal-lamp"><b>${esc(inc.severity)}</b><span>대응 중</span></div>
    <div class="signal-body">
      <h2 class="signal-title">${esc(inc.title)}</h2>
      <p class="signal-meta">${esc(inc.owner)} (${esc(inc.ownerRole)}) 담당, <span class="num">${mins}분</span>째. ${esc(inc.impact)}</p>
    </div>
    <div class="signal-tools">
      <button class="btn" type="button" data-open="incident:${inc.id}">대응 기록 보기</button>
      <button class="btn btn-danger" type="button" data-action="incident-status" data-arg="${inc.id}|mitigated">완화로 전환</button>
    </div>
  </section>`;
}

function hero(s) {
  const c = counts(s);
  const arrived = Object.values(s.arrivals).reduce((a, b) => a + b, 0);
  const line =
    c.stopped > 0
      ? `파이프라인 <span class="num">${c.running}</span>개가 흐르고 있고, <span class="num">${c.stopped}</span>개가 멈춰 있습니다.`
      : `파이프라인 <span class="num">${c.running}</span>개가 막힘 없이 흐르고 있습니다.`;
  return `
    <h1 class="hero-line">${line}</h1>
    <p class="hero-sub">${dateLong(s.now)}. 오늘 <span class="num">${num(arrived)}</span>건이 배포까지 도착했고, <span class="num">${c.waiting}</span>건이 러너를 기다립니다.</p>`;
}

function vitals(s) {
  const rate = successRate(s, 7);
  const prevSlice = s.daily.slice(-14, -7);
  const prevOk = prevSlice.reduce((a, d) => a + d.success, 0);
  const prevAll = prevSlice.reduce((a, d) => a + d.success + d.failed + d.canceled, 0);
  const prevRate = (prevOk / prevAll) * 100;
  const dRate = rate - prevRate;
  const rateSeries = s.daily.slice(-14).map((d) => (d.success / (d.success + d.failed + d.canceled)) * 100);

  const p50s = s.daily.slice(-14).map((d) => d.p50);
  const p50 = p50s.slice(-7).reduce((a, b) => a + b, 0) / 7;
  const p50prev = p50s.slice(0, 7).reduce((a, b) => a + b, 0) / 7;
  const dP50 = p50 - p50prev;

  const rt = runnerTotals(s);
  const uptime = SERVICES.reduce((a, x) => a + x.uptime, 0) / SERVICES.length;
  const last = MTTR[MTTR.length - 1];

  return `
  <div class="vitals">
    <div class="vital">
      <div class="vital-label">파이프라인 성공률, 최근 7일</div>
      <div class="vital-row"><div class="vital-value">${fix1(rate)}<small>%</small></div>${spark(rateSeries, { label: "최근 14일 성공률 추이" })}</div>
      <div class="vital-foot">${delta(`${Math.abs(dRate).toFixed(1)}%p`, dRate >= 0, dRate >= 0)} 그 전 7일과 비교</div>
    </div>
    <div class="vital">
      <div class="vital-label">소요 시간 중앙값, 최근 7일</div>
      <div class="vital-row"><div class="vital-value">${fix1(p50)}<small>분</small></div>${spark(p50s, { label: "최근 14일 소요 시간 추이" })}</div>
      <div class="vital-foot">${delta(`${Math.abs(dP50).toFixed(1)}분`, dP50 <= 0, dP50 > 0)} 그 전 7일과 비교</div>
    </div>
    <div class="vital">
      <div class="vital-label">러너 슬롯 사용</div>
      <div class="vital-row"><div class="vital-value">${Math.round(rt.util)}<small>%</small></div><div style="flex:0 1 130px;padding-bottom:8px">${meter(rt.util, { label: "러너 슬롯 사용률" }).replace('<span class="meter-val">', '<span class="meter-val" hidden>')}</div></div>
      <div class="vital-foot"><span class="num">${rt.max}</span>개 중 <span class="num">${rt.active}</span>개 사용, 평균 대기 <span class="num">${fix1(rt.queue)}</span>초</div>
    </div>
    <div class="vital">
      <div class="vital-label">서비스 가용성, 최근 90일</div>
      <div class="vital-row"><div class="vital-value">${uptime.toFixed(2)}<small>%</small></div></div>
      <div class="vital-foot">이번 달 인시던트 <span class="num">${last.incidents}</span>건, 평균 복구 <span class="num">${last.mttr}</span>분</div>
    </div>
  </div>`;
}

function attentionList(s) {
  const items = attention(s);
  if (!items.length) {
    return `<div class="plate"><div class="empty"><strong>지금 손댈 일이 없습니다</strong>실패한 파이프라인, 멈춘 리뷰, 치명적 취약점이 생기면 여기에 모입니다.</div></div>`;
  }
  const shown = items.slice(0, 6);
  const more = items.length - shown.length;
  return `<ul class="plate rows">${shown
    .map((it) => {
      const link = it.open ? `data-open="${it.open}"` : `data-nav="${it.route}"`;
      const act = it.act
        ? it.act.nav
          ? `<button class="btn btn-sm" type="button" data-nav="${it.act.nav}">${esc(it.act.label)}</button>`
          : `<button class="btn btn-sm" type="button" data-action="${it.act.action}" data-arg="${esc(it.act.arg)}">${esc(it.act.label)}</button>`
        : "";
      const meta = [it.sub, it.who, it.ts ? agoTs(it.ts, s.now) : ""].filter(Boolean).map(esc).join(", ");
      return `<li>
        ${st(it.tone, "")}
        <div class="row-body todo-link" ${link} tabindex="0" role="link">
          <div class="cell-main">${esc(it.title)}</div>
          <div class="cell-sub clip">${meta}</div>
        </div>
        ${act}
      </li>`;
    })
    .join("")}</ul>${more > 0 ? `<p class="block-note" style="margin-top:10px">급한 순서로 여섯 건을 보여 줍니다. 나머지 ${more}건은 위쪽 노선의 빨간 숫자를 따라가면 나옵니다.</p>` : ""}`;
}

function yearFacts(s) {
  const days = s.year.filter((d) => d.level >= 0);
  const week = days.filter((d) => {
    const w = new Date(d.ts).getDay();
    return w !== 0 && w !== 6;
  });
  const avg = week.reduce((a, d) => a + d.count, 0) / week.length;
  const peak = days.reduce((a, d) => (d.count > a.count ? d : a), days[0]);
  const quiet = days.filter((d) => d.count === 0).length;
  const pd = new Date(peak.ts);
  return `<dl class="facts yearfacts">
    <div><dt>평일 하루 평균</dt><dd class="num">${num(avg)}건</dd></div>
    <div><dt>가장 많았던 날</dt><dd class="num">${pd.getMonth() + 1}월 ${pd.getDate()}일, ${num(peak.count)}건</dd></div>
    <div><dt>커밋이 없던 날</dt><dd class="num">${quiet}일</dd></div>
  </dl>`;
}

function dora() {
  return `<ul class="plate rows">${DORA.map(
    (d) => `<li>
      <div class="row-body">
        <div class="cell-sub" style="margin:0">${esc(d.label)}</div>
        <div class="dora-value">${esc(d.value)}<small>${esc(d.unit)}</small></div>
      </div>
      <div class="dora-side">
        ${spark(d.series, { w: 104, h: 30, label: `${d.label} 최근 12주 추이` })}
        <div class="cell-sub" style="display:flex;gap:8px;align-items:center;justify-content:flex-end">${delta(d.delta.replace(/^[+-]/, ""), d.good, d.delta.startsWith("+"))}<span>4주 전보다</span>${tag(d.grade, d.grade === "엘리트" ? "good" : "")}</div>
      </div>
    </li>`
  ).join("")}</ul>`;
}

function activity(s) {
  return `<ul class="plate rows">${s.activities
    .slice(0, 6)
    .map(
      (a) => `<li class="todo-link" data-nav="${a.link}" tabindex="0" role="link">
        ${st(a.tone, "")}
        <div class="row-body">
          <div class="cell-main clip">${esc(a.title)}</div>
          <div class="cell-sub clip">${esc(a.target)}, ${esc(a.actor)}</div>
        </div>
        <span class="cell-sub num" style="margin:0;white-space:nowrap">${agoTs(a.ts, s.now)}</span>
      </li>`
    )
    .join("")}</ul>`;
}

export function render(s) {
  const inc = activeIncident(s);
  const yearTotal = s.year.reduce((a, d) => a + Math.max(0, d.count), 0);
  const todo = attention(s).length;
  return `
  <div data-live="ov-banner">${inc ? banner(inc, s) : ""}</div>
  <div class="hero" data-live="ov-hero">${hero(s)}</div>
  ${boardHtml()}
  <div data-live="ov-vitals" style="margin-top:36px">${vitals(s)}</div>
  <div class="cols cols-2" style="margin-top:44px">
    <section class="block">
      <div data-live="ov-todo-head">${blockHead("지금 확인할 일", todo ? `사람이 손을 대야 풀리는 일 ${todo}건` : "")}</div>
      <div data-live="ov-todo">${attentionList(s)}</div>
    </section>
    <section class="block">
      ${blockHead("배포 흐름", "최근 12주, DORA 네 가지 지표")}
      ${dora()}
    </section>
  </div>
  <div class="cols cols-2" style="margin-top:44px">
    <section class="block">
      ${blockHead("한 해의 커밋", `지난 52주 동안 ${num(yearTotal)}건`, seqLegend())}
      <div class="chart" data-chart="year"></div>
      ${yearFacts(s)}
    </section>
    <section class="block">
      ${blockHead("최근 활동", "")}
      <div data-live="ov-activity">${activity(s)}</div>
    </section>
  </div>`;
}
