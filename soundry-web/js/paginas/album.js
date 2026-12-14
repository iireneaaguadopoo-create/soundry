/* =========================================================
   Sound.ry — página de un álbum
   Canciones, guardar, valorar álbum y canciones, reseñas.
   ========================================================= */
"use strict";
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
