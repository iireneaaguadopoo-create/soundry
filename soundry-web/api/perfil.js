// PUT /api/perfil — guardar MI perfil { data }. Cada persona solo puede modificar el suyo.
import { ruta, sql, enviar, leerToken, cuerpo } from "./_lib.js";

export default ruta(["PUT"], async (req, res) => {
  const u = leerToken(req);
  if (!u) return enviar(res, 401, { error: "Not logged in" });
  const d = cuerpo(req).data;
  if (!d || typeof d !== "object" || Array.isArray(d)) return enviar(res, 400, { error: "Missing data" });
  delete d.email; delete d.hash; delete d.salt; delete d.uid; delete d.pass_hash; delete d.recHash; delete d.recSalt; delete d.recovery_hash;
  d.id = u; d.name = u;
  const texto = JSON.stringify(d);
  if (texto.length > 3_500_000) return enviar(res, 413, { error: "Profile too big (too many uploaded images)." });
  const r = await sql()`UPDATE perfiles SET data = ${texto}::jsonb, updated_at = now() WHERE username = ${u} RETURNING updated_at`;
  if (!r.length) return enviar(res, 404, { error: "Account not found" });
  enviar(res, 200, { ok: true, updated_at: r[0].updated_at });
});
