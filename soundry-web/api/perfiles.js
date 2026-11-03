// GET /api/perfiles — todos los perfiles públicos (sin emails ni contraseñas)
import { ruta, sql, enviar, fila } from "./_lib.js";

export default ruta(["GET"], async (req, res) => {
  const r = await sql()`SELECT username, data, updated_at FROM perfiles ORDER BY creado`;
  enviar(res, 200, { perfiles: r.map(fila) });
});
