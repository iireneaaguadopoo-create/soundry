/* =========================================================
   Sound.ry — inicio y explorar
   Página de inicio y buscador de álbumes (Explore).
   ========================================================= */
"use strict";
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
