// POST /api/olvide — "He olvidado mi contraseña": envía un email con un enlace para crear una nueva { email }
import { ruta, sql, enviar, cuerpo, hayEmail, enviarEmail, origenWeb, nuevoTokenReset, hashToken } from "./_lib.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default ruta(["POST"], async (req, res) => {
  if (!hayEmail()) return enviar(res, 503, { error: "Password reset emails aren't set up on this website yet.", sinEmail: true });
  const email = String(cuerpo(req).email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return enviar(res, 400, { error: "Enter a valid email." });

  const r = await sql()`SELECT username, email, reset_enviado FROM perfiles WHERE lower(email) = ${email} LIMIT 1`;
  // Respondemos lo mismo exista o no la cuenta, y como mucho un email por minuto
  if (!r.length) return enviar(res, 200, { ok: true });
  if (r[0].reset_enviado && Date.now() - new Date(r[0].reset_enviado).getTime() < 60_000) return enviar(res, 200, { ok: true });

  const token = nuevoTokenReset();
  await sql()`UPDATE perfiles SET reset_hash = ${hashToken(token)}, reset_expira = now() + interval '1 hour', reset_enviado = now() WHERE username = ${r[0].username}`;
  const enlace = origenWeb(req) + "/acceso.html#reset-" + token;
  const nombre = r[0].username;
  await enviarEmail({
    para: r[0].email,
    asunto: "Reset your Sound.ry password",
    texto: `Hi ${nombre},\n\nSomeone asked to reset the password of your Sound.ry account. To choose a new password, open this link (it works once and expires in 1 hour):\n\n${enlace}\n\nIf it wasn't you, ignore this email: your password won't change.\n\n— Sound.ry`,
    html: `<div style="font-family:Arial,sans-serif;background:#023e8a;padding:32px;color:#ffffff">
      <div style="max-width:480px;margin:auto;background:#03045e;border-radius:14px;padding:28px">
        <h1 style="margin:0 0 16px;color:#caf0f8;font-size:26px;letter-spacing:1px">SOUND.RY</h1>
        <p style="font-size:16px;line-height:1.5">Hi <b>${esc(nombre)}</b>,</p>
        <p style="font-size:16px;line-height:1.5">Someone asked to reset the password of your Sound.ry account. Click the button to choose a new one:</p>
        <p style="text-align:center;margin:28px 0"><a href="${esc(enlace)}" style="background:#48cae4;color:#023e8a;text-decoration:none;padding:14px 26px;border-radius:8px;font-size:17px;font-weight:bold;display:inline-block">Choose a new password</a></p>
        <p style="font-size:13px;line-height:1.5;color:#caf0f8">The link works once and expires in 1 hour. If it wasn't you, ignore this email: your password won't change.</p>
        <p style="font-size:12px;line-height:1.5;color:#90b4d8;word-break:break-all">If the button doesn't work, copy this link: ${esc(enlace)}</p>
      </div></div>`,
  });
  enviar(res, 200, { ok: true });
});
