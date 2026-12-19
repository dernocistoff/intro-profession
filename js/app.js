import { SITE_TITLE, PASS_PERCENT, EXAM_QUESTIONS, RANDOM_QUESTIONS } from "./config.js";
import * as store from "./store.js";
import * as G from "./grading.js";

const root = document.getElementById("app");
const S = { bank: null, progress: {}, user: null, run: null };

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const plural = (n, f) => { const m = n % 100, d = n % 10; return m > 10 && m < 20 ? f[2] : d === 1 ? f[0] : d > 1 && d < 5 ? f[1] : f[2]; };
const topicOf = n => S.bank.topics.find(t => t.n === n);
const TYPE_LABEL = q => ({
  single: () => `Выберите один ответ из ${q.options.length}`, multi: () => "Выберите все верные ответы", tf: () => "Верно или неверно?",
  text: () => "Впишите ответ", list: () => "Перечислите письменно", match: () => "Соедините пары (схема)", essay: () => "Развёрнутый ответ"
}[q.type])();

const LOGO = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="var(--blue)"/><path d="M9.5 16.5l4.5 4.5 8.5-9.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const TRI = `<svg class="tri" viewBox="0 0 20 18" aria-hidden="true"><path d="M10 1.5L19 17H1z" fill="var(--amber-mark)" stroke="#16212b" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 7v5M10 14.2v.3" stroke="#16212b" stroke-width="1.7" stroke-linecap="round"/></svg>`;
const ICON = {
  random: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3.5c2.6 0 3.7 2 5.2 5s2.6 5 5.3 5H21M3 17h3.5c1.3 0 2.2-.5 3-1.4M21 7h-4c-1.3 0-2.2.5-3 1.4M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>`,
  exam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 13l2.5 2.5 4.5-5"/></svg>`,
  mistakes: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5v4h4"/><path d="M12 8v4.5l2.5 1.5"/></svg>`
};
function shell(inner, withBar = true) {
  root.innerHTML = `
  <header class="top"><div class="wrap row">
    <a class="brand" href="#" id="home-link">${LOGO}<span>${esc(SITE_TITLE)}</span></a>
    ${withBar && S.user ? `<div class="who"><span class="login">${esc(S.user.login)}</span><button class="link" id="logout">Выйти</button></div>` : ""}
  </div></header>
  <main class="wrap">${inner}</main>`;
  const lo = root.querySelector("#logout");
  if (lo) lo.onclick = async () => { await store.logout(); S.user = null; S.run = null; renderLogin(); };
  const hl = root.querySelector("#home-link");
  if (hl) hl.onclick = e => { e.preventDefault(); if (S.user && S.bank) { if (S.run && !confirm("Выйти из теста? Ответы уже сохранены.")) return; S.run = null; renderHome(); } };
  window.scrollTo(0, 0);
}

// ================= ВХОД =================
function renderLogin(msg = "", kind = "err") {
  if (store.isDemo && !store.demoAllowed) {
    shell(`<section class="login-card"><h1>Сайт ещё не настроен</h1><p class="muted">Администратор не подключил базу данных. Загляните позже.</p></section>`, false);
    return;
  }
  shell(`
  <section class="login-card">
    <h1>Подготовка к зачёту</h1>
    <p class="lead">Введение в профессию. Вход по личному логину и паролю.</p>
    ${store.isDemo ? `<p class="note">Демо-режим, только на этом компьютере. Логин <b>demo</b>, пароль <b>demo</b>.</p>` : ""}
    ${msg ? `<p class="msg ${kind}" role="alert">${esc(msg)}</p>` : ""}
    <form id="lf" autocomplete="on">
      <label>Логин<input id="lg" type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label>Пароль<input id="pw" name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn primary wide" id="lb" type="submit">Войти</button>
    </form>
    <p class="small muted" style="margin:16px 0 0">Логин и пароль личные. Если войти с другого устройства, прежний сеанс закроется. Повторные нарушения блокируют доступ.</p>
  </section>`, false);
  const f = root.querySelector("#lf");
  f.onsubmit = async e => {
    e.preventDefault();
    const b = root.querySelector("#lb"); b.disabled = true; b.textContent = "Входим…";
    try {
      S.user = await store.login(f.lg.value, f.pw.value);
      await enter();
    } catch (err) { renderLogin(err.message || "Ошибка входа."); }
  };
  root.querySelector("#lg").focus();
}

async function enter() {
  shell(`<section class="card narrow center"><p>Загружаем вопросы…</p></section>`);
  try {
    S.bank = await store.loadBank();
    S.progress = await store.loadProgress();
    renderHome();
  } catch (err) {
    shell(`<section class="card narrow"><h1>Не удалось открыть</h1><p class="msg err">${esc(err.message)}</p><button class="btn" id="re">Выйти</button></section>`);
    root.querySelector("#re").onclick = async () => { await store.logout(); S.user = null; renderLogin(); };
  }
}

// ================= ГЛАВНАЯ =================
function topicStats(n) {
  const qs = S.bank.questions.filter(q => q.topic === n);
  const done = qs.filter(q => S.progress[q.id] && S.progress[q.id].s >= 1).length;
  const seen = qs.filter(q => S.progress[q.id]).length;
  return { total: qs.length, done, seen };
}
function renderHome() {
  const all = S.bank.questions, total = all.length;
  const mastered = all.filter(q => S.progress[q.id] && S.progress[q.id].s >= 1).length;
  const seen = all.filter(q => S.progress[q.id]).length;
  const wrong = all.filter(q => S.progress[q.id] && S.progress[q.id].s < 1);
  const P = pct(mastered, total);
  shell(`
  <section class="sign" aria-label="Прогресс">
    <div class="big">${P}<small>%</small></div>
    <div class="sign-info">
      <div><b>Освоено ${mastered} из ${total} вопросов</b></div>
      <div class="sbar"><i style="width:${P}%"></i></div>
      <div class="dim">Освоен тот вопрос, на который вы последний раз ответили верно. Вы отвечали на ${seen}.</div>
    </div>
  </section>

  <section class="modes">
    <button class="mode" data-mode="random">${ICON.random}<b>Случайный тест</b><span>${RANDOM_QUESTIONS} вопросов из всех тем, ответ виден сразу</span></button>
    <button class="mode" data-mode="exam">${ICON.exam}<b>Пробный зачёт</b><span>${EXAM_QUESTIONS} вопросов, итог в конце, порог ${PASS_PERCENT}%</span></button>
    <button class="mode" data-mode="mistakes" ${wrong.length ? "" : "disabled"}>${ICON.mistakes}<b>Работа над ошибками</b><span>${wrong.length ? `${wrong.length} ${plural(wrong.length, ["вопрос", "вопроса", "вопросов"])} на повторение` : "ошибок пока нет"}</span></button>
  </section>

  <div class="sec-head"><h2>Темы зачёта</h2><input id="ts" class="search" type="search" placeholder="Найти тему" aria-label="Найти тему"></div>
  <div class="topics" id="tl"></div>
  <p class="small muted legend">${TRI} Формулировки этой темы могут отличаться от вашего конспекта. Сверьтесь с лекцией.</p>
  <p class="center" style="margin-top:22px"><button class="link small" id="reset">Сбросить мой прогресс</button></p>`);
  const draw = q => {
    const list = S.bank.topics.filter(t => !q || `${t.n} ${t.title}`.toLowerCase().includes(q.toLowerCase()));
    root.querySelector("#tl").innerHTML = list.map(t => {
      const qs = S.bank.questions.filter(x => x.topic === t.n);
      const st = topicStats(t.n);
      const mk = st.done === st.total && st.total ? "d" : st.seen ? "p" : "";
      return `<button class="topic" data-t="${t.n}">
        <span class="mk ${mk}" aria-hidden="true"></span>
        <span class="tt"><span class="tn">${t.n}.</span>${esc(t.title)}${t.check ? `<span title="Сверьте с конспектом">${TRI}</span>` : ""}</span>
        <span class="cnt">${st.done} из ${st.total}</span>
        <span class="dots" aria-hidden="true">${qs.map(x => { const r = S.progress[x.id]; return `<i class="${r ? (r.s >= 1 ? "on" : "seen") : ""}"></i>`; }).join("")}</span></button>`;
    }).join("") || `<p class="muted" style="padding:16px">Такой темы нет. Измените запрос.</p>`;
  };
  draw("");
  root.querySelector("#ts").oninput = e => draw(e.target.value.trim());
  root.querySelector("#tl").onclick = e => { const b = e.target.closest(".topic"); if (b) begin("topic", +b.dataset.t); };
  root.querySelectorAll(".mode").forEach(b => (b.onclick = () => begin(b.dataset.mode)));
  root.querySelector("#reset").onclick = async () => { if (confirm("Стереть весь ваш прогресс?")) { await store.resetProgress(S.progress); renderHome(); } };
}

// ================= ТЕСТ =================
function prep(q) {
  const p = { ...q };
  if (q.type === "single" || q.type === "multi") {
    const idx = q.options.map((_, i) => i);
    const fixed = q.options.some(o => /все перечисленн|все вышеперечисленн|ни один из|оба варианта|верны все/i.test(o));
    p.order = fixed ? idx : shuffle(idx);
  }
  if (q.type === "match") p.rorder = shuffle(q.pairs.map((_, i) => i));
  return p;
}
function begin(mode, topic) {
  let qs = [], title = "", feedback = true;
  const all = S.bank.questions;
  if (mode === "topic") { qs = shuffle(all.filter(q => q.topic === topic)); title = `Тема ${topic}. ${topicOf(topic).title}`; }
  if (mode === "random") { qs = shuffle([...all]).slice(0, RANDOM_QUESTIONS); title = "Случайный тест"; }
  if (mode === "exam") { qs = shuffle([...all]).slice(0, EXAM_QUESTIONS); title = "Пробный зачёт"; feedback = false; }
  if (mode === "mistakes") { qs = shuffle(all.filter(q => S.progress[q.id] && S.progress[q.id].s < 1)); title = "Работа над ошибками"; }
  if (!qs.length) return;
  S.run = { mode, topic, title, feedback, qs: qs.map(prep), i: 0, results: [] };
  renderQuestion();
}

function renderQuestion() {
  const R = S.run, q = R.qs[R.i], last = R.i === R.qs.length - 1;
  const ui = makeUI(q);
  const tp = topicOf(q.topic);
  const ticks = R.qs.map((_, k) => {
    const r = R.results[k];
    return `<i class="${k === R.i ? "cur" : r ? (R.feedback ? r.res.status : "done") : ""}"></i>`;
  }).join("");
  shell(`
  <div class="qtop"><span>${esc(R.title)}</span><span>Вопрос <b>${R.i + 1}</b> из ${R.qs.length}</span></div>
  <div class="ticks" aria-hidden="true">${ticks}</div>
  <section class="card q">
    <div class="meta chips"><span class="chip">Тема ${q.topic}</span><span class="chip">${TYPE_LABEL(q)}</span>${tp && tp.check ? `<span class="chip warnc">${TRI}Сверьте с конспектом</span>` : ""}</div>
    <h2 class="qt">${esc(q.q)}</h2>
    <div id="ans">${ui.html}</div>
    <p class="msg err" id="warn" hidden></p>
    <div id="fb"></div>
    <div class="actions">
      <button class="btn primary" id="check">Ответить</button>
      <button class="btn ghost" id="skip">Не знаю</button>
      <button class="btn primary" id="next" hidden>${last ? "Завершить" : "Дальше"}</button>
    </div>
  </section>`);
  ui.bind(root.querySelector("#ans"), () => root.querySelector("#check").click());
  const warn = root.querySelector("#warn");
  const done = forced => {
    if (!forced && ui.empty()) { warn.hidden = false; warn.textContent = "Выберите или введите ответ. Если не знаете, нажмите «Не знаю»."; return; }
    warn.hidden = true;
    const ans = ui.get();
    const res = grade(q, ans);
    const rec = { q, res, ansText: ui.describe() };
    R.results.push(rec);
    store.saveResult(S.progress, q.id, res.score);
    ui.lock(res);
    const cur = root.querySelector(".ticks i.cur"); if (cur) cur.className = R.feedback ? res.status : "done";
    root.querySelector("#check").hidden = true; root.querySelector("#skip").hidden = true;
    const next = root.querySelector("#next"); next.hidden = false;
    next.onclick = () => { if (last) renderResults(); else { R.i++; renderQuestion(); } };
    if (R.feedback) {
      root.querySelector("#fb").innerHTML = feedbackHTML(q, res, rec.ansText);
      bindFeedback(rec);
      next.focus();
    } else {
      root.querySelector("#fb").innerHTML = `<p class="msg info" style="margin-top:16px">Ответ принят. Результат будет в конце теста.</p>`;
      next.focus();
    }
  };
  root.querySelector("#check").onclick = () => done(false);
  root.querySelector("#skip").onclick = () => done(true);
}

function grade(q, a) {
  switch (q.type) {
    case "single": return G.gradeSingle(q, a);
    case "tf": return G.gradeTF(q, a);
    case "multi": return G.gradeMulti(q, a);
    case "text": return G.gradeText(q, a);
    case "list": return G.gradeList(q, a);
    case "match": return G.gradeMatch(q, a);
    case "essay": return G.gradeEssay(q, a);
  }
}

// ---------- интерфейсы заданий ----------
function makeUI(q) {
  if (q.type === "single" || q.type === "multi") return uiChoice(q, q.type === "multi");
  if (q.type === "tf") return uiTF(q);
  if (q.type === "text") return uiText(q);
  if (q.type === "list") return uiArea(q, 6, "Каждый пункт — с новой строки (можно через запятую или «;»). Опечатки не страшны.");
  if (q.type === "essay") return uiArea(q, 9, "Опишите действия по порядку. Проверка ищет в тексте ключевые действия, поэтому пишите по существу.");
  if (q.type === "match") return uiMatch(q);
}
const LETTERS = ["А", "Б", "В", "Г", "Д", "Е", "Ж", "З"];
function choiceHTML(items, multi, two = false) {
  return `<div class="opts${two ? " two" : ""}">${items.map((o, k) => `<label class="opt" data-i="${o.i}"><input type="${multi ? "checkbox" : "radio"}" name="a" value="${o.i}"><span class="mark">${multi || two ? "" : LETTERS[k] || ""}</span><span class="txt">${esc(o.t)}</span></label>`).join("")}</div>`;
}
function choiceCtl(box, multi, correctSet, texts) {
  const inputs = [...box.querySelectorAll("input")];
  inputs.forEach(inp => inp.addEventListener("change", () => inputs.forEach(x => x.closest(".opt").classList.toggle("sel", x.checked))));
  return {
    sel: () => inputs.filter(x => x.checked).map(x => x.value),
    lock() {
      inputs.forEach(x => {
        const l = x.closest(".opt"); x.disabled = true; l.classList.add("locked");
        const good = correctSet.has(x.value);
        if (good) l.classList.add("right"); else if (x.checked) l.classList.add("wrong");
      });
    }
  };
}
function uiChoice(q, multi) {
  const items = q.order.map(i => ({ i, t: q.options[i] }));
  let c;
  return {
    html: choiceHTML(items, multi),
    bind(box) { c = choiceCtl(box, multi, new Set((multi ? q.answer : [q.answer]).map(String))); },
    empty: () => !c.sel().length,
    get: () => (multi ? c.sel().map(Number) : c.sel().length ? Number(c.sel()[0]) : null),
    describe: () => c.sel().map(i => q.options[+i]).join("; ") || "(нет ответа)",
    lock: () => c.lock()
  };
}
function uiTF(q) {
  const lab = q.labels || ["Верно", "Неверно"];
  let c;
  return {
    html: choiceHTML([{ i: "1", t: lab[0] }, { i: "0", t: lab[1] }], false, true),
    bind(box) { c = choiceCtl(box, false, new Set([q.answer ? "1" : "0"])); },
    empty: () => !c.sel().length,
    get: () => (c.sel().length ? c.sel()[0] === "1" : null),
    describe: () => (c.sel().length ? lab[c.sel()[0] === "1" ? 0 : 1] : "(нет ответа)"),
    lock: () => c.lock()
  };
}
function uiText(q) {
  let el;
  return {
    html: `<input class="txt-in" id="ti" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Ваш ответ">`,
    bind(box, enter) { el = box.querySelector("#ti"); el.addEventListener("keydown", e => { if (e.key === "Enter") enter(); }); el.focus(); },
    empty: () => !el.value.trim(),
    get: () => el.value,
    describe: () => el.value.trim() || "(нет ответа)",
    lock: res => { el.readOnly = true; el.classList.add(res.status === "ok" ? "right" : "wrong"); }
  };
}
function uiArea(q, rows, hint) {
  let el;
  return {
    html: `<textarea class="area" id="ta" rows="${rows}" placeholder="Ваш ответ"></textarea><p class="small muted">${esc(hint)}</p>`,
    bind(box) { el = box.querySelector("#ta"); el.focus({ preventScroll: true }); },
    empty: () => !el.value.trim(),
    get: () => el.value,
    describe: () => el.value.trim() || "(нет ответа)",
    lock: res => { el.readOnly = true; el.classList.add(res.status === "ok" ? "right" : res.status === "half" ? "halfc" : "wrong"); }
  };
}
function uiMatch(q) {
  const map = {}; let selL = null, selR = null, box, locked = false, verdict = null;
  const col = i => `hsl(${(i * 47 + 205) % 360} 62% 42%)`;
  const L = q.pairs.map((p, i) => ({ i, t: p[0] })), R = q.rorder.map(i => ({ i, t: q.pairs[i][1] }));
  const owner = j => Object.keys(map).find(k => map[k] === j);
  const draw = () => {
    box.querySelectorAll(".mi").forEach(b => {
      const side = b.dataset.side, i = +b.dataset.i;
      const paired = side === "l" ? map[i] !== undefined : owner(i) !== undefined;
      const c = side === "l" ? (paired ? col(i) : "") : (paired ? col(+owner(i)) : "");
      b.style.setProperty("--c", c || "transparent");
      b.classList.toggle("paired", paired);
      b.classList.toggle("sel", side === "l" ? selL === i : selR === i);
      if (verdict) {
        const li = side === "l" ? i : owner(i);
        b.classList.remove("right", "wrong");
        if (li !== undefined && li !== null) b.classList.add(+map[li] === +li ? "right" : "wrong");
      }
    });
    const svg = box.querySelector("svg"), cb = box.getBoundingClientRect();
    svg.setAttribute("width", cb.width); svg.setAttribute("height", cb.height);
    svg.innerHTML = Object.keys(map).map(k => {
      const a = box.querySelector(`.mi[data-side=l][data-i="${k}"]`).getBoundingClientRect();
      const b = box.querySelector(`.mi[data-side=r][data-i="${map[k]}"]`).getBoundingClientRect();
      const color = verdict ? (+map[k] === +k ? "#1e8e3e" : "#c5221f") : col(+k);
      return `<line x1="${a.right - cb.left}" y1="${a.top + a.height / 2 - cb.top}" x2="${b.left - cb.left}" y2="${b.top + b.height / 2 - cb.top}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
    }).join("");
  };
  const click = (side, i) => {
    if (locked) return;
    if (side === "l") {
      if (map[i] !== undefined) delete map[i];
      else if (selR !== null) { const o = owner(selR); if (o !== undefined) delete map[o]; map[i] = selR; selR = null; selL = null; }
      else selL = selL === i ? null : i;
    } else {
      const o = owner(i);
      if (o !== undefined) { delete map[o]; if (selL !== null) { map[selL] = i; selL = null; } }
      else if (selL !== null) { map[selL] = i; selL = null; }
      else selR = selR === i ? null : i;
    }
    draw();
  };
  return {
    html: `<div class="match"><svg class="lines" aria-hidden="true"></svg>
      <div class="col">${L.map(o => `<button type="button" class="mi" data-side="l" data-i="${o.i}">${esc(o.t)}</button>`).join("")}</div>
      <div class="col">${R.map(o => `<button type="button" class="mi" data-side="r" data-i="${o.i}">${esc(o.t)}</button>`).join("")}</div></div>
      <p class="small muted">Нажмите элемент слева, затем подходящий справа. Нажатие на соединённый элемент разрывает связь.</p>`,
    bind(b) {
      box = b.querySelector(".match");
      box.onclick = e => { const m = e.target.closest(".mi"); if (m) click(m.dataset.side, +m.dataset.i); };
      requestAnimationFrame(draw); window.addEventListener("resize", draw);
    },
    empty: () => !Object.keys(map).length,
    get: () => ({ ...map }),
    describe: () => Object.keys(map).map(k => `${q.pairs[k][0]} → ${q.pairs[map[k]][1]}`).join("; ") || "(нет ответа)",
    lock: res => { locked = true; verdict = res; selL = selR = null; draw(); }
  };
}

// ---------- обратная связь ----------
function correctHTML(q) {
  switch (q.type) {
    case "single": return esc(q.options[q.answer]);
    case "multi": return `<ul>${q.answer.map(i => `<li>${esc(q.options[i])}</li>`).join("")}</ul>`;
    case "tf": return esc((q.labels || ["Верно", "Неверно"])[q.answer ? 0 : 1]);
    case "text": { const a = q.accept.filter(x => !/^\W*$/.test(x)); return esc(a[0]) + (a.length > 1 ? ` <span class="muted">(также: ${esc(a.slice(1, 4).join(", "))})</span>` : ""); }
    case "list": return `<ol>${q.items.map(it => `<li>${esc(Array.isArray(it) ? it[0] : it)}</li>`).join("")}</ol>`;
    case "match": return `<ul class="pairs">${q.pairs.map(p => `<li>${esc(p[0])} <span class="arrow">→</span> ${esc(p[1])}</li>`).join("")}</ul>`;
    case "essay": return esc(q.model);
  }
}
const BANNER = { ok: ["Верно", "ok"], half: ["Частично верно", "half"], bad: ["Неверно", "bad"] };
function feedbackHTML(q, res, ansText) {
  const [title, cls] = BANNER[res.status];
  let extra = "";
  if (q.type === "list") extra = `<p class="small">Ошибок: <b>${res.errors}</b> (пропущено ${res.missing}, лишних ${res.extra}${res.outOfOrder ? `, не по порядку ${res.outOfOrder}` : ""}). 0 ошибок — верно, 1–2 — засчитано 50%, больше двух — неверно.</p>`;
  if (q.type === "match") extra = `<p class="small">Верных пар: <b>${res.ok}</b> из ${res.total}.</p>`;
  if (q.type === "multi" && res.status !== "ok") extra = `<p class="small">Нужно выбрать все верные варианты и не выбирать лишние.</p>`;
  if (q.type === "essay") {
    extra = res.tooShort ? `<p class="small">Ответ слишком короткий.</p>` : `
      <p class="small">Найдено ключевых действий: <b>${res.hits}</b> из ${res.total}.</p>
      <ul class="check">${res.points.map(p => `<li class="${p.hit ? "y" : "n"}">${p.hit ? "✓" : "✗"} ${esc(p.t)}</li>`).join("")}</ul>
      ${res.forbidden.length ? `<p class="msg err small">Возможно, в ответе есть опасное действие: ${esc(res.forbidden.join("; "))}.</p>` : ""}
      <p class="small muted">Проверка автоматическая и ориентировочная: она ищет ключевые слова. Если вы описали действия другими словами, оцените себя сами.</p>
      ${res.status !== "ok" ? `<button class="btn small" id="selfpass">Засчитать мой ответ как верный</button>` : ""}`;
  }
  return `<div class="fb ${cls}"><div class="fbt">${title}</div>${extra}
    ${res.status !== "ok" || q.type === "essay" ? `<div class="corr"><b>${q.type === "essay" ? "Образец ответа" : "Правильный ответ"}:</b><div>${correctHTML(q)}</div></div>` : ""}
    ${q.why ? `<div class="why"><b>Пояснение:</b> ${esc(q.why)}</div>` : ""}</div>`;
}
function bindFeedback(rec) {
  const b = root.querySelector("#selfpass");
  if (!b) return;
  b.onclick = () => {
    rec.res = { ...rec.res, score: 1, status: "ok", self: true };
    store.saveResult(S.progress, rec.q.id, 1);
    root.querySelector("#fb").innerHTML = `<div class="fb ok"><div class="fbt">Засчитано вручную</div><div class="corr"><b>Образец ответа:</b><div>${correctHTML(rec.q)}</div></div></div>`;
  };
}

// ================= РЕЗУЛЬТАТ =================
function renderResults() {
  const R = S.run, n = R.results.length;
  const sum = R.results.reduce((a, r) => a + r.res.score, 0);
  const p = pct(sum, n);
  const cnt = k => R.results.filter(r => r.res.status === k).length;
  const bad = R.results.filter(r => r.res.status !== "ok");
  const exam = R.mode === "exam", pass = p >= PASS_PERCENT;
  shell(`
  <section class="card result">
    <div class="res-num ${pass ? "okc" : "badc"}">${p}%</div>
    <div>
      <h1 style="margin-bottom:.2em">${esc(R.title)}</h1>
      ${exam ? `<div class="stamp ${pass ? "okc" : "badc"}">${pass ? "Зачтено" : "Не зачтено"}</div><p class="small muted" style="margin:0 0 6px">Порог: ${PASS_PERCENT}%</p>` : ""}
      <div class="stat3">
        <span><i style="background:var(--green)"></i>Верно: <b>${cnt("ok")}</b></span>
        <span><i style="background:var(--amber-mark)"></i>Частично: <b>${cnt("half")}</b></span>
        <span><i style="background:var(--red)"></i>Неверно: <b>${cnt("bad")}</b></span>
      </div>
      <div class="actions">
        <button class="btn primary" id="again">Пройти ещё раз</button>
        <button class="btn" id="hm">На главную</button>
      </div>
    </div>
  </section>
  ${bad.length ? `<section class="card"><h2>Разбор ошибок</h2>${bad.map(r => `
    <article class="rv"><div class="chips meta"><span class="chip">Тема ${r.q.topic}</span><span class="chip">${TYPE_LABEL(r.q)}</span><span class="chip ${r.res.status === "half" ? "warnc" : ""}">${r.res.status === "half" ? "Частично" : "Неверно"}</span></div>
      <div class="qt sm">${esc(r.q.q)}</div>
      <div class="your"><b>Ваш ответ:</b> ${esc(r.ansText)}</div>
      <div class="corr"><b>${r.q.type === "essay" ? "Образец" : "Правильно"}:</b><div>${correctHTML(r.q)}</div></div>
      ${r.q.why ? `<div class="why"><b>Пояснение:</b> ${esc(r.q.why)}</div>` : ""}</article>`).join("")}</section>` : `<p class="center muted">Ошибок нет.</p>`}`);
  root.querySelector("#again").onclick = () => begin(R.mode, R.topic);
  root.querySelector("#hm").onclick = () => { S.run = null; renderHome(); };
}

// ================= ЗАПУСК =================
store.setKickHandler(async () => {
  await store.kickedCleanup(); S.user = null; S.run = null;
  renderLogin("Ваш логин открыт на другом устройстве, поэтому этот сеанс завершён. Передавать логин и пароль другим людям запрещено.");
});
(async function boot() {
  shell(`<section class="card narrow center"><p>Загрузка…</p></section>`, false);
  try {
    S.user = await store.restore();
    if (S.user) await enter(); else renderLogin();
  } catch (e) { renderLogin("Не удалось подключиться к серверу: " + (e.message || e)); }
})();