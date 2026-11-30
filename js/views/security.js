// 보안: 취약점, 권한 요청, 계정, 감사 로그

import { esc, st, tag, ago, agoTs, bullet, who, segbar, legend, hhmm, icon } from "../ui.js";
import { AUDIT_LABEL, PEOPLE } from "../data.js";
import { blockHead, seg, sevTag, SEVERITY, VULN_STATUS, USER_STATUS, approvals } from "../parts.js";

const SEV_COLOR = { critical: "var(--crit)", high: "var(--warn)", medium: "var(--chart-neutral)", low: "var(--chart-neutral-soft)" };

function sevSummary(s) {
  const sum = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const p of s.projects) for (const k of Object.keys(sum)) sum[k] += p.vulns[k];
  const parts = Object.keys(sum).map((k) => ({ label: SEVERITY[k].label, value: sum[k], color: SEV_COLOR[k], dark: k !== "critical" }));
  const total = parts.reduce((a, p) => a + p.value, 0);
  return `<div class="sevsum">
    <div class="sevsum-nums">${parts.map((p) => `<div><span class="cell-sub" style="margin:0;display:flex;align-items:center;gap:6px"><i style="width:10px;height:10px;border-radius:3px;background:${p.color}"></i>${esc(p.label)}</span><b class="num">${p.value}</b></div>`).join("")}</div>
    ${segbar(parts, { fmt: (v) => `${v}건` })}
    <p class="block-note" style="margin-top:8px">전체 저장소에서 탐지된 ${total}건. 치명적과 높음 등급은 아래에서 하나씩 처리합니다.</p>
  </div>`;
}

function vulnTable(s) {
  const f = s.ui.vulnFilter;
  const rows = s.vulns.filter((v) => f === "all" || v.status === f).sort((a, b) => SEVERITY[a.severity].rank - SEVERITY[b.severity].rank || a.days - b.days);
  if (!rows.length) {
    const msg = f === "open" ? ["조치를 기다리는 취약점이 없습니다", "새로 탐지되면 여기에 가장 심각한 것부터 올라옵니다."] : ["조건에 맞는 취약점이 없습니다", "다른 상태를 골라 보세요."];
    return `<div class="plate"><div class="empty"><strong>${msg[0]}</strong>${msg[1]}</div></div>`;
  }
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>심각도</th><th>취약점</th><th>프로젝트</th><th>스캐너</th><th class="r">발견</th><th>상태</th><th><span class="sr-only">동작</span></th></tr></thead>
    <tbody>${rows
      .map((v) => {
        const vs = VULN_STATUS[v.status];
        const act = v.status === "open" ? `<button class="btn btn-sm" type="button" data-action="vuln-review" data-arg="${v.id}">검토 시작</button>` : v.status === "in-review" ? `<button class="btn btn-sm" type="button" data-action="vuln-resolve" data-arg="${v.id}">조치 완료</button>` : "";
        return `<tr class="is-link" data-open="vuln:${v.id}" tabindex="0">
          <td>${sevTag(v.severity)}</td>
          <td style="max-width:440px"><div class="cell-main clip">${esc(v.title)}</div><div class="cell-sub clip"><span class="mono">${esc(v.cve)}</span> <span class="mono">${esc(v.pkg)}</span></div></td>
          <td style="white-space:nowrap">${bullet(v.project, true)} ${esc(v.project)}</td>
          <td>${esc(v.scanner)}</td>
          <td class="r num" style="color:var(--ink-3);white-space:nowrap">${ago(v.days * 1440)}</td>
          <td>${st(vs.kind, vs.label)}</td>
          <td class="r">${act}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>`;
}

function access(s) {
  const rows = [...s.access].sort((a, b) => (a.status !== "pending") - (b.status !== "pending") || b.ts - a.ts);
  return `<ul class="plate rows">${rows
    .map((a) => {
      const need = a.twoPerson ? 2 : 1;
      const done = a.status !== "pending";
      const tools = done
        ? st(a.status === "approved" ? "good" : "idle", a.status === "approved" ? "승인됨" : "반려됨")
        : `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
            <button class="btn btn-sm btn-primary" type="button" data-action="access-approve" data-arg="${a.id}"${a.myApproval ? " disabled" : ""}>${a.myApproval ? "승인함" : "승인"}</button>
            <button class="btn btn-sm" type="button" data-action="access-reject" data-arg="${a.id}">반려</button>
          </div>`;
      return `<li style="align-items:flex-start${done ? ";opacity:.6" : ""}">
        <span class="avatar" aria-hidden="true">${esc(a.requester.slice(-2))}</span>
        <div class="row-body">
          <div class="cell-main">${esc(a.requester)} <span style="font-weight:400;color:var(--ink-2)">${esc(a.from)} → ${esc(a.to)}</span></div>
          <div class="cell-sub">${bullet(a.target, true)} ${esc(a.target)}, ${agoTs(a.ts, s.now)}${a.expiresDays ? `, ${a.expiresDays}일 동안` : ""}</div>
          <p class="cell-sub" style="font-size:var(--t-small);margin-top:6px;max-width:52ch;color:var(--ink-2)">${esc(a.reason)}</p>
          <div style="margin-top:8px;display:flex;align-items:center;gap:8px">${approvals(Math.min(a.approvals, need), need)}${a.twoPerson ? `<span class="cell-sub" style="margin:0">두 사람이 승인해야 합니다</span>` : ""}</div>
        </div>
        ${tools}
      </li>`;
    })
    .join("")}</ul>`;
}

function users(s) {
  const rows = [...s.users].sort((a, b) => a.twoFactor - b.twoFactor || (a.status === "active") - (b.status === "active"));
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>계정</th><th>역할</th><th>상태</th><th>2단계 인증</th><th class="r">최근 접속</th><th><span class="sr-only">동작</span></th></tr></thead>
    <tbody>${rows
      .map((u) => {
        const us = USER_STATUS[u.status];
        const dept = u.dept || PEOPLE[u.name]?.dept || "";
        const act = !u.twoFactor && u.status !== "blocked" ? `<button class="btn btn-sm" type="button" data-action="user-2fa" data-arg="${esc(u.name)}"${u.reminded ? " disabled" : ""}>${u.reminded ? "안내 보냄" : "안내 보내기"}</button>` : "";
        return `<tr>
          <td><div class="who"><span class="avatar" aria-hidden="true">${esc(u.name.slice(-2))}</span><div><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">${esc(dept)}</div></div></div></td>
          <td>${esc(u.role)}</td>
          <td>${us.tone ? tag(us.label, us.tone) : `<span style="color:var(--ink-2)">${us.label}</span>`}</td>
          <td>${u.twoFactor ? st("good", "켜짐") : st("warn", "꺼짐")}</td>
          <td class="r num" style="color:var(--ink-3);white-space:nowrap">${u.lastActiveDays === 0 ? "오늘" : `${u.lastActiveDays}일 전`}</td>
          <td class="r">${act}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>`;
}

function audit(s) {
  const f = s.ui.auditCat;
  const rows = s.audit.filter((a) => f === "all" || a.category === f).slice(0, 30);
  if (!rows.length) return `<div class="plate"><div class="empty"><strong>이 분류에는 기록이 없습니다</strong>다른 분류를 골라 보세요.</div></div>`;
  return `<div class="plate plate-scroll"><table>
    <thead><tr><th>시각</th><th>누가</th><th>분류</th><th>무엇을</th><th>대상</th><th>IP</th><th>결과</th></tr></thead>
    <tbody>${rows
      .map(
        (a) => `<tr${a.mine ? ' class="is-mine"' : ""}>
          <td class="num" style="white-space:nowrap;color:var(--ink-2)">${hhmm(a.ts)} <span class="cell-sub">${agoTs(a.ts, s.now)}</span></td>
          <td style="white-space:nowrap"><b style="font-weight:600">${esc(a.actor)}</b> <span class="cell-sub">${esc(a.role)}</span></td>
          <td>${tag(AUDIT_LABEL[a.category] || a.category)}</td>
          <td class="cell-main" style="font-size:var(--t-small)">${esc(a.action)}</td>
          <td style="color:var(--ink-2)">${esc(a.target)}</td>
          <td class="mono" style="color:var(--ink-3)">${esc(a.ip)}</td>
          <td>${a.ok ? st("good", "허용") : st("crit", "거부", "x")}</td>
        </tr>`
      )
      .join("")}</tbody></table></div>
    <p class="block-note" style="margin-top:10px">이 대시보드에서 누른 동작도 '나'의 이름으로 여기에 남습니다.</p>`;
}

export function render(s) {
  const openCrit = s.vulns.filter((v) => v.severity === "critical" && v.status === "open").length;
  const openAll = s.vulns.filter((v) => v.status === "open").length;
  const pending = s.access.filter((a) => a.status === "pending").length;
  const no2fa = s.users.filter((u) => !u.twoFactor && u.status !== "blocked").length;
  const count = (k) => s.vulns.filter((v) => v.status === k).length;
  return `
  <div class="page-head">
    <div data-live="sc-head">
      <h1 class="page-title">보안</h1>
      <p class="page-sub">조치를 기다리는 취약점이 <span class="num">${openAll}</span>건${openCrit ? `이고 그중 <span class="num">${openCrit}</span>건이 치명적입니다` : "입니다"}. 권한 요청 <span class="num">${pending}</span>건이 결재를 기다리고, 계정 <span class="num">${no2fa}</span>개가 2단계 인증을 켜지 않았습니다.</p>
    </div>
  </div>

  <section class="block">
    <div class="block-head">
      <h2 class="block-title">취약점</h2>
      <div class="block-tools" data-live="sc-filter">${seg("vulnFilter", s.ui.vulnFilter, [
        { value: "open", label: "미조치", count: count("open") },
        { value: "in-review", label: "검토 중", count: count("in-review") },
        { value: "resolved", label: "조치 완료" },
        { value: "all", label: "전체" },
      ])}</div>
    </div>
    ${sevSummary(s)}
    <div data-live="sc-vulns" style="margin-top:18px">${vulnTable(s)}</div>
  </section>

  <div class="cols cols-even" style="margin-top:48px">
    <section class="block">
      ${blockHead("권한 요청", "Maintainer 이상은 두 사람이 승인해야 부여됩니다")}
      <div data-live="sc-access">${access(s)}</div>
    </section>
    <section class="block">
      ${blockHead("계정", "2단계 인증을 켜지 않은 계정부터")}
      <div data-live="sc-users">${users(s)}</div>
    </section>
  </div>

  <section class="block" style="margin-top:48px">
    <div class="block-head">
      <h2 class="block-title">감사 로그</h2>
      <div class="block-tools" data-live="sc-audit-filter">${seg("auditCat", s.ui.auditCat, [{ value: "all", label: "전체" }, ...Object.entries(AUDIT_LABEL).map(([value, label]) => ({ value, label }))])}</div>
    </div>
    <div data-live="sc-audit">${audit(s)}</div>
  </section>`;
}
