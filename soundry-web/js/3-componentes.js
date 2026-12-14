/* =========================================================
   Sound.ry — piezas de interfaz
   Portadas, avatares, estrellas, tarjetas, reseñas con likes y
   respuestas, afinidad musical entre usuarios y tarjetas de listas.
   ========================================================= */
"use strict";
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
  const enganchar = () => $$(".borrar-resp", lista).forEach((b) => (b.onclick = async () => {
    if (!(await confirmar({ titulo: "Delete your reply?", texto: "Other people won't see it anymore." }))) return;
    const yo = me();
    const pos = (yo.replies || []).findIndex((r) => r.id === b.dataset.id);
    const [copia] = yo.replies.splice(pos, 1);
    guardar(); lista.innerHTML = pintarRespuestas(); enganchar(); render();
    toastDeshacer("Reply deleted", () => {
      yo.replies.splice(Math.min(pos, yo.replies.length), 0, copia);
      guardar(); if ($(".respuestas")) { lista.innerHTML = pintarRespuestas(); enganchar(); } render();
    });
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

const slugTag = (t) => norm(t).replace(/\s+/g, "-");
const tagsDe = (list) => (list.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
const tagsHTML = (list) => tagsDe(list).length ? `<p class="tags">${tagsDe(list).map((t) => `<a href="listas.html#tag-${slugTag(t)}">#${esc(t)}</a>`).join(" ")}</p>` : "";

function listCard(list, owner, opts = {}) {
  return `<button type="button" class="lista-card" data-list="${list.id}" data-owner="${owner.id}">
    ${pilaHTML(list)}
    ${opts.noAuthor ? "" : `<span class="autor">${avatarHTML(owner, "xs")}${esc(owner.name)}</span>`}
    <span class="lista-card__nombre">${esc(list.name)}</span>
    <span class="tarjeta__sub">${list.entries.length} ${list.entries.length === 1 ? "entry" : "entries"}${tagsDe(list).length ? " · " + tagsDe(list).slice(0, 3).map((t) => "#" + esc(t)).join(" ") : ""}</span>
  </button>`;
}

function vacio(texto, boton = "") {
  return `<div class="vacio"><p>${texto}</p>${boton}</div>`;
}
