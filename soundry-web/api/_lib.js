// Utilidades compartidas por las funciones de la API (los archivos que empiezan por _ no son rutas).
import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";
import EJEMPLOS from "./_ejemplos.js";

// Vercel + Neon pone DATABASE_URL; en Netlify la pones tú (o NETLIFY_DB_URL si usas Netlify Database)
const URL_DB = (process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NETLIFY_DB_URL || process.env.NETLIFY_DATABASE_URL || "").trim();
export const hayBaseDeDatos = !!URL_DB;

let _sql = null;
export function sql() {
  if (!_sql) _sql = neon(URL_DB);
  return _sql;
}

// Crea la tabla la primera vez y mete los perfiles de ejemplo si está vacía
let _preparada = null;
export function prepararBaseDeDatos() {
  if (!_preparada) {
    _preparada = (async () => {
      const q = sql();
      await q`CREATE TABLE IF NOT EXISTS perfiles (
        username   text PRIMARY KEY CHECK (username ~ '^[a-z0-9-]{3,20}$'),
        email      text UNIQUE,
        pass_hash  text,
        data       jsonb NOT NULL DEFAULT '{}'::jsonb,
        creado     timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`;
      await q`ALTER TABLE perfiles ADD COLUMN IF NOT EXISTS reset_hash text`;
      await q`ALTER TABLE perfiles ADD COLUMN IF NOT EXISTS reset_expira timestamptz`;
      await q`ALTER TABLE perfiles ADD COLUMN IF NOT EXISTS reset_enviado timestamptz`;
      const filas = await q`SELECT count(*)::int AS n FROM perfiles`;
      if (filas[0].n === 0) {
        for (const p of EJEMPLOS) {
          await q`INSERT INTO perfiles (username, data) VALUES (${p.username}, ${JSON.stringify(p.data)}::jsonb) ON CONFLICT (username) DO NOTHING`;
        }
      }
    })().catch((e) => { _preparada = null; throw e; });
  }
  return _preparada;
}

// --- Contraseñas (scrypt con sal) ---
export function cifrarPassword(password) {
  const sal = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(password, sal, 32).toString("hex");
  return sal + ":" + h;
}
export function comprobarPassword(password, guardado) {
  if (!guardado || !guardado.includes(":")) return false;
  const [sal, h] = guardado.split(":");
  const a = Buffer.from(h, "hex");
  const b = crypto.scryptSync(password, sal, 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// --- Recuperar contraseña por email ---
export const hashToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
export const nuevoTokenReset = () => crypto.randomBytes(24).toString("hex");

// Dirección pública de la web (para el enlace del email)
export function origenWeb(req) {
  const fija = process.env.SITE_URL || process.env.URL; // Netlify pone URL automáticamente
  if (fija) return fija.replace(/\/$/, "");
  const h = req.headers || {};
  const host = h["x-forwarded-host"] || h.host;
  const proto = (h["x-forwarded-proto"] || "https").split(",")[0];
  return proto + "://" + host;
}

// Envío de emails con Brevo (https://www.brevo.com)
export const hayEmail = () => !!(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
export async function enviarEmail({ para, asunto, html, texto }) {
  const r = await fetch(process.env.BREVO_API_URL || "https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY.trim(), "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: process.env.EMAIL_FROM_NAME || "Sound.ry", email: process.env.EMAIL_FROM.trim() },
      to: [{ email: para }],
      subject: asunto,
      htmlContent: html,
      textContent: texto,
    }),
  });
  if (!r.ok) {
    let detalle = "";
    try { detalle = (await r.json()).message || ""; } catch (e) { /* nada */ }
    throw new Error("Brevo " + r.status + (detalle ? ": " + detalle : ""));
  }
}

// --- Sesiones: token firmado (válido 30 días) ---
const SECRETO = process.env.AUTH_SECRET || crypto.createHash("sha256").update("soundry:" + URL_DB).digest("hex");
const b64 = (s) => Buffer.from(s).toString("base64url");
const firmar = (s) => crypto.createHmac("sha256", SECRETO).update(s).digest("base64url");
export function crearToken(username) {
  const cuerpo = b64(JSON.stringify({ u: username, exp: Date.now() + 30 * 864e5 }));
  return cuerpo + "." + firmar(cuerpo);
}
export function leerToken(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!m) return null;
  const [cuerpo, firma] = m[1].split(".");
  if (!cuerpo || !firma) return null;
  const esperada = firmar(cuerpo);
  if (firma.length !== esperada.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) return null;
  try {
    const d = JSON.parse(Buffer.from(cuerpo, "base64url").toString());
    return d.exp > Date.now() ? d.u : null;
  } catch (e) { return null; }
}

// --- Respuestas ---
export function cuerpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (e) { return {}; }
}
export function enviar(res, status, datos) {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(datos);
}
// Envuelve cada función: comprueba método, prepara la base de datos y captura errores
export function ruta(metodos, fn) {
  return async (req, res) => {
    if (!metodos.includes(req.method)) return enviar(res, 405, { error: "Method not allowed" });
    if (!hayBaseDeDatos) return enviar(res, 503, { error: "No database connected", sinBaseDeDatos: true });
    try {
      await prepararBaseDeDatos();
      await fn(req, res);
    } catch (e) {
      console.error(e);
      enviar(res, 500, { error: "Server error: " + (e.message || e) });
    }
  };
}

export const fila = (r) => ({ username: r.username, data: r.data, updated_at: r.updated_at });
export function datosIniciales(username) {
  const ahora = new Date().toISOString();
  return { id: username, name: username, avatar: null, bio: "", joined: ahora, items: [], ranking: [], lists: [], follows: [], activity: [{ text: "Joined sound.ry", date: ahora }] };
}
