/* =========================================================
   Sound.ry — perfil
   Todas las pestañas del perfil: resumen, actividad, álbumes, sencillos,
   listas, reseñas y ranking.
   ========================================================= */
"use strict";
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
          ${!mio && u ? (() => { const af = afinidad(u, owner); return `<p class="afinidad-perfil">${af.porcentaje ? `<span class="afinidad">${af.porcentaje}% match</span> ` : ""}${af.comunes.length ? `${af.comunes.length} ${af.comunes.length === 1 ? "release" : "releases"} in common` : "Nothing in common yet"}</p>`; })() : ""}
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
    enComun = `<section class="seccion">${titulo(`In common with you <small>(${lista.length})</small>`, af.porcentaje ? `<span class="afinidad">${af.porcentaje}% match</span>` : "")}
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

const FILTROS = [["all", "All"], ["liked", "♥ Liked"], ["fav", "★ Favourites"], ["reviewed", "✎ Reviewed"], ["unrated", "Not rated"]];
const ORDENES = [["recent", "Recently added"], ["rating", "Highest rated"], ["title", "Title A–Z"], ["year", "Newest release"]];
let filtroCol = "all", ordenCol = "recent";
// Filtros y orden de la colección: se escuchan una sola vez para toda la página
document.addEventListener("change", (e) => {
  if (e.target.matches(".filtros-col input")) { filtroCol = e.target.value; render(); }
  else if (e.target.id === "orden-col") { ordenCol = e.target.value; render(); }
});
function coleccion(tipos, tituloTxt, tipoNuevo, botonTxt) {
  return ({ owner, mio }) => {
    const todos = owner.items.filter((i) => tipos.includes(i.type));
    const pasa = { all: () => true, liked: (i) => i.liked, fav: (i) => i.fav, reviewed: (i) => !!i.review, unrated: (i) => !i.rating };
    const orden = { recent: ordenRecientes, rating: (a, b) => (b.rating || 0) - (a.rating || 0), title: (a, b) => a.title.localeCompare(b.title), year: (a, b) => (+b.year || 0) - (+a.year || 0) };
    const items = todos.filter(pasa[filtroCol]).sort(orden[ordenCol]);
    const auto = mio && location.hash === "#add" ? 'data-auto="1"' : "";
    return `<section class="seccion">
      ${titulo(tituloTxt + ` <small>(${todos.length})</small>`, mio ? `<button type="button" class="boton boton--s" data-add="${tipoNuevo}" ${auto}>${botonTxt}</button>` : "")}
      ${todos.length ? `<div class="barra-col">
        <div class="chips filtros-col" role="radiogroup" aria-label="Filter">${FILTROS.map(([k, v]) => `<label class="chip"><input type="radio" name="fc" value="${k}" ${filtroCol === k ? "checked" : ""}><span>${v} <small>${todos.filter(pasa[k]).length}</small></span></label>`).join("")}</div>
        <label class="orden-col">Sort by <select id="orden-col">${ORDENES.map(([k, v]) => `<option value="${k}" ${ordenCol === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      </div>` : ""}
      <div class="rejilla rejilla--4">${items.map((i) => itemCard(i, owner)).join("") ||
        (todos.length ? vacio("Nothing matches this filter.", `<button type="button" class="boton boton--s" onclick="this.closest('.seccion').querySelector('.filtros-col input[value=all]').click()">Show all</button>`)
          : vacio(mio ? "Nothing here yet. Start your collection!" : "Nothing here yet.", mio ? `<button type="button" class="boton" data-add="${tipoNuevo}">${botonTxt}</button>` : ""))}</div>
    </section>`;
  };
}
paginas.albumes = perfilPagina("albums", coleccion(["album", "ep"], "All My Albums And EP", "album", "+ Add album or EP"));
paginas.sencillos = perfilPagina("singles", coleccion(["single"], "All My Singles", "single", "+ Add single"));

paginas.playlists = perfilPagina("playlist", ({ owner, mio }) => `
  <section class="seccion">${titulo("All My Playlist", mio ? `<span class="titulo-acciones">${spotifyBotonesHTML()}<a class="boton boton--s" href="crear-lista.html">+ Create list</a></span>` : "")}
    <div class="playlists">${owner.lists.map((l) => `
      <article class="playlist">
        ${listCard(l, owner, { noAuthor: true })}
        <div>
          ${l.spotify ? `<p class="de-spotify">${ICONO_SPOTIFY} Synced from Spotify${l.spotify.url ? ` · <a href="${esc(l.spotify.url)}" target="_blank" rel="noopener">Open in Spotify</a>` : ""}</p>` : ""}
          ${tagsHTML(l)}
          <p class="resena__texto">${esc(l.desc || "No description.")}</p>
          <p class="tarjeta__sub">${l.entries.slice(0, 4).map((e) => esc(e.title)).join(" · ")}${l.entries.length > 4 ? " …" : ""}</p>
          ${mio ? `<p class="acciones-lista"><a href="crear-lista.html#edit-${l.id}" class="enlace">Edit</a></p>` : ""}
        </div>
      </article>`).join("") || vacio(mio ? "You haven't made any lists yet." : "No lists yet.", mio ? `<a class="boton" href="crear-lista.html">Create your first list</a>${spotifyDisponible() && !spotifyConectado() ? ` <button type="button" class="boton boton--spotify" data-spotify="conectar">${ICONO_SPOTIFY} Import from Spotify</button>` : ""}` : "")}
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
