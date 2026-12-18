// Проверка ответов. Каждая функция возвращает { score: 0..1, status: 'ok'|'half'|'bad', ... }

const SUP = {"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁻":"-","−":"-","–":"-","—":"-"};

export function norm(s) {
  s = String(s ?? "").toLowerCase().replace(/ё/g, "е");
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻−–—]/g, c => SUP[c]).replace(/\^/g, "");
  s = s.replace(/(\p{L})-(\p{L})/gu, "$1 $2").replace(/(\p{L})-(\p{L})/gu, "$1 $2");
  s = s.replace(/(\d)[.,](\d)/g, "$1§$2");
  s = s.replace(/[^\p{L}\p{N}\s\-§]/gu, " ");
  s = s.replace(/§/g, ".").replace(/\s+/g, " ").trim();
  return s;
}
const toks = s => norm(s).split(" ").filter(Boolean);

// расстояние Дамерау–Левенштейна (перестановка соседних букв = 1 ошибка)
export function lev(a, b) {
  const n = a.length, m = b.length;
  if (!n) return m; if (!m) return n;
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[n][m];
}
// сколько опечаток прощаем в слове/фразе такой длины
const tol = n => (n <= 3 ? 0 : n <= 7 ? 1 : n <= 13 ? 2 : 3);
const hasDigit = s => /\d/.test(s);
const tokEq = (x, w) => x === w || (!hasDigit(w) && w.length >= 4 && lev(x, w) <= tol(w.length));

// похожа ли строка пользователя u на эталон a (обе нормализованы)
function similar(u, a, strict) {
  if (!u || !a) return false;
  if (u === a) return true;
  if (!hasDigit(a) && lev(u, a) <= tol(a.length)) return true;
  if (strict) return false;
  const ut = u.split(" "), at = a.split(" ").filter(w => w.length > 2 || hasDigit(w));
  if (!at.length) return false;
  return ut.length <= at.length + 2 && at.every(w => ut.some(x => tokEq(x, w)));
}

const status = s => (s >= 0.999 ? "ok" : s > 0 ? "half" : "bad");
const res = (score, extra = {}) => ({ score, status: status(score), ...extra });

// ---------- выбор ----------
export function gradeSingle(q, chosen) {            // chosen — индекс в исходном массиве или null
  return res(chosen === q.answer ? 1 : 0);
}
export function gradeTF(q, chosen) {
  return res(chosen === q.answer ? 1 : 0);
}
export function gradeMulti(q, chosen) {             // chosen — массив индексов
  const good = new Set(q.answer), sel = new Set(chosen);
  let hit = 0, wrong = 0;
  sel.forEach(i => (good.has(i) ? hit++ : wrong++));
  const score = Math.max(0, (hit - wrong) / good.size);
  return res(hit === good.size && wrong === 0 ? 1 : score >= 0.5 ? 0.5 : 0);
}

// ---------- короткий письменный ответ ----------
export function gradeText(q, input) {
  const u = norm(input);
  if (!u) return res(0);
  const ut = u.split(" ");
  for (const acc of q.accept) {
    const a = norm(acc);
    if (similar(u, a, false)) return res(1);
    // однословный эталон + пользователь написал до 3 слов с опечаткой в нужном слове
    if (!a.includes(" ") && a.length >= 4 && ut.length <= 3 && ut.some(x => tokEq(x, a))) return res(1);
  }
  return res(0);
}

// ---------- перечисление (журнал, список): 0 ошибок = верно, 1–2 = 50%, >2 = неверно ----------
export function splitItems(input) {
  return String(input ?? "")
    .split(/\n|;|,|•|(?:^|\s)\d+[.)]\s/g)
    .map(x => x.replace(/^[\s\-–—*•\d.)]+/, "").trim())
    .filter(Boolean);
}
export function gradeList(q, input) {
  const exp = q.items.map(it => (Array.isArray(it) ? it : [it]).map(norm));
  const user = splitItems(input).map(norm).filter(Boolean);
  const used = new Array(exp.length).fill(-1);       // exp index -> user index
  const taken = new Set();
  for (const strict of [true, false]) {
    user.forEach((u, ui) => {
      if (taken.has(ui)) return;
      for (let ei = 0; ei < exp.length; ei++) {
        if (used[ei] !== -1) continue;
        if (exp[ei].some(a => similar(u, a, strict))) { used[ei] = ui; taken.add(ui); break; }
      }
    });
  }
  const matched = used.filter(x => x !== -1).length;
  const missing = exp.length - matched;
  const extra = user.length - taken.size;
  let outOfOrder = 0;
  if (q.ordered) {                                   // длиннейшая возрастающая подпоследовательность
    const seq = used.filter(x => x !== -1);
    const lis = [];
    for (const x of seq) { let lo = 0, hi = lis.length; while (lo < hi) { const mid = (lo + hi) >> 1; lis[mid] < x ? (lo = mid + 1) : (hi = mid); } lis[lo] = x; }
    outOfOrder = seq.length - lis.length;
  }
  const errors = missing + extra + outOfOrder;
  let score = 0;
  if (errors === 0) score = 1;
  else if (errors <= 2 && matched >= Math.ceil(exp.length / 2)) score = 0.5;
  return res(score, { errors, matched, missing, extra, outOfOrder, found: used.map(x => x !== -1) });
}

// ---------- схема: соединить пары ----------
export function gradeMatch(q, map) {                 // map: {leftIdx: rightIdx}, индексы исходные
  let ok = 0;
  q.pairs.forEach((_, i) => { if (map[i] === i) ok++; });
  const r = ok / q.pairs.length;
  return res(r === 1 ? 1 : r >= 0.5 ? 0.5 : 0, { ok, total: q.pairs.length });
}

// ---------- развёрнутый ответ ----------
const NEG = new Set(["не", "нельзя", "запрещено", "запрещается", "ни", "без", "никогда", "избегать", "избегайте", "недопустимо"]);
function findPhrase(tokens, pat) {
  const pw = norm(pat).split(" ").filter(Boolean);
  if (!pw.length) return -1;
  for (let i = 0; i < tokens.length; i++) {
    let okAll = true;
    for (let k = 0; k < pw.length; k++) {
      const t = tokens[i + k], p = pw[k];
      if (!t) { okAll = false; break; }
      const fuzzy = pw.length === 1 && p.length >= 5 && !hasDigit(p) &&
        (lev(t.slice(0, p.length), p) <= 1 || lev(t.slice(0, p.length + 1), p) <= 1);
      if (!(t.startsWith(p) || fuzzy)) { okAll = false; break; }
    }
    if (okAll) return i;
  }
  return -1;
}
const hasPattern = (tokens, p) => (Array.isArray(p) ? p.every(x => findPhrase(tokens, x) !== -1) : findPhrase(tokens, p) !== -1);

export function gradeEssay(q, input) {
  const tokens = toks(input);
  if (tokens.length < 4) return res(0, { points: q.points.map(p => ({ t: p.t, hit: false })), forbidden: [], tooShort: true });
  const points = q.points.map(p => ({ t: p.t, hit: p.any.some(a => hasPattern(tokens, a)) }));
  const hits = points.filter(p => p.hit).length;
  const ratio = hits / points.length;
  const forbidden = [];
  for (const f of q.forbid || []) {
    for (const a of f.any) {
      const i = findPhrase(tokens, a);
      if (i === -1) continue;
      const near = tokens.slice(Math.max(0, i - 3), i).concat(tokens.slice(i + 1, i + 3));
      if (!near.some(w => NEG.has(w))) { forbidden.push(f.t); break; }
    }
  }
  const need = q.need ?? 0.65;
  let score = ratio >= need ? 1 : ratio >= need * 0.6 ? 0.5 : 0;
  if (forbidden.length && score > 0.5) score = 0.5;
  return res(score, { points, hits, total: points.length, ratio, forbidden });
}
