/* =========================================================
   Sound.ry — lógica de la web
   Guarda cuentas, sesión, álbumes, listas y reseñas en el
   navegador (localStorage). Es un prototipo: no hay servidor.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Utilidades ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rid = () => Math.random().toString(36).slice(2, 10);
  const now = () => new Date().toISOString();
  const PAGE = document.body.dataset.page || "";
  const VERSION = "9";
  console.info("[Sound.ry] versión " + VERSION + " cargada desde " + location.href);
  const TYPE = { album: "Album", ep: "EP", single: "Single" };

  // Hash sencillo (prototipo: NO es seguridad real)
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  function timeAgo(iso) {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return "just now";
    const m = s / 60, h = m / 60, d = h / 24;
    if (m < 60) return Math.floor(m) + " min ago";
    if (h < 24) return Math.floor(h) + " h ago";
    if (d < 30) return Math.floor(d) + (Math.floor(d) === 1 ? " day ago" : " days ago");
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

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
    const { hash, salt, email, uid, recHash, recSalt, ...data } = u; // recHash/recSalt: restos de la versión anterior // ni contraseña ni email van en los datos públicos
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

  /* ---------- Piezas de interfaz ---------- */
  function coverHTML(it, extra = "") {
    if (it && it.cover) return `<div class="portada ${extra}"><img src="${esc(it.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('sin-img');this.parentNode.dataset.letra=this.dataset.letra;window.soundryPortadaRota&&window.soundryPortadaRota(this.getAttribute('src'));this.remove()" data-letra="${esc((it.title || '?').trim().charAt(0).toUpperCase())}"></div>`;
    const t = (it && it.title) || "?";
    const h = parseInt(hash(t + (it && it.artist)).slice(-4), 16);
    const a = 195 + (h % 50), b = (a + 25 + (h % 40)) % 360;
    return `<div class="portada portada--gen ${extra}" style="--a:${a};--b:${b}"><span>${esc(t.trim().charAt(0).toUpperCase())}</span></div>`;
  }

  function avatarHTML(u, size = "s") {
    if (u && u.avatar) return `<img class="avatar avatar--${size}" src="${u.avatar}" alt="">`;
    return `<span class="avatar avatar--${size}">${u ? esc(u.name.charAt(0).toUpperCase()) : ""}</span>`;
  }

  function starsHTML(n, small = false) {
    n = Math.round(n || 0);
    let s = "";
    for (let i = 1; i <= 5; i++) s += `<span class="${i <= n ? "on" : ""}">★</span>`;
    return `<div class="estrellas${small ? " estrellas--s" : ""}" aria-label="${n} of 5 stars">${s}</div>`;
  }

  function itemCard(it, owner, opts = {}) {
    const { stars = true, sub = true } = opts;
    return `<a class="tarjeta" href="${enlaceAlbum(it, owner)}">
      ${coverHTML(it)}
      <span class="tarjeta__nombre">${esc(it.title)}</span>
      ${sub ? `<span class="tarjeta__sub">${esc(it.artist)} · ${TYPE[it.type]}${it.year ? " · " + it.year : ""}</span>` : ""}
      ${opts.extra || ""}
      ${stars ? starsHTML(it.rating) : ""}
    </a>`;
  }

  // --- Likes y respuestas: se guardan en el perfil de QUIEN da like o responde ---
  const refResena = (owner, it) => owner.id + ":" + it.id;
  const likesDe = (ref) => usuarios().filter((u) => (u.likedReviews || []).includes(ref));
  const respuestasDe = (ref) => {
    const out = [];
    usuarios().forEach((u) => (u.replies || []).forEach((r) => { if (r.ref === ref) out.push({ ...r, autor: u }); }));
    return out.sort((x, y) => x.date.localeCompare(y.date));
  };
  const albumKey = (title, artist) => norm(title) + "|" + norm(artist);
  const enlaceAlbum = (it, owner) => it.desde && it.desde.ref ? `album.html${it.desde.ref}` : `album.html#i-${it.id}-${owner.id}`;

  function reviewCard(it, owner) {
    const largo = it.review.length > 260;
    const texto = largo ? it.review.slice(0, 260).replace(/\s+\S*$/, "") + ". . ." : it.review;
    const ref = refResena(owner, it);
    const u = me();
    const likes = likesDe(ref).length;
    const yaLike = !!u && (u.likedReviews || []).includes(ref);
    const mia = !!u && u.id === owner.id;
    const nResp = respuestasDe(ref).length;
    return `<article class="resena">
      <div class="resena__cabecera">
        <a class="portada-btn" href="${enlaceAlbum(it, owner)}" aria-label="${esc(it.title)}">${coverHTML(it)}</a>
        <div class="resena__info">
          <a href="perfil.html#u-${owner.id}" class="autor">${avatarHTML(owner, "xs")}${esc(owner.name)}</a>
          <a class="resena__titulo" href="${enlaceAlbum(it, owner)}">${esc(it.title)}</a>
          ${starsHTML(it.rating, true)}
          <span class="fecha">${esc(it.artist)} · ${timeAgo(it.reviewDate || it.added)}</span>
        </div>
      </div>
      <p class="resena__texto" data-completo="${esc(it.review)}">${esc(texto)} ${largo ? `<button type="button" class="mas" data-expand>More</button>` : ""}</p>
      <div class="resena__acciones">
        <button type="button" class="accion ${yaLike ? "on" : ""}" data-like="${ref}" ${mia ? 'disabled title="You can\'t like your own review"' : ""} aria-pressed="${yaLike}">
          <span class="corazon">${yaLike ? "♥" : "♡"}</span> ${likes || ""} <span class="sr">${likes === 1 ? "like" : "likes"}</span></button>
        <button type="button" class="accion" data-replies="${ref}">💬 ${nResp ? nResp + (nResp === 1 ? " reply" : " replies") : "Reply"}</button>
      </div>
    </article>`;
  }

  // Conversación de una reseña (modal)
  function hiloModal(ref) {
    const [ownerId, itemId] = ref.split(":");
    const owner = DB.users[ownerId];
    const it = owner && owner.items.find((x) => x.id === itemId);
    if (!it) { toast("That review doesn't exist anymore."); return; }
    const u = me();
    const pintarRespuestas = () => respuestasDe(ref).map((r) => `
      <li class="respuesta">
        <a href="perfil.html#u-${r.autor.id}" class="autor">${avatarHTML(r.autor, "xs")}${esc(r.autor.name)}</a>
        <span class="fecha">${timeAgo(r.date)}</span>
        ${u && u.id === r.autor.id ? `<button type="button" class="enlace peligro borrar-resp" data-id="${r.id}">Delete</button>` : ""}
        <p>${esc(r.text)}</p>
      </li>`).join("") || `<li class="nota">No replies yet. Start the conversation!</li>`;
    const box = modal(`
      <div class="vista hilo">
        <div class="hilo__resena">
          <a href="${enlaceAlbum(it, owner)}">${coverHTML(it, "mini")}</a>
          <div>
            <a href="perfil.html#u-${owner.id}" class="autor">${avatarHTML(owner, "xs")}${esc(owner.name)}</a>
            <a class="hilo__titulo" href="${enlaceAlbum(it, owner)}">${esc(it.title)}</a> <span class="fecha">${esc(it.artist)}</span>
            ${starsHTML(it.rating, true)}
          </div>
        </div>
        <p class="resena__texto">${esc(it.review)}</p>
        <h3 class="titulo-seccion titulo-seccion--abajo">Replies</h3>
        <ol class="respuestas">${pintarRespuestas()}</ol>
        <form class="responder">
          <label for="txt-resp" class="sr">Your reply</label>
          <textarea id="txt-resp" rows="2" maxlength="500" placeholder="Write a reply…"></textarea>
          <button type="submit" class="boton boton--s">Reply</button>
        </form>
      </div>`);
    const lista = $(".respuestas", box);
    const enganchar = () => $$(".borrar-resp", lista).forEach((b) => (b.onclick = () => {
      me().replies = (me().replies || []).filter((r) => r.id !== b.dataset.id);
      guardar(); lista.innerHTML = pintarRespuestas(); enganchar(); render();
    }));
    enganchar();
    $(".responder", box).onsubmit = (e) => {
      e.preventDefault();
      const t = $("#txt-resp", box);
      const text = t.value.trim();
      if (!text) return t.focus();
      const yo = me();
      yo.replies = yo.replies || [];
      yo.replies.push({ id: rid(), ref, text, date: now() });
      if (owner.id !== yo.id) log(yo, `Replied to ${owner.name}'s review of “${it.title}”`);
      guardar();
      t.value = "";
      lista.innerHTML = pintarRespuestas(); enganchar(); render();
      lista.lastElementChild.scrollIntoView({ block: "nearest" });
    };
  }

  // --- Afinidad musical entre dos personas ---
  function afinidad(a, b) {
    if (!a || !b) return { porcentaje: 0, comunes: [], artistas: [] };
    const kb = new Map(b.items.map((i) => [albumKey(i.title, i.artist), i]));
    const vistos = new Set();
    const comunes = [];
    a.items.forEach((i) => { const k = albumKey(i.title, i.artist); if (kb.has(k) && !vistos.has(k)) { vistos.add(k); comunes.push([i, kb.get(k)]); } });
    const ka = new Set(a.items.map((i) => albumKey(i.title, i.artist)));
    const aa = new Set(a.items.map((i) => norm(i.artist))), ab = new Set(b.items.map((i) => norm(i.artist)));
    const artistas = [...aa].filter((x) => x && ab.has(x));
    const nombres = artistas.map((x) => (a.items.find((i) => norm(i.artist) === x) || {}).artist).filter(Boolean);
    const simI = ka.size && kb.size ? comunes.length / Math.sqrt(ka.size * kb.size) : 0;
    const simA = aa.size && ab.size ? artistas.length / Math.sqrt(aa.size * ab.size) : 0;
    return { porcentaje: Math.min(100, Math.round(100 * (0.6 * simI + 0.4 * simA))), comunes, artistas: nombres };
  }

  // Busca la portada de una entrada de lista entre los álbumes de todo el mundo
  function findItem(title, artist) {
    const k = (title + "|" + artist).toLowerCase();
    for (const u of usuarios()) for (const it of u.items) if ((it.title + "|" + it.artist).toLowerCase() === k) return it;
    return { title, artist, cover: arguments[2] || null };
  }

  function pilaHTML(list) {
    const e = list.entries.slice(0, 3);
    while (e.length < 3) e.push(null);
    return `<div class="pila">${e.reverse().map((x) => `<span>${x ? coverHTML(findItem(x.title, x.artist, x.cover)) : ""}</span>`).join("")}</div>`;
  }

  function listCard(list, owner, opts = {}) {
    return `<button type="button" class="lista-card" data-list="${list.id}" data-owner="${owner.id}">
      ${pilaHTML(list)}
      ${opts.noAuthor ? "" : `<span class="autor">${avatarHTML(owner, "xs")}${esc(owner.name)}</span>`}
      <span class="lista-card__nombre">${esc(list.name)}</span>
      <span class="tarjeta__sub">${list.entries.length} ${list.entries.length === 1 ? "entry" : "entries"}</span>
    </button>`;
  }

  function vacio(texto, boton = "") {
    return `<div class="vacio"><p>${texto}</p>${boton}</div>`;
  }

  /* ---------- Base de datos musical (iTunes / Apple Music, con MusicBrainz de reserva) ---------- */
  function jsonp(url, ms = 7000) {
    return new Promise((res, rej) => {
      const cb = "soundryCb_" + rid();
      const s = document.createElement("script");
      const limpiar = () => { delete window[cb]; s.remove(); clearTimeout(t); };
      const t = setTimeout(() => { limpiar(); rej(new Error("timeout")); }, ms);
      window[cb] = (d) => { limpiar(); res(d); };
      s.onerror = () => { limpiar(); rej(new Error("network")); };
      s.src = url + "&callback=" + cb;
      document.head.appendChild(s);
    });
  }

  function desdeItunes(r) {
    const esCancion = r.wrapperType === "track";
    let title = esCancion ? r.trackName : r.collectionName;
    let type = esCancion ? "single" : "album";
    if (!esCancion) {
      if (/\s-\sEP$/i.test(title)) type = "ep";
      else if (/\s-\sSingle$/i.test(title)) type = "single";
      title = title.replace(/\s-\s(EP|Single)$/i, "");
    }
    return {
      title, artist: r.artistName, type,
      year: r.releaseDate ? +r.releaseDate.slice(0, 4) : "",
      cover: r.artworkUrl100 ? r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/600x600bb.") : null,
      genre: r.primaryGenreName || "",
      ext: r.collectionId ? { s: "itunes", id: r.collectionId } : null,
    };
  }

  const LOG = (...a) => console.warn("[Sound.ry]", ...a);
  const conTiempo = (prom, ms = 6000) => Promise.race([prom, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s-\s(ep|single)$/, "").replace(/[^a-z0-9]+/g, " ").trim();
  // --- Apple Music / iTunes: primero fetch normal, si no JSONP ---
  async function itunes(url) {
    try {
      const r = await conTiempo(fetch(url, { mode: "cors" }));
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      LOG("iTunes fetch failed, trying JSONP:", e.message);
      return await jsonp(url, 6000);
    }
  }
  async function buscarItunes(q, entidad, n = 8) {
    const base = "https://itunes.apple.com/search?media=music&country=ES&term=" + encodeURIComponent(q);
    const ents = entidad === "mixto" ? ["album", "song"] : [entidad];
    const res = await Promise.all(ents.map((e) => itunes(`${base}&entity=${e}&limit=${n}`)));
    return res.flatMap((d) => (d.results || []).map(desdeItunes));
  }

  // --- Deezer (JSONP) ---
  async function buscarDeezer(q, entidad, n = 8) {
    const ents = entidad === "mixto" ? ["album", "track"] : [entidad === "song" ? "track" : "album"];
    const res = await Promise.all(ents.map((e) => jsonp(`https://api.deezer.com/search/${e}?q=${encodeURIComponent(q)}&limit=${n}&output=jsonp`, 6000)));
    return res.flatMap((d, i) => {
      if (d.error) throw new Error("deezer " + (d.error.message || ""));
      return (d.data || []).map((x) => ents[i] === "track"
        ? { title: x.title, artist: x.artist && x.artist.name, type: "single", year: "", cover: x.album && (x.album.cover_xl || x.album.cover_big), ext: x.album && x.album.id ? { s: "deezer", id: x.album.id } : null }
        : { title: x.title, artist: x.artist && x.artist.name, type: x.record_type === "ep" ? "ep" : x.record_type === "single" ? "single" : "album", year: "", cover: x.cover_xl || x.cover_big, ext: x.id ? { s: "deezer", id: x.id } : null });
    });
  }

  // --- MusicBrainz (fetch) ---
  async function buscarMusicBrainz(q, entidad, n = 8) {
    const r = await conTiempo(fetch("https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=" + n + "&query=" + encodeURIComponent(q)));
    if (!r.ok) throw new Error("mb " + r.status);
    const d = await r.json();
    const tipos = { Album: "album", EP: "ep", Single: "single" };
    return (d["release-groups"] || []).filter((g) => tipos[g["primary-type"]]).map((g) => ({
      title: g.title,
      artist: (g["artist-credit"] || []).map((a) => a.name + (a.joinphrase || "")).join("") || "Unknown",
      type: tipos[g["primary-type"]],
      year: g["first-release-date"] ? +g["first-release-date"].slice(0, 4) : "",
      cover: `https://coverartarchive.org/release-group/${g.id}/front-500`,
    }));
  }

  // Busca a la vez en Apple Music y Deezer, mezcla los resultados y quita duplicados.
  // Si ninguna responde, prueba MusicBrainz.
  let fuenteNombre = "Apple Music & Deezer";
  async function buscarMusica(q, entidad, n = 8) {
    const res = await Promise.allSettled([buscarItunes(q, entidad, n), buscarDeezer(q, entidad, n)]);
    const ok = [];
    res.forEach((r, i) => { if (r.status === "fulfilled") ok.push([["Apple Music", "Deezer"][i], r.value]); else LOG(["Apple Music", "Deezer"][i] + " failed:", r.reason && r.reason.message); });
    let listas = ok.map((x) => x[1].filter((y) => y.title && y.artist));
    if (!ok.length) {
      try { listas = [await buscarMusicBrainz(q, entidad, n)]; fuenteNombre = "MusicBrainz"; }
      catch (e) { LOG("MusicBrainz failed:", e.message); avisoSinConexion(); throw e; }
    } else fuenteNombre = ok.map((x) => x[0]).join(" & ");
    // intercalar: 1º de Apple, 1º de Deezer, 2º de Apple…
    const mezcla = [], vistos = new Set();
    for (let i = 0; i < Math.max(0, ...listas.map((l) => l.length)); i++) {
      for (const l of listas) {
        const x = l[i];
        if (!x) continue;
        const k = norm(x.title) + "|" + norm(x.artist) + "|" + x.type;
        if (vistos.has(k)) { const prev = mezcla.find((m) => m._k === k); if (prev && !prev.year && x.year) prev.year = x.year; continue; }
        vistos.add(k); x._k = k; mezcla.push(x);
      }
    }
    return mezcla;
  }

  function avisoSinConexion() {
    if ($("#aviso-conexion")) return;
    // Solo la vista previa dentro de claude.ai no puede conectarse; en tu ordenador o en Netlify, el problema es la red
    const local = !/claude/i.test(location.hostname);
    const d = document.createElement("div");
    d.id = "aviso-conexion";
    d.className = "aviso-conexion";
    d.innerHTML = `<p><strong>No se pudo conectar con las bases de datos musicales</strong>, así que no hay portadas ni sugerencias.
      ${local ? "Comprueba que tienes internet y que ninguna extensión (bloqueador de anuncios, antivirus…) está bloqueando <code>itunes.apple.com</code>, <code>api.deezer.com</code> o <code>musicbrainz.org</code>. <a href=\"diagnostico.html\">Abrir diagnóstico</a>"
        : "Estás viendo una copia que no puede conectarse a internet. Abre <code>index.html</code> desde tu carpeta <b>Descargas › soundry-web</b>."}</p>
      <button type="button" aria-label="Cerrar">×</button>`;
    d.querySelector("button").onclick = () => d.remove();
    document.body.prepend(d);
  }

  // --- Buscar portadas que faltan (álbumes de ejemplo o escritos a mano) ---
  function mejorCoincidencia(r, title, artist, type) {
    const t = norm(title), a = norm(artist).split(" ")[0] || "";
    const conArtista = (x) => !a || norm(x.artist).includes(a);
    return r.find((x) => norm(x.title) === t && conArtista(x)) ||
      r.find((x) => (norm(x.title).startsWith(t) || t.startsWith(norm(x.title))) && conArtista(x)) ||
      r.find((x) => norm(x.title).includes(t) && conArtista(x)) ||
      (type === "single" ? null : r.find((x) => norm(x.title) === t)) || null;
  }
  async function buscarPortada(title, artist, type) {
    const ent = type === "single" ? "song" : "album";
    const q = title + " " + artist;
    const intentos = [() => buscarMusica(q, ent, 10), () => buscarMusica(title, ent, 15)];
    if (type === "single") intentos.push(() => buscarMusica(q, "album", 10)); // a veces el sencillo está como disco
    let algunaRespuesta = false;
    for (const f of intentos) {
      try {
        const r = await f();
        algunaRespuesta = true;
        const m = mejorCoincidencia(r.filter((x) => x.cover), title, artist, type);
        if (m) return m;
      } catch (e) { /* siguiente */ }
    }
    if (!algunaRespuesta) throw new Error("sin conexión");
    return null;
  }
  let completando = false;
  const REINTENTO = 6 * 3600e3; // si no se encontró, volver a probar a las 6 h
  // Redibujar al encontrar portadas, salvo en pantallas con formularios (borraría lo escrito)
  const refrescarTrasPortadas = () => { if (!["acceso", "landing", "crear-lista"].includes(PAGE) && !$(".modal-fondo")) render(); };
  async function completarPortadas() {
    if (completando) return;
    completando = true;
    const ahora = Date.now();
    const pendiente = (x) => !x.cover && !(typeof x.coverBuscada === "number" && ahora - x.coverBuscada < REINTENTO);
    const pendientes = [];
    usuarios().forEach((u) => {
      u.items.forEach((it) => { if (pendiente(it)) pendientes.push(it); });
      u.lists.forEach((l) => l.entries.forEach((e) => { if (pendiente(e)) pendientes.push(e); }));
    });
    const cache = {};
    let cambios = 0, fallosSeguidos = 0;
    for (const it of pendientes.slice(0, 40)) {
      const k = norm(it.title) + "|" + norm(it.artist);
      try {
        if (!(k in cache)) cache[k] = await buscarPortada(it.title, it.artist || "", it.type || "album");
        const r = cache[k];
        it.coverBuscada = Date.now();
        if (r && r.cover) { it.cover = r.cover; if (!it.year && r.year && "year" in it) it.year = r.year; cambios++; }
        fallosSeguidos = 0;
      } catch (e) {
        if (++fallosSeguidos >= 3) { LOG("Couldn't reach any music database to fetch covers."); break; }
      }
      if (cambios && cambios % 4 === 0) { guardar(); refrescarTrasPortadas(); }
    }
    if (cambios) { guardar(); refrescarTrasPortadas(); }
    completando = false;
  }

  // Si una portada guardada no carga (enlace roto), se borra y se busca otra
  window.soundryPortadaRota = (url) => {
    let n = 0;
    usuarios().forEach((u) => {
      u.items.forEach((it) => { if (it.cover === url) { it.cover = null; it.coverBuscada = null; n++; } });
      u.lists.forEach((l) => l.entries.forEach((e) => { if (e.cover === url) { e.cover = null; e.coverBuscada = null; n++; } }));
    });
    if (n) { guardar(); clearTimeout(window.soundryPortadaRota._t); window.soundryPortadaRota._t = setTimeout(completarPortadas, 500); }
  };

  const claveMusica = (r) => (r.title + "|" + r.artist).toLowerCase();

  // Desplegable de sugerencias para un input
  function sugeridor(input, { buscar, alElegir, locales }) {
    const caja = document.createElement("div");
    caja.className = "sugerencias";
    caja.hidden = true;
    caja.setAttribute("role", "listbox");
    input.parentNode.classList.add("con-sugerencias");
    input.after(caja);
    input.setAttribute("autocomplete", "off");
    let seq = 0, timer = null, res = [], sel = -1;

    const estado = (txt) => { caja.innerHTML = `<p class="sug-estado">${txt}</p>`; caja.hidden = false; };
    const pintar = () => {
      if (!res.length) return estado("No results. You can fill it in yourself.");
      caja.innerHTML = res.map((r, i) => `<button type="button" role="option" class="sug ${i === sel ? "activa" : ""}" data-i="${i}">
        ${coverHTML(r, "mini")}
        <span><strong>${esc(r.title)}</strong><small>${esc(r.artist)} · ${TYPE[r.type]}${r.year ? " · " + r.year : ""}${r.local ? " · in your collection" : ""}</small></span>
      </button>`).join("") + `<p class="sug-fuente">Music data from ${fuenteNombre}</p>`;
      caja.hidden = false;
    };
    const elegir = (i) => {
      const r = res[i];
      if (!r) return;
      caja.hidden = true; seq++; clearTimeout(timer);
      alElegir(r);
    };

    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) { caja.hidden = true; seq++; return; }
      const loc = locales ? locales(q) : [];
      res = loc; sel = -1;
      if (loc.length) pintar(); else estado("Searching…");
      timer = setTimeout(async () => {
        const mio = ++seq;
        try {
          const r = await buscar(q);
          if (mio !== seq) return;
          const vistos = new Set();
          res = [...loc, ...r].filter((x) => { const k = claveMusica(x) + x.type; if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, 12);
          pintar();
        } catch (e) {
          if (mio !== seq) return;
          if (loc.length) pintar(); else estado("Couldn't reach the music database. You can fill it in yourself.");
        }
      }, 350);
    });
    input.addEventListener("keydown", (e) => {
      if (caja.hidden) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!res.length) return;
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + res.length) % res.length;
        pintar();
        const a = $(".sug.activa", caja); if (a) a.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && sel >= 0) {
        e.preventDefault(); e.stopImmediatePropagation(); elegir(sel);
      } else if (e.key === "Escape") {
        e.stopPropagation(); caja.hidden = true;
      }
    });
    caja.addEventListener("mousedown", (e) => {
      const b = e.target.closest(".sug");
      if (b) { e.preventDefault(); elegir(+b.dataset.i); }
    });
    input.addEventListener("blur", () => setTimeout(() => (caja.hidden = true), 150));
    return { cerrar: () => { caja.hidden = true; seq++; } };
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

  /* ---------- Toast ---------- */
  function toast(msg) {
    let t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add("visible");
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.remove("visible"), 2600);
  }

  /* ---------- Modal ---------- */
  function modal(html, onMount, focoEn) {
    cerrarModal();
    const fondo = document.createElement("div");
    fondo.className = "modal-fondo";
    fondo.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><button type="button" class="modal-cerrar" aria-label="Close">×</button>${html}</div>`;
    document.body.appendChild(fondo);
    document.body.classList.add("sin-scroll");
    fondo.addEventListener("mousedown", (e) => { if (e.target === fondo) cerrarModal(); });
    $(".modal-cerrar", fondo).onclick = cerrarModal;
    const box = $(".modal", fondo);
    if (onMount) onMount(box);
    const f = (focoEn && box.querySelector(focoEn)) || box.querySelector("input:not([type=file]):not([type=radio]):not([type=checkbox]), textarea, select");
    if (f) f.focus();
    return box;
  }
  function cerrarModal() {
    const m = $(".modal-fondo");
    if (m) m.remove();
    document.body.classList.remove("sin-scroll");
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });

  // Redimensiona una imagen subida a un cuadrado pequeño (para no llenar el almacenamiento)
  function leerImagen(file, size = 360) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement("canvas");
          const s = Math.min(img.width, img.height);
          c.width = c.height = size;
          c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
          res(c.toDataURL("image/jpeg", 0.8));
        };
        img.onerror = rej;
        img.src = fr.result;
      };
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });
  }

  function requiereLogin(destino) {
    if (me()) return true;
    DB.next = destino || location.pathname.split("/").pop() + location.hash;
    guardar();
    location.href = "acceso.html";
    return false;
  }

  /* ---------- Modal: añadir / editar un álbum, EP o sencillo ---------- */
  function itemForm(item, tipoPorDefecto = "album", alGuardar, previo = {}, focoEn) {
    const u = me();
    const nuevo = !item;
    const it = item ? { ...item } : { type: tipoPorDefecto, title: "", artist: "", year: "", rating: 0, review: "", fav: false, liked: false, cover: null, ...previo };
    const box = modal(`
      <form class="modal-form" novalidate>
        <h2>${nuevo ? "Add to your collection" : "Edit " + TYPE[it.type].toLowerCase()}</h2>
        <div class="chips" role="radiogroup" aria-label="Type">
          ${Object.entries(TYPE).map(([k, v]) => `<label class="chip"><input type="radio" name="type" value="${k}" ${it.type === k ? "checked" : ""}><span>${v}</span></label>`).join("")}
        </div>
        <div class="modal-grid">
          <div class="cover-pick">
            <div class="prev">${coverHTML(it)}</div>
            <label class="boton boton--gris boton--s">Upload cover<input type="file" accept="image/*" hidden></label>
            <button type="button" class="enlace quitar-cover" ${it.cover ? "" : "hidden"}>Remove cover</button>
          </div>
          <div class="campos">
            <div class="campo"><label for="m-title">Title</label><div><input id="m-title" name="title" value="${esc(it.title)}" required maxlength="120" placeholder="Start typing to search…"></div>${nuevo ? `<small class="ayuda">Pick a suggestion and we'll fill in the rest.</small>` : ""}</div>
            <div class="campo"><label for="m-artist">Artist</label><input id="m-artist" name="artist" value="${esc(it.artist)}" required maxlength="80"></div>
            <div class="campo campo--corto"><label for="m-year">Year</label><input id="m-year" name="year" inputmode="numeric" maxlength="4" value="${esc(it.year)}"></div>
            <div class="campo"><label>Your rating</label>
              <div class="estrellas estrellas--pick" role="radiogroup" aria-label="Rating">
                ${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-v="${v}" aria-label="${v} stars" class="${v <= it.rating ? "on" : ""}">★</button>`).join("")}
              </div>
            </div>
          </div>
        </div>
        <div class="campo"><label for="m-review">Review</label><textarea id="m-review" name="review" rows="4" placeholder="What did you think?">${esc(it.review)}</textarea></div>
        <div class="checks">
          <label><input type="checkbox" name="liked" ${it.liked ? "checked" : ""}> ♥ Like</label>
          <label><input type="checkbox" name="fav" ${it.fav ? "checked" : ""}> ★ Favourite of all times</label>
        </div>
        <p class="error" hidden></p>
        <div class="modal-acciones">
          ${nuevo ? "" : `<button type="button" class="enlace peligro borrar">Delete</button>`}
          <span class="flex"></span>
          <button type="button" class="boton boton--gris cancelar">Cancel</button>
          <button type="submit" class="boton">Save</button>
        </div>
      </form>`, null, focoEn);

    const form = $("form", box);
    let rating = it.rating || 0;
    let cover = it.cover;
    let ext = it.ext || null;
    const pintarPrev = () => {
      const t = form.title.value || "?";
      $(".prev", form).innerHTML = coverHTML({ cover, title: t, artist: form.artist.value });
      $(".quitar-cover", form).hidden = !cover;
    };
    $$(".estrellas--pick button", form).forEach((b) => (b.onclick = () => {
      const v = +b.dataset.v;
      rating = rating === v ? 0 : v;
      $$(".estrellas--pick button", form).forEach((x) => x.classList.toggle("on", +x.dataset.v <= rating));
    }));
    $("input[type=file]", form).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { cover = await leerImagen(f); pintarPrev(); } catch (err) { toast("That image couldn't be read."); }
    };
    $(".quitar-cover", form).onclick = () => { cover = null; pintarPrev(); };
    form.title.addEventListener("input", pintarPrev);
    const tipoActual = () => form.type.value;
    sugeridor(form.title, {
      buscar: (q) => buscarMusica(q, tipoActual() === "single" ? "song" : "album"),
      locales: (q) => {
        q = q.toLowerCase();
        return u.items.filter((i) => i.title.toLowerCase().includes(q) && (!item || i.id !== item.id)).slice(0, 2).map((i) => ({ ...i, local: true }));
      },
      alElegir: (r) => {
        form.title.value = r.title;
        form.artist.value = r.artist;
        form.year.value = r.year || "";
        if (r.cover) cover = r.cover;
        ext = r.ext || null;
        const radio = form.querySelector(`input[name=type][value="${r.type}"]`);
        if (radio) radio.checked = true;
        pintarPrev();
        if (r.local) toast("That one is already in your collection");
        setTimeout(() => $(".estrellas--pick button", form).focus(), 0);
      },
    });
    $(".cancelar", form).onclick = cerrarModal;
    const borrar = $(".borrar", form);
    if (borrar) borrar.onclick = () => {
      if (borrar.dataset.ok !== "1") { borrar.dataset.ok = "1"; borrar.textContent = "Click again to delete"; return; }
      u.items = u.items.filter((x) => x.id !== item.id);
      u.ranking = u.ranking.filter((x) => x !== item.id);
      log(u, `Removed “${item.title}”`);
      guardar(); cerrarModal(); toast("Deleted"); render();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const err = $(".error", form);
      const title = form.title.value.trim(), artist = form.artist.value.trim(), year = form.year.value.trim();
      if (!title || !artist) { err.textContent = "Title and artist are required."; err.hidden = false; return; }
      if (year && !/^\d{4}$/.test(year)) { err.textContent = "Year must have 4 digits."; err.hidden = false; return; }
      const review = form.review.value.trim();
      const datos = { type: form.type.value, title, artist, year: year ? +year : "", rating, review, liked: form.liked.checked, fav: form.fav.checked, cover, ext, desde: it.desde || null };
      datos.coverBuscada = null;
      if (nuevo) {
        const n = { id: rid(), added: now(), reviewDate: review ? now() : null, ...datos };
        u.items.push(n);
        u.ranking.push(n.id);
        log(u, `Added “${title}” by ${artist}`);
        if (review) log(u, `Reviewed “${title}”`);
      } else {
        const orig = u.items.find((x) => x.id === item.id);
        if (review && review !== orig.review) { datos.reviewDate = now(); log(u, `Reviewed “${title}”`); }
        if (!orig.fav && datos.fav) log(u, `Added “${title}” to favourites`);
        Object.assign(orig, datos);
      }
      if (guardar()) { cerrarModal(); toast(nuevo ? "Added to your collection" : "Saved"); if (alGuardar) alGuardar(); render(); if (!cover) setTimeout(completarPortadas, 200); }
    };
  }

  /* ---------- Modal: ver un álbum de otra persona ---------- */
  function itemView(item, owner) {
    const u = me();
    const yaLoTengo = u && u.items.some((x) => x.title.toLowerCase() === item.title.toLowerCase() && x.artist.toLowerCase() === item.artist.toLowerCase());
    const otras = [];
    usuarios().forEach((x) => x.items.forEach((i) => {
      if (i.title.toLowerCase() === item.title.toLowerCase() && i.artist.toLowerCase() === item.artist.toLowerCase() && i.review && !(x.id === owner.id && i.id === item.id)) otras.push([i, x]);
    }));
    const box = modal(`
      <div class="vista">
        <div class="vista__top">
          ${coverHTML(item)}
          <div>
            <span class="chip chip--fijo">${TYPE[item.type]}</span>
            <h2>${esc(item.title)}</h2>
            <p class="vista__artista">${esc(item.artist)}${item.year ? " · " + item.year : ""}</p>
            <a class="autor" href="perfil.html#u-${owner.id}">${avatarHTML(owner, "xs")}${esc(owner.name)} rated it</a>
            ${starsHTML(item.rating)}
          </div>
        </div>
        ${item.review ? `<p class="resena__texto">${esc(item.review)}</p>` : ""}
        ${otras.length ? `<h3 class="titulo-seccion titulo-seccion--abajo">More reviews</h3>` + otras.map(([i, x]) => `<div class="mini-resena"><a class="autor" href="perfil.html#u-${x.id}">${avatarHTML(x, "xs")}${esc(x.name)}</a>${starsHTML(i.rating, true)}<p class="resena__texto">${esc(i.review)}</p></div>`).join("") : ""}
        <div class="modal-acciones">
          <span class="flex"></span>
          ${yaLoTengo ? `<span class="nota">Already in your collection</span>` : `<button type="button" class="boton anadir-mio">+ Add to my collection</button>`}
        </div>
      </div>`);
    const b = $(".anadir-mio", box);
    if (b) b.onclick = () => {
      if (!requiereLogin()) return;
      itemForm(null, item.type, null, { title: item.title, artist: item.artist, year: item.year || "", cover: item.cover || null });
    };
  }

  /* ---------- Modal: ver una lista ---------- */
  function listView(list, owner) {
    const u = me();
    const mia = u && u.id === owner.id;
    const box = modal(`
      <div class="vista">
        <div class="vista__top vista__top--lista">
          ${pilaHTML(list)}
          <div>
            <span class="chip chip--fijo">List</span>
            <h2>${esc(list.name)}</h2>
            <a class="autor" href="perfil-playlists.html#u-${owner.id}">${avatarHTML(owner, "xs")}${esc(owner.name)}</a>
            ${list.tags ? `<p class="tags">${list.tags.split(",").map((t) => t.trim()).filter(Boolean).map((t) => `<span>#${esc(t)}</span>`).join(" ")}</p>` : ""}
          </div>
        </div>
        ${list.desc ? `<p class="resena__texto">${esc(list.desc)}</p>` : ""}
        <ol class="lista-items lista-items--vista">
          ${list.entries.map((e) => `<li>${coverHTML(findItem(e.title, e.artist, e.cover), "mini")}<span class="t"><strong>${esc(e.title)}</strong><br><small>${esc(e.artist)}</small></span></li>`).join("") || "<li>This list is empty.</li>"}
        </ol>
        <div class="modal-acciones">
          ${mia ? `<button type="button" class="enlace peligro borrar">Delete list</button><span class="flex"></span><a class="boton" href="crear-lista.html#edit-${list.id}">Edit list</a>` : ""}
        </div>
      </div>`);
    const borrar = $(".borrar", box);
    if (borrar) borrar.onclick = () => {
      if (borrar.dataset.ok !== "1") { borrar.dataset.ok = "1"; borrar.textContent = "Click again to delete"; return; }
      owner.lists = owner.lists.filter((l) => l.id !== list.id);
      log(owner, `Deleted the list “${list.name}”`);
      guardar(); cerrarModal(); toast("List deleted"); render();
    };
  }

  /* ---------- Clics comunes (tarjetas) ---------- */
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-item]");
    if (t) { location.href = `album.html#i-${t.dataset.item}-${t.dataset.owner}`; return; }
    const lk = e.target.closest("[data-like]");
    if (lk) {
      const u = me();
      if (!u || lk.disabled) return;
      const ref = lk.dataset.like;
      u.likedReviews = u.likedReviews || [];
      if (u.likedReviews.includes(ref)) u.likedReviews = u.likedReviews.filter((x) => x !== ref);
      else u.likedReviews.push(ref);
      guardar(); render();
      return;
    }
    const rp = e.target.closest("[data-replies]");
    if (rp) { hiloModal(rp.dataset.replies); return; }
    const ex = e.target.closest("[data-expand]");
    if (ex) { const p = ex.closest(".resena__texto"); p.textContent = p.dataset.completo; return; }
    const l = e.target.closest("[data-list]");
    if (l) {
      const owner = DB.users[l.dataset.owner];
      const list = owner && owner.lists.find((x) => x.id === l.dataset.list);
      if (list) listView(list, owner);
      return;
    }
    const f = e.target.closest("[data-follow]");
    if (f) {
      const u = me();
      if (!requiereLogin()) return;
      const id = f.dataset.follow;
      if (u.follows.includes(id)) { u.follows = u.follows.filter((x) => x !== id); toast("Unfollowed " + id); }
      else { u.follows.push(id); log(u, `Started following ${id}`); toast("Following " + id); }
      guardar(); render();
    }
  });

  /* ---------- Cabecera ---------- */
  function pintarCabecera() {
    const u = me();
    const av = $("#nav-avatar");
    if (av) av.outerHTML = `<span id="nav-avatar">${avatarHTML(u, "s")}</span>`;
    const login = $("#login-link");
    if (login) {
      if (u) {
        login.innerHTML = `<span class="login-usuario">${esc(u.name)}</span> · <button type="button" id="logout">Log out</button>`;
        login.removeAttribute("href");
        $("#logout").onclick = () => cerrarSesion("index.html");
      } else {
        login.textContent = "Log in";
        login.href = "acceso.html";
      }
    }
    const perfil = $("#nav-perfil");
    if (perfil) perfil.onclick = (e) => { if (!me()) { e.preventDefault(); requiereLogin("perfil.html"); } };
  }

  /* =========================================================
     Páginas
     ========================================================= */
  const paginas = {};

  /* --- Landing --- */
  paginas.landing = () => {
    const u = me();
    const b = $("#empezar");
    if (u) { b.textContent = "Continue as " + u.name; b.href = "inicio.html"; }
  };

  /* --- Acceso: registro, inicio de sesión y recuperar contraseña --- */
  const OJO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const OJO_NO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.9 17.9A10.8 10.8 0 0 1 12 19C5 19 1 12 1 12a19.8 19.8 0 0 1 5.1-5.9M9.9 5.2A10 10 0 0 1 12 5c7 0 11 7 11 7a19.6 19.6 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M1 1l22 22"/></svg>';
  // Campo de contraseña con botón para ver / ocultar lo que se escribe
  const campoPass = (id, label, autocomplete, ayuda = "") => `
    <div class="campo"><label for="${id}">${label}</label>
      <div class="campo-pass"><input id="${id}" type="password" autocomplete="${autocomplete}" required>
        <button type="button" class="ver-pass" data-para="${id}" aria-label="Show password" title="Show password">${OJO}</button></div>${ayuda}</div>`;
  function activarOjos(raiz) {
    $$(".ver-pass", raiz).forEach((b) => (b.onclick = () => {
      const i = $("#" + b.dataset.para);
      const ver = i.type === "password";
      i.type = ver ? "text" : "password";
      b.innerHTML = ver ? OJO_NO : OJO;
      b.setAttribute("aria-label", ver ? "Hide password" : "Show password");
      b.title = b.getAttribute("aria-label");
      i.focus();
    }));
  }

  paginas.acceso = () => {
    const u = me();
    const caja = $("#acceso");
    if (u) {
      caja.innerHTML = `<div class="acceso-ya">
        ${avatarHTML(u, "l")}
        <h1>You're logged in as ${esc(u.name)}</h1>
        <div class="fila-botones"><a href="perfil.html" class="boton">Go to my profile</a><button type="button" class="boton boton--gris" id="salir">Log out</button></div>
      </div>`;
      $("#salir").onclick = () => cerrarSesion();
      return;
    }
    const tokenReset = location.hash.startsWith("#reset-") ? location.hash.slice(7) : "";
    const modo = location.hash === "#signup" ? "signup" : location.hash === "#forgot" ? "forgot" : tokenReset ? "reset" : "login";
    caja.innerHTML = `
      <div class="pestanas" role="tablist">
        <a href="#login" role="tab" class="${modo !== "signup" ? "activo" : ""}">Log in</a>
        <a href="#signup" role="tab" class="${modo === "signup" ? "activo" : ""}">Sign up</a>
      </div>
      ${modo === "login" ? `
      <form id="f-login" novalidate>
        <h1>Welcome back</h1>
        <div class="campo"><label for="l-user">Username or email</label><input id="l-user" autocomplete="username" required></div>
        ${campoPass("l-pass", "Password", "current-password")}
        <p class="olvido"><a href="#forgot">Forgot your password?</a></p>
        <p class="error" hidden></p>
        <button class="boton boton--ancho" type="submit">Log in</button>
        <p class="pista">No account yet? <a href="#signup">Create one</a></p>
        ${REMOTO ? "" : `<p class="pista pista--demo">Demo accounts: <b>lucia</b>, <b>marcos</b> or <b>ana</b>, password <b>demo1234</b></p>`}
      </form>` : modo === "forgot" ? `
      <form id="f-forgot" novalidate>
        <h1>Forgot your password?</h1>
        <p class="pista pista--izq">Enter the email of your account and we'll send you a link to choose a new password.</p>
        <div class="campo"><label for="f-email">Email</label><input id="f-email" type="email" autocomplete="email" required></div>
        <p class="error" hidden></p>
        <button class="boton boton--ancho" type="submit">Send me the link</button>
        <p class="pista"><a href="#login">Back to log in</a></p>
      </form>` : modo === "reset" ? `
      <form id="f-reset" novalidate>
        <h1>Choose a new password</h1>
        ${campoPass("n-pass", "New password", "new-password", '<small class="estado-campo">At least 6 characters.</small>')}
        ${campoPass("n-pass2", "Repeat new password", "new-password")}
        <p class="error" hidden></p>
        <button class="boton boton--ancho" type="submit">Change password</button>
        <p class="pista"><a href="#forgot">Ask for a new link</a></p>
      </form>` : `
      <form id="f-signup" novalidate>
        <h1>Create your account</h1>
        <div class="campo"><label for="s-user">Username</label><input id="s-user" autocomplete="username" maxlength="20" required><small class="estado-campo" id="estado-user">3–20 characters: lowercase letters, numbers or hyphens.</small></div>
        <div class="campo"><label for="s-email">Email</label><input id="s-email" type="email" autocomplete="email" required><small class="estado-campo" id="estado-email"></small></div>
        ${campoPass("s-pass", "Password", "new-password", '<small class="estado-campo" id="estado-pass">At least 6 characters.</small>')}
        ${campoPass("s-pass2", "Repeat password", "new-password", '<small class="estado-campo" id="estado-pass2"></small>')}
        <p class="error" hidden></p>
        <button class="boton boton--ancho" type="submit" disabled>Sign up</button>
        <p class="pista">Already have an account? <a href="#login">Log in</a></p>
      </form>`}`;
    activarOjos(caja);

    const irA = () => {
      const destino = DB.next || "perfil.html";
      DB.next = null;
      guardarLocal();
      location.href = destino;
    };
    const entrar = (user) => {
      DB.session = user.id;
      guardarLocal();
      irA();
    };
    const textoBoton = { "f-login": "Log in", "f-signup": "Sign up", "f-forgot": "Send me the link", "f-reset": "Change password" };
    const ocupado = (form, si) => { const b = $("button[type=submit]", form); b.disabled = si; b.textContent = si ? "One moment…" : textoBoton[form.id]; };
    const fallo = (form, msg) => { const e = $(".error", form); e.textContent = msg; e.hidden = false; };

    // --- Log in ---
    const fl = $("#f-login");
    if (fl) fl.onsubmit = async (e) => {
      e.preventDefault();
      const id = $("#l-user").value.trim().toLowerCase(), pass = $("#l-pass").value;
      if (!id || !pass) return fallo(fl, "Fill in both fields.");
      if (REMOTO) {
        ocupado(fl, true);
        try { const r = await api("login", { method: "POST", body: { usuario: id, password: pass } }); ocupado(fl, false); return entrar(aplicarSesion(r)); }
        catch (er) { ocupado(fl, false); return fallo(fl, er.message); }
      }
      const user = DB.users[id] || usuarios().find((x) => (x.email || "").toLowerCase() === id);
      if (!user || user.hash !== hash(user.salt + pass)) return fallo(fl, "Wrong username or password.");
      entrar(user);
    };

    // --- He olvidado mi contraseña: pedir el email con el enlace ---
    const ff = $("#f-forgot");
    if (ff) ff.onsubmit = async (e) => {
      e.preventDefault();
      const email = $("#f-email").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fallo(ff, "Enter a valid email.");
      if (!REMOTO) return fallo(ff, "Password reset emails only work on the published website (Netlify), not when you open the files on your computer.");
      ocupado(ff, true);
      try {
        await api("olvide", { method: "POST", body: { email } });
        ff.innerHTML = `<h1>Check your inbox</h1>
          <p class="pista pista--izq">If there's a Sound.ry account with <b>${esc(email)}</b>, we've sent it a link to choose a new password. It expires in 1 hour.</p>
          <p class="pista pista--izq">Can't find it? Look in your spam folder, or wait a minute and <a href="#forgot" id="otra-vez">try again</a>.</p>
          <p class="pista"><a href="#login">Back to log in</a></p>`;
        const o = $("#otra-vez"); if (o) o.onclick = (ev) => { ev.preventDefault(); render(); };
      } catch (er) {
        ocupado(ff, false);
        fallo(ff, er.datos && er.datos.sinEmail ? "Password reset emails aren't set up on this website yet (the site owner has to connect Brevo)." : er.message);
      }
    };

    // --- Enlace del email: poner la contraseña nueva ---
    const fn = $("#f-reset");
    if (fn) fn.onsubmit = async (e) => {
      e.preventDefault();
      const p1 = $("#n-pass").value, p2 = $("#n-pass2").value;
      if (p1.length < 6) return fallo(fn, "Password must have at least 6 characters.");
      if (p1 !== p2) return fallo(fn, "Passwords don't match.");
      if (!REMOTO) return fallo(fn, "Open this link on the published website.");
      ocupado(fn, true);
      try {
        const r = await api("restablecer", { method: "POST", body: { token: tokenReset, password: p1 } });
        history.replaceState(null, "", location.pathname); // quitar el enlace de la barra de direcciones
        toast("Password changed");
        entrar(aplicarSesion(r));
      } catch (er) { ocupado(fn, false); fallo(fn, er.message); }
    };

    // --- Sign up: comprobaciones en directo ---
    const fs = $("#f-signup");
    if (fs) {
      const estado = { user: false, email: false, pass: false, pass2: false };
      const marcar = (campo, ok, texto) => {
        estado[campo] = ok === true;
        const el = $("#estado-" + campo);
        el.textContent = texto;
        el.className = "estado-campo" + (ok === true ? " ok" : ok === false ? " mal" : "");
        $("#s-" + (campo === "user" ? "user" : campo)).classList.toggle("invalido", ok === false);
        $("button[type=submit]", fs).disabled = !Object.values(estado).every(Boolean);
      };
      // ¿Está libre? Local: mirar los datos; base de datos: preguntar al servidor
      const libre = async (tipo, valor) => {
        if (!REMOTO) return tipo === "username" ? !DB.users[valor] : !usuarios().some((x) => (x.email || "").toLowerCase() === valor);
        const r = await api("disponible?" + tipo + "=" + encodeURIComponent(valor));
        return r[tipo];
      };
      const comprobador = (campo, tipo, validar) => {
        let t = null, seq = 0;
        return () => {
          clearTimeout(t);
          const valor = (campo === "user" ? $("#s-user") : $("#s-email")).value.trim().toLowerCase();
          const err = validar(valor);
          if (err) return marcar(campo, valor ? false : null, err);
          marcar(campo, null, "Checking…");
          const mio = ++seq;
          t = setTimeout(async () => {
            try {
              const ok = await libre(tipo, valor);
              if (mio !== seq) return;
              if (ok) marcar(campo, true, campo === "user" ? "✓ Available" : "✓ OK");
              else marcar(campo, false, campo === "user" ? "✗ That username is taken. Try another one." : "✗ There's already an account with this email. Log in instead.");
            } catch (e) { if (mio === seq) marcar(campo, null, "Couldn't check right now."); estado[campo] = true; $("button[type=submit]", fs).disabled = !Object.values(estado).every(Boolean); }
          }, 350);
        };
      };
      const vUser = comprobador("user", "username", (v) => !v ? "3–20 characters: lowercase letters, numbers or hyphens." : /[A-Z]/.test($("#s-user").value) ? "Use lowercase letters only." : !/^[a-z0-9-]+$/.test(v) ? "Only lowercase letters, numbers and hyphens (-)." : v.length < 3 ? "At least 3 characters." : "");
      const vEmail = comprobador("email", "email", (v) => !v ? "" : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email." : "");
      const vPass = () => {
        const p1 = $("#s-pass").value, p2 = $("#s-pass2").value;
        marcar("pass", p1 ? p1.length >= 6 : null, !p1 ? "At least 6 characters." : p1.length >= 6 ? "✓ OK" : `At least 6 characters (${p1.length}/6).`);
        marcar("pass2", p2 ? p1 === p2 : null, !p2 ? "" : p1 === p2 ? "✓ Passwords match" : "✗ Passwords don't match.");
      };
      $("#s-user").addEventListener("input", vUser);
      $("#s-email").addEventListener("input", vEmail);
      $("#s-pass").addEventListener("input", vPass);
      $("#s-pass2").addEventListener("input", vPass);

      fs.onsubmit = async (e) => {
        e.preventDefault();
        if (!Object.values(estado).every(Boolean)) return;
        const name = $("#s-user").value.trim().toLowerCase();
        const email = $("#s-email").value.trim();
        const p1 = $("#s-pass").value;
        if (!DB.next) DB.next = "perfil-albumes.html";
        if (REMOTO) {
          ocupado(fs, true);
          try { const r = await api("registro", { method: "POST", body: { username: name, email, password: p1 } }); ocupado(fs, false); return entrar(aplicarSesion(r)); }
          catch (er) {
            ocupado(fs, false);
            if (/username/i.test(er.message)) marcar("user", false, "✗ " + er.message);
            if (/email/i.test(er.message)) marcar("email", false, "✗ " + er.message);
            return fallo(fs, er.message);
          }
        }
        if (DB.users[name]) return marcar("user", false, "✗ That username is taken. Try another one.");
        if (usuarios().some((x) => (x.email || "").toLowerCase() === email.toLowerCase())) return marcar("email", false, "✗ There's already an account with this email. Log in instead.");
        const salt = rid();
        const user = { id: name, name, email, salt, hash: hash(salt + p1), avatar: null, bio: "", joined: now(), items: [], ranking: [], lists: [], follows: [], activity: [] };
        log(user, "Joined sound.ry");
        DB.users[name] = user;
        entrar(user);
      };
    }
  };

  /* --- Inicio --- */
  function todosLosItems() {
    const out = [];
    usuarios().forEach((u) => u.items.forEach((it) => out.push([it, u])));
    return out;
  }
  paginas.inicio = () => {
    const todos = todosLosItems();
    const u = me();
    $("#saludo").textContent = u ? `Hi ${u.name}! Here's what's new.` : "";
    const nuevos = [...todos].sort((a, b) => b[0].added.localeCompare(a[0].added)).slice(0, 3);
    $("#nuevos").innerHTML = nuevos.map(([i, o]) => itemCard(i, o)).join("") || vacio("Nothing yet.");
    const pop = agrupar(todos).sort((a, b) => b.n - a.n || b.media - a.media).slice(0, 3);
    $("#populares").innerHTML = pop.map((g) => itemCard({ ...g.item, rating: g.media }, g.owner)).join("");
    const res = todos.filter(([i]) => i.review).sort((a, b) => (b[0].reviewDate || "").localeCompare(a[0].reviewDate || "")).slice(0, 3);
    $("#resenas-populares").innerHTML = res.map(([i, o]) => reviewCard(i, o)).join("") || vacio("No reviews yet.");
  };

  function agrupar(todos) {
    const m = new Map();
    todos.forEach(([it, u]) => {
      const k = (it.title + "|" + it.artist).toLowerCase();
      if (!m.has(k)) m.set(k, { item: it, owner: u, n: 0, suma: 0, votos: 0 });
      const g = m.get(k);
      g.n++;
      if (it.rating) { g.suma += it.rating; g.votos++; }
      if (it.cover && !g.item.cover) { g.item = it; g.owner = u; }
    });
    return [...m.values()].map((g) => ({ ...g, media: g.votos ? g.suma / g.votos : 0 }));
  }

  /* --- Explorar (Albums) --- */
  let filtro = "all", busqueda = "";
  let externos = [], estadoExterno = "", seqExterno = 0, timerExterno = null;
  function buscarExterno() {
    clearTimeout(timerExterno);
    const q = busqueda;
    if (q.length < 2) { externos = []; estadoExterno = ""; return; }
    estadoExterno = "buscando";
    timerExterno = setTimeout(async () => {
      const mio = ++seqExterno;
      const ent = filtro === "single" ? "song" : filtro === "all" ? "mixto" : "album";
      try {
        const r = await buscarMusica(q, ent, filtro === "all" ? 10 : 20);
        if (mio !== seqExterno) return;
        externos = r; estadoExterno = "ok";
      } catch (e) {
        if (mio !== seqExterno) return;
        externos = []; estadoExterno = "error";
      }
      render();
    }, 400);
  }
  paginas.explorar = () => {
    if (!paginas.explorar.listo) {
      paginas.explorar.listo = true;
      $$(".filtros .chip input").forEach((r) => (r.onchange = () => { filtro = r.value; buscarExterno(); render(); }));
      $("#buscar").oninput = (e) => { busqueda = e.target.value.trim().toLowerCase(); buscarExterno(); render(); };
      $("#catalogo-externo").addEventListener("click", (e) => {
        const b = e.target.closest("[data-ext]");
        if (!b) return;
        const r = externos[+b.dataset.ext];
        if (!r) return;
        if (r.ext && (r.ext.s === "itunes" || r.ext.s === "deezer")) { location.href = `album.html#${r.ext.s}-${r.ext.id}`; return; }
        itemForm(null, r.type, null, { title: r.title, artist: r.artist, year: r.year || "", cover: r.cover || null, type: r.type });
      });
    }
    let g = agrupar(todosLosItems());
    if (filtro !== "all") g = g.filter((x) => x.item.type === filtro);
    if (busqueda) g = g.filter((x) => norm(x.item.title + " " + x.item.artist).includes(norm(busqueda)));
    g.sort((a, b) => b.media - a.media || b.n - a.n);
    $("#n-resultados").textContent = g.length + (g.length === 1 ? " release" : " releases");
    $("#catalogo").innerHTML = g.map((x) => itemCard({ ...x.item, rating: x.media }, x.owner)).join("") ||
      vacio(busqueda ? "Nobody on sound.ry has added this yet." : "Nothing here yet.");

    // Resultados de la base de datos musical
    const sec = $("#seccion-externa");
    sec.hidden = !busqueda || busqueda.length < 2;
    if (!sec.hidden) {
      const enSoundry = new Set(g.map((x) => norm(x.item.title) + "|" + norm(x.item.artist)));
      let lista = externos.filter((r) => !enSoundry.has(norm(r.title) + "|" + norm(r.artist)));
      if (filtro !== "all") lista = lista.filter((r) => r.type === filtro);
      $("#n-externos").textContent = estadoExterno === "ok" ? lista.length + " found · from " + fuenteNombre : "";
      $("#catalogo-externo").innerHTML =
        estadoExterno === "buscando" ? `<p class="vacio">Searching…</p>` :
        estadoExterno === "error" ? vacio("Couldn't reach the music database right now.") :
        lista.map((r) => `<button type="button" class="tarjeta" data-ext="${externos.indexOf(r)}">
          ${coverHTML(r)}
          <span class="tarjeta__nombre">${esc(r.title)}</span>
          <span class="tarjeta__sub">${esc(r.artist)} · ${TYPE[r.type]}${r.year ? " · " + r.year : ""}</span>
          <span class="tarjeta__add">${r.ext && r.ext.s !== "mb" ? "See songs →" : "+ Add to my collection"}</span>
        </button>`).join("") || vacio("No results in the music database either. You can add it yourself.", me() ? `<button type="button" class="boton" id="anadir-a-mano">+ Add it manually</button>` : "");
      const m = $("#anadir-a-mano");
      if (m) m.onclick = () => itemForm(null, filtro === "all" ? "album" : filtro, null, { title: $("#buscar").value.trim() });
    }
  };

  /* --- Página del álbum: canciones, guardar, valorar, reseñas --- */
  async function cancionesDe(ext) {
    if (ext.s === "itunes") {
      let d = await itunes(`https://itunes.apple.com/lookup?id=${ext.id}&entity=song&country=ES&limit=200`);
      if (!d.results || !d.results.length) d = await itunes(`https://itunes.apple.com/lookup?id=${ext.id}&entity=song&limit=200`);
      const col = (d.results || []).find((x) => x.wrapperType === "collection");
      if (!col) throw new Error("not found");
      const m = desdeItunes(col);
      const tracks = d.results.filter((x) => x.wrapperType === "track" && x.kind === "song")
        .sort((x, y) => (x.discNumber - y.discNumber) || (x.trackNumber - y.trackNumber))
        .map((x) => ({ k: x.discNumber + "-" + x.trackNumber, n: x.trackNumber, disc: x.discNumber, title: x.trackName, artist: x.artistName, ms: x.trackTimeMillis || 0 }));
      return { meta: { ...m, ext, count: col.trackCount }, tracks };
    }
    if (ext.s === "deezer") {
      const d = await jsonp(`https://api.deezer.com/album/${ext.id}?output=jsonp`, 8000);
      if (d.error) throw new Error(d.error.message || "deezer");
      const tracks = ((d.tracks && d.tracks.data) || []).map((x, i) => ({ k: (x.disk_number || 1) + "-" + (x.track_position || i + 1), n: x.track_position || i + 1, disc: x.disk_number || 1, title: x.title, artist: x.artist && x.artist.name, ms: (x.duration || 0) * 1000 }));
      return {
        meta: { title: d.title, artist: d.artist && d.artist.name, type: d.record_type === "ep" ? "ep" : d.record_type === "single" ? "single" : "album", year: d.release_date ? +d.release_date.slice(0, 4) : "", cover: d.cover_xl || d.cover_big, genre: (d.genres && d.genres.data && d.genres.data[0] && d.genres.data[0].name) || "", ext },
        tracks,
      };
    }
    throw new Error("no source");
  }

  let albumActual = null; // { clave, meta, tracks, estado, error }
  async function prepararAlbum(hash) {
    albumActual = { clave: hash, estado: "cargando", meta: null, tracks: [] };
    let ext = null, base = null;
    const m1 = /^#(itunes|deezer)-(\d+)$/.exec(hash);
    const m2 = /^#i-([a-z0-9]+)-([a-z0-9-]+)$/.exec(hash);
    if (m1) ext = { s: m1[1], id: +m1[2] };
    else if (m2) {
      const owner = DB.users[m2[2]];
      const it = owner && owner.items.find((x) => x.id === m2[1]);
      if (!it) { albumActual.estado = "noexiste"; return; }
      base = { title: it.title, artist: it.artist, type: it.type, year: it.year, cover: it.cover, ext: it.ext || null };
      ext = it.ext && it.ext.s !== "mb" ? it.ext : null;
      if (!ext) {
        // Buscar el disco en Apple Music / Deezer para conseguir sus canciones
        try {
          const r = await buscarMusica(it.title + " " + it.artist, it.type === "single" ? "song" : "album", 10);
          const c = mejorCoincidencia(r.filter((x) => x.ext && x.ext.s !== "mb"), it.title, it.artist, it.type);
          if (c) {
            ext = c.ext;
            const yo = me();
            if (yo && yo.id === owner.id) { it.ext = ext; if (!it.cover && c.cover) it.cover = c.cover; guardar(); }
          }
        } catch (e) { /* sin conexión: se muestra sin canciones */ }
      }
    } else { albumActual.estado = "noexiste"; return; }
    try {
      if (ext) {
        const r = await cancionesDe(ext);
        albumActual.meta = base ? { ...r.meta, title: base.title, artist: base.artist, type: base.type || r.meta.type, cover: base.cover || r.meta.cover, year: base.year || r.meta.year } : r.meta;
        albumActual.tracks = r.tracks;
      } else albumActual.meta = base;
      albumActual.estado = "ok";
    } catch (e) {
      LOG("Album tracks failed:", e.message);
      albumActual.meta = base;
      albumActual.estado = base ? "ok" : "error";
      albumActual.sinCanciones = true;
    }
  }

  const duracion = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  paginas.album = () => {
    const main = $("#album");
    if (!albumActual || albumActual.clave !== location.hash) {
      main.innerHTML = `<p class="vacio">Loading album…</p>`;
      prepararAlbum(location.hash).then(() => paginas.album());
      return;
    }
    if (albumActual.estado === "cargando") return;
    if (albumActual.estado !== "ok") {
      main.innerHTML = vacio("We couldn't find this album.", `<a class="boton" href="albumes.html">Explore albums</a>`);
      return;
    }
    const meta = albumActual.meta;
    const key = albumKey(meta.title, meta.artist);
    const yo = me();
    const mio = yo.items.find((i) => albumKey(i.title, i.artist) === key);
    // Lo que hay en Sound.ry de este disco
    const deTodos = [];
    usuarios().forEach((u) => u.items.forEach((i) => { if (albumKey(i.title, i.artist) === key) deTodos.push([i, u]); }));
    const notas = deTodos.map(([i]) => i.rating).filter(Boolean);
    const media = notas.length ? notas.reduce((x, y) => x + y, 0) / notas.length : 0;
    const resenas = deTodos.filter(([i]) => i.review).sort((x, y) => (y[0].reviewDate || "").localeCompare(x[0].reviewDate || ""));
    // Valoraciones de canciones de todo el mundo
    const mias = ((yo.trackRatings || {})[key] || { r: {} }).r;
    const notaCancion = (k) => {
      const v = [];
      usuarios().forEach((u) => { const t = (u.trackRatings || {})[key]; if (t && t.r[k] && t.r[k].v) v.push(t.r[k].v); });
      return v.length ? { media: v.reduce((x, y) => x + y, 0) / v.length, n: v.length } : null;
    };
    const artistaDe = (t) => t.artist || meta.artist;
    const cancionGuardada = (t) => yo.items.find((i) => i.type === "single" && albumKey(i.title, i.artist) === albumKey(t.title, artistaDe(t)));
    const refDisco = meta.ext && (meta.ext.s === "itunes" || meta.ext.s === "deezer") ? `#${meta.ext.s}-${meta.ext.id}` : location.hash;
    // Pone la misma nota en las estrellas de la lista y en la canción guardada en Singles
    const sincronizarNota = (t, v) => {
      yo.trackRatings = yo.trackRatings || {};
      const tr = (yo.trackRatings[key] = yo.trackRatings[key] || { t: meta.title, a: meta.artist, c: meta.cover || null, r: {} });
      if (v) tr.r[t.k] = { n: t.title, v }; else delete tr.r[t.k];
      if (!Object.keys(tr.r).length) delete yo.trackRatings[key];
    };
    const total = albumActual.tracks.reduce((x, t) => x + t.ms, 0);
    const discos = new Set(albumActual.tracks.map((t) => t.disc)).size;
    const picker = (valor, attrs, s = "") => `<div class="estrellas estrellas--pick${s}" role="radiogroup">${[1, 2, 3, 4, 5].map((v) => `<button type="button" ${attrs} data-v="${v}" aria-label="${v} stars" class="${v <= valor ? "on" : ""}">★</button>`).join("")}</div>`;

    main.innerHTML = `
      <button type="button" class="enlace volver" id="volver">← Back</button>
      <section class="album-hero">
        ${coverHTML(meta, "album-hero__portada")}
        <div class="album-hero__info">
          <span class="chip chip--fijo">${TYPE[meta.type] || "Album"}</span>
          <h1>${esc(meta.title)}</h1>
          <p class="album-hero__artista">${esc(meta.artist)}</p>
          <p class="album-hero__datos">${[meta.year, albumActual.tracks.length ? albumActual.tracks.length + (albumActual.tracks.length === 1 ? " song" : " songs") : "", total ? Math.round(total / 60000) + " min" : "", meta.genre].filter(Boolean).map(esc).join(" · ")}</p>
          <div class="album-hero__stats">${notas.length ? `${starsHTML(media, true)}<span><b>${media.toFixed(1)}</b> from ${notas.length} ${notas.length === 1 ? "rating" : "ratings"} ·</span>` : ""}<span>${deTodos.length} ${deTodos.length === 1 ? "member has" : "members have"} it</span></div>
          <div class="album-hero__acciones">
            ${mio ? `<span class="guardado">✓ In your collection</span>
              <div class="tu-nota"><span>Your rating</span>${picker(mio.rating, "data-nota-album")}</div>
              <button type="button" class="boton boton--gris boton--s" id="editar-album">Edit</button>`
              : `<button type="button" class="boton" id="guardar-album">+ Save to my collection</button>`}
            <button type="button" class="boton ${mio ? "" : "boton--gris"} boton--s" id="resenar">${mio && mio.review ? "Edit my review" : "Write a review"}</button>
            <span class="like-album">${mio ? `<label><input type="checkbox" id="like-album" ${mio.liked ? "checked" : ""}> ♥ Like</label><label><input type="checkbox" id="fav-album" ${mio.fav ? "checked" : ""}> ★ Favourite</label>` : ""}</span>
          </div>
        </div>
      </section>

      <section class="seccion">
        <h2 class="titulo-seccion titulo-seccion--abajo"><span>Songs</span><span class="nota">Click a song to rate it, add it to your favourites or review it</span></h2>
        ${albumActual.tracks.length ? `<ol class="canciones">${albumActual.tracks.map((t, i) => {
          const c = notaCancion(t.k);
          const nuevaDisco = discos > 1 && (i === 0 || albumActual.tracks[i - 1].disc !== t.disc);
          return `${nuevaDisco ? `<li class="canciones__disco">Disc ${t.disc}</li>` : ""}<li class="cancion">
            <span class="cancion__n">${t.n}</span>
            <button type="button" class="cancion__titulo" data-abrir-cancion="${t.k}" title="Rate, like or review this song">
              <span>${esc(t.title)}${(() => { const sg = cancionGuardada(t); return sg ? ` <span class="cancion__marcas">${sg.fav ? "★" : ""}${sg.liked ? "♥" : ""}${sg.review ? "✎" : ""} <small>in your singles</small></span>` : ""; })()}</span>
              ${t.artist && norm(t.artist) !== norm(meta.artist) ? `<small>${esc(t.artist)}</small>` : ""}
            </button>
            <span class="cancion__media">${c ? `★ ${c.media.toFixed(1)} <small>(${c.n})</small>` : ""}</span>
            ${picker((mias[t.k] || {}).v || 0, `data-cancion="${t.k}" data-titulo="${esc(t.title)}"`, " estrellas--cancion")}
            <span class="cancion__dur">${t.ms ? duracion(t.ms) : ""}</span>
          </li>`; }).join("")}</ol>`
        : vacio(albumActual.sinCanciones ? "We couldn't load the songs right now (check your internet connection)." : "We couldn't find the songs of this release in Apple Music or Deezer.")}
      </section>

      <section class="seccion">
        <h2 class="titulo-seccion titulo-seccion--abajo"><span>Reviews (${resenas.length})</span></h2>
        <div class="rejilla rejilla--2">${resenas.map(([i, u]) => reviewCard(i, u)).join("") || vacio("No reviews yet. Be the first!")}</div>
      </section>

      ${deTodos.length ? `<section class="seccion">
        <h2 class="titulo-seccion titulo-seccion--abajo"><span>Members who have it</span></h2>
        <div class="amigos">${deTodos.map(([i, u]) => `<a href="perfil.html#u-${u.id}" class="amigo" title="${esc(u.name)}">${avatarHTML(u, "m")}<span>${esc(u.name)}</span>${i.rating ? `<small class="nota-mini">★ ${i.rating}</small>` : ""}</a>`).join("")}</div>
      </section>` : ""}`;

    $("#volver").onclick = () => (history.length > 1 ? history.back() : (location.href = "albumes.html"));
    const guardarEnColeccion = () => {
      const n = { id: rid(), added: now(), type: meta.type || "album", title: meta.title, artist: meta.artist, year: meta.year || "", cover: meta.cover || null, ext: meta.ext || null, rating: 0, review: "", reviewDate: null, liked: false, fav: false };
      yo.items.push(n); yo.ranking.push(n.id);
      log(yo, `Added “${n.title}” by ${n.artist}`);
      return n;
    };
    const g = $("#guardar-album");
    if (g) g.onclick = () => { guardarEnColeccion(); guardar(); toast("Saved to your collection"); render(); };
    const ed = $("#editar-album");
    if (ed) ed.onclick = () => itemForm(mio);
    $("#resenar").onclick = () => {
      const it = mio || guardarEnColeccion();
      if (!mio) guardar();
      itemForm(it, it.type, () => render(), {}, "#m-review");
    };
    const la = $("#like-album"), fa = $("#fav-album");
    if (la) la.onchange = () => { mio.liked = la.checked; guardar(); };
    if (fa) fa.onchange = () => { mio.fav = fa.checked; if (fa.checked) log(yo, `Added “${mio.title}” to favourites`); guardar(); };
    $$("[data-nota-album]").forEach((b) => (b.onclick = () => {
      const v = +b.dataset.v;
      mio.rating = mio.rating === v ? 0 : v;
      guardar(); render();
    }));
    $$("[data-cancion]").forEach((b) => (b.onclick = () => {
      const v = +b.dataset.v;
      const t = albumActual.tracks.find((x) => x.k === b.dataset.cancion);
      const actual = (mias[t.k] || {}).v || 0;
      const nueva = actual === v ? 0 : v;
      sincronizarNota(t, nueva);
      const sg = cancionGuardada(t);
      if (sg) sg.rating = nueva;
      guardar(); render();
    }));
    // Pulsar el nombre de una canción: ventana para valorarla, darle like/favorito y reseñarla
    $$("[data-abrir-cancion]").forEach((b) => (b.onclick = () => {
      const t = albumActual.tracks.find((x) => x.k === b.dataset.abrirCancion);
      const despues = () => {
        const sg = cancionGuardada(t);
        if (sg) sincronizarNota(t, sg.rating || 0);
        guardar(); render();
      };
      const sg = cancionGuardada(t);
      if (sg) { if (!sg.desde) sg.desde = { ref: refDisco, album: meta.title }; itemForm(sg, "single", despues); return; }
      itemForm(null, "single", despues, {
        type: "single", title: t.title, artist: artistaDe(t), year: meta.year || "", cover: meta.cover || null, ext: null,
        rating: (mias[t.k] || {}).v || 0, desde: { ref: refDisco, album: meta.title },
      });
    }));
  };

  /* --- Listas --- */
  paginas.listas = () => {
    const todas = [];
    usuarios().forEach((u) => u.lists.forEach((l) => todas.push([l, u])));
    todas.sort((a, b) => b[0].entries.length - a[0].entries.length || b[0].created.localeCompare(a[0].created));
    const verTodas = location.hash === "#all";
    $("#ver-mas").textContent = verTodas ? "Less" : "More";
    $("#ver-mas").href = verTodas ? "#top" : "#all";
    $("#listas-populares").innerHTML = (verTodas ? todas : todas.slice(0, 6)).map(([l, u]) => listCard(l, u)).join("") ||
      vacio("No lists yet. Be the first!");
    $("#crear").onclick = (e) => { if (!me()) { e.preventDefault(); requiereLogin("crear-lista.html"); } };
  };

  /* --- Miembros --- */
  let buscaMiembro = "";
  paginas.miembros = () => {
    const u = me();
    const bm = $("#buscar-miembro");
    if (bm && !bm.dataset.listo) { bm.dataset.listo = "1"; bm.oninput = () => { buscaMiembro = norm(bm.value); render(); }; }
    const coincide = (x) => !buscaMiembro || norm(x.name).includes(buscaMiembro);
    const tarjeta = (x, af) => `
      <article class="miembro">
        <a href="perfil.html#u-${x.id}" class="miembro__link">${avatarHTML(x, "l")}<span class="miembro__nombre">${esc(x.name)}</span></a>
        ${af && af.porcentaje ? `<span class="afinidad" title="Musical match">${af.porcentaje}% match</span>` : ""}
        <span class="tarjeta__sub">${af && af.comunes.length ? `<b>${af.comunes.length}</b> in common · ` : ""}${x.items.length} releases · ${x.items.filter((i) => i.review).length} reviews</span>
        ${af && af.artistas.length ? `<span class="tarjeta__sub artistas-comunes">You both like ${af.artistas.slice(0, 2).map(esc).join(", ")}${af.artistas.length > 2 ? "…" : ""}</span>` : ""}
        ${u && u.id === x.id ? `<span class="nota">That's you</span>` : `<button type="button" class="boton boton--s ${u && u.follows.includes(x.id) ? "boton--gris" : ""}" data-follow="${x.id}">${u && u.follows.includes(x.id) ? "Following" : "Follow"}</button>`}
      </article>`;
    const otros = usuarios().filter((x) => x.id !== u.id).map((x) => [x, afinidad(u, x)]);
    const afines = otros.filter(([, af]) => af.porcentaje > 0).sort((a, b) => b[1].porcentaje - a[1].porcentaje);
    const afinesVis = afines.filter(([x]) => coincide(x));
    $("#seccion-afines").hidden = !afinesVis.length && !!buscaMiembro;
    $("#miembros-afines").innerHTML = afinesVis.slice(0, 8).map(([x, af]) => tarjeta(x, af)).join("") ||
      vacio(u.items.length ? "Nobody shares your taste yet. Invite your friends!" : "Add some albums to your collection and we'll find people with similar taste.", u.items.length ? "" : `<a class="boton" href="albumes.html">Explore albums</a>`);
    const todos = [[u, null], ...otros].filter(([x]) => coincide(x)).sort((a, b) => b[0].items.length - a[0].items.length);
    $("#n-miembros").textContent = todos.length + (todos.length === 1 ? " member" : " members");
    $("#miembros").innerHTML = todos.map(([x, af]) => tarjeta(x, af)).join("") || vacio("No members match your search.");
  };

  /* --- Crear / editar lista --- */
  paginas.crearLista = () => {
    const u = me();
    if (!u) return requiereLogin("crear-lista.html" + location.hash);
    if (paginas.crearLista.listo) return;
    paginas.crearLista.listo = true;
    const editId = location.hash.startsWith("#edit-") ? location.hash.slice(6) : null;
    const editando = editId && u.lists.find((l) => l.id === editId);
    let entries = editando ? editando.entries.map((e) => ({ ...e })) : [];
    if (editando) {
      $("#titulo-form").textContent = "Edit list";
      $("#nombre").value = editando.name;
      $("#tags").value = editando.tags || "";
      $("#desc").value = editando.desc || "";
    }
    const input = $("#nuevo");
    sugeridor(input, {
      buscar: (q) => buscarMusica(q, "mixto"),
      locales: (q) => { q = q.toLowerCase(); return u.items.filter((i) => (i.title + " " + i.artist).toLowerCase().includes(q)).slice(0, 3).map((i) => ({ ...i, local: true })); },
      alElegir: (r) => { entries.push({ title: r.title, artist: r.artist, cover: r.cover || null }); input.value = ""; pintar(); input.focus(); },
    });
    const pintar = () => {
      const ol = $("#items");
      ol.innerHTML = entries.map((e, i) => `<li>
        <span class="num">${i + 1}</span>${coverHTML(findItem(e.title, e.artist, e.cover), "mini")}
        <span class="t"><strong>${esc(e.title)}</strong>${e.artist ? `<br><small>${esc(e.artist)}</small>` : ""}</span>
        <span class="mover"><button type="button" data-up="${i}" aria-label="Move up">↑</button><button type="button" data-down="${i}" aria-label="Move down">↓</button></span>
        <button type="button" data-del="${i}" aria-label="Remove">×</button></li>`).join("");
      ol.hidden = !entries.length;
      $("#vacia").hidden = !!entries.length;
    };
    $("#items").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.del) entries.splice(+b.dataset.del, 1);
      if (b.dataset.up && +b.dataset.up > 0) { const i = +b.dataset.up; [entries[i - 1], entries[i]] = [entries[i], entries[i - 1]]; }
      if (b.dataset.down && +b.dataset.down < entries.length - 1) { const i = +b.dataset.down; [entries[i + 1], entries[i]] = [entries[i], entries[i + 1]]; }
      pintar();
    };
    const anadir = () => {
      const v = input.value.trim();
      if (!v) return input.focus();
      const [title, artist = ""] = v.split(/\s+[—-]\s+/);
      entries.push({ title: title.trim(), artist: artist.trim() });
      input.value = ""; input.focus(); pintar();
    };
    $("#btn-add").onclick = anadir;
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); anadir(); } });

    // Importar desde tu colección
    $("#btn-import").onclick = () => {
      if (!u.items.length) { toast("Your collection is empty. Add albums from your profile first."); return; }
      const box = modal(`<form class="modal-form"><h2>Import from your collection</h2>
        <div class="import-lista">${u.items.map((i) => `<label>${coverHTML(i, "mini")}<input type="checkbox" value="${i.id}"><span><strong>${esc(i.title)}</strong><br><small>${esc(i.artist)} · ${TYPE[i.type]}</small></span></label>`).join("")}</div>
        <div class="modal-acciones"><button type="button" class="enlace todo">Select all</button><span class="flex"></span><button type="button" class="boton boton--gris cancelar">Cancel</button><button class="boton" type="submit">Import</button></div></form>`);
      $(".todo", box).onclick = () => $$("input[type=checkbox]", box).forEach((c) => (c.checked = true));
      $(".cancelar", box).onclick = cerrarModal;
      $("form", box).onsubmit = (e) => {
        e.preventDefault();
        const ids = $$("input:checked", box).map((c) => c.value);
        u.items.filter((i) => ids.includes(i.id)).forEach((i) => entries.push({ title: i.title, artist: i.artist, cover: i.cover || null }));
        cerrarModal(); pintar();
      };
    };
    $("#cancelar").onclick = () => history.length > 1 ? history.back() : (location.href = "perfil-playlists.html");
    $("#form-lista").onsubmit = async (e) => {
      e.preventDefault();
      const name = $("#nombre").value.trim();
      const err = $("#error-lista");
      if (!name) { err.textContent = "Give your list a name."; err.hidden = false; $("#nombre").focus(); return; }
      const datos = { name, tags: $("#tags").value.trim(), desc: $("#desc").value.trim(), entries };
      if (editando) { Object.assign(editando, datos); log(u, `Updated the list “${name}”`); }
      else { u.lists.unshift({ id: rid(), created: now(), ...datos }); log(u, `Created the list “${name}”`); }
      const b = $("#form-lista button[type=submit]"); b.disabled = true; b.textContent = "Saving…";
      await guardarYa();
      location.href = "perfil-playlists.html";
    };
    pintar();
  };

  /* --- Perfil (todas las pestañas) --- */
  function contextoPerfil() {
    const h = location.hash;
    const u = me();
    if (h.startsWith("#u-")) {
      const owner = DB.users[h.slice(3)];
      if (!owner) return { missing: true };
      return { owner, u, mio: !!u && u.id === owner.id };
    }
    if (!u) { requiereLogin(); return null; }
    return { owner: u, u, mio: true };
  }

  function cabeceraPerfil(ctx, activa) {
    const { owner, u, mio } = ctx;
    const suf = mio ? "" : "#u-" + owner.id;
    const tabs = [["user", owner.name, "perfil.html"], ["activity", "Activity", "perfil-actividad.html"], ["albums", "Albums", "perfil-albumes.html"],
      ["singles", "Singles", "perfil-sencillos.html"], ["playlist", mio ? "My Playlist" : "Playlists", "perfil-playlists.html"],
      ["reviews", "Reviews", "perfil-resenas.html"], ["rankings", mio ? "My Rankings" : "Rankings", "perfil-rankings.html"]];
    const sigue = u && u.follows.includes(owner.id);
    $("#perfil-top").innerHTML = `
      <section class="perfil-hero">
        <div class="contenedor">
          ${avatarHTML(owner, "xl")}
          <div class="perfil-hero__texto">
            <h1>${esc(owner.name)}</h1>
            ${owner.bio ? `<p class="bio">${esc(owner.bio)}</p>` : ""}
            ${!mio && u ? (() => { const af = afinidad(u, owner); return `<p class="afinidad-perfil"><span class="afinidad">${af.porcentaje}% match</span> ${af.comunes.length ? `${af.comunes.length} ${af.comunes.length === 1 ? "release" : "releases"} in common` : "Nothing in common yet"}</p>`; })() : ""}
            <p class="stats"><span><b>${owner.items.filter((i) => i.type !== "single").length}</b> albums & EPs</span><span><b>${owner.items.filter((i) => i.type === "single").length}</b> singles</span><span><b>${owner.items.filter((i) => i.review).length}</b> reviews</span><span><b>${owner.follows.length}</b> friends</span></p>
          </div>
          <div class="perfil-hero__accion">
            ${mio ? `<button type="button" class="boton boton--gris" id="editar-perfil">Edit profile</button>`
              : `<button type="button" class="boton ${sigue ? "boton--gris" : ""}" data-follow="${owner.id}">${sigue ? "Following" : "Follow"}</button>`}
          </div>
        </div>
      </section>
      <nav class="subnav">
        <div class="contenedor">
          ${tabs.map(([k, label, href], i) => i === 0
            ? `<a href="${href}${suf}" class="subnav-usuario">${avatarHTML(owner, "s")}<span class="${k === activa ? "activo" : ""}">${esc(label)}</span></a>`
            : `<a href="${href}${suf}" class="${k === activa ? "activo" : ""}">${label}</a>`).join("")}
        </div>
      </nav>`;
    const ed = $("#editar-perfil");
    if (ed) ed.onclick = () => editarPerfil(owner);
  }

  function editarPerfil(u) {
    let avatar = u.avatar;
    const box = modal(`<form class="modal-form" novalidate>
      <h2>Edit profile</h2>
      <div class="modal-grid modal-grid--perfil">
        <div class="cover-pick"><div class="prev">${avatarHTML(u, "l")}</div>
          <label class="boton boton--gris boton--s">Upload photo<input type="file" accept="image/*" hidden></label>
          <button type="button" class="enlace quitar" ${avatar ? "" : "hidden"}>Remove photo</button></div>
        <div class="campos">
          <div class="campo"><label>Username</label><input value="${esc(u.name)}" disabled></div>
          <div class="campo"><label for="p-email">Email</label><input id="p-email" type="email" value="${esc(u.email || "")}" ${REMOTO ? "disabled" : ""}></div>
          <div class="campo"><label for="p-bio">Bio</label><textarea id="p-bio" rows="3" maxlength="160">${esc(u.bio)}</textarea></div>
        </div>
      </div>
      <p class="error" hidden></p>
      <div class="modal-acciones"><button type="button" class="enlace" id="m-logout">Log out</button><span class="flex"></span><button type="button" class="boton boton--gris cancelar">Cancel</button><button class="boton" type="submit">Save</button></div>
    </form>`);
    const f = $("form", box);
    const prev = () => { $(".prev", f).innerHTML = avatarHTML({ ...u, avatar }, "l"); $(".quitar", f).hidden = !avatar; };
    $("input[type=file]", f).onchange = async (e) => { const file = e.target.files[0]; if (file) { try { avatar = await leerImagen(file, 240); prev(); } catch (er) { toast("That image couldn't be read."); } } };
    $(".quitar", f).onclick = () => { avatar = null; prev(); };
    $(".cancelar", f).onclick = cerrarModal;
    $("#m-logout", f).onclick = () => cerrarSesion("index.html");
    f.onsubmit = (e) => {
      e.preventDefault();
      const email = REMOTO ? u.email : $("#p-email", f).value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { const er = $(".error", f); er.textContent = "Enter a valid email."; er.hidden = false; return; }
      Object.assign(u, { avatar, email, bio: $("#p-bio", f).value.trim() });
      if (guardar()) { cerrarModal(); toast("Profile updated"); pintarCabecera(); render(); }
    };
  }

  function perfilPagina(activa, cuerpo) {
    return () => {
      const ctx = contextoPerfil();
      if (!ctx) return;
      if (ctx.missing) { $("#perfil-top").innerHTML = ""; $("#perfil-cuerpo").innerHTML = vacio("This member doesn't exist.", `<a class="boton" href="miembros.html">See all members</a>`); return; }
      cabeceraPerfil(ctx, activa);
      $("#perfil-cuerpo").innerHTML = cuerpo(ctx);
      const add = $("[data-add]");
      $$("[data-add]").forEach((b) => (b.onclick = () => itemForm(null, b.dataset.add)));
      if (add && add.dataset.auto) add.click();
    };
  }

  const titulo = (txt, extra = "") => `<h2 class="titulo-seccion titulo-seccion--abajo"><span>${txt}</span>${extra}</h2>`;
  const ordenRecientes = (a, b) => (b.added || "").localeCompare(a.added || "");

  paginas.perfil = perfilPagina("user", ({ owner, mio, u }) => {
    const favs = owner.items.filter((i) => i.fav).slice(0, 4);
    const likes = owner.items.filter((i) => i.liked).sort(ordenRecientes).slice(0, 4);
    const res = owner.items.filter((i) => i.review).sort((a, b) => (b.reviewDate || "").localeCompare(a.reviewDate || "")).slice(0, 2);
    const amigos = owner.follows.map((id) => DB.users[id]).filter(Boolean);
    const huecoAdd = (n) => mio ? Array.from({ length: Math.max(0, 4 - n) }, () => `<a href="perfil-albumes.html" class="tarjeta tarjeta--hueco"><div class="portada"><span>+</span></div><span class="tarjeta__sub">${n ? "Mark more with ★ in your albums" : "Mark your favourites with ★"}</span></a>`).slice(0, 1).join("") : "";
    let enComun = "";
    if (!mio && u) {
      const af = afinidad(u, owner);
      const orden = { album: 0, ep: 1, single: 2 };
      const lista = af.comunes.sort((a, b) => orden[a[1].type] - orden[b[1].type]);
      const tuNota = (mi) => mi.rating ? `<span class="tarjeta__sub tu-nota-mini">You: ${"★".repeat(mi.rating)}</span>` : "";
      enComun = `<section class="seccion">${titulo(`In common with you <small>(${lista.length})</small>`, `<span class="afinidad">${af.porcentaje}% match</span>`)}
        ${af.artistas.length ? `<p class="artistas-comunes">Artists you both like: ${af.artistas.slice(0, 8).map((x) => `<span class="chip chip--fijo">${esc(x)}</span>`).join(" ")}</p>` : ""}
        <div class="rejilla rejilla--4">${lista.slice(0, 12).map(([mi, suyo]) => itemCard(suyo, owner, { stars: true, extra: tuNota(mi) })).join("") ||
          vacio("You don't have any album, EP or single in common yet.", `<a class="boton boton--s" href="perfil-albumes.html#u-${owner.id}">See ${esc(owner.name)}'s albums</a>`)}</div>
        ${lista.length > 12 ? `<p class="nota">And ${lista.length - 12} more.</p>` : ""}
      </section>`;
    }
    return `${enComun}
      <section class="seccion">${titulo("Favourites of all times")}
        <div class="rejilla rejilla--4">${favs.map((i) => itemCard(i, owner, { stars: false })).join("") + huecoAdd(favs.length) || vacio("No favourites yet.")}</div></section>
      <section class="seccion">${titulo("Recent Likes")}
        <div class="rejilla rejilla--4">${likes.map((i) => itemCard(i, owner, { stars: false })).join("") || vacio(mio ? "Like albums with ♥ and they'll show up here." : "No likes yet.")}</div></section>
      <section class="seccion">${titulo("Recent Reviews", `<a href="perfil-resenas.html${mio ? "" : "#u-" + owner.id}">More</a>`)}
        <div class="rejilla rejilla--2">${res.map((i) => reviewCard(i, owner)).join("") || vacio(mio ? "You haven't reviewed anything yet." : "No reviews yet.", mio ? `<a class="boton" href="perfil-resenas.html">Write a review</a>` : "")}</div></section>
      <section class="seccion">${titulo("Friends", mio ? `<a href="miembros.html">Find people</a>` : "")}
        <div class="amigos">${amigos.map((a) => `<a href="perfil.html#u-${a.id}" class="amigo" title="${esc(a.name)}">${avatarHTML(a, "m")}<span>${esc(a.name)}</span></a>`).join("") || `<p class="nota">${mio ? "You don't follow anyone yet." : "No friends yet."}</p>`}</div></section>`;
  });

  paginas.actividad = perfilPagina("activity", ({ owner }) => `
    <section class="seccion">${titulo("Activity")}
      <ol class="actividad">${(owner.activity || []).map((a) => `<li><span class="punto"></span><span>${esc(a.text)}</span><time>${timeAgo(a.date)}</time></li>`).join("") || "<li>No activity yet.</li>"}</ol>
    </section>`);

  function coleccion(tipos, tituloTxt, tipoNuevo, botonTxt) {
    return ({ owner, mio }) => {
      const items = owner.items.filter((i) => tipos.includes(i.type)).sort(ordenRecientes);
      const auto = mio && location.hash === "#add" ? 'data-auto="1"' : "";
      return `<section class="seccion">
        ${titulo(tituloTxt + ` <small>(${items.length})</small>`, mio ? `<button type="button" class="boton boton--s" data-add="${tipoNuevo}" ${auto}>${botonTxt}</button>` : "")}
        <div class="rejilla rejilla--4">${items.map((i) => itemCard(i, owner)).join("") ||
          vacio(mio ? "Nothing here yet. Start your collection!" : "Nothing here yet.", mio ? `<button type="button" class="boton" data-add="${tipoNuevo}">${botonTxt}</button>` : "")}</div>
      </section>`;
    };
  }
  paginas.albumes = perfilPagina("albums", coleccion(["album", "ep"], "All My Albums And EP", "album", "+ Add album or EP"));
  paginas.sencillos = perfilPagina("singles", coleccion(["single"], "All My Singles", "single", "+ Add single"));

  paginas.playlists = perfilPagina("playlist", ({ owner, mio }) => `
    <section class="seccion">${titulo("All My Playlist", mio ? `<a class="boton boton--s" href="crear-lista.html">+ Create list</a>` : "")}
      <div class="playlists">${owner.lists.map((l) => `
        <article class="playlist">
          ${listCard(l, owner, { noAuthor: true })}
          <div>
            ${l.tags ? `<p class="tags">${l.tags.split(",").map((t) => t.trim()).filter(Boolean).map((t) => `<span>#${esc(t)}</span>`).join(" ")}</p>` : ""}
            <p class="resena__texto">${esc(l.desc || "No description.")}</p>
            <p class="tarjeta__sub">${l.entries.slice(0, 4).map((e) => esc(e.title)).join(" · ")}${l.entries.length > 4 ? " …" : ""}</p>
            ${mio ? `<p class="acciones-lista"><a href="crear-lista.html#edit-${l.id}" class="enlace">Edit</a></p>` : ""}
          </div>
        </article>`).join("") || vacio(mio ? "You haven't made any lists yet." : "No lists yet.", mio ? `<a class="boton" href="crear-lista.html">Create your first list</a>` : "")}
      </div>
    </section>`);

  paginas.resenas = perfilPagina("reviews", ({ owner, mio }) => {
    const res = owner.items.filter((i) => i.review).sort((a, b) => (b.reviewDate || "").localeCompare(a.reviewDate || ""));
    setTimeout(() => { const b = $("#escribir"); if (b) b.onclick = () => escribirResena(owner); });
    return `<section class="seccion">${titulo("Reviews", mio ? `<button type="button" class="boton boton--s" id="escribir">+ Write a review</button>` : "")}
      <div class="rejilla rejilla--2">${res.map((i) => reviewCard(i, owner)).join("") || vacio(mio ? "No reviews yet." : "No reviews yet.")}</div></section>`;
  });

  function escribirResena(u) {
    const sin = u.items.filter((i) => !i.review);
    if (!u.items.length) { itemForm(null, "album"); return; }
    const box = modal(`<form class="modal-form"><h2>Write a review</h2>
      <div class="campo"><label for="r-item">What are you reviewing?</label>
        <select id="r-item">${(sin.length ? sin : u.items).map((i) => `<option value="${i.id}">${esc(i.title)} — ${esc(i.artist)}</option>`).join("")}<option value="__new">+ Something new…</option></select></div>
      <div class="modal-acciones"><span class="flex"></span><button type="button" class="boton boton--gris cancelar">Cancel</button><button class="boton" type="submit">Continue</button></div></form>`);
    $(".cancelar", box).onclick = cerrarModal;
    $("form", box).onsubmit = (e) => {
      e.preventDefault();
      const v = $("#r-item", box).value;
      if (v === "__new") return itemForm(null, "album");
      itemForm(u.items.find((i) => i.id === v), "album", null, {}, "#m-review");
    };
  }

  paginas.rankings = perfilPagina("rankings", ({ owner, mio }) => {
    const ids = owner.ranking.filter((id) => owner.items.some((i) => i.id === id));
    owner.items.forEach((i) => { if (!ids.includes(i.id)) ids.push(i.id); });
    owner.ranking = ids;
    let lista = ids.map((id) => owner.items.find((i) => i.id === id));
    if (filtroRanking !== "all") lista = lista.filter((i) => (filtroRanking === "album" ? i.type !== "single" : i.type === "single"));
    setTimeout(() => {
      $$(".filtros-ranking input").forEach((r) => (r.onchange = () => { filtroRanking = r.value; render(); }));
      const ord = $("#ordenar");
      if (ord) ord.onclick = () => { owner.ranking = [...owner.items].sort((a, b) => b.rating - a.rating).map((i) => i.id); guardar(); toast("Sorted by your ratings"); render(); };
      $$(".ranking [data-mv]").forEach((b) => (b.onclick = (e) => {
        e.stopPropagation();
        const id = b.dataset.id, dir = +b.dataset.mv;
        const vis = lista.map((i) => i.id);
        const pos = vis.indexOf(id), otro = vis[pos + dir];
        if (!otro) return;
        const r = owner.ranking, a = r.indexOf(id), c = r.indexOf(otro);
        [r[a], r[c]] = [r[c], r[a]];
        guardar(); render();
      }));
    });
    return `<section class="seccion">${titulo(mio ? "My Rankings" : "Rankings", mio ? `<button type="button" class="boton boton--s boton--gris" id="ordenar">Sort by rating</button>` : "")}
      <div class="chips filtros-ranking">${[["all", "All"], ["album", "Albums & EPs"], ["single", "Singles"]].map(([k, v]) => `<label class="chip"><input type="radio" name="fr" value="${k}" ${filtroRanking === k ? "checked" : ""}><span>${v}</span></label>`).join("")}</div>
      <ol class="ranking">${lista.map((i, n) => `
        <li>
          <span class="ranking__pos">${n + 1}</span>
          <button type="button" class="ranking__item" data-item="${i.id}" data-owner="${owner.id}">${coverHTML(i, "mini")}<span><strong>${esc(i.title)}</strong><br><small>${esc(i.artist)} · ${TYPE[i.type]}</small></span></button>
          ${starsHTML(i.rating, true)}
          ${mio ? `<span class="mover"><button type="button" data-mv="-1" data-id="${i.id}" aria-label="Move up" ${n === 0 ? "disabled" : ""}>↑</button><button type="button" data-mv="1" data-id="${i.id}" aria-label="Move down" ${n === lista.length - 1 ? "disabled" : ""}>↓</button></span>` : ""}
        </li>`).join("") || `<li class="nota">Nothing to rank yet.</li>`}</ol>
    </section>`;
  });
  let filtroRanking = "all";

  /* ---------- Arranque ---------- */
  const mapa = {
    landing: paginas.landing, acceso: paginas.acceso, inicio: paginas.inicio, explorar: paginas.explorar,
    listas: paginas.listas, miembros: paginas.miembros, "crear-lista": paginas.crearLista,
    perfil: paginas.perfil, actividad: paginas.actividad, albumes: paginas.albumes, sencillos: paginas.sencillos,
    playlists: paginas.playlists, resenas: paginas.resenas, rankings: paginas.rankings, album: paginas.album,
  };
  const PUBLICAS = ["landing", "acceso"];
  function render() {
    if (!PUBLICAS.includes(PAGE) && !me()) {
      DB.next = location.pathname.split("/").pop() + location.hash;
      guardarLocal();
      location.replace("acceso.html");
      return;
    }
    const f = mapa[PAGE]; if (f) f();
  }

  // ¿Estamos publicados con la base de datos conectada? (solo si la web se abre por http/https)
  async function detectarBaseDeDatos() {
    if (!/^https?:$/.test(location.protocol)) return { remoto: false };
    try {
      const r = await conTiempo(fetch("api/estado", { cache: "no-store" }), 8000);
      if (!r.ok) return { remoto: false };                 // no hay carpeta /api (otro hosting)
      const d = await r.json();
      if (d.baseDeDatos && d.ok) return { remoto: true };
      return { remoto: false, aviso: d.baseDeDatos ? "La base de datos ha dado un error: " + (d.error || "") : "La web está publicada pero todavía no tiene la base de datos Neon conectada (falta la variable DATABASE_URL; mira GUIA-NEON-NETLIFY.txt). Mientras tanto, todo se guarda solo en este navegador." };
    } catch (e) { return { remoto: false }; }
  }
  function avisoModo(texto) {
    const d = document.createElement("div");
    d.className = "aviso-conexion";
    d.innerHTML = `<p>${esc(texto)}</p><button type="button" aria-label="Cerrar">×</button>`;
    d.querySelector("button").onclick = () => d.remove();
    document.body.prepend(d);
  }

  pintarCabecera();
  if (/^https?:$/.test(location.protocol)) {
    document.body.classList.add("cargando");
    detectarBaseDeDatos().then(async (modo) => {
      if (modo.remoto) {
        REMOTO = true;
        KEY = "soundry-cache-neon";
        DB = cargar() || { users: {}, session: null, next: null };
        try { await cargarRemoto(); }
        catch (e) { console.error("[Sound.ry]", e); toast("Couldn't load the database: " + e.message); }
      } else if (modo.aviso) avisoModo(modo.aviso);
      console.info("[Sound.ry] modo: " + (REMOTO ? "base de datos compartida (Neon)" : "local (este navegador)"));
    }).finally(() => {
      document.body.classList.remove("cargando");
      pintarCabecera(); render();
      setTimeout(completarPortadas, 300);
    });
  } else {
    console.info("[Sound.ry] modo: local (este navegador)");
    render();
    setTimeout(completarPortadas, 300);
  }
  window.addEventListener("hashchange", () => { cerrarModal(); render(); window.scrollTo(0, 0); });
  // Si otra pestaña cambia los datos, refrescar
  window.addEventListener("storage", (e) => { if (e.key === KEY) { DB = cargar() || DB; pintarCabecera(); render(); } });
})();
