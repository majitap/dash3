// 서랍: 한 건을 자세히 본다.

import { esc, st, tag, dur, agoTs, ago, bullet, who, size, segbar, legend, hhmm, num, icon } from "./ui.js";
import { getPipeline, pipelineElapsed, pipelineLog, jobLabel } from "./store.js";
import { STORAGE_KINDS, PEOPLE } from "./data.js";
import { TRIGGER, MR_STATUS, INC_STATUS, SEVERITY, VULN_STATUS, stageMap, approvals, diffStat, sevTag, mrTag } from "./parts.js";

const fact = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
const mono = (t) => `<span class="mono">${esc(t)}</span>`;

function pipeline(state, id) {
  const p = getPipeline(id);
  if (!p) return null;
  const elapsed = pipelineElapsed(p);
  const stage = p.stages[p.stageIdx];
  const log = pipelineLog(p);
  let foot = "";
  if (p.status === "failed" && !p.retried) foot = `<button class="btn btn-primary" type="button" data-action="retry" data-arg="${p.id}">${icon("retry", 15)}실패한 잡부터 재시도</button>`;
  else if (p.status === "running" || p.status === "waiting") foot = `<button class="btn" type="button" data-action="cancel" data-arg="${p.id}">파이프라인 취소</button>`;
  const note =
    p.status === "failed"
      ? `<p class="prose" style="margin-bottom:18px"><b style="color:var(--ink)">${esc(stage.label)}</b> 단계의 <span class="mono">${esc(jobLabel(p))}</span> 잡에서 멈췄습니다.${p.retried ? " 이미 재시도했습니다." : " 아래 로그에서 원인을 확인한 뒤 재시도할 수 있습니다."}</p>`
      : p.retryOf
        ? `<p class="prose" style="margin-bottom:18px">#${p.retryOf}의 재시도입니다.</p>`
        : "";
  return {
    kicker: `${st(p.status)}<span class="num">#${p.id}</span>${bullet(p.project, true)}<span>${esc(p.project)}</span>${tag(TRIGGER[p.trigger] || p.trigger)}`,
    title: esc(p.title),
    body: `
      ${note}
      <dl class="facts">
        ${fact("브랜치", mono(p.ref))}
        ${fact("커밋", mono(p.sha))}
        ${fact("작성자", who(p.author, true))}
        ${fact("러너", mono(p.runner))}
        ${fact(p.startedAt ? "시작" : "대기 시작", `${hhmm(p.startedAt || p.queuedAt)} (${agoTs(p.startedAt || p.queuedAt, state.now)})`)}
        ${fact(p.status === "running" ? "경과" : "소요", `<span class="num">${dur(elapsed)}</span>`)}
      </dl>
      <h3>단계</h3>
      ${stageMap(p)}
      <h3>잡 로그</h3>
      <div class="log" tabindex="0" aria-label="잡 로그">${log.map((l) => `<div${l.cls ? ` class="${l.cls}"` : ""}><span class="t">${esc(l.t)}</span> ${esc(l.text)}</div>`).join("")}</div>`,
    foot,
  };
}

function mr(state, iid) {
  const m = state.mrs.find((x) => x.iid === Number(iid));
  if (!m) return null;
  const canApprove = (m.status === "open" || m.status === "draft") && m.approvals < m.required;
  let foot = "";
  if (m.status === "approved") foot = `<button class="btn btn-primary" type="button" data-action="mr-merge" data-arg="${m.iid}">${icon("merge", 15)}머지</button>`;
  else if (canApprove && m.status === "open") foot = `<button class="btn btn-primary" type="button" data-action="mr-approve" data-arg="${m.iid}">${icon("check", 15)}승인</button><button class="btn" type="button" data-action="mr-nudge" data-arg="${m.iid}"${m.nudged ? " disabled" : ""}>${m.nudged ? "리뷰 요청함" : `${esc(m.reviewer)} 님에게 리뷰 요청`}</button>`;
  else if (m.status === "draft") foot = `<button class="btn" type="button" data-action="mr-nudge" data-arg="${m.iid}"${m.nudged ? " disabled" : ""}>${m.nudged ? "리뷰 요청함" : "미리 리뷰 요청"}</button>`;
  return {
    kicker: `${mrTag(m.status)}<span class="num">!${m.iid}</span>${bullet(m.project, true)}<span>${esc(m.project)}</span>`,
    title: esc(m.title),
    body: `
      <p class="prose">${esc(m.summary)}</p>
      <h3>상태</h3>
      <dl class="facts">
        ${fact("작성자", who(m.author, true))}
        ${fact("리뷰어", who(m.reviewer, true))}
        ${fact("브랜치", `${mono(m.source)} → ${mono(m.target)}`)}
        ${fact("변경", diffStat(m.added, m.removed))}
        ${fact("승인", approvals(m.approvals, m.required))}
        ${fact("파이프라인", st(m.pipeline))}
        ${fact("열린 지", `<span class="num">${m.ageHours}시간</span>`)}
        ${fact("댓글", `<span class="num">${m.comments}개</span>`)}
      </dl>
      <h3>라벨</h3>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${m.labels.map((l) => tag(l)).join("")}</div>
      ${m.pipeline === "failed" ? `<p class="prose" style="margin-top:22px">파이프라인이 실패한 상태입니다. 통과하기 전에는 머지할 수 없습니다.</p>` : ""}`,
    foot,
  };
}

function incident(state, id) {
  const i = state.incidents.find((x) => x.id === id);
  if (!i) return null;
  const s = INC_STATUS[i.status];
  const mins = i.status === "investigating" ? Math.round((state.now - i.startedAt) / 60000) : i.durationMin;
  let foot = "";
  if (i.status === "investigating") foot = `<button class="btn btn-primary" type="button" data-action="incident-status" data-arg="${i.id}|mitigated">완화로 전환</button><button class="btn" type="button" data-action="incident-status" data-arg="${i.id}|resolved">복구 완료로 전환</button>`;
  else if (i.status === "mitigated") foot = `<button class="btn btn-primary" type="button" data-action="incident-status" data-arg="${i.id}|resolved">복구 완료로 전환</button><button class="btn" type="button" data-action="incident-status" data-arg="${i.id}|investigating">다시 조사 중으로</button>`;
  return {
    kicker: `${tag(i.severity, i.severity === "S1" ? "crit" : i.severity === "S2" ? "warn" : "")}${st(s.kind, s.label)}<span class="num">${esc(i.id)}</span>`,
    title: esc(i.title),
    body: `
      <p class="prose"><b style="color:var(--ink)">영향.</b> ${esc(i.impact)}</p>
      <p class="prose" style="margin-top:10px">${esc(i.summary)}</p>
      <h3>개요</h3>
      <dl class="facts">
        ${fact("서비스", esc(i.service))}
        ${fact("담당", `${who(i.owner)} <span style="color:var(--ink-3);font-weight:400">${esc(i.ownerRole)}</span>`)}
        ${fact("시작", `${hhmm(i.startedAt)} (${agoTs(i.startedAt, state.now)})`)}
        ${fact(i.status === "investigating" ? "지금까지" : "지속 시간", `<span class="num">${mins}분</span>`)}
      </dl>
      <h3>대응 기록</h3>
      <ol class="timeline">${i.timeline.map((t) => `<li><time>${hhmm(t.ts)}</time> <b>${esc(t.actor)}</b><p>${esc(t.message)}</p></li>`).join("")}</ol>`,
    foot,
  };
}

function project(state, id) {
  const p = state.projects.find((x) => x.id === Number(id));
  if (!p) return null;
  const parts = STORAGE_KINDS.map((k) => ({ label: k.label, value: p.storage[k.key], color: k.color }));
  const total = parts.reduce((a, x) => a + x.value, 0);
  const runs = state.pipelines.filter((x) => x.project === p.path).slice(0, 5);
  const v = p.vulns;
  return {
    kicker: `${bullet(p.path, true)}<span>${esc(p.path)}</span>${tag(p.visibility)}${tag(p.lang)}`,
    title: esc(p.name),
    body: `
      <p class="prose">${esc(p.desc)}</p>
      <h3>한 달 동안</h3>
      <dl class="facts">
        ${fact("커밋", `<span class="num">${num(p.commits30d)}건</span>`)}
        ${fact("파이프라인 성공률", `<span class="num">${p.success30d}%</span>`)}
        ${fact("평균 소요", `<span class="num">${p.avgMin}분</span>`)}
        ${fact("열린 MR", `<span class="num">${p.openMRs}건</span>`)}
        ${fact("열린 이슈", `<span class="num">${p.openIssues}건</span>`)}
        ${fact("메인테이너", p.maintainers.map((m) => esc(m)).join(", "))}
      </dl>
      <h3>스토리지 ${esc(size(total))}</h3>
      ${segbar(parts, { tall: true, fmt: size })}
      <div style="margin-top:10px">${legend(parts.filter((x) => x.value > 0).map((x) => ({ label: `${x.label} ${size(x.value)}`, color: x.color })))}</div>
      <h3>취약점</h3>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${tag(`치명적 ${v.critical}`, v.critical ? "crit" : "")}${tag(`높음 ${v.high}`, v.high ? "warn" : "")}${tag(`보통 ${v.medium}`)}${tag(`낮음 ${v.low}`)}
      </div>
      <h3>최근 파이프라인</h3>
      ${runs.length ? `<ul class="plate rows">${runs.map((r) => `<li class="is-link" data-open="pipeline:${r.id}" tabindex="0" style="cursor:pointer">${st(r.status)}<div class="row-body"><div class="cell-main clip">${esc(r.title)}</div><div class="cell-sub"><span class="num">#${r.id}</span>, ${esc(r.author)}, ${agoTs(r.startedAt || r.queuedAt, state.now)}</div></div></li>`).join("")}</ul>` : `<p class="prose">최근 여섯 시간 동안 실행된 파이프라인이 없습니다.</p>`}`,
    foot: "",
  };
}

function vuln(state, id) {
  const v = state.vulns.find((x) => x.id === id);
  if (!v) return null;
  const s = VULN_STATUS[v.status];
  let foot = "";
  if (v.status === "open") foot = `<button class="btn btn-primary" type="button" data-action="vuln-review" data-arg="${v.id}">검토 시작</button><button class="btn" type="button" data-action="vuln-resolve" data-arg="${v.id}">조치 완료로 표시</button>`;
  else if (v.status === "in-review") foot = `<button class="btn btn-primary" type="button" data-action="vuln-resolve" data-arg="${v.id}">조치 완료로 표시</button>`;
  return {
    kicker: `${sevTag(v.severity)}${st(s.kind, s.label)}<span class="mono">${esc(v.cve)}</span>`,
    title: esc(v.title),
    body: `
      <dl class="facts">
        ${fact("프로젝트", `${bullet(v.project, true)} ${esc(v.project)}`)}
        ${fact("위치", mono(v.pkg))}
        ${fact("스캐너", esc(v.scanner))}
        ${fact("발견", ago(v.days * 1440))}
      </dl>
      <h3>다음 할 일</h3>
      <p class="prose">${
        v.status === "resolved"
          ? "조치가 끝난 항목입니다. 다음 스캔에서 다시 탐지되면 미조치로 돌아옵니다."
          : v.severity === "critical"
            ? "치명적 등급은 정책 게이트가 배포를 막습니다. 패치 버전으로 올린 뒤 파이프라인을 다시 돌려 주세요."
            : "담당 메인테이너에게 검토를 맡기고, 패치 또는 예외 승인 중 하나로 정리해 주세요."
      }</p>`,
    foot,
  };
}

const TYPES = { pipeline, mr, incident, project, vuln };

export function renderDrawer(state, d) {
  const fn = TYPES[d.type];
  return fn ? fn(state, d.id) : null;
}
