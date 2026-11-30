// 프로젝트: 저장소마다의 건강 상태를 한 표에서 견준다.

import { esc, tag, num, ago, bullet, size, segbar, legend, icon } from "../ui.js";
import { spark } from "../charts.js";
import { STORAGE_KINDS } from "../data.js";

const total = (p) => Object.values(p.storage).reduce((a, b) => a + b, 0);

const COLS = [
  { key: "name", label: "프로젝트", dir: "asc", get: (p) => p.path },
  { key: "weekly", label: "8주 커밋", plain: true },
  { key: "commits30d", label: "30일 커밋", r: true, get: (p) => p.commits30d },
  { key: "success30d", label: "성공률", r: true, get: (p) => p.success30d },
  { key: "avgMin", label: "평균 소요", r: true, dir: "asc", get: (p) => p.avgMin },
  { key: "openMRs", label: "열린 MR", r: true, get: (p) => p.openMRs },
  { key: "storage", label: "스토리지", get: (p) => total(p) },
  { key: "vulns", label: "취약점", get: (p) => p.vulns.critical * 1000 + p.vulns.high * 10 + p.vulns.medium },
  { key: "activeMin", label: "최근 활동", r: true, dir: "asc", get: (p) => p.activeMin },
];

function table(s) {
  const { key, dir } = s.ui.projSort;
  const col = COLS.find((c) => c.key === key) || COLS[2];
  const q = s.ui.projQuery.trim().toLowerCase();
  const rows = s.projects
    .filter((p) => !q || `${p.path} ${p.desc} ${p.lang} ${p.maintainers.join(" ")}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const x = col.get(a);
      const y = col.get(b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
    });
  if (!rows.length) return `<div class="plate"><div class="empty"><strong>찾는 프로젝트가 없습니다</strong>경로, 언어, 메인테이너 이름으로 다시 찾아보세요.</div></div>`;
  const maxStorage = Math.max(...s.projects.map(total));
  const head = COLS.map((c) => {
    if (c.plain) return `<th>${c.label}</th>`;
    const on = c.key === key;
    return `<th class="${c.r ? "r" : ""}"${on ? ` aria-sort="${dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-sort="${c.key}" data-dir="${c.dir || "desc"}">${c.label}${on ? icon(dir > 0 ? "up" : "down", 12, 2.600) : ""}</button></th>`;
  }).join("");
  return `<div class="plate plate-scroll"><table>
    <thead><tr>${head}</tr></thead>
    <tbody>${rows
      .map((p) => {
        const t = total(p);
        const parts = STORAGE_KINDS.map((k) => ({ label: k.label, value: p.storage[k.key], color: k.color }));
        const low = p.success30d < 94;
        return `<tr class="is-link" data-open="project:${p.id}" tabindex="0">
          <td style="max-width:320px">
            <div class="who">${bullet(p.path)}<div style="min-width:0"><div class="cell-main clip">${esc(p.name)}</div><div class="cell-sub clip">${esc(p.lang)}, ${esc(p.desc)}</div></div></div>
          </td>
          <td>${spark(p.weekly, { w: 84, h: 26, color: "var(--chart-neutral)", label: "최근 8주 커밋 추이" })}</td>
          <td class="r num">${num(p.commits30d)}</td>
          <td class="r num">${low ? `<span class="flag">${icon("bang", 12, 3)}</span>` : ""}${p.success30d.toFixed(1)}%</td>
          <td class="r num">${p.avgMin.toFixed(1)}분</td>
          <td class="r num">${p.openMRs}</td>
          <td style="min-width:170px"><div style="display:flex;align-items:center;gap:10px"><span class="fit" style="flex:0 0 ${Math.max(14, (t / maxStorage) * 96)}px">${segbar(parts, { fmt: size })}</span><span class="num" style="white-space:nowrap;color:var(--ink-2)">${size(t)}</span></div></td>
          <td>${p.vulns.critical ? tag(`치명적 ${p.vulns.critical}`, "crit") : ""} ${p.vulns.high ? tag(`높음 ${p.vulns.high}`, "warn") : ""}${!p.vulns.critical && !p.vulns.high ? '<span style="color:var(--ink-3)">없음</span>' : ""}</td>
          <td class="r num" style="color:var(--ink-3);white-space:nowrap">${ago(p.activeMin)}</td>
        </tr>`;
      })
      .join("")}</tbody></table></div>
    <div style="margin-top:10px">${legend(STORAGE_KINDS)}</div>`;
}

export function render(s) {
  const commits = s.projects.reduce((a, p) => a + p.commits30d, 0);
  const storage = s.projects.reduce((a, p) => a + total(p), 0);
  const worst = [...s.projects].sort((a, b) => a.success30d - b.success30d)[0];
  return `
  <div class="page-head">
    <div>
      <h1 class="page-title">프로젝트</h1>
      <p class="page-sub">저장소 <span class="num">${s.projects.length}</span>개에 한 달 동안 커밋 <span class="num">${num(commits)}</span>건이 쌓였고, 스토리지는 <span class="num">${size(storage)}</span>를 씁니다. 성공률이 가장 낮은 곳은 ${esc(worst.name)}(<span class="num">${worst.success30d}%</span>)입니다.</p>
    </div>
    <input class="field" type="search" data-ui="projQuery" value="${esc(s.ui.projQuery)}" placeholder="경로, 언어, 메인테이너" aria-label="프로젝트 검색" style="width:240px" />
  </div>
  <div data-live="pj-table">${table(s)}</div>`;
}
