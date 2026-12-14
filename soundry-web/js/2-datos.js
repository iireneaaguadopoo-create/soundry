/* =========================================================
   Sound.ry — datos, cuentas y sincronización
   Dónde se guarda todo: modo local (este navegador) o base de datos
   Neon a través de /api. También los perfiles de ejemplo y la sesión.
   ========================================================= */
"use strict";
/* ---------- Almacenamiento ----------
   · Abierta como archivo (doble clic): todo se guarda en este navegador (modo local).
   · Publicada en Vercel con la base de datos Neon conectada: cuentas y datos
     compartidos, a través de las funciones de la carpeta /api.
   El modo se decide al arrancar (ver "Arranque"). */
let REMOTO = false;
let KEY = "soundry-v1";
const TOKEN_KEY = "soundry-token";
let memoria = null; // por si el navegador bloquea localStorage
let tokenMemoria = null;
const leerTokenGuardado = () => { try { return localStorage.getItem(TOKEN_KEY) || tokenMemoria; } catch (e) { return tokenMemoria; } };
const guardarToken = (t) => { tokenMemoria = t; try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) { /* nada */ } };

function cargar() {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) { /* sin acceso */ }
  return memoria;
}
function guardarLocal() {
  memoria = DB;
  try { localStorage.setItem(KEY, JSON.stringify(DB)); return true; }
  catch (e) { if (!REMOTO) toast("Couldn't save: your browser storage is full or blocked."); return REMOTO; }
}
function guardar() {
  const ok = guardarLocal();
  if (REMOTO) programarSubida();
  return ok;
}

/* --- Llamadas a la API (/api/...) --- */
async function api(ruta, { method = "GET", body, auth = false } = {}) {
  const h = {};
  if (body) h["Content-Type"] = "application/json";
  const t = leerTokenGuardado();
  if (auth && t) h.Authorization = "Bearer " + t;
  const r = await conTiempo(fetch("api/" + ruta, { method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" }), 12000);
  let d = {};
  try { d = await r.json(); } catch (e) { /* sin cuerpo */ }
  if (!r.ok) { const e = new Error(d.error || "HTTP " + r.status); e.status = r.status; e.datos = d; throw e; }
  return d;
}

/* --- Sincronización: cada persona solo guarda su propio perfil --- */
let timerSubida = null, subidaEnCurso = Promise.resolve();
function programarSubida() {
  clearTimeout(timerSubida);
  timerSubida = setTimeout(() => { timerSubida = null; subidaEnCurso = subir(); }, 300);
}
function datosPublicos(u) {
  const { hash, salt, email, uid, recHash, recSalt, ...data } = u; // ni contraseña ni email (ni restos de versiones antiguas) van en los datos públicos
  return data;
}
async function subir() {
  const u = me();
  if (!REMOTO || !u) return;
  try { await api("perfil", { method: "PUT", body: { data: datosPublicos(u) }, auth: true }); }
  catch (e) {
    console.error("[Sound.ry] Save failed:", e);
    toast(e.status === 401 ? "Your session expired. Log in again to save." : "Couldn't save to the database: " + e.message);
  }
}
async function guardarYa() {
  if (!REMOTO) return guardar();
  guardarLocal();
  clearTimeout(timerSubida); timerSubida = null;
  await subidaEnCurso;
  await subir();
}
// Si se cierra o cambia de página con algo pendiente, mandarlo ya (keepalive sobrevive al cambio de página)
window.addEventListener("pagehide", () => {
  if (!REMOTO || !timerSubida || !me()) return;
  clearTimeout(timerSubida); timerSubida = null;
  try {
    fetch("api/perfil", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json", Authorization: "Bearer " + leerTokenGuardado() }, body: JSON.stringify({ data: datosPublicos(me()) }) });
  } catch (e) { /* nada */ }
});

let DB = cargar();
if (!DB || !DB.users) { DB = semilla(); guardarLocal(); }

const me = () => (DB.session && DB.users[DB.session]) || null;
const usuarios = () => Object.values(DB.users);

function log(user, text) {
  user.activity = user.activity || [];
  user.activity.unshift({ text, date: now() });
  user.activity = user.activity.slice(0, 60);
}

/* ---------- Datos de ejemplo ---------- */
function semilla() {
  const d = (n) => new Date(Date.now() - n * 864e5 - Math.random() * 36e5).toISOString();
  const mk = (id, name, bio, joined, items, lists, follows) => {
    const salt = rid();
    const its = items.map(([type, title, artist, year, rating, fav, liked, review, ago]) => ({
      id: rid(), type, title, artist, year, rating, fav, liked, review,
      reviewDate: review ? d(ago) : null, cover: null, added: d(ago + 0.5),
    }));
    return {
      id, name, email: id + "@demo.soundry", salt, hash: hash(salt + "demo1234"),
      avatar: null, bio, joined: d(joined), items: its,
      ranking: [...its].sort((a, b) => b.rating - a.rating).map((i) => i.id),
      lists: lists.map(([n, desc, tags, entries, ago]) => ({ id: rid(), name: n, desc, tags, entries: entries.map(([t, a]) => ({ title: t, artist: a })), created: d(ago) })),
      follows, activity: [{ text: "Joined sound.ry", date: d(joined) }],
    };
  };
  const users = [
    mk("lucia", "lucia", "Pop girl. Will defend Brat with my life.", 40, [
      ["album", "Motomami", "Rosalía", 2022, 5, true, true, "Rosalía turns chaos into a system. Every jump between flamenco, reggaetón and noise feels deliberate, and SAOKO is still the best opening track of the decade.", 9],
      ["ep", "RR", "Rosalía & Rauw Alejandro", 2023, 4, false, true, "", 8],
      ["album", "Brat", "Charli xcx", 2024, 5, true, true, "Club music that sounds like a group chat at 3am. Loud, messy and completely honest.", 3],
      ["single", "Espresso", "Sabrina Carpenter", 2024, 4, false, true, "", 2],
      ["album", "Hit Me Hard and Soft", "Billie Eilish", 2024, 4, false, false, "", 6],
    ], [["Pop girl summer", "Everything I had on repeat this summer.", "pop, summer", [["Brat", "Charli xcx"], ["Espresso", "Sabrina Carpenter"], ["Good Luck, Babe!", "Chappell Roan"]], 4]], ["ana"]),
    mk("marcos", "marcos", "Hip-hop, late nights and long drives.", 32, [
      ["album", "GNX", "Kendrick Lamar", 2024, 5, true, false, "Short, angry and precise. Kendrick sounds like he has nothing left to prove and still proves it.", 1],
      ["album", "Blonde", "Frank Ocean", 2016, 5, true, true, "Still the album I put on when I can't sleep. Nights alone is worth everything.", 12],
      ["album", "Chromakopia", "Tyler, The Creator", 2024, 4, false, true, "", 5],
      ["album", "In Rainbows", "Radiohead", 2007, 5, true, false, "", 20],
      ["single", "Columbia", "Quevedo", 2023, 3, false, false, "", 7],
    ], [["Late night drives", "For the motorway at 2am.", "chill, night", [["Blonde", "Frank Ocean"], ["In Rainbows", "Radiohead"], ["GNX", "Kendrick Lamar"]], 6]], ["lucia"]),
    mk("ana", "ana", "Reggaetón on Sundays, SZA on Mondays.", 25, [
      ["album", "Un Verano Sin Ti", "Bad Bunny", 2022, 4, false, true, "Too long, but the highs are summer-defining. Me Porto Bonito lives in my head rent-free.", 4],
      ["album", "SOS", "SZA", 2022, 5, true, true, "SZA's diary set to every genre at once. Kill Bill is the hit, but Ghost in the Machine is the heart.", 2],
      ["single", "Good Luck, Babe!", "Chappell Roan", 2024, 5, true, true, "", 1],
      ["ep", "Vroom Vroom", "Charli xcx", 2016, 3, false, false, "", 15],
      ["album", "Motomami", "Rosalía", 2022, 4, false, true, "", 10],
    ], [["Reggaetón de domingo", "Slow Sunday mornings.", "latin, reggaeton", [["Un Verano Sin Ti", "Bad Bunny"], ["Motomami", "Rosalía"], ["Columbia", "Quevedo"]], 3]], ["lucia"]),
  ];
  const out = { users: {}, session: null, next: null };
  users.forEach((u) => (out.users[u.id] = u));
  return out;
}

/* ---------- Base de datos: perfiles y sesión ---------- */
function desdeFila(r, cacheado) {
  const d = r.data || {};
  const u = { avatar: null, bio: "", joined: r.updated_at || now(), items: [], ranking: [], lists: [], follows: [], activity: [], ...d, id: r.username, name: r.username };
  // conservar portadas encontradas en este navegador para perfiles ajenos
  if (cacheado) {
    const viejos = new Map((cacheado.items || []).map((i) => [i.id, i]));
    u.items.forEach((i) => { const v = viejos.get(i.id); if (v && !i.cover && v.cover) { i.cover = v.cover; i.coverBuscada = v.coverBuscada; } });
  }
  return u;
}
// Tras registrarse o iniciar sesión: guardar el token y el perfil
function aplicarSesion(resp) {
  guardarToken(resp.token);
  const u = desdeFila(resp.perfil);
  u.email = resp.email;
  DB.users[u.id] = u;
  return u;
}
async function cargarRemoto() {
  const conToken = !!leerTokenGuardado();
  const [todos, yo] = await Promise.all([
    api("perfiles"),
    conToken ? api("yo", { auth: true }).catch((e) => { if (e.status === 401) guardarToken(null); return null; }) : null,
  ]);
  const nuevos = {};
  todos.perfiles.forEach((r) => (nuevos[r.username] = desdeFila(r, DB.users[r.username])));
  DB.users = nuevos;
  DB.session = null;
  if (yo && nuevos[yo.perfil.username]) { DB.session = yo.perfil.username; nuevos[yo.perfil.username].email = yo.email; }
  guardarLocal();
}
async function cerrarSesion(destino) {
  await guardarYa();
  guardarToken(null);
  DB.session = null;
  guardarLocal();
  if (destino) location.href = destino; else { pintarCabecera(); render(); }
}
