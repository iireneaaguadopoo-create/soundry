/* =========================================================
   Sound.ry — listas y miembros
   Listas (con buscador y etiquetas), Members y crear/editar lista.
   ========================================================= */
"use strict";
/* --- Listas --- */
let buscaLista = "";
paginas.listas = () => {
  const todas = [];
  usuarios().forEach((u) => u.lists.forEach((l) => todas.push([l, u])));
  todas.sort((a, b) => b[0].entries.length - a[0].entries.length || b[0].created.localeCompare(a[0].created));
  const tagActivo = location.hash.startsWith("#tag-") ? location.hash.slice(5) : "";
  const bl = $("#buscar-lista");
  if (bl && !bl.dataset.listo) { bl.dataset.listo = "1"; bl.oninput = () => { buscaLista = norm(bl.value); render(); }; }
  // Etiquetas más usadas
  const cuenta = new Map();
  todas.forEach(([l]) => tagsDe(l).forEach((t) => { const k = slugTag(t); if (!cuenta.has(k)) cuenta.set(k, [t, 0]); cuenta.get(k)[1]++; }));
  const top = [...cuenta.entries()].sort((a, b) => b[1][1] - a[1][1]).slice(0, 12);
  $("#tags-listas").innerHTML = top.length ? `<a href="#" class="chip-tag ${tagActivo ? "" : "activo"}">All</a>` + top.map(([k, [t, n]]) => `<a href="#tag-${k}" class="chip-tag ${k === tagActivo ? "activo" : ""}">#${esc(t)} <small>${n}</small></a>`).join("") : "";
  const filtrando = !!(tagActivo || buscaLista);
  let lista = todas;
  if (tagActivo) lista = lista.filter(([l]) => tagsDe(l).some((t) => slugTag(t) === tagActivo));
  if (buscaLista) lista = lista.filter(([l, u]) => norm([l.name, l.desc, l.tags, u.name, ...l.entries.map((e) => e.title + " " + e.artist)].join(" ")).includes(buscaLista));
  const verTodas = location.hash === "#all" || filtrando;
  $("#titulo-listas").textContent = tagActivo ? `Lists tagged #${(cuenta.get(tagActivo) || [tagActivo])[0]}` : buscaLista ? "Search results" : "Popular this week";
  $("#ver-mas").hidden = filtrando;
  $("#ver-mas").textContent = verTodas ? "Less" : "More";
  $("#ver-mas").href = verTodas ? "#top" : "#all";
  $("#listas-populares").innerHTML = (verTodas ? lista : lista.slice(0, 6)).map(([l, u]) => listCard(l, u)).join("") ||
    (filtrando ? vacio("No lists match your search.", `<a class="boton boton--s" href="#" id="limpiar-filtro">Clear filters</a>`) : vacio("No lists yet. Be the first!"));
  const lf = $("#limpiar-filtro");
  if (lf) lf.onclick = (e) => { e.preventDefault(); buscaLista = ""; if (bl) bl.value = ""; location.hash = ""; render(); };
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
