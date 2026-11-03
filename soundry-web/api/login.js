// POST /api/login — iniciar sesión { usuario (username o email), password }
import { ruta, sql, enviar, comprobarPassword, crearToken, cuerpo, fila } from "./_lib.js";

export default ruta(["POST"], async (req, res) => {
  const b = cuerpo(req);
  const id = String(b.usuario || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (!id || !password) return enviar(res, 400, { error: "Fill in both fields." });
  const r = await sql()`SELECT username, email, pass_hash, data, updated_at FROM perfiles WHERE username = ${id} OR lower(email) = ${id} LIMIT 1`;
  if (!r.length || !comprobarPassword(password, r[0].pass_hash)) return enviar(res, 401, { error: "Wrong username or password." });
  enviar(res, 200, { token: crearToken(r[0].username), email: r[0].email, perfil: fila(r[0]) });
});
