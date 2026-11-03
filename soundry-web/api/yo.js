// GET /api/yo — ¿quién soy? (comprueba el token guardado)
import { ruta, sql, enviar, leerToken, fila } from "./_lib.js";

export default ruta(["GET"], async (req, res) => {
  const u = leerToken(req);
  if (!u) return enviar(res, 401, { error: "Not logged in" });
  const r = await sql()`SELECT username, email, data, updated_at FROM perfiles WHERE username = ${u}`;
  if (!r.length) return enviar(res, 401, { error: "Account not found" });
  enviar(res, 200, { email: r[0].email, perfil: fila(r[0]) });
});
