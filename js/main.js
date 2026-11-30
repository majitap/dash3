// 시작점: 틀 그리기, 화면 전환, 부분 갱신, 이벤트 연결

import { state, actions, subscribe, step, routeCounts } from "./store.js";
import { INSTANCE } from "./data.js";
import { esc, icon, initTips, hideTip, hhmmss } from "./ui.js";
import { mountCharts } from "./charts.js";
import { mountBoard, tickBoard } from "./board.js";
import { renderDrawer } from "./drawers.js";
import { openPalette, isPaletteOpen, closePalette } from "./palette.js";
import * as overview from "./views/overview.js";
import * as pipelines from "./views/pipelines.js";
import * as runners from "./views/runners.js";
import * as code from "./views/code.js";
import * as projects from "./views/projects.js";
import * as infra from "./views/infra.js";
import * as security from "./views/security.js";

// 메뉴 묶음. 묶음 하나가 왼쪽 메뉴에서 노선 하나가 된다.
export const NAV_GROUPS = [
  { key: "ops", label: "운영" },
  { key: "dev", label: "개발" },
  { key: "admin", label: "관리" },
];

// 새 메뉴를 추가하려면 여기에 한 줄을 넣는다: 주소 키, 이름, 묶음, 접힌 메뉴에 쓸 아이콘, 화면 모듈.
export const ROUTES = [
  { key: "overview", label: "관제", group: "ops", ico: "eye", view: overview },
  { key: "pipelines", label: "파이프라인", group: "ops", ico: "flow", view: pipelines },
  { key: "runners", label: "러너", group: "ops", ico: "cpu", view: runners },
  { key: "infra", label: "인프라", group: "ops", ico: "server", view: infra },
  { key: "code", label: "코드", group: "dev", ico: "merge", view: code },
  { key: "projects", label: "프로젝트", group: "dev", ico: "box", view: projects },
  { key: "security", label: "보안", group: "admin", ico: "shield", view: security },
];

const $ = (id) => document.getElementById(id);
const viewEl = $("view");
const routeEl = $("route");
const topEl = $("topbar");
const drawerRoot = $("drawer-root");

// ---------- 테마 ----------

function currentTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === "light" || t === "dark") return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("dash3-theme", next);
  } catch (e) {}
  renderTopbar();
}

// ---------- 틀 ----------

const MARK = `<svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><path d="M5 11h10a4.500 4.500 0 0 1 4.500 4.500A4.500 4.500 0 0 0 24 20h3M5 21h22" fill="none" stroke="#2e3d5e" stroke-width="2.600" stroke-linecap="round"/><circle cx="7.500" cy="11" r="3.400" fill="#6b98ff"/><circle cx="15.500" cy="21" r="3.400" fill="#34c773"/><circle cx="25" cy="20.500" r="3.400" fill="#e6ecf7"/></svg>`;

function renderTopbar() {
  const dark = currentTheme() === "dark";
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || "");
  topEl.innerHTML = `
    <a class="brand" href="#/overview" aria-label="GitLab 관제 첫 화면">
      <span class="brand-mark">${MARK}</span>
      <span>
        <span class="brand-name" style="display:block">GitLab 관제</span>
        <span class="brand-host" style="display:block">${esc(INSTANCE.host)}</span>
      </span>
    </a>
    <button class="search-trigger" type="button" data-palette aria-label="검색 열기">
      ${icon("search", 16)}<span>파이프라인, 프로젝트, 사람 찾기</span><kbd>${mac ? "⌘" : "Ctrl"} K</kbd>
    </button>
    <div class="topbar-space"></div>
    <div class="topbar-tools">
      <span class="clock" id="clock" aria-hidden="true">${hhmmss(state.now)}</span>
      <button class="live-toggle" type="button" data-action="toggleLive" aria-pressed="${state.live}" aria-label="실시간 갱신 ${state.live ? "멈추기" : "다시 시작"}">
        <i class="live-dot"></i><b>${state.live ? "실시간" : "멈춤"}</b>
      </button>
      <button class="icon-btn" type="button" data-theme-toggle aria-label="${dark ? "밝은" : "어두운"} 테마로 바꾸기" data-tip="${dark ? "밝은" : "어두운"} 테마로 바꾸기">
        ${icon(dark ? "sun" : "moon", 18)}
      </button>
    </div>`;
}

const isCollapsed = () => document.documentElement.dataset.side === "collapsed";
const isWide = () => window.matchMedia("(min-width: 1100px)").matches;

function toggleSide() {
  const next = isCollapsed() ? "open" : "collapsed";
  if (next === "collapsed") document.documentElement.dataset.side = "collapsed";
  else delete document.documentElement.dataset.side;
  try {
    localStorage.setItem("dash3-side", next);
  } catch (e) {}
  hideTip();
  renderRoute();
}

let routeSrc = "";
let routeShown = null;
function renderRoute() {
  const rc = routeCounts(state);
  const collapsed = isCollapsed();
  let index = 0;
  const groups = NAV_GROUPS.map((g) => {
    const stops = ROUTES.filter((r) => r.group === g.key)
      .map((r) => {
        const n = rc[r.key] || 0;
        const cur = state.route === r.key;
        const rail = index++ ? '<span class="rail" aria-hidden="true"></span>' : "";
        const tip = collapsed ? ` data-tip="${esc(r.label)}${n ? `\n확인할 일 ${n}건` : ""}"` : "";
        return `${rail}<a class="stop" href="#/${r.key}"${cur ? ' aria-current="page"' : ""}${tip}><span class="stop-ico" aria-hidden="true">${icon(r.ico, 20, 1.800)}</span><span class="stop-dot" aria-hidden="true"></span><span class="stop-label">${esc(r.label)}</span>${n ? `<span class="stop-count"><span class="sr-only">확인할 일 </span>${n}<span class="sr-only">건</span></span>` : ""}</a>`;
      })
      .join("");
    return stops ? `<div class="route-group" role="group" aria-label="${esc(g.label)}"><div class="route-group-name" aria-hidden="true">${esc(g.label)}</div><div class="route-stops">${stops}</div></div>` : "";
  }).join("");
  const html = `<div class="route-inner">
    <a class="side-brand" href="#/overview" aria-label="GitLab 관제 첫 화면">
      <span class="brand-mark">${MARK}</span>
      <span class="side-brand-text">
        <span class="brand-name" style="display:block">GitLab 관제</span>
        <span class="brand-host" style="display:block">${esc(INSTANCE.host)}</span>
      </span>
    </a>
    <div class="route-groups">${groups}</div>
    <div class="side-foot">
      <button class="side-toggle" type="button" data-side-toggle aria-expanded="${!collapsed}" aria-label="메뉴 ${collapsed ? "펼치기" : "접기"}"${collapsed ? ' data-tip="메뉴 펼치기"' : ""}>${icon("fold", 18)}<span>메뉴 접기</span></button>
    </div>
  </div>`;
  if (html !== routeSrc) {
    const old = routeEl.firstElementChild;
    const left = old ? old.scrollLeft : 0;
    const top = old ? old.scrollTop : 0;
    const refocus = routeEl.contains(document.activeElement) ? (document.activeElement.matches("[data-side-toggle]") ? "[data-side-toggle]" : `.stop[href="${document.activeElement.getAttribute("href")}"]`) : null;
    routeEl.innerHTML = html;
    const inner = routeEl.firstElementChild;
    inner.scrollLeft = left;
    inner.scrollTop = top;
    routeSrc = html;
    if (refocus) routeEl.querySelector(refocus)?.focus({ preventScroll: true });
  }
  // 가로 띠에서는 화면을 옮길 때 지금 있는 역이 보이도록 띠를 민다.
  if (routeShown !== state.route) {
    routeShown = state.route;
    if (!isWide()) {
      const inner = routeEl.firstElementChild;
      const cur = inner.querySelector('.stop[aria-current="page"]');
      if (cur) inner.scrollLeft = Math.max(0, cur.offsetLeft - (inner.clientWidth - cur.offsetWidth) / 2);
    }
  }
}

function renderFoot() {
  $("foot").innerHTML = `
    <span>시연용 데이터입니다. 실제 GitLab 인스턴스에 연결되어 있지 않으며, 버튼을 눌러도 바뀌는 것은 이 화면뿐입니다.</span>
    <span>${esc(INSTANCE.edition)} ${esc(INSTANCE.version)}, PostgreSQL ${esc(INSTANCE.postgres)}, Redis ${esc(INSTANCE.redis)}</span>`;
}

// ---------- 화면 그리기 ----------

let mountedRoute = null;

function setSources(root) {
  root.querySelectorAll("[data-live]").forEach((el) => {
    el._src = el.innerHTML;
  });
}

function focusKey(el) {
  if (!el || el === document.body) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const d = el.dataset || {};
  for (const k of ["action", "open", "ui", "sort", "table", "nav"]) {
    if (d[k] != null) {
      const arg = d.arg != null ? `[data-arg="${CSS.escape(d.arg)}"]` : d.value != null ? `[data-value="${CSS.escape(d.value)}"]` : "";
      return `[data-${k}="${CSS.escape(d[k])}"]${arg}`;
    }
  }
  return null;
}

function patch(root, html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const fresh = new Map();
  tpl.content.querySelectorAll("[data-live]").forEach((n) => fresh.set(n.dataset.live, n));
  const active = document.activeElement;
  const key = root.contains(active) ? focusKey(active) : null;
  let changed = false;
  root.querySelectorAll("[data-live]").forEach((cur) => {
    const next = fresh.get(cur.dataset.live);
    if (!next) return;
    const src = next.innerHTML;
    if (cur._src !== src) {
      cur.innerHTML = src;
      cur._src = src;
      changed = true;
    }
  });
  if (changed) {
    mountCharts(root, state);
    if (key && !root.contains(document.activeElement)) root.querySelector(key)?.focus({ preventScroll: true });
  }
}

function render() {
  const route = ROUTES.find((r) => r.key === state.route) || ROUTES[0];
  renderRoute();
  const html = route.view.render(state);
  if (mountedRoute !== route.key) {
    hideTip();
    viewEl.innerHTML = html;
    setSources(viewEl);
    mountedRoute = route.key;
    document.title = route.key === "overview" ? "GitLab 관제 · dash3" : `${route.label} · GitLab 관제`;
    mountBoard(viewEl, state);
    mountCharts(viewEl, state);
  } else {
    patch(viewEl, html);
  }
  renderDrawerHost();
  const live = topEl.querySelector(".live-toggle");
  if (live && live.getAttribute("aria-pressed") !== String(state.live)) renderTopbar();
}

// ---------- 서랍 ----------

let drawerKey = null;
let drawerReturn = null;

function renderDrawerHost() {
  const d = state.drawer;
  const model = d ? renderDrawer(state, d) : null;
  if (!model) {
    if (drawerKey) {
      drawerRoot.innerHTML = "";
      drawerKey = null;
      document.body.style.overflow = "";
      drawerReturn?.focus?.({ preventScroll: true });
      drawerReturn = null;
    }
    return;
  }
  const key = `${d.type}:${d.id}`;
  if (drawerKey !== key) {
    if (!drawerKey) drawerReturn = document.activeElement;
    drawerRoot.innerHTML = `
      <div class="scrim" data-close></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div class="drawer-head">
          <div style="flex:1;min-width:0" data-part="head"></div>
          <button class="icon-btn" type="button" data-close aria-label="닫기">${icon("x", 18)}</button>
        </div>
        <div class="drawer-body" data-part="body"></div>
        <div class="drawer-foot" data-part="foot"></div>
      </aside>`;
    drawerKey = key;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => drawerRoot.querySelector("[data-close].icon-btn")?.focus({ preventScroll: true }));
  }
  const parts = {
    head: `<div class="drawer-kicker">${model.kicker || ""}</div><h2 class="drawer-title" id="drawer-title">${model.title}</h2>`,
    body: model.body,
    foot: model.foot || "",
  };
  const active = document.activeElement;
  const fk = drawerRoot.contains(active) ? focusKey(active) : null;
  for (const [name, html] of Object.entries(parts)) {
    const el = drawerRoot.querySelector(`[data-part="${name}"]`);
    if (el && el._src !== html) {
      el.innerHTML = html;
      el._src = html;
      if (name === "foot") el.style.display = html ? "" : "none";
    }
  }
  if (fk && !drawerRoot.contains(document.activeElement)) drawerRoot.querySelector(fk)?.focus({ preventScroll: true });
}

// ---------- 주소 ----------

function routeFromHash() {
  const key = location.hash.replace(/^#\/?/, "").split("?")[0];
  return ROUTES.some((r) => r.key === key) ? key : "overview";
}

function onHash() {
  const key = routeFromHash();
  if (key !== state.route || state.drawer) {
    state.route = key;
    state.drawer = null;
    render();
    window.scrollTo({ top: 0 });
    viewEl.focus({ preventScroll: true });
  }
}

export function go(route) {
  if (location.hash !== `#/${route}`) location.hash = `#/${route}`;
  else onHash();
}

// ---------- 이벤트 ----------

function parseValue(v) {
  if (v === "true") return true;
  if (v === "false") return false;
  return v !== "" && !isNaN(Number(v)) ? Number(v) : v;
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (t.closest("[data-palette]")) return openPalette(state, { go, toggleTheme });
  if (t.closest("[data-theme-toggle]")) return toggleTheme();
  if (t.closest("[data-side-toggle]")) return toggleSide();
  const act = t.closest("[data-action]");
  if (act) {
    e.preventDefault();
    const fn = actions[act.dataset.action];
    if (fn) fn(act.dataset.arg);
    return;
  }
  const ui = t.closest("button[data-ui]");
  if (ui) return actions.ui(ui.dataset.ui, parseValue(ui.dataset.value));
  const sort = t.closest("[data-sort]");
  if (sort) {
    const cur = state.ui.projSort;
    const key = sort.dataset.sort;
    return actions.ui("projSort", { key, dir: cur.key === key ? -cur.dir : sort.dataset.dir === "asc" ? 1 : -1 });
  }
  const table = t.closest("[data-table]");
  if (table) return actions.toggleTable(table.dataset.table);
  const nav = t.closest("[data-nav]");
  if (nav) {
    e.preventDefault();
    if (nav.dataset.set) {
      const [k, v] = nav.dataset.set.split("=");
      state.ui[k] = parseValue(v);
    }
    return go(nav.dataset.nav);
  }
  if (t.closest("[data-close]")) return actions.close();
  const open = t.closest("[data-open]");
  if (open) return actions.open(open.dataset.open);
});

document.addEventListener("input", (e) => {
  const el = e.target.closest?.("input[data-ui]");
  if (el) actions.ui(el.dataset.ui, el.value);
});

document.addEventListener("change", (e) => {
  const el = e.target.closest?.("select[data-ui]");
  if (el) actions.ui(el.dataset.ui, el.value);
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return isPaletteOpen() ? closePalette() : openPalette(state, { go, toggleTheme });
  }
  if (e.key === "Escape") {
    if (isPaletteOpen()) return closePalette();
    if (state.drawer) return actions.close();
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === "/" && !typing && !isPaletteOpen()) {
    e.preventDefault();
    return openPalette(state, { go, toggleTheme });
  }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-open][tabindex], [data-nav][tabindex]")) {
    e.preventDefault();
    e.target.click();
  }
  // 서랍이 열려 있으면 탭 이동을 서랍 안에 가둔다.
  if (e.key === "Tab" && state.drawer && !isPaletteOpen()) {
    const f = [...drawerRoot.querySelectorAll("button, a[href], input, select, [tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (!drawerRoot.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  }
});

window.addEventListener("hashchange", onHash);
window.addEventListener(
  "scroll",
  () => {
    routeEl.classList.toggle("is-stuck", window.scrollY > topEl.offsetHeight - 4);
  },
  { passive: true }
);

// ---------- 시작 ----------

state.route = routeFromHash();
renderTopbar();
renderFoot();
initTips();
subscribe(render);
render();

let last = performance.now();
setInterval(() => {
  const t = performance.now();
  const dt = Math.min(3, (t - last) / 1000);
  last = t;
  step(dt);
  const clock = $("clock");
  if (clock) clock.textContent = hhmmss(state.now);
  if (!state.live) return;
  render();
  tickBoard(state);
}, 1000);

// 디버깅과 점검용
window.__dash3 = { state, actions };
