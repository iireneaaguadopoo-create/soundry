/* =========================================================
   Sound.ry — arranque
   Decide el modo (local o base de datos), comprueba la sesión y pinta la página.
   ========================================================= */
"use strict";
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
    return { remoto: false, aviso: d.baseDeDatos ? "The database returned an error: " + (d.error || "") : "This website isn't connected to its database yet, so for now everything is saved only in this browser." };
  } catch (e) { return { remoto: false }; }
}
function avisoModo(texto) {
  const d = document.createElement("div");
  d.className = "aviso-conexion";
  d.innerHTML = `<p>${esc(texto)}</p><button type="button" aria-label="Close">×</button>`;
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
    spotifyAlArrancar();
  });
} else {
  console.info("[Sound.ry] modo: local (este navegador)");
  render();
  setTimeout(completarPortadas, 300);
  spotifyAlArrancar(); // (en local no hace nada: Spotify necesita la web publicada)
}
window.addEventListener("hashchange", () => { cerrarModal(); render(); window.scrollTo(0, 0); });
// Si otra pestaña cambia los datos, refrescar
window.addEventListener("storage", (e) => { if (e.key === KEY) { DB = cargar() || DB; pintarCabecera(); render(); } });

// App instalable: registra el service worker (solo cuando la web está publicada, no al abrirla como archivo)
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
