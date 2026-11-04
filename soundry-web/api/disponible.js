// GET /api/disponible?username=...&email=... — ¿están libres? (para avisar mientras se rellena Sign up)
import { ruta, sql, enviar } from "./_lib.js";

export default ruta(["GET"], async (req, res) => {
  const q = new URL(req.url || "/", "http://x").searchParams;
  const username = (q.get("username") || "").trim().toLowerCase();
  const email = (q.get("email") || "").trim().toLowerCase();
  const out = { username: null, email: null };
  if (username) out.username = !(await sql()`SELECT 1 FROM perfiles WHERE username = ${username}`).length;
  if (email) out.email = !(await sql()`SELECT 1 FROM perfiles WHERE lower(email) = ${email}`).length;
  enviar(res, 200, out);
});
