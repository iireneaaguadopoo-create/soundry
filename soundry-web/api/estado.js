// GET /api/estado — ¿está conectada la base de datos?
import { hayBaseDeDatos, prepararBaseDeDatos, sql, enviar } from "./_lib.js";

export default async function handler(req, res) {
  if (!hayBaseDeDatos) return enviar(res, 200, { ok: true, baseDeDatos: false });
  try {
    await prepararBaseDeDatos();
    const r = await sql()`SELECT count(*)::int AS n FROM perfiles`;
    enviar(res, 200, { ok: true, baseDeDatos: true, perfiles: r[0].n });
  } catch (e) {
    enviar(res, 200, { ok: false, baseDeDatos: true, error: String(e.message || e) });
  }
}
