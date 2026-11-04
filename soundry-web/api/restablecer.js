// POST /api/restablecer — poner contraseña nueva con el enlace del email { token, password }
import { ruta, sql, enviar, cuerpo, hashToken, cifrarPassword, crearToken, fila } from "./_lib.js";

export default ruta(["POST"], async (req, res) => {
  const b = cuerpo(req);
  const token = String(b.token || "");
  const password = String(b.password || "");
  if (!/^[a-f0-9]{48}$/.test(token)) return enviar(res, 400, { error: "This link isn't valid. Ask for a new one." });
  if (password.length < 6) return enviar(res, 400, { error: "Password must have at least 6 characters." });
  const r = await sql()`UPDATE perfiles
    SET pass_hash = ${cifrarPassword(password)}, reset_hash = NULL, reset_expira = NULL, updated_at = now()
    WHERE reset_hash = ${hashToken(token)} AND reset_expira > now()
    RETURNING username, email, data, updated_at`;
  if (!r.length) return enviar(res, 400, { error: "This link has expired or was already used. Ask for a new one." });
  enviar(res, 200, { token: crearToken(r[0].username), email: r[0].email, perfil: fila(r[0]) });
});
