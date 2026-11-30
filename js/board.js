// 관제 보드: 그룹이 노선, 단계가 구간, 파이프라인이 그 위를 지나는 캡슐이다.
// 캡슐 DOM은 유지하고 위치만 바꾼다. 그래야 1초에 한 번 갱신해도 흐름이 끊기지 않는다.

import * as D from "./data.js";
import { esc, dur, icon } from "./ui.js";
import { boardPipelines, counts, stageProgress, pipelineElapsed, jobLabel, activeIncident } from "./store.js";

const WAIT_ZONE = 9; // 왼쪽 대기 구역의 폭(%)
const SPAN = (100 - WAIT_ZONE) / D.STAGES.length;
const stageX = (i) => WAIT_ZONE + i * SPAN;

let introPlayed = false;

export function boardHtml() {
  const cols = D.STAGES.map((s, i) => `<div class="bcol" style="left:${stageX(i)}%;width:${SPAN}%"><span>${esc(s.label)}</span><b class="num" data-stage-count="${i}"></b></div>`).join("");
  const ticks = D.STAGES.map((_, i) => `<i class="tick" style="left:${stageX(i)}%"></i>`).join("") + `<i class="tick tick-end" style="left:100%"></i>`;
  const lines = D.GROUPS.map(
    (g, i) => `
    <div class="bline" data-group="${g.key}" style="--i:${i}">
      <div class="bline-id">
        <span class="bline-bullet" aria-hidden="true">${g.code}</span>
        <div class="bline-name"><b>${esc(g.label)}</b><span data-line-meta="${g.key}"></span></div>
      </div>
      <div class="bline-track" data-track="${g.key}">
        <span class="rail-wait"></span><span class="rail-main"></span>${ticks}
      </div>
      <div class="bline-arrive"><b class="num" data-arrive="${g.key}">0</b></div>
    </div>`
  ).join("");
  return `
  <section class="board${introPlayed ? "" : " board-intro"}" aria-label="실시간 파이프라인 노선도">
    <header class="board-head">
      <div>
        <h2 class="board-title">지금 흐르는 파이프라인</h2>
        <p class="board-sub">캡슐 하나가 파이프라인 하나입니다. 누르면 단계와 로그가 열립니다.</p>
      </div>
      <ul class="board-legend" aria-label="범례와 현재 수">
        <li><i class="key key-run"></i>실행 중 <b class="num" data-count="running">0</b></li>
        <li><i class="key key-wait"></i>대기 <b class="num" data-count="waiting">0</b></li>
        <li><i class="key key-stop">${icon("x", 9, 3.500)}</i>멈춤 <b class="num" data-count="stopped">0</b></li>
      </ul>
    </header>
    <div class="board-scroll">
      <div class="board-grid">
        <div class="bhead">
          <div class="bhead-id"></div>
          <div class="bhead-cols"><div class="bcol bcol-wait" style="left:0;width:${WAIT_ZONE}%"><span>대기</span></div>${cols}</div>
          <div class="bhead-arrive">오늘 완료</div>
        </div>
        ${lines}
      </div>
    </div>
  </section>`;
}

const caps = new Map();
let host = null;

export function mountBoard(root, state) {
  host = root.querySelector(".board");
  caps.clear();
  if (!host) return;
  tickBoard(state, true);
  if (!introPlayed) {
    introPlayed = true;
    setTimeout(() => host?.classList.remove("board-intro"), 1500);
  }
}

function pickLane(p, list) {
  const mine = list.filter((o) => o !== p && o.group === p.group && o.status !== "waiting");
  const x = stageX(p.stageIdx) + stageProgress(p) * SPAN;
  let best = 1;
  let bestGap = -1;
  for (const lane of [1, 0, 2]) {
    const gap = Math.min(100, ...mine.filter((o) => o._lane === lane).map((o) => Math.abs(stageX(o.stageIdx) + stageProgress(o) * SPAN - x)));
    if (gap > bestGap) {
      bestGap = gap;
      best = lane;
    }
  }
  return best;
}

export function tickBoard(state, first) {
  if (!host || !host.isConnected) return;
  const list = boardPipelines(state);
  const seen = new Set();
  const waitIdx = {};
  const perStage = D.STAGES.map(() => 0);
  const perLine = {};
  const inc = activeIncident(state);

  for (const p of list) {
    seen.add(p.id);
    let el = caps.get(p.id);
    if (!el) {
      const track = host.querySelector(`[data-track="${p.group}"]`);
      if (!track) continue;
      el = document.createElement("button");
      el.type = "button";
      el.className = "cap";
      el.dataset.open = `pipeline:${p.id}`;
      if (!first) el.classList.add("cap-new");
      track.appendChild(el);
      caps.set(p.id, el);
      if (!first) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("cap-new")));
    }
    let x;
    let lane = 1;
    if (p.status === "waiting") {
      const k = (waitIdx[p.group] = (waitIdx[p.group] ?? -1) + 1);
      x = 1.600 + k * 2.300;
    } else {
      if (p._lane == null) p._lane = pickLane(p, list);
      lane = p._lane;
      x = stageX(p.stageIdx) + stageProgress(p) * SPAN;
      if (p.status === "running") {
        perStage[p.stageIdx]++;
        perLine[p.group] = (perLine[p.group] || 0) + 1;
      }
    }
    const stage = p.stages[p.stageIdx];
    const name = p.project.split("/")[1];
    const kind = p.status === "failed" ? "stopped" : p.status;
    if (el.dataset.s !== kind) {
      el.dataset.s = kind;
      el.innerHTML = kind === "stopped" ? icon("x", 10, 3.500) : "";
    }
    el.style.left = `${Math.min(100, x).toFixed(2)}%`;
    el.style.setProperty("--lane", lane - 1);
    const tip =
      p.status === "waiting"
        ? `#${p.id} ${name}\n러너 슬롯 대기 중\n${p.author}`
        : p.status === "failed"
          ? `#${p.id} ${name}\n${stage.label} 단계에서 실패, ${jobLabel(p)}\n${p.author}`
          : `#${p.id} ${name}\n${stage.label} ${Math.round(stageProgress(p) * 100)}%, ${jobLabel(p)}\n${p.author}, ${dur(pipelineElapsed(p))} 경과`;
    el.dataset.tip = tip;
    el.setAttribute("aria-label", tip.replace(/\n/g, ", "));
  }

  // 완료됐거나 치워진 캡슐은 종착역으로 보낸 뒤 사라지게 한다.
  for (const [id, el] of caps) {
    if (seen.has(id)) continue;
    caps.delete(id);
    const p = state.pipelines.find((q) => q.id === id);
    if (p && p.status === "success") {
      el.dataset.s = "arrived";
      el.style.left = "100%";
      setTimeout(() => el.remove(), 1300);
    } else {
      el.classList.add("cap-new");
      setTimeout(() => el.remove(), 350);
    }
  }

  const c = counts(state);
  for (const k of ["running", "waiting", "stopped"]) {
    const n = host.querySelector(`[data-count="${k}"]`);
    if (n && n.textContent !== String(c[k])) n.textContent = c[k];
  }
  perStage.forEach((v, i) => {
    const n = host.querySelector(`[data-stage-count="${i}"]`);
    const text = v ? String(v) : "";
    if (n && n.textContent !== text) n.textContent = text;
  });
  for (const g of D.GROUPS) {
    const meta = host.querySelector(`[data-line-meta="${g.key}"]`);
    const delayed = inc && inc.group === g.key;
    const html = delayed ? `<em>지연</em> ${perLine[g.key] || 0}개 실행` : `${perLine[g.key] || 0}개 실행`;
    if (meta && meta._h !== html) {
      meta.innerHTML = html;
      meta._h = html;
    }
    const line = host.querySelector(`.bline[data-group="${g.key}"]`);
    if (line) line.classList.toggle("is-delayed", !!delayed);
    const arr = host.querySelector(`[data-arrive="${g.key}"]`);
    const val = String(state.arrivals[g.key] || 0);
    if (arr && arr.textContent !== val) {
      const bump = arr.textContent !== "0" && !first;
      arr.textContent = val;
      if (bump) {
        arr.classList.remove("bump");
        void arr.offsetWidth;
        arr.classList.add("bump");
      }
    }
  }
}
