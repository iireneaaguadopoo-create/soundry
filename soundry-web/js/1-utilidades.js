/* =========================================================
   Sound.ry — utilidades e interfaz básica
   Atajos ($, esc…), avisos (toast), ventanas (modal), confirmación
   de borrado y redimensionar imágenes. Lo usa todo lo demás.
   ========================================================= */
"use strict";
/* ---------- Utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();
const PAGE = document.body.dataset.page || "";
const VERSION = "10";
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

/* ---------- Toast ---------- */
function toast(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("visible");
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove("visible"), 2600);
}

// Aviso con botón "Undo" (por ejemplo, tras borrar algo)
function toastDeshacer(msg, alDeshacer) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = `<span>${esc(msg)}</span> <button type="button" class="toast__deshacer">Undo</button>`;
  t.classList.add("visible", "toast--accion");
  clearTimeout(t._t);
  const cerrar = () => { t.classList.remove("visible", "toast--accion"); };
  $(".toast__deshacer", t).onclick = () => { clearTimeout(t._t); cerrar(); alDeshacer(); toast("Restored"); };
  t._t = setTimeout(cerrar, 7000);
}

// Ventana "¿Seguro?" que va por encima de cualquier otra. Devuelve true si se confirma.
function confirmar({ titulo, texto, boton = "Delete" }) {
  return new Promise((resolver) => {
    const fondo = document.createElement("div");
    fondo.className = "confirmar-fondo";
    fondo.innerHTML = `<div class="confirmar" role="alertdialog" aria-modal="true" aria-labelledby="confirmar-titulo">
      <h2 id="confirmar-titulo">${esc(titulo)}</h2>
      <p>${texto}</p>
      <div class="modal-acciones"><span class="flex"></span>
        <button type="button" class="boton boton--gris" data-r="0">Cancel</button>
        <button type="button" class="boton boton--peligro" data-r="1">${esc(boton)}</button>
      </div></div>`;
    const fin = (r) => { document.removeEventListener("keydown", tecla, true); fondo.remove(); resolver(r); };
    const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); fin(false); } };
    document.addEventListener("keydown", tecla, true);
    fondo.addEventListener("mousedown", (e) => { if (e.target === fondo) fin(false); });
    $$("[data-r]", fondo).forEach((b) => (b.onclick = () => fin(b.dataset.r === "1")));
    document.body.appendChild(fondo);
    $("[data-r='0']", fondo).focus();
  });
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
