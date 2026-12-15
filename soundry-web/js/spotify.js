/* =========================================================
   Sound.ry — conexión con Spotify
   Importa las playlists de tu cuenta de Spotify como listas de Sound.ry
   y las mantiene al día (al entrar en la web y con el botón "Sync").

   Cómo funciona:
   · Se usa el inicio de sesión oficial de Spotify (OAuth con PKCE). Sound.ry
     nunca ve tu contraseña de Spotify; Spotify nos da un permiso solo de lectura
     para ver tus playlists (scopes playlist-read-private y playlist-read-collaborative).
   · El permiso se guarda solo en este navegador.
   · Spotify solo deja leer las canciones de las playlists que son tuyas
     (o colaborativas), así que esas son las que se importan.
   · Mientras la app de Spotify esté en "Development Mode", solo pueden
     conectarse las cuentas que se añadan en el panel de Spotify (máx. 5).
   ========================================================= */
"use strict";

// Client ID de la app creada en https://developer.spotify.com/dashboard (no es secreto)
const SPOTIFY_CLIENT_ID = "2f2470f6b0e84058975284952d2fddb0";

const SPOTIFY_SCOPES = "playlist-read-private playlist-read-collaborative";
const SPOTIFY_KEY = "soundry-spotify";          // permiso guardado en este navegador
const SPOTIFY_PKCE_KEY = "soundry-spotify-pkce"; // datos temporales mientras se inicia sesión
const SPOTIFY_RESYNC_MIN = 15;                   // cada cuántos minutos se sincroniza solo
const SPOTIFY_MAX_LISTAS = 50, SPOTIFY_MAX_CANCIONES = 100;
const spotifyRedirect = () => location.origin + "/perfil-playlists.html";

const spotifyDisponible = () => !!SPOTIFY_CLIENT_ID && /^https?:$/.test(location.protocol) && !!(window.crypto && crypto.subtle);

/* --- Guardar / leer el permiso --- */
function spotifyLeer() {
  try { const s = JSON.parse(localStorage.getItem(SPOTIFY_KEY) || "null"); const u = me(); return s && u && s.usuario === u.id ? s : null; }
  catch (e) { return null; }
}
function spotifyEscribir(s) { try { s ? localStorage.setItem(SPOTIFY_KEY, JSON.stringify(s)) : localStorage.removeItem(SPOTIFY_KEY); } catch (e) { /* nada */ } }
const spotifyConectado = () => !!spotifyLeer();

/* --- PKCE: código aleatorio y su huella SHA-256 --- */
function aleatorio(n) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => abc[x % abc.length]).join("");
}
async function huella(texto) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* --- Paso 1: mandar al usuario a Spotify para que dé permiso --- */
async function spotifyConectar() {
  if (!spotifyDisponible()) { toast("Spotify isn't available here."); return; }
  const verificador = aleatorio(64), estado = aleatorio(16);
  try { localStorage.setItem(SPOTIFY_PKCE_KEY, JSON.stringify({ verificador, estado, usuario: me().id })); } catch (e) { toast("Your browser is blocking storage, so Spotify can't connect."); return; }
  const p = new URLSearchParams({
    response_type: "code", client_id: SPOTIFY_CLIENT_ID, scope: SPOTIFY_SCOPES,
    redirect_uri: spotifyRedirect(), state: estado,
    code_challenge_method: "S256", code_challenge: await huella(verificador),
  });
  location.href = "https://accounts.spotify.com/authorize?" + p;
}

/* --- Paso 2: Spotify nos devuelve a perfil-playlists.html?code=... --- */
async function spotifyVolverDeLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.has("code") && !q.has("error")) return false;
  history.replaceState(null, "", location.pathname + location.hash); // limpiar la dirección
  let pkce = null;
  try { pkce = JSON.parse(localStorage.getItem(SPOTIFY_PKCE_KEY) || "null"); localStorage.removeItem(SPOTIFY_PKCE_KEY); } catch (e) { /* nada */ }
  if (q.has("error")) { toast(q.get("error") === "access_denied" ? "Spotify connection cancelled." : "Spotify said: " + q.get("error")); return true; }
  if (!pkce || pkce.estado !== q.get("state") || !me() || pkce.usuario !== me().id) { toast("That Spotify login expired. Try connecting again."); return true; }
  try {
    const t = await spotifyToken({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: spotifyRedirect(), code_verifier: pkce.verificador });
    spotifyEscribir({ usuario: me().id, ...t, ultima: null });
    const perfil = await spotifyGet("/me");
    const s = spotifyLeer(); s.spotifyId = perfil.id; s.nombre = perfil.display_name || perfil.id; spotifyEscribir(s);
    await spotifySincronizar({ aviso: true });
  } catch (e) { spotifyError(e); spotifyEscribir(null); render(); }
  return true;
}

async function spotifyToken(datos) {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...datos }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error_description || d.error || "Spotify login failed"), { estado: r.status, tipo: d.error });
  return { acceso: d.access_token, renovar: d.refresh_token || datos.refresh_token, caduca: Date.now() + (d.expires_in - 60) * 1000 };
}

/* --- Llamadas a la API de Spotify (renueva el permiso si ha caducado) --- */
async function spotifyGet(ruta, reintento = 0) {
  let s = spotifyLeer();
  if (!s) throw Object.assign(new Error("Not connected"), { estado: 401 });
  if (Date.now() > s.caduca) {
    const t = await spotifyToken({ grant_type: "refresh_token", refresh_token: s.renovar });
    s = { ...s, ...t }; spotifyEscribir(s);
  }
  const url = ruta.startsWith("http") ? ruta : "https://api.spotify.com/v1" + ruta;
  const r = await fetch(url, { headers: { Authorization: "Bearer " + s.acceso } });
  if (r.status === 401 && !reintento) { s.caduca = 0; spotifyEscribir(s); return spotifyGet(ruta, 1); }
  if (r.status === 429 && reintento < 2) {
    await new Promise((ok) => setTimeout(ok, Math.min(8, +r.headers.get("Retry-After") || 2) * 1000));
    return spotifyGet(ruta, reintento + 1);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((d.error && d.error.message) || "Spotify error " + r.status), { estado: r.status });
  return d;
}

function spotifyError(e) {
  console.warn("[Sound.ry] Spotify:", e);
  if (e.estado === 403) toast("Your Spotify account isn't on Sound.ry's allowed list yet. Ask the Sound.ry team to add you.");
  else if (e.tipo === "invalid_grant") { spotifyEscribir(null); toast("Your Spotify connection expired. Connect it again."); }
  else toast("Couldn't reach Spotify: " + e.message);
}

/* --- Importar / actualizar las playlists --- */
const textoPlano = (html) => { const d = document.createElement("div"); d.innerHTML = html || ""; return d.textContent.trim(); };
function portadaPequena(imgs) {
  if (!imgs || !imgs.length) return null;
  const ok = [...imgs].filter((i) => !i.width || i.width >= 160).sort((a, b) => (a.width || 999) - (b.width || 999));
  return (ok[0] || imgs[0]).url;
}

async function spotifyCanciones(playlist) {
  const out = [];
  let url = `/playlists/${playlist.id}/items?limit=50`;
  while (url && out.length < SPOTIFY_MAX_CANCIONES) {
    const pag = await spotifyGet(url);
    (pag.items || []).forEach((x) => {
      const t = x.item || x.track; // Spotify renombró "track" a "item" en 2026
      if (!t || !t.name || t.type === "episode") return;
      out.push({ title: t.name, artist: (t.artists || []).map((a) => a.name).join(", ") || "Unknown artist", cover: portadaPequena(t.album && t.album.images) });
    });
    url = pag.next;
  }
  return out.slice(0, SPOTIFY_MAX_CANCIONES);
}

let spotifyOcupado = false;
async function spotifySincronizar({ aviso = false } = {}) {
  const s = spotifyLeer(), u = me();
  if (!s || !u || spotifyOcupado) return;
  spotifyOcupado = true;
  document.body.classList.add("spotify-sincronizando");
  try {
    // 1. Todas tus playlists (solo las tuyas o colaborativas tienen canciones visibles)
    const todas = [];
    let url = "/me/playlists?limit=50";
    while (url && todas.length < 200) { const pag = await spotifyGet(url); todas.push(...(pag.items || []).filter(Boolean)); url = pag.next; }
    const mias = todas.filter((p) => (p.owner && p.owner.id === s.spotifyId) || p.collaborative).slice(0, SPOTIFY_MAX_LISTAS);

    // 2. Crear o actualizar las listas de Sound.ry
    const ocultas = u.spotifyOcultas || [];
    const vistas = new Set();
    let nuevas = 0, cambiadas = 0;
    for (const p of mias) {
      vistas.add(p.id);
      if (ocultas.includes(p.id)) continue;
      let l = u.lists.find((x) => x.spotify && x.spotify.id === p.id);
      if (l && l.spotify.version === p.snapshot_id) continue; // sin cambios
      const entries = await spotifyCanciones(p);
      const datos = { name: p.name || "Untitled playlist", entries, spotify: { id: p.id, version: p.snapshot_id, url: p.external_urls && p.external_urls.spotify } };
      if (l) { Object.assign(l, datos); cambiadas++; }
      else {
        u.lists.unshift({ id: rid(), created: now(), desc: textoPlano(p.description), tags: "spotify", ...datos });
        nuevas++;
      }
    }
    // 3. Las playlists que ya no existen en Spotify se quitan de Sound.ry
    const antes = u.lists.length;
    u.lists = u.lists.filter((l) => !l.spotify || vistas.has(l.spotify.id));
    const borradas = antes - u.lists.length;
    u.spotifyOcultas = ocultas.filter((id) => vistas.has(id));

    if (nuevas) log(u, `Imported ${nuevas} ${nuevas === 1 ? "playlist" : "playlists"} from Spotify`);
    if (nuevas || cambiadas || borradas) guardar();
    s.ultima = Date.now(); spotifyEscribir({ ...spotifyLeer(), ultima: s.ultima });
    if (aviso || nuevas || cambiadas || borradas) {
      const partes = [nuevas && `${nuevas} new`, cambiadas && `${cambiadas} updated`, borradas && `${borradas} removed`].filter(Boolean);
      toast(partes.length ? `Spotify synced: ${partes.join(", ")}.` : "Spotify synced. Everything was already up to date.");
    }
  } catch (e) { spotifyError(e); }
  finally {
    spotifyOcupado = false;
    document.body.classList.remove("spotify-sincronizando");
    if (PAGE === "playlists" || PAGE === "listas") render();
  }
}

function spotifyDesconectar() {
  spotifyEscribir(null);
  toast("Spotify disconnected. Your imported lists stay in Sound.ry.");
  render();
}

/* --- Botones en "My Playlist" --- */
function spotifyBotonesHTML() {
  if (!spotifyDisponible()) return "";
  const s = spotifyLeer();
  if (!s) return `<button type="button" class="boton boton--s boton--spotify" data-spotify="conectar">${ICONO_SPOTIFY} Connect Spotify</button>`;
  return `<span class="spotify-estado">${ICONO_SPOTIFY} ${esc(s.nombre || "Spotify")}
      <button type="button" class="boton boton--s boton--spotify" data-spotify="sync">Sync</button>
      <button type="button" class="enlace" data-spotify="desconectar">Disconnect</button></span>`;
}
const ICONO_SPOTIFY = `<svg class="icono-spotify" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><path d="M6.5 9.3c3.8-1.1 8-.8 11.2 1.1M7 12.6c3.1-.9 6.4-.6 9.1 1M7.6 15.7c2.5-.7 5-.5 7.1.8" fill="none" stroke="#03045e" stroke-width="1.7" stroke-linecap="round"/></svg>`;

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-spotify]");
  if (!b) return;
  e.preventDefault();
  const a = b.dataset.spotify;
  if (a === "conectar") spotifyConectar();
  else if (a === "sync") { b.disabled = true; b.textContent = "Syncing…"; spotifySincronizar({ aviso: true }); }
  else if (a === "desconectar") spotifyDesconectar();
});

/* --- Al abrir cualquier página: terminar el login o sincronizar si toca --- */
async function spotifyAlArrancar() {
  if (!spotifyDisponible() || !me()) return;
  if (await spotifyVolverDeLogin()) return;
  const s = spotifyLeer();
  if (s && (!s.ultima || Date.now() - s.ultima > SPOTIFY_RESYNC_MIN * 60000)) spotifySincronizar();
}
