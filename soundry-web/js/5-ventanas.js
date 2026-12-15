/* =========================================================
   Sound.ry — ventanas y navegación
   Ventana de añadir/editar, ver una lista, clics comunes y la cabecera.
   ========================================================= */
"use strict";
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
  if (borrar) borrar.onclick = async () => {
    const ok = await confirmar({
      titulo: `Delete “${item.title}”?`,
      texto: `It will disappear from your collection${item.review ? ", together with your review and its likes and replies" : ""}. You can undo it right after.`,
    });
    if (!ok) return;
    const pos = u.items.findIndex((x) => x.id === item.id);
    const posRank = u.ranking.indexOf(item.id);
    const copia = u.items[pos];
    u.items.splice(pos, 1);
    u.ranking = u.ranking.filter((x) => x !== item.id);
    log(u, `Removed “${item.title}”`);
    guardar(); cerrarModal(); render();
    toastDeshacer(`“${item.title}” deleted`, () => {
      u.items.splice(Math.min(pos, u.items.length), 0, copia);
      if (posRank >= 0) u.ranking.splice(Math.min(posRank, u.ranking.length), 0, copia.id); else u.ranking.push(copia.id);
      if (u.activity && u.activity[0] && u.activity[0].text === `Removed “${item.title}”`) u.activity.shift();
      guardar(); render();
    });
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
          ${tagsHTML(list)}
        </div>
      </div>
      ${list.spotify ? `<p class="de-spotify">${ICONO_SPOTIFY} Synced from Spotify: changes made there show up here automatically.${list.spotify.url ? ` <a href="${esc(list.spotify.url)}" target="_blank" rel="noopener">Open in Spotify</a>` : ""}</p>` : ""}
      ${list.desc ? `<p class="resena__texto">${esc(list.desc)}</p>` : ""}
      <ol class="lista-items lista-items--vista">
        ${list.entries.map((e) => `<li>${coverHTML(findItem(e.title, e.artist, e.cover), "mini")}<span class="t"><strong>${esc(e.title)}</strong><br><small>${esc(e.artist)}</small></span></li>`).join("") || "<li>This list is empty.</li>"}
      </ol>
      <div class="modal-acciones">
        ${mia ? `<button type="button" class="enlace peligro borrar">Delete list</button><span class="flex"></span><a class="boton" href="crear-lista.html#edit-${list.id}">Edit list</a>` : ""}
      </div>
    </div>`);
  const borrar = $(".borrar", box);
  if (borrar) borrar.onclick = async () => {
    const ok = await confirmar({ titulo: `Delete the list “${list.name}”?`, texto: `It has ${list.entries.length} ${list.entries.length === 1 ? "entry" : "entries"}. You can undo it right after.` + (list.spotify ? " It will stay in Spotify and won't be imported again." : "") });
    if (!ok) return;
    const pos = owner.lists.findIndex((l) => l.id === list.id);
    owner.lists.splice(pos, 1);
    // Si venía de Spotify, recordar que no se vuelva a importar
    if (list.spotify) owner.spotifyOcultas = [...(owner.spotifyOcultas || []), list.spotify.id];
    log(owner, `Deleted the list “${list.name}”`);
    guardar(); cerrarModal(); render();
    toastDeshacer(`List “${list.name}” deleted`, () => {
      owner.lists.splice(Math.min(pos, owner.lists.length), 0, list);
      if (list.spotify) owner.spotifyOcultas = (owner.spotifyOcultas || []).filter((id) => id !== list.spotify.id);
      if (owner.activity && owner.activity[0] && owner.activity[0].text === `Deleted the list “${list.name}”`) owner.activity.shift();
      guardar(); render();
    });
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
