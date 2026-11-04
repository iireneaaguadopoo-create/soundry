// Adaptador para Netlify: recibe /api/* y ejecuta las mismas funciones de la carpeta /api
// (escritas al estilo de Vercel, con req y res).
import estado from "../../api/estado.js";
import perfiles from "../../api/perfiles.js";
import registro from "../../api/registro.js";
import login from "../../api/login.js";
import yo from "../../api/yo.js";
import perfil from "../../api/perfil.js";
import disponible from "../../api/disponible.js";
import olvide from "../../api/olvide.js";
import restablecer from "../../api/restablecer.js";

const RUTAS = { estado, perfiles, registro, login, yo, perfil, disponible, olvide, restablecer };

export default async (request) => {
  const url = new URL(request.url);
  const nombre = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  const handler = RUTAS[nombre];
  if (!handler) return Response.json({ error: "Not found" }, { status: 404 });

  const texto = ["POST", "PUT", "PATCH"].includes(request.method) ? await request.text() : "";
  let body;
  if (texto) { try { body = JSON.parse(texto); } catch (e) { body = texto; } }
  const headers = Object.fromEntries(request.headers);
  if (!headers["x-forwarded-proto"]) headers["x-forwarded-proto"] = url.protocol.replace(":", "");
  if (!headers["x-forwarded-host"]) headers["x-forwarded-host"] = url.host;
  const req = { method: request.method, url: url.pathname + url.search, headers, body };

  return new Promise((resolve) => {
    const cabeceras = {};
    let codigo = 200;
    const res = {
      setHeader(k, v) { cabeceras[k] = v; },
      status(n) { codigo = n; return res; },
      json(obj) { resolve(new Response(JSON.stringify(obj), { status: codigo, headers: { ...cabeceras, "Content-Type": "application/json" } })); },
    };
    Promise.resolve(handler(req, res)).catch((e) => resolve(Response.json({ error: String((e && e.message) || e) }, { status: 500 })));
  });
};

export const config = { path: "/api/*" };
