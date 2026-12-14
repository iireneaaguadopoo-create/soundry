/* =========================================================
   Sound.ry — base de datos musical
   Búsqueda en Apple Music y Deezer (MusicBrainz de reserva),
   sugerencias mientras escribes y portadas que faltan.
   ========================================================= */
"use strict";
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
  d.innerHTML = `<p><strong>We couldn't reach the music databases</strong>, so covers and suggestions aren't available right now.
    ${local ? "Check your internet connection and that no extension (ad blocker, antivirus…) is blocking <code>itunes.apple.com</code>, <code>api.deezer.com</code> or <code>musicbrainz.org</code>. <a href=\"diagnostico.html\">Run diagnostics</a>"
      : "This preview can't connect to the internet. Open the published website instead."}</p>
    <button type="button" aria-label="Close">×</button>`;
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
