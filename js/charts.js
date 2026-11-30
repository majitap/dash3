// SVG 차트. 규칙: 한 축, 얇은 표식, 실선 눈금, 글자는 잉크색, 값은 말풍선과 표로도 읽을 수 있게.

import { esc, num, fix1, showTip, hideTip, dateShort } from "./ui.js";
import * as D from "./data.js";

const NS = "http://www.w3.org/2000/svg";

function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.500 ? 2.500 : norm <= 5 ? 5 : 10) * mag;
  const out = [];
  for (let v = 0; v <= max + step * 0.999; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

// 인라인 스파크라인: 문자열로 바로 끼워 넣는다.
export function spark(values, opts = {}) {
  const w = opts.w ?? 96;
  const h = opts.h ?? 28;
  const color = opts.color ?? "var(--run)";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 4;
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (w - pad * 2), pad + (1 - (v - min) / span) * (h - pad * 2)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  const area = `${d}L${last[0].toFixed(1)} ${h}L${pts[0][0].toFixed(1)} ${h}Z`;
  const label = opts.label ? ` role="img" aria-label="${esc(opts.label)}"` : ' aria-hidden="true"';
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${label}><path d="${area}" fill="${color}" opacity=".1"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.500" fill="${color}" stroke="var(--spark-ring, var(--paper))" stroke-width="2"/></svg>`;
}

function tipRows(title, rows) {
  return `<b>${esc(title)}</b>${rows.map((r) => `<div class="tip-row"><span>${r.color ? `<i style="background:${r.color}"></i>` : ""}${esc(r.label)}</span><span>${esc(r.value)}</span></div>`).join("")}`;
}

function relX(evt, svg) {
  const r = svg.getBoundingClientRect();
  return evt.clientX - r.left;
}

// ---------- 세로 막대 (쌓기 / 나란히) ----------

function columns(el, cfg) {
  const W = Math.max(280, el.clientWidth);
  const H = cfg.height ?? 220;
  const m = { l: 40, r: 8, t: cfg.valueLabels ? 22 : 10, b: 26 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = cfg.data.length;
  const totals = cfg.data.map((d) => (cfg.grouped ? Math.max(...cfg.series.map((s) => d[s.key])) : cfg.series.reduce((a, s) => a + d[s.key], 0)));
  const ticks = niceTicks(Math.max(...totals), 4);
  const yMax = ticks[ticks.length - 1];
  const y = (v) => m.t + ih - (v / yMax) * ih;
  const band = iw / n;
  const groupN = cfg.grouped ? cfg.series.length : 1;
  const barW = Math.max(2, Math.min(24, (band - (band > 14 ? 6 : 1.500)) / groupN - (cfg.grouped ? 2 : 0)));
  const fmt = cfg.fmt || num;
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label)}">`;
  ticks.forEach((t) => {
    s += `<line class="${t === 0 ? "axis" : "grid"}" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`;
    s += `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(cfg.tickFmt ? cfg.tickFmt(t) : num(t))}</text>`;
  });
  s += `<rect class="hoverband" x="0" y="${m.t}" width="${band}" height="${ih}" fill="var(--ink)" opacity="0" rx="4"/>`;
  const every = Math.ceil(n / Math.max(2, Math.floor(iw / 58)));
  cfg.data.forEach((d, i) => {
    const cx = m.l + band * i + band / 2;
    if (cfg.grouped) {
      const totalW = groupN * barW + (groupN - 1) * 2;
      cfg.series.forEach((se, k) => {
        const v = d[se.key];
        const h = (v / yMax) * ih;
        const x = cx - totalW / 2 + k * (barW + 2);
        s += roundedTop(x, y(v), barW, h, se.color);
      });
    } else {
      let acc = 0;
      const live = cfg.series.filter((se) => d[se.key] > 0);
      live.forEach((se, k) => {
        const v = d[se.key];
        const top = y(acc + v);
        const h = Math.max(0, (v / yMax) * ih - (k < live.length - 1 && barW > 3 ? 2 : 0));
        s += k === live.length - 1 ? roundedTop(cx - barW / 2, top, barW, h, se.color) : `<rect x="${cx - barW / 2}" y="${top + (y(acc) - top - h)}" width="${barW}" height="${h}" fill="${se.color}"/>`;
        acc += v;
      });
    }
    if (cfg.valueLabels) {
      const v = totals[i];
      s += `<text x="${cx}" y="${y(v) - 7}" text-anchor="middle" style="fill:var(--ink);font-weight:600">${esc(fmt(v))}</text>`;
    }
    if (i % every === (n - 1) % every) s += `<text x="${cx}" y="${H - 7}" text-anchor="middle">${esc(d.label)}</text>`;
  });
  s += "</svg>";
  el.innerHTML = s;
  const svg = el.firstElementChild;
  const bandEl = svg.querySelector(".hoverband");
  const move = (e) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor((relX(e, svg) - m.l) / band)));
    bandEl.setAttribute("x", m.l + band * i);
    bandEl.setAttribute("opacity", "0.06");
    const d = cfg.data[i];
    const rows = cfg.series.map((se) => ({ label: se.label, value: fmt(d[se.key]) + (cfg.unit || ""), color: se.color }));
    if (cfg.tipExtra) rows.push(...cfg.tipExtra(d));
    showTip(tipRows(cfg.tipTitle ? cfg.tipTitle(d) : d.label, rows), e.clientX, e.clientY);
  };
  svg.addEventListener("mousemove", move);
  svg.addEventListener("mouseleave", () => {
    bandEl.setAttribute("opacity", "0");
    hideTip();
  });
}

function roundedTop(x, yTop, w, h, color) {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `<path d="M${x} ${yTop + h}V${yTop + r}q0 ${-r} ${r} ${-r}h${w - r * 2}q${r} 0 ${r} ${r}V${yTop + h}z" fill="${color}"/>`;
}

// ---------- 선 ----------

function lines(el, cfg) {
  const W = Math.max(280, el.clientWidth);
  const H = cfg.height ?? 200;
  const endLabels = cfg.endLabels !== false;
  const m = { l: 40, r: endLabels ? 64 : 14, t: 12, b: 26 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = cfg.data.length;
  const all = cfg.data.flatMap((d) => cfg.series.map((s) => d[s.key]));
  let lo = cfg.yMin ?? 0;
  let hi = Math.max(...all);
  let ticks;
  if (cfg.yMin != null) {
    const step = cfg.yStep ?? (hi - lo) / 4;
    ticks = [];
    for (let v = lo; v < hi + step - 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
    hi = ticks[ticks.length - 1];
  } else {
    ticks = niceTicks(hi, 4);
    hi = ticks[ticks.length - 1];
  }
  const x = (i) => m.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => m.t + ih - ((v - lo) / (hi - lo)) * ih;
  const fmt = cfg.fmt || fix1;
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label)}">`;
  ticks.forEach((t, i) => {
    s += `<line class="${i === 0 ? "axis" : "grid"}" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`;
    s += `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(cfg.tickFmt ? cfg.tickFmt(t) : fmt(t))}</text>`;
  });
  const every = Math.ceil(n / Math.max(2, Math.floor(iw / 58)));
  cfg.data.forEach((d, i) => {
    if (i % every === (n - 1) % every) s += `<text x="${x(i)}" y="${H - 7}" text-anchor="${i === n - 1 && !endLabels ? "end" : "middle"}">${esc(d.label)}</text>`;
  });
  s += `<line class="cross" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" opacity="0"/>`;
  cfg.series.forEach((se, k) => {
    const pts = cfg.data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d[se.key]).toFixed(1)}`).join("");
    if (cfg.area && k === 0) s += `<path d="${pts}L${x(n - 1)} ${y(lo)}L${x(0)} ${y(lo)}Z" fill="${se.color}" opacity=".1"/>`;
    s += `<path d="${pts}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    const lastV = cfg.data[n - 1][se.key];
    s += `<circle cx="${x(n - 1)}" cy="${y(lastV)}" r="4" fill="${se.color}" stroke="var(--chart-surface, var(--paper))" stroke-width="2"/>`;
    if (endLabels) s += `<text x="${x(n - 1) + 10}" y="${y(lastV) + 4}" style="fill:var(--ink);font-weight:600">${esc(fmt(lastV) + (cfg.unit || ""))}</text>`;
    s += `<circle class="hoverdot" data-k="${k}" r="4.500" fill="${se.color}" stroke="var(--chart-surface, var(--paper))" stroke-width="2" opacity="0"/>`;
  });
  s += "</svg>";
  el.innerHTML = s;
  const svg = el.firstElementChild;
  const cross = svg.querySelector(".cross");
  const dots = [...svg.querySelectorAll(".hoverdot")];
  svg.addEventListener("mousemove", (e) => {
    const i = Math.min(n - 1, Math.max(0, Math.round(((relX(e, svg) - m.l) / iw) * (n - 1))));
    cross.setAttribute("x1", x(i));
    cross.setAttribute("x2", x(i));
    cross.setAttribute("opacity", "0.5");
    const d = cfg.data[i];
    dots.forEach((dot, k) => {
      dot.setAttribute("cx", x(i));
      dot.setAttribute("cy", y(d[cfg.series[k].key]));
      dot.setAttribute("opacity", "1");
    });
    showTip(tipRows(cfg.tipTitle ? cfg.tipTitle(d) : d.label, cfg.series.map((se) => ({ label: se.label, value: fmt(d[se.key]) + (cfg.unit || ""), color: se.color }))), e.clientX, e.clientY);
  });
  svg.addEventListener("mouseleave", () => {
    cross.setAttribute("opacity", "0");
    dots.forEach((dot) => dot.setAttribute("opacity", "0"));
    hideTip();
  });
}

// ---------- 히트맵 ----------

function yearMap(el, state) {
  const W = Math.max(280, el.clientWidth);
  const left = 26;
  const weeks = 52;
  const gap = 3;
  const cell = Math.max(4, Math.min(15, Math.floor((W - left) / weeks) - gap));
  const pitch = cell + gap;
  const top = 18;
  const H = top + pitch * 7;
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 52주 하루 커밋 수 히트맵">`;
  ["월", "수", "금"].forEach((d, i) => {
    s += `<text x="0" y="${top + pitch * (1 + i * 2) + cell - 2}">${d}</text>`;
  });
  let lastMonth = -1;
  state.year.forEach((d, i) => {
    const w = Math.floor(i / 7);
    const dow = i % 7;
    const date = new Date(d.ts);
    if (dow === 0 && date.getMonth() !== lastMonth && date.getDate() <= 7) {
      lastMonth = date.getMonth();
      if (w < weeks - 2) s += `<text x="${left + w * pitch}" y="11">${date.getMonth() + 1}월</text>`;
    }
    if (d.level < 0) return;
    s += `<rect x="${left + w * pitch}" y="${top + dow * pitch}" width="${cell}" height="${cell}" rx="${Math.min(3, cell / 3)}" fill="var(--seq-${d.level})" data-tip="${esc(dateShort(d.ts))}\n커밋 ${num(d.count)}건"/>`;
  });
  s += "</svg>";
  el.innerHTML = s;
}

function hourMap(el) {
  const W = Math.max(280, el.clientWidth);
  const left = 26;
  const gap = 3;
  const cw = (W - left - gap * 23) / 24;
  const ch = Math.min(26, Math.max(16, cw * 0.8));
  const H = 7 * (ch + gap) + 20;
  const max = Math.max(...D.HOURLY.flatMap((d) => d.hours));
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="요일과 시간대별 커밋 수 히트맵">`;
  D.HOURLY.forEach((row, r) => {
    s += `<text x="0" y="${r * (ch + gap) + ch / 2 + 4}">${row.day}</text>`;
    row.hours.forEach((v, h) => {
      const ratio = v / max;
      const level = v === 0 ? 0 : ratio < 0.15 ? 1 : ratio < 0.4 ? 2 : ratio < 0.7 ? 3 : 4;
      s += `<rect x="${left + h * (cw + gap)}" y="${r * (ch + gap)}" width="${cw}" height="${ch}" rx="4" fill="var(--seq-${level})" data-tip="${row.day}요일 ${h}시\n커밋 ${v}건"/>`;
    });
  });
  [0, 6, 12, 18, 23].forEach((h) => {
    s += `<text x="${left + h * (cw + gap) + cw / 2}" y="${H - 4}" text-anchor="middle">${h}시</text>`;
  });
  s += "</svg>";
  el.innerHTML = s;
}

export const seqLegend = () =>
  `<div class="legend"><span>적음</span><span style="gap:3px">${[0, 1, 2, 3, 4].map((l) => `<i style="background:var(--seq-${l})"></i>`).join("")}</span><span>많음</span></div>`;

// ---------- 등록부 ----------

const NEUTRAL = "var(--chart-neutral)";
const SOFT = "var(--chart-neutral-soft)";

export const SERIES = {
  trend: [
    { key: "success", label: "성공", color: NEUTRAL },
    { key: "canceled", label: "취소", color: SOFT },
    { key: "failed", label: "실패", color: "var(--crit)" },
  ],
  duration: [
    { key: "p95", label: "느린 5% (p95)", color: "var(--cat-2)" },
    { key: "p50", label: "중앙값 (p50)", color: "var(--cat-1)" },
  ],
  throughput: [
    { key: "opened", label: "열림", color: SOFT },
    { key: "merged", label: "머지됨", color: "var(--cat-1)" },
  ],
  storage: [
    { key: "repo", label: "저장소", color: "var(--cat-1)" },
    { key: "artifacts", label: "CI 아티팩트", color: "var(--cat-2)" },
    { key: "registry", label: "컨테이너", color: "var(--cat-3)" },
    { key: "other", label: "패키지·LFS", color: "var(--cat-4)" },
  ],
};

const REG = {
  trend(el, state) {
    const range = Number(el.dataset.range || 30);
    columns(el, {
      data: state.daily.slice(-range),
      series: SERIES.trend,
      height: 230,
      label: `최근 ${range}일 하루 파이프라인 실행 수`,
      tipTitle: (d) => dateShort(d.ts),
      tipExtra: (d) => {
        const all = d.success + d.failed + d.canceled;
        return [{ label: "성공률", value: all ? fix1((d.success / all) * 100) + "%" : "-" }];
      },
      unit: "건",
    });
  },
  duration(el, state) {
    const range = Number(el.dataset.range || 30);
    lines(el, {
      data: state.daily.slice(-range),
      series: SERIES.duration,
      height: 200,
      label: `최근 ${range}일 파이프라인 소요 시간`,
      unit: "분",
      tipTitle: (d) => dateShort(d.ts),
      tickFmt: (t) => `${t}분`,
    });
  },
  throughput(el) {
    columns(el, { data: D.THROUGHPUT, series: SERIES.throughput, grouped: true, height: 200, label: "주간 머지 리퀘스트 열림과 머지됨", unit: "건", tipTitle: (d) => `${d.label} 주` });
  },
  lead(el) {
    lines(el, { data: D.THROUGHPUT, series: [{ key: "lead", label: "리드타임", color: "var(--cat-1)" }], height: 200, label: "주간 머지 리드타임", unit: "시간", area: true, yMin: 10, yStep: 4, tickFmt: (t) => `${t}시간`, tipTitle: (d) => `${d.label} 주` });
  },
  mttr(el) {
    columns(el, { data: D.MTTR, series: [{ key: "mttr", label: "평균 복구 시간", color: "var(--cat-1)" }], height: 200, label: "월별 평균 복구 시간", unit: "분", valueLabels: true, fmt: (v) => `${v}`, tickFmt: (t) => `${t}분`, tipExtra: (d) => [{ label: "인시던트", value: `${d.incidents}건` }] });
  },
  storage(el) {
    columns(el, { data: D.STORAGE_TREND, series: SERIES.storage, height: 220, label: "월별 스토리지 사용량", unit: " GB", valueLabels: true, fmt: (v) => num(v), tickFmt: (t) => `${num(t)}` });
  },
  year: yearMap,
  hourly: hourMap,
};

const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver((entries) => {
  for (const e of entries) {
    const el = e.target;
    const w = Math.round(e.contentRect.width);
    if (el._w !== w && el._draw) {
      el._w = w;
      el._draw();
    }
  }
}) : null;

export function mountCharts(root, state) {
  root.querySelectorAll(".chart[data-chart]").forEach((el) => {
    if (el._draw) return;
    const fn = REG[el.dataset.chart];
    if (!fn) return;
    el._draw = () => fn(el, state);
    el._w = Math.round(el.clientWidth);
    el._draw();
    ro?.observe(el);
  });
}

// 차트와 같은 값을 표로: 색을 못 보거나 값을 정확히 읽어야 할 때 쓴다.
export function dataTable(rows, cols) {
  return `<div class="chart-table"><table><thead><tr>${cols.map((c, i) => `<th${i ? ' class="r"' : ""}>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c, i) => `<td class="${i ? "r num" : ""}">${esc(c.fmt ? c.fmt(r[c.key], r) : r[c.key])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
