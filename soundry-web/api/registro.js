// POST /api/registro — crear cuenta { username, email, password }
import { ruta, sql, enviar, cifrarPassword, crearToken, cuerpo, datosIniciales, fila } from "./_lib.js";

export default ruta(["POST"], async (req, res) => {
  const b = cuerpo(req);
  const username = String(b.username || "").trim().toLowerCase();
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (!/^[a-z0-9-]{3,20}$/.test(username)) return enviar(res, 400, { error: "Username: 3–20 lowercase letters, numbers or hyphens." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return enviar(res, 400, { error: "Enter a valid email." });
  if (password.length < 6) return enviar(res, 400, { error: "Password must have at least 6 characters." });
  const q = sql();
  const ya = await q`SELECT username, email FROM perfiles WHERE username = ${username} OR lower(email) = ${email}`;
  if (ya.some((r) => r.username === username)) return enviar(res, 409, { error: "That username is taken." });
  if (ya.length) return enviar(res, 409, { error: "There's already an account with that email." });
  const r = await q`INSERT INTO perfiles (username, email, pass_hash, data)
    VALUES (${username}, ${email}, ${cifrarPassword(password)}, ${JSON.stringify(datosIniciales(username))}::jsonb)
    RETURNING username, data, updated_at`;
  enviar(res, 201, { token: crearToken(username), email, perfil: fila(r[0]) });
});
