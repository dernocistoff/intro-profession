import { FIREBASE_CONFIG, LOGIN_DOMAIN } from "./config.js";

export const isDemo = !FIREBASE_CONFIG.apiKey;
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const demoAllowed = isDemo && isLocal;          // демо работает только на своём компьютере
const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
const HEARTBEAT_MS = 60000, ALIVE_MS = 150000;

const rid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let fb = null;            // { auth, db, api... }
let user = null;          // { uid, login }
let sid = null, hb = null, unsub = null, onKick = null;
let offset = 0;
const now = () => Date.now() + offset;

function normLogin(login) {
  const l = String(login || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{2,32}$/.test(l)) throw new Error("Логин: латинские буквы, цифры и _ (от 2 до 32 символов).");
  return l;
}
const loginFromEmail = e => String(e || "").split("@")[0];

async function loadFirebase() {
  if (fb) return fb;
  const [app, auth, db] = await Promise.all([
    import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-database.js")
  ]);
  const a = app.initializeApp(FIREBASE_CONFIG);
  fb = { app, auth, db, A: auth.getAuth(a), D: db.getDatabase(a) };
  try { await auth.setPersistence(fb.A, auth.browserLocalPersistence); } catch {}
  try { offset = (await db.get(db.ref(fb.D, ".info/serverTimeOffset"))).val() || 0; } catch {}
  return fb;
}

function stopSession() {
  clearInterval(hb); hb = null;
  if (unsub) { try { unsub(); } catch {} unsub = null; }
}

async function startSession(uid) {
  const { db, D } = fb;
  const sref = db.ref(D, `sessions/${uid}`);
  unsub = db.onValue(sref, snap => {
    const v = snap.val();
    if (!v || v.sid !== sid) { stopSession(); onKick && onKick(); }
  });
  hb = setInterval(() => {
    if (document.hidden) return;
    db.update(sref, { ping: now() }).catch(() => {});
  }, HEARTBEAT_MS);
}

// ---------- публичный интерфейс ----------
export function setKickHandler(fn) { onKick = fn; }
export function currentUser() { return user; }

// Пытается восстановить сессию после перезагрузки страницы. Возвращает user или null.
export async function restore() {
  if (isDemo) {
    const u = sessionStorage.getItem("demo_user");
    if (u) { user = { uid: u, login: u }; return user; }
    return null;
  }
  const f = await loadFirebase();
  await new Promise(r => { const un = f.auth.onAuthStateChanged(f.A, () => { un(); r(); }); });
  const cu = f.A.currentUser;
  if (!cu) return null;
  const stored = localStorage.getItem("sid_" + cu.uid);
  let ok = false;
  try {
    const v = (await f.db.get(f.db.ref(f.D, `sessions/${cu.uid}`))).val();
    ok = !!(stored && v && v.sid === stored);
  } catch {}
  if (!ok) { await f.auth.signOut(f.A); return null; }
  sid = stored; user = { uid: cu.uid, login: loginFromEmail(cu.email) };
  await startSession(cu.uid);
  return user;
}

export async function login(loginRaw, password) {
  const l = normLogin(loginRaw);
  if (isDemo) {
    if (!demoAllowed) throw new Error("Сайт ещё не настроен администратором.");
    if (l === "demo" && password === "demo") { sessionStorage.setItem("demo_user", l); user = { uid: l, login: l }; return user; }
    throw new Error("Неверный логин или пароль.");
  }
  const f = await loadFirebase();
  let cred;
  try {
    cred = await f.auth.signInWithEmailAndPassword(f.A, `${l}@${LOGIN_DOMAIN}`, password);
  } catch (e) {
    const c = e && e.code || "";
    if (c.includes("too-many")) throw new Error("Слишком много попыток входа. Подождите несколько минут.");
    if (c.includes("network")) throw new Error("Нет связи с сервером. Проверьте интернет.");
    if (c.includes("user-disabled")) throw new Error("Аккаунт отключён администратором.");
    throw new Error("Неверный логин или пароль.");
  }
  const uid = cred.user.uid, { db, D } = f;
  const sref = db.ref(D, `sessions/${uid}`);
  let strike = false;
  try {
    const prev = (await db.get(sref)).val();
    if (prev && prev.sid && prev.ping && now() - prev.ping < ALIVE_MS) {
      strike = true;                                   // вход, пока другой человек ещё сидит под этим логином
      await db.runTransaction(db.ref(D, `strikes/${uid}`), c => (c || 0) + 1);
    }
  } catch {}
  sid = rid();
  try {
    await db.set(sref, { sid, ping: now(), ua: navigator.userAgent.slice(0, 160) });
    db.push(db.ref(D, `logins/${uid}`), { t: now(), ua: navigator.userAgent.slice(0, 160), takeover: strike }).catch(() => {});
  } catch {
    await f.auth.signOut(f.A);
    throw new Error("Доступ закрыт. Возможно, аккаунт заблокирован или не добавлен в список. Обратитесь к администратору.");
  }
  localStorage.setItem("sid_" + uid, sid);
  user = { uid, login: l };
  await startSession(uid);
  return user;
}

export async function logout() {
  if (isDemo) { sessionStorage.removeItem("demo_user"); user = null; return; }
  const f = fb; if (!f) return;
  stopSession();
  try { if (user && sid) await f.db.remove(f.db.ref(f.D, `sessions/${user.uid}`)); } catch {}
  try { if (user) localStorage.removeItem("sid_" + user.uid); } catch {}
  await f.auth.signOut(f.A);
  user = null; sid = null;
}

export async function kickedCleanup() {
  stopSession();
  if (fb) { try { await fb.auth.signOut(fb.A); } catch {} }
  if (user) { try { localStorage.removeItem("sid_" + user.uid); } catch {} }
  sessionStorage.removeItem("demo_user");
  user = null; sid = null;
}

// ---------- банк вопросов ----------
const arr = v => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
function normalizeQuestion(q) {
  for (const k of ["options", "accept", "items", "pairs", "points", "forbid"]) if (q[k] !== undefined) q[k] = arr(q[k]);
  if (q.items) q.items = q.items.map(i => (i && typeof i === "object" ? arr(i) : i));
  if (q.pairs) q.pairs = q.pairs.map(arr);
  if (q.points) q.points = q.points.map(p => ({ ...p, any: arr(p.any).map(a => (a && typeof a === "object" ? arr(a) : a)) }));
  if (q.forbid) q.forbid = q.forbid.map(p => ({ ...p, any: arr(p.any) }));
  if (Array.isArray(q.answer) || (q.answer && typeof q.answer === "object")) q.answer = arr(q.answer);
  return q;
}
export async function loadBank() {
  let raw;
  if (isDemo) {
    const r = await fetch("data/questions.json", { cache: "no-store" });
    if (!r.ok) throw new Error("Не найден файл data/questions.json");
    const j = await r.json(); raw = j.bank || j;
  } else {
    const f = await loadFirebase();
    try { raw = (await f.db.get(f.db.ref(f.D, "bank"))).val(); }
    catch { throw new Error("Доступ к вопросам закрыт. Возможно, аккаунт заблокирован за передачу логина и пароля. Обратитесь к администратору."); }
    if (!raw) throw new Error("В базе нет вопросов. Загрузите data/questions.json (см. README).");
  }
  return { topics: arr(raw.topics), questions: arr(raw.questions).map(normalizeQuestion) };
}

// ---------- прогресс ----------
const pkey = () => "progress_" + (user ? user.uid : "x");
export async function loadProgress() {
  const local = lsGet(pkey(), {});
  if (isDemo || !fb) return local;
  try {
    const v = (await fb.db.get(fb.db.ref(fb.D, `progress/${user.uid}`))).val() || {};
    const merged = { ...local, ...v }; lsSet(pkey(), merged); return merged;
  } catch { return local; }
}
export function saveResult(progress, qid, score) {
  const old = progress[qid] || { n: 0 };
  const rec = { s: score, n: (old.n || 0) + 1, t: Date.now() };
  progress[qid] = rec; lsSet(pkey(), progress);
  if (!isDemo && fb && user) fb.db.set(fb.db.ref(fb.D, `progress/${user.uid}/${qid}`), rec).catch(() => {});
}
export async function resetProgress(progress) {
  for (const k of Object.keys(progress)) delete progress[k];
  lsSet(pkey(), {});
  if (!isDemo && fb && user) { try { await fb.db.remove(fb.db.ref(fb.D, `progress/${user.uid}`)); } catch {} }
}
