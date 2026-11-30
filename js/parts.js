// 여러 화면이 함께 쓰는 조각: 이름표, 단계 노선, 블록 머리

import { esc, st, tag, dur, icon } from "./ui.js";
import { jobStatus } from "./store.js";

export const TRIGGER = { push: "푸시", merge_request: "MR", schedule: "예약", manual: "수동" };

export const MR_STATUS = {
  open: { label: "리뷰 대기", tone: "run" },
  approved: { label: "머지 가능", tone: "good" },
  merged: { label: "머지됨", tone: "" },
  draft: { label: "초안", tone: "" },
};

export const INC_STATUS = {
  investigating: { label: "조사 중", kind: "crit" },
  mitigated: { label: "완화", kind: "warn" },
  resolved: { label: "복구 완료", kind: "good" },
};

export const SEVERITY = {
  critical: { label: "치명적", tone: "crit", rank: 0 },
  high: { label: "높음", tone: "warn", rank: 1 },
  medium: { label: "보통", tone: "", rank: 2 },
  low: { label: "낮음", tone: "", rank: 3 },
};

export const VULN_STATUS = {
  open: { label: "미조치", kind: "crit" },
  "in-review": { label: "검토 중", kind: "run" },
  resolved: { label: "조치 완료", kind: "good" },
};

export const USER_STATUS = {
  active: { label: "활성", tone: "" },
  new: { label: "신규", tone: "run" },
  leaving: { label: "퇴사 예정", tone: "warn" },
  blocked: { label: "차단", tone: "crit" },
  pending: { label: "승인 대기", tone: "warn" },
};

export const RUNNER_STATUS = {
  online: { label: "온라인", kind: "good" },
  paused: { label: "일시 중지", kind: "warn", ico: "pause" },
  offline: { label: "응답 없음", kind: "crit" },
};

export const NODE_STATUS = {
  healthy: { label: "정상", kind: "good" },
  degraded: { label: "주의", kind: "warn" },
  critical: { label: "과부하", kind: "crit" },
};

export const sevTag = (sev) => tag(SEVERITY[sev].label, SEVERITY[sev].tone);
export const mrTag = (status) => tag(MR_STATUS[status].label, MR_STATUS[status].tone);

// 표 안의 작은 단계 노선: 점 다섯 개와 그 사이를 잇는 선
export function stageMini(p) {
  const label = p.stages.map((s) => `${s.label} ${s.status === "success" ? "완료" : s.status === "failed" ? "실패" : s.status === "running" ? "실행 중" : s.status === "skipped" ? "건너뜀" : "대기"}`).join(", ");
  return `<span class="mini" role="img" aria-label="${esc(label)}">${p.stages
    .map((s) => `<i data-s="${s.status}" data-tip="${esc(s.label)}\n${s.status === "pending" ? "아직 시작 전" : s.status === "skipped" ? "건너뜀" : dur(s.dur)}"></i>`)
    .join("")}</span>`;
}

// 서랍 안의 단계 지도
export function stageMap(p) {
  const word = { success: "완료", failed: "실패", running: "실행 중", pending: "대기", skipped: "건너뜀" };
  const line = p.stages
    .map(
      (s) => `
      <div class="stagemap-col" data-s="${s.status}" role="listitem">
        <div class="stagemap-dot"></div>
        <div class="stagemap-name">${esc(s.label)}</div>
        <div class="stagemap-time">${s.status === "pending" ? "대기" : s.status === "skipped" ? "건너뜀" : dur(s.dur)}</div>
      </div>`
    )
    .join("");
  const jobs = p.stages
    .flatMap((s) => s.jobs.map((j, i) => ({ s, j, state: jobStatus(s, j, i) })))
    .map(({ s, j, state }) => `<li data-s="${state}"><i></i><span class="mono">${esc(j.name)}</span><span class="job-stage">${esc(s.label)}</span><span class="job-state">${word[state]}</span></li>`)
    .join("");
  return `<div class="stagemap"><div class="stagemap-line" role="list" aria-label="단계 진행">${line}</div><ul class="stagemap-jobs" aria-label="잡 목록">${jobs}</ul></div>`;
}

export function blockHead(title, note, tools) {
  return `<div class="block-head"><div><h2 class="block-title">${esc(title)}</h2>${note ? `<p class="block-note">${note}</p>` : ""}</div>${tools ? `<div class="block-tools">${tools}</div>` : ""}</div>`;
}

export function seg(key, value, options) {
  return `<div class="seg" role="group">${options.map((o) => `<button type="button" data-ui="${key}" data-value="${esc(o.value)}" aria-pressed="${String(o.value) === String(value)}">${esc(o.label)}${o.count != null ? ` <span class="num" style="color:var(--ink-3);font-weight:500">${o.count}</span>` : ""}</button>`).join("")}</div>`;
}

export const tableToggle = (key, on) =>
  `<button type="button" class="btn btn-quiet btn-sm" data-table="${key}" aria-pressed="${!!on}">${icon(on ? "bars" : "list", 14)}${on ? "차트로 보기" : "표로 보기"}</button>`;

export const approvals = (have, need) =>
  `<span class="pips" role="img" aria-label="승인 ${have}/${need}">${Array.from({ length: need }, (_, i) => `<i${i < have ? ' class="on"' : ""}></i>`).join("")}<span class="num">${have}/${need}</span></span>`;

export const diffStat = (added, removed) => `<span class="diff num"><b>+${added.toLocaleString("ko-KR")}</b> <span>−${removed.toLocaleString("ko-KR")}</span></span>`;

export { st, tag };
