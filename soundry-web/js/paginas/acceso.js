/* =========================================================
   Sound.ry — portada y acceso
   Portada (Get Started) y Log in / Sign up / recuperar contraseña.
   ========================================================= */
"use strict";
/* =========================================================
   Páginas
   ========================================================= */
const paginas = {};

/* --- Landing --- */
paginas.landing = () => {
  const u = me();
  const b = $("#empezar");
  if (u) { b.textContent = "Continue as " + u.name; b.href = "inicio.html"; }
};

/* --- Acceso: registro, inicio de sesión y recuperar contraseña --- */
const OJO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const OJO_NO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.9 17.9A10.8 10.8 0 0 1 12 19C5 19 1 12 1 12a19.8 19.8 0 0 1 5.1-5.9M9.9 5.2A10 10 0 0 1 12 5c7 0 11 7 11 7a19.6 19.6 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M1 1l22 22"/></svg>';
// Campo de contraseña con botón para ver / ocultar lo que se escribe
const campoPass = (id, label, autocomplete, ayuda = "") => `
  <div class="campo"><label for="${id}">${label}</label>
    <div class="campo-pass"><input id="${id}" type="password" autocomplete="${autocomplete}" required>
      <button type="button" class="ver-pass" data-para="${id}" aria-label="Show password" title="Show password">${OJO}</button></div>${ayuda}</div>`;
function activarOjos(raiz) {
  $$(".ver-pass", raiz).forEach((b) => (b.onclick = () => {
    const i = $("#" + b.dataset.para);
    const ver = i.type === "password";
    i.type = ver ? "text" : "password";
    b.innerHTML = ver ? OJO_NO : OJO;
    b.setAttribute("aria-label", ver ? "Hide password" : "Show password");
    b.title = b.getAttribute("aria-label");
    i.focus();
  }));
}

paginas.acceso = () => {
  const u = me();
  const caja = $("#acceso");
  if (u) {
    caja.innerHTML = `<div class="acceso-ya">
      ${avatarHTML(u, "l")}
      <h1>You're logged in as ${esc(u.name)}</h1>
      <div class="fila-botones"><a href="perfil.html" class="boton">Go to my profile</a><button type="button" class="boton boton--gris" id="salir">Log out</button></div>
    </div>`;
    $("#salir").onclick = () => cerrarSesion();
    return;
  }
  const tokenReset = location.hash.startsWith("#reset-") ? location.hash.slice(7) : "";
  const modo = location.hash === "#signup" ? "signup" : location.hash === "#forgot" ? "forgot" : tokenReset ? "reset" : "login";
  caja.innerHTML = `
    <div class="pestanas" role="tablist">
      <a href="#login" role="tab" class="${modo !== "signup" ? "activo" : ""}">Log in</a>
      <a href="#signup" role="tab" class="${modo === "signup" ? "activo" : ""}">Sign up</a>
    </div>
    ${modo === "login" ? `
    <form id="f-login" novalidate>
      <h1>Welcome back</h1>
      <div class="campo"><label for="l-user">Username or email</label><input id="l-user" autocomplete="username" required></div>
      ${campoPass("l-pass", "Password", "current-password")}
      <p class="olvido"><a href="#forgot">Forgot your password?</a></p>
      <p class="error" hidden></p>
      <button class="boton boton--ancho" type="submit">Log in</button>
      <p class="pista">No account yet? <a href="#signup">Create one</a></p>
      ${REMOTO ? "" : `<p class="pista pista--demo">Demo accounts: <b>lucia</b>, <b>marcos</b> or <b>ana</b>, password <b>demo1234</b></p>`}
    </form>` : modo === "forgot" ? `
    <form id="f-forgot" novalidate>
      <h1>Forgot your password?</h1>
      <p class="pista pista--izq">Enter the email of your account and we'll send you a link to choose a new password.</p>
      <div class="campo"><label for="f-email">Email</label><input id="f-email" type="email" autocomplete="email" required></div>
      <p class="error" hidden></p>
      <button class="boton boton--ancho" type="submit">Send me the link</button>
      <p class="pista"><a href="#login">Back to log in</a></p>
    </form>` : modo === "reset" ? `
    <form id="f-reset" novalidate>
      <h1>Choose a new password</h1>
      ${campoPass("n-pass", "New password", "new-password", '<small class="estado-campo">At least 6 characters.</small>')}
      ${campoPass("n-pass2", "Repeat new password", "new-password")}
      <p class="error" hidden></p>
      <button class="boton boton--ancho" type="submit">Change password</button>
      <p class="pista"><a href="#forgot">Ask for a new link</a></p>
    </form>` : `
    <form id="f-signup" novalidate>
      <h1>Create your account</h1>
      <div class="campo"><label for="s-user">Username</label><input id="s-user" autocomplete="username" maxlength="20" required><small class="estado-campo" id="estado-user">3–20 characters: lowercase letters, numbers or hyphens.</small></div>
      <div class="campo"><label for="s-email">Email</label><input id="s-email" type="email" autocomplete="email" required><small class="estado-campo" id="estado-email"></small></div>
      ${campoPass("s-pass", "Password", "new-password", '<small class="estado-campo" id="estado-pass">At least 6 characters.</small>')}
      ${campoPass("s-pass2", "Repeat password", "new-password", '<small class="estado-campo" id="estado-pass2"></small>')}
      <p class="error" hidden></p>
      <button class="boton boton--ancho" type="submit" disabled>Sign up</button>
      <p class="pista">Already have an account? <a href="#login">Log in</a></p>
    </form>`}`;
  activarOjos(caja);

  const irA = () => {
    const destino = DB.next || "perfil.html";
    DB.next = null;
    guardarLocal();
    location.href = destino;
  };
  const entrar = (user) => {
    DB.session = user.id;
    guardarLocal();
    irA();
  };
  const textoBoton = { "f-login": "Log in", "f-signup": "Sign up", "f-forgot": "Send me the link", "f-reset": "Change password" };
  const ocupado = (form, si) => { const b = $("button[type=submit]", form); b.disabled = si; b.textContent = si ? "One moment…" : textoBoton[form.id]; };
  const fallo = (form, msg) => { const e = $(".error", form); e.textContent = msg; e.hidden = false; };

  // --- Log in ---
  const fl = $("#f-login");
  if (fl) fl.onsubmit = async (e) => {
    e.preventDefault();
    const id = $("#l-user").value.trim().toLowerCase(), pass = $("#l-pass").value;
    if (!id || !pass) return fallo(fl, "Fill in both fields.");
    if (REMOTO) {
      ocupado(fl, true);
      try { const r = await api("login", { method: "POST", body: { usuario: id, password: pass } }); ocupado(fl, false); return entrar(aplicarSesion(r)); }
      catch (er) { ocupado(fl, false); return fallo(fl, er.message); }
    }
    const user = DB.users[id] || usuarios().find((x) => (x.email || "").toLowerCase() === id);
    if (!user || user.hash !== hash(user.salt + pass)) return fallo(fl, "Wrong username or password.");
    entrar(user);
  };

  // --- He olvidado mi contraseña: pedir el email con el enlace ---
  const ff = $("#f-forgot");
  if (ff) ff.onsubmit = async (e) => {
    e.preventDefault();
    const email = $("#f-email").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fallo(ff, "Enter a valid email.");
    if (!REMOTO) return fallo(ff, "Password reset emails only work on the published website (Netlify), not when you open the files on your computer.");
    ocupado(ff, true);
    try {
      await api("olvide", { method: "POST", body: { email } });
      ff.innerHTML = `<h1>Check your inbox</h1>
        <p class="pista pista--izq">If there's a Sound.ry account with <b>${esc(email)}</b>, we've sent it a link to choose a new password. It expires in 1 hour.</p>
        <p class="pista pista--izq">Can't find it? Look in your spam folder, or wait a minute and <a href="#forgot" id="otra-vez">try again</a>.</p>
        <p class="pista"><a href="#login">Back to log in</a></p>`;
      const o = $("#otra-vez"); if (o) o.onclick = (ev) => { ev.preventDefault(); render(); };
    } catch (er) {
      ocupado(ff, false);
      fallo(ff, er.datos && er.datos.sinEmail ? "Password reset emails aren't set up on this website yet (the site owner has to connect Brevo)." : er.message);
    }
  };

  // --- Enlace del email: poner la contraseña nueva ---
  const fn = $("#f-reset");
  if (fn) fn.onsubmit = async (e) => {
    e.preventDefault();
    const p1 = $("#n-pass").value, p2 = $("#n-pass2").value;
    if (p1.length < 6) return fallo(fn, "Password must have at least 6 characters.");
    if (p1 !== p2) return fallo(fn, "Passwords don't match.");
    if (!REMOTO) return fallo(fn, "Open this link on the published website.");
    ocupado(fn, true);
    try {
      const r = await api("restablecer", { method: "POST", body: { token: tokenReset, password: p1 } });
      history.replaceState(null, "", location.pathname); // quitar el enlace de la barra de direcciones
      toast("Password changed");
      entrar(aplicarSesion(r));
    } catch (er) { ocupado(fn, false); fallo(fn, er.message); }
  };

  // --- Sign up: comprobaciones en directo ---
  const fs = $("#f-signup");
  if (fs) {
    const estado = { user: false, email: false, pass: false, pass2: false };
    const marcar = (campo, ok, texto) => {
      estado[campo] = ok === true;
      const el = $("#estado-" + campo);
      el.textContent = texto;
      el.className = "estado-campo" + (ok === true ? " ok" : ok === false ? " mal" : "");
      $("#s-" + (campo === "user" ? "user" : campo)).classList.toggle("invalido", ok === false);
      $("button[type=submit]", fs).disabled = !Object.values(estado).every(Boolean);
    };
    // ¿Está libre? Local: mirar los datos; base de datos: preguntar al servidor
    const libre = async (tipo, valor) => {
      if (!REMOTO) return tipo === "username" ? !DB.users[valor] : !usuarios().some((x) => (x.email || "").toLowerCase() === valor);
      const r = await api("disponible?" + tipo + "=" + encodeURIComponent(valor));
      return r[tipo];
    };
    const comprobador = (campo, tipo, validar) => {
      let t = null, seq = 0;
      return () => {
        clearTimeout(t);
        const valor = (campo === "user" ? $("#s-user") : $("#s-email")).value.trim().toLowerCase();
        const err = validar(valor);
        if (err) return marcar(campo, valor ? false : null, err);
        marcar(campo, null, "Checking…");
        const mio = ++seq;
        t = setTimeout(async () => {
          try {
            const ok = await libre(tipo, valor);
            if (mio !== seq) return;
            if (ok) marcar(campo, true, campo === "user" ? "✓ Available" : "✓ OK");
            else marcar(campo, false, campo === "user" ? "✗ That username is taken. Try another one." : "✗ There's already an account with this email. Log in instead.");
          } catch (e) { if (mio === seq) marcar(campo, null, "Couldn't check right now."); estado[campo] = true; $("button[type=submit]", fs).disabled = !Object.values(estado).every(Boolean); }
        }, 350);
      };
    };
    const vUser = comprobador("user", "username", (v) => !v ? "3–20 characters: lowercase letters, numbers or hyphens." : /[A-Z]/.test($("#s-user").value) ? "Use lowercase letters only." : !/^[a-z0-9-]+$/.test(v) ? "Only lowercase letters, numbers and hyphens (-)." : v.length < 3 ? "At least 3 characters." : "");
    const vEmail = comprobador("email", "email", (v) => !v ? "" : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email." : "");
    const vPass = () => {
      const p1 = $("#s-pass").value, p2 = $("#s-pass2").value;
      marcar("pass", p1 ? p1.length >= 6 : null, !p1 ? "At least 6 characters." : p1.length >= 6 ? "✓ OK" : `At least 6 characters (${p1.length}/6).`);
      marcar("pass2", p2 ? p1 === p2 : null, !p2 ? "" : p1 === p2 ? "✓ Passwords match" : "✗ Passwords don't match.");
    };
    $("#s-user").addEventListener("input", vUser);
    $("#s-email").addEventListener("input", vEmail);
    $("#s-pass").addEventListener("input", vPass);
    $("#s-pass2").addEventListener("input", vPass);

    fs.onsubmit = async (e) => {
      e.preventDefault();
      if (!Object.values(estado).every(Boolean)) return;
      const name = $("#s-user").value.trim().toLowerCase();
      const email = $("#s-email").value.trim();
      const p1 = $("#s-pass").value;
      if (!DB.next) DB.next = "perfil-albumes.html";
      if (REMOTO) {
        ocupado(fs, true);
        try { const r = await api("registro", { method: "POST", body: { username: name, email, password: p1 } }); ocupado(fs, false); return entrar(aplicarSesion(r)); }
        catch (er) {
          ocupado(fs, false);
          if (/username/i.test(er.message)) marcar("user", false, "✗ " + er.message);
          if (/email/i.test(er.message)) marcar("email", false, "✗ " + er.message);
          return fallo(fs, er.message);
        }
      }
      if (DB.users[name]) return marcar("user", false, "✗ That username is taken. Try another one.");
      if (usuarios().some((x) => (x.email || "").toLowerCase() === email.toLowerCase())) return marcar("email", false, "✗ There's already an account with this email. Log in instead.");
      const salt = rid();
      const user = { id: name, name, email, salt, hash: hash(salt + p1), avatar: null, bio: "", joined: now(), items: [], ranking: [], lists: [], follows: [], activity: [] };
      log(user, "Joined sound.ry");
      DB.users[name] = user;
      entrar(user);
    };
  }
};
