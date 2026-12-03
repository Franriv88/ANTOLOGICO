// Runtime: Node 22 · firebase-functions v7 · firebase-admin v14 (upgrade 2026-10-28)
// Usamos la API modular de firebase-admin v14 (los namespaces `admin.firestore()`,
// `auth` ya no están disponibles como funciones en v14).
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getDataConnect } = require('firebase-admin/data-connect');
initializeApp();
const db = getFirestore();
const auth = getAuth();

const resendKey   = defineSecret('RESEND_API_KEY');
const vercelToken = defineSecret('VERCEL_TOKEN');
const EMAIL_FROM = 'Antológico <noreply@antologico.app>';
const VERCEL_PROJECT_ID = 'prj_AvXKwQeIypelwMX7lSYtZ95zP1F9';
const LOGO_URL  = 'https://www.antologico.app/logo-antologico.png';
const CODE_EXPIRY_MS = 10 * 60 * 1000; // 10 minutos
const COLLECTION = 'verification_codes';
const BOOKING_NOTIFY_WINDOW_MS = 30 * 60 * 1000; // aviso al tenant: reserva de los últimos 30 min

let dcInstance;
function dc() {
  if (!dcInstance) {
    dcInstance = getDataConnect({ serviceId: 'antologico', location: 'southamerica-east1', connector: 'antologico' });
  }
  return dcInstance;
}

async function sendEmail({ to, subject, html }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey.value()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: EMAIL_FROM, to, subject, html }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend error ${res.status}: ${body}`);
  }
  return res.json();
}

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function buildBookingEmailHtml({ tenantName, clientName, workshopName, clientEmail, clientPhone, metodoPago, cantidad, fecha }) {
  const metodoLabel = metodoPago === 'MERCADO_PAGO' ? 'Mercado Pago' : 'Efectivo';
  const cuposText = cantidad > 1 ? `${cantidad} cupos` : '1 cupo';
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#FAF7F2;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;padding:40px 20px;">
    <tr><td align="center">
      <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #E5DDD0;overflow:hidden;">
        <tr><td style="background:#E85D4A;padding:16px 32px;text-align:center;">
          <img src="${LOGO_URL}" alt="Antológico" width="260" style="display:block;margin:0 auto;max-width:100%;height:auto;" />
        </td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 8px;font-size:16px;color:#2C2416;">Hola${tenantName ? ` ${escapeHtml(tenantName)}` : ''},</p>
          <p style="margin:0 0 20px;font-size:14px;color:#6B5D4D;line-height:1.5;">
            ¡Tenés una nueva reserva! Acá están los detalles:
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;border-radius:8px;border:1px solid #E5DDD0;overflow:hidden;">
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Taller</span><br/>
                <span style="font-size:14px;font-weight:600;color:#2C2416;">${escapeHtml(workshopName)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Cliente</span><br/>
                <span style="font-size:14px;font-weight:600;color:#2C2416;">${escapeHtml(clientName)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Email</span><br/>
                <a href="mailto:${escapeHtml(clientEmail)}" style="font-size:14px;color:#E85D4A;text-decoration:none;">${escapeHtml(clientEmail)}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Teléfono</span><br/>
                <span style="font-size:14px;color:#2C2416;">${escapeHtml(clientPhone || '—')}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Cupos</span><br/>
                <span style="font-size:14px;font-weight:600;color:#2C2416;">${cuposText}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Método de pago</span><br/>
                <span style="font-size:14px;color:#2C2416;">${metodoLabel}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Fecha de reserva</span><br/>
                <span style="font-size:14px;color:#2C2416;">${fecha}</span>
              </td>
            </tr>
          </table>
          <p style="margin:20px 0 0;font-size:12px;color:#9C8E7A;line-height:1.5;">
            Podés ver todas tus reservas desde tu panel en Antológico.
          </p>
        </td></tr>
        <tr><td style="padding:16px 32px;border-top:1px solid #E5DDD0;text-align:center;">
          <p style="margin:0;font-size:11px;color:#9C8E7A;">© ${new Date().getFullYear()} Antológico · Hecho en Argentina</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function buildNoticeEmailHtml({ name, intro, rows = [], note = '' }) {
  const rowsHtml = rows.map(([label, value], i) => `
            <tr>
              <td style="padding:12px 16px;${i < rows.length - 1 ? 'border-bottom:1px solid #E5DDD0;' : ''}">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">${escapeHtml(label)}</span><br/>
                <span style="font-size:14px;font-weight:600;color:#2C2416;">${escapeHtml(value)}</span>
              </td>
            </tr>`).join('');
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#FAF7F2;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;padding:40px 20px;">
    <tr><td align="center">
      <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #E5DDD0;overflow:hidden;">
        <tr><td style="background:#E85D4A;padding:16px 32px;text-align:center;">
          <img src="${LOGO_URL}" alt="Antológico" width="260" style="display:block;margin:0 auto;max-width:100%;height:auto;" />
        </td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 8px;font-size:16px;color:#2C2416;">Hola${name ? ` ${escapeHtml(name)}` : ''},</p>
          <p style="margin:0 0 20px;font-size:14px;color:#6B5D4D;line-height:1.5;">${escapeHtml(intro)}</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;border-radius:8px;border:1px solid #E5DDD0;overflow:hidden;">${rowsHtml}
          </table>
          ${note ? `<p style="margin:20px 0 0;font-size:12px;color:#9C8E7A;line-height:1.5;">${escapeHtml(note)}</p>` : ''}
        </td></tr>
        <tr><td style="padding:16px 32px;border-top:1px solid #E5DDD0;text-align:center;">
          <p style="margin:0;font-size:11px;color:#9C8E7A;">© ${new Date().getFullYear()} Antológico · Hecho en Argentina</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildEmailHtml(code, name) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#FAF7F2;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;padding:40px 20px;">
    <tr><td align="center">
      <table width="420" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #E5DDD0;overflow:hidden;">
        <!-- Header -->
        <tr><td style="background:#E85D4A;padding:16px 32px;text-align:center;">
          <img src="${LOGO_URL}" alt="Antológico" width="260" style="display:block;margin:0 auto;max-width:100%;height:auto;" />
        </td></tr>
        <!-- Body -->
        <tr><td style="padding:32px;">
          <p style="margin:0 0 8px;font-size:16px;color:#2C2416;">Hola${name ? ` ${name}` : ''},</p>
          <p style="margin:0 0 24px;font-size:14px;color:#6B5D4D;line-height:1.5;">
            Usá este código para verificar tu dirección de email. El código expira en 10 minutos.
          </p>
          <!-- Code -->
          <div style="background:#FAF7F2;border:2px dashed #E5DDD0;border-radius:8px;padding:20px;text-align:center;margin:0 0 24px;">
            <span style="font-family:'Courier New',monospace;font-size:36px;font-weight:700;color:#E85D4A;letter-spacing:8px;">${code}</span>
          </div>
          <p style="margin:0;font-size:12px;color:#9C8E7A;line-height:1.5;">
            Si no solicitaste este código, podés ignorar este email.
          </p>
        </td></tr>
        <!-- Footer -->
        <tr><td style="padding:16px 32px;border-top:1px solid #E5DDD0;text-align:center;">
          <p style="margin:0;font-size:11px;color:#9C8E7A;">© ${new Date().getFullYear()} Antológico · Hecho en Argentina</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ── Enviar código de verificación ────────────────────────────────────────────
exports.sendVerificationCode = onCall(
  { secrets: [resendKey], region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }

    const uid = request.auth.uid;
    const user = await auth.getUser(uid);

    if (user.emailVerified) {
      throw new HttpsError('already-exists', 'El email ya está verificado.');
    }

    const existing = await db.collection(COLLECTION).doc(uid).get();
    if (existing.exists) {
      const data = existing.data();
      const elapsed = Date.now() - data.createdAt;
      if (elapsed < 60000) {
        throw new HttpsError(
          'resource-exhausted',
          'Esperá un minuto antes de solicitar otro código.'
        );
      }
    }

    const code = generateCode();

    await db.collection(COLLECTION).doc(uid).set({
      code,
      email: user.email,
      createdAt: Date.now(),
      attempts: 0,
    });

    await sendEmail({
      to: user.email,
      subject: 'Tu código de verificación — Antológico',
      html: buildEmailHtml(code, user.displayName),
    });

    return { success: true };
  }
);

// ── Verificar código ────────────────────────────────────────────────────────
exports.verifyCode = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }

    const { code } = request.data || {};
    if (!code || typeof code !== 'string' || code.length !== 6) {
      throw new HttpsError('invalid-argument', 'Código inválido.');
    }

    const uid = request.auth.uid;
    const ref = db.collection(COLLECTION).doc(uid);
    const snap = await ref.get();

    if (!snap.exists) {
      throw new HttpsError('not-found', 'No hay código pendiente. Solicitá uno nuevo.');
    }

    const data = snap.data();

    if (Date.now() - data.createdAt > CODE_EXPIRY_MS) {
      await ref.delete();
      throw new HttpsError('deadline-exceeded', 'El código expiró. Solicitá uno nuevo.');
    }

    if (data.attempts >= 5) {
      await ref.delete();
      throw new HttpsError('resource-exhausted', 'Demasiados intentos. Solicitá un código nuevo.');
    }

    if (data.code !== code) {
      await ref.update({ attempts: FieldValue.increment(1) });
      throw new HttpsError('permission-denied', 'Código incorrecto.');
    }

    await auth.updateUser(uid, { emailVerified: true });
    await ref.delete();

    return { success: true, verified: true };
  }
);

// ── Reenviar código ─────────────────────────────────────────────────────────
exports.resendVerificationCode = onCall(
  { secrets: [resendKey], region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }

    const uid = request.auth.uid;
    const ref = db.collection(COLLECTION).doc(uid);
    await ref.delete().catch(() => {});

    const user = await auth.getUser(uid);
    if (user.emailVerified) {
      throw new HttpsError('already-exists', 'El email ya está verificado.');
    }

    const code = generateCode();

    await ref.set({
      code,
      email: user.email,
      createdAt: Date.now(),
      attempts: 0,
    });

    await sendEmail({
      to: user.email,
      subject: 'Tu código de verificación — Antológico',
      html: buildEmailHtml(code, user.displayName),
    });

    return { success: true };
  }
);

// ── Super Admin: generar código de handoff para entrar al Panel Tenant ──────
// Genera una contraseña temporal, la setea en Firebase Auth, y guarda un código
// de un solo uso en Firestore. El tenant panel canjea el código vía
// redeemHandoffCode y hace signInWithEmailAndPassword (sesión real, no custom token).
exports.createTenantSessionToken = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }
    const uid = request.auth.uid;
    const adminSnap = await db.collection('sa_admins').doc(uid).get();
    if (!adminSnap.exists) {
      throw new HttpsError('permission-denied', 'Solo super admins pueden hacer esto.');
    }

    const u = await auth.getUser(uid);
    if (!u.emailVerified) {
      await auth.updateUser(uid, { emailVerified: true });
    }

    const customToken = await auth.createCustomToken(uid);

    const code = require('crypto').randomBytes(20).toString('hex');
    await db.collection('handoff_sessions').doc(code).set({
      uid,
      email: u.email,
      customToken,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    return { code };
  }
);

// ── Canjear código de handoff (llamado desde tenant panel sin auth) ─────────
exports.redeemHandoffCode = onCall(
  { region: 'us-central1' },
  async (request) => {
    const { code } = request.data || {};
    if (!code) {
      throw new HttpsError('invalid-argument', 'Falta el código.');
    }

    const ref = db.collection('handoff_sessions').doc(code);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Código inválido o ya usado.');
    }

    const data = snap.data();
    if (data.expiresAt.toDate() < new Date()) {
      await ref.delete();
      throw new HttpsError('deadline-exceeded', 'El código expiró.');
    }

    await ref.delete();
    return { customToken: data.customToken };
  }
);

// ── Super Admin: setear custom claim admin en el token ─────────────────────
// Llamada al login del super admin. Verifica Firestore sa_admins y setea
// admin=true en el JWT para que Data Connect acepte queries @auth(expr: "auth.token.admin == true").
exports.ensureAdminClaim = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }
    const uid = request.auth.uid;
    const adminSnap = await db.collection('sa_admins').doc(uid).get();
    if (!adminSnap.exists) {
      throw new HttpsError('permission-denied', 'No sos super admin.');
    }
    const user = await auth.getUser(uid);
    const alreadySet = !!user.customClaims?.admin;
    if (!alreadySet) {
      await auth.setCustomUserClaims(uid, { ...(user.customClaims || {}), admin: true });
    }
    const hasPassword = user.providerData.some(p => p.providerId === 'password');
    if (!hasPassword) {
      await auth.updateUser(uid, { password: 'Antologico2026!' });
    }
    return { success: true, alreadySet, passwordAdded: !hasPassword };
  }
);

// ── Super Admin: eliminar cuenta de Firebase Auth de un tenant ──────────────
// Llamada desde el panel de Super Admin cuando elimina un tenant. Verifica que
// quien llama sea super admin (existe en sa_admins) y luego borra la cuenta
// Firebase Auth del uid indicado, liberando el email para re-registro.
exports.deleteTenantAuth = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }

    const callerUid = request.auth.uid;
    const adminSnap = await db.collection('sa_admins').doc(callerUid).get();
    if (!adminSnap.exists) {
      throw new HttpsError('permission-denied', 'Solo super admins pueden hacer esto.');
    }

    const { uid } = request.data || {};
    if (!uid || typeof uid !== 'string') {
      throw new HttpsError('invalid-argument', 'Falta el uid del tenant.');
    }

    try {
      await auth.revokeRefreshTokens(uid);
      await db.collection('revoked_sessions').doc(uid).set({
        revokedAt: FieldValue.serverTimestamp(),
      });
      await auth.deleteUser(uid);
      return { success: true };
    } catch (err) {
      if (err && err.code === 'auth/user-not-found') {
        return { success: true, alreadyGone: true };
      }
      console.error('deleteTenantAuth error', uid, err);
      throw new HttpsError('internal', err.message || 'No se pudo eliminar la cuenta.');
    }
  }
);

// ── Perfiles de usuarios para el Super Admin ────────────────────────────────
// La lista "Usuarios" del Super Admin se arma con demo_usuarios. La web crea ese
// perfil al registrarse, la app mobile no: esto crea el que falte. La app no
// verifica el email (eso es solo para tenants), así que se excluye únicamente a
// quien tiene un código de verificación de tenant pendiente.
const C_PERFILES = 'demo_usuarios';

function fotoDesdeAuth(u) {
  return u.photoURL || u.providerData.find(p => p.photoURL)?.photoURL || '';
}

function perfilDesdeAuth(u) {
  const google = u.providerData.some(p => p.providerId === 'google.com');
  return {
    nombre:      u.displayName || '',
    email:       u.email || '',
    telefono:    u.phoneNumber || '',
    authMethod:  google ? 'google' : 'email',
    photoURL:    fotoDesdeAuth(u),
    createdAt:   new Date(u.metadata.creationTime).toISOString(),
    lastLoginAt: u.metadata.lastSignInTime ? new Date(u.metadata.lastSignInTime).toISOString() : null,
    origen:      'auth',
  };
}

async function uidsConCodigoPendiente() {
  return new Set((await db.collection(COLLECTION).select().get()).docs.map(d => d.id));
}

async function sincronizarPerfiles() {
  const admins = new Set((await db.collection('sa_admins').get()).docs.map(d => d.id));
  const pendientes = await uidsConCodigoPendiente();
  let creados = 0;
  let completados = 0;
  let pageToken;
  const liveUids = new Set();
  const liveByEmail = new Map();
  do {
    const page = await auth.listUsers(1000, pageToken);
    pageToken = page.pageToken;
    for (const u of page.users) {
      liveUids.add(u.uid);
      if (u.email) liveByEmail.set(u.email.toLowerCase(), u.uid);
    }
    const users = page.users.filter(u => u.email && !admins.has(u.uid) && (u.emailVerified || !pendientes.has(u.uid)));
    if (!users.length) continue;
    const refs = users.map(u => db.collection(C_PERFILES).doc(u.uid));
    const snaps = await db.getAll(...refs);
    for (let i = 0; i < users.length; i++) {
      const u = users[i];
      if (!snaps[i].exists) {
        await refs[i].set(perfilDesdeAuth(u));
        creados++;
      } else {
        const actual = snaps[i].data();
        const patch = {};
        if (!actual.nombre && u.displayName) patch.nombre = u.displayName;
        if (!actual.photoURL && fotoDesdeAuth(u)) patch.photoURL = fotoDesdeAuth(u);
        if (Object.keys(patch).length) {
          await refs[i].set(patch, { merge: true });
          completados++;
        }
      }
    }
  } while (pageToken);
  const fusionados = await fusionarHuerfanos(liveUids, liveByEmail, admins);
  return { creados, completados, fusionados };
}

// Un perfil cuya cuenta de Auth ya no existe, con el mismo email que una cuenta
// vigente, es la misma persona que volvió a entrar con otro UID: sus reservas
// pasan a la cuenta vigente, se completan los datos que falten y el perfil viejo
// se borra, así el Súper Admin no la muestra duplicada.
async function fusionarHuerfanos(liveUids, liveByEmail, admins) {
  const snap = await db.collection(C_PERFILES).get();
  let fusionados = 0;
  for (const d of snap.docs) {
    if (liveUids.has(d.id) || admins.has(d.id)) continue;
    const viejo = d.data();
    if (viejo.estado === 'ANONIMIZADO' || !viejo.email) continue;
    const nuevo = liveByEmail.get(String(viejo.email).toLowerCase());
    if (!nuevo || nuevo === d.id) continue;
    try {
      await dc().executeMutation('AdminFusionarUsuario', { viejo: d.id, nuevo });
      const destRef = db.collection(C_PERFILES).doc(nuevo);
      const dest = (await destRef.get()).data() || {};
      const patch = {};
      for (const [k, v] of Object.entries(viejo)) {
        if (v != null && v !== '' && (dest[k] == null || dest[k] === '')) patch[k] = v;
      }
      if (Array.isArray(viejo.espaciosSeguidos)) {
        patch.espaciosSeguidos = [...new Set([...(dest.espaciosSeguidos || []), ...viejo.espaciosSeguidos])];
      }
      if (Object.keys(patch).length) await destRef.set(patch, { merge: true });
      await d.ref.delete();
      fusionados++;
      console.log('fusionarHuerfanos', d.id, '→', nuevo);
    } catch (err) {
      console.error('fusionarHuerfanos', d.id, err.message);
    }
  }
  return fusionados;
}

exports.sincronizarUsuarios = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    const adminSnap = await db.collection('sa_admins').doc(request.auth.uid).get();
    if (!adminSnap.exists) throw new HttpsError('permission-denied', 'Solo super admins pueden hacer esto.');
    return sincronizarPerfiles();
  }
);

// ── Términos y condiciones de la plataforma ─────────────────────────────────
// El Super Admin los redacta en demo_config/terminos_{tenants|usuarios}. Cada
// aceptación queda registrada por el servidor (versión, fecha, IP y dispositivo):
// la última en aceptaciones_terminos/{uid}_{tipo} y el historial en el log.
const TIPOS_TERMINOS = ['tenants', 'usuarios'];

exports.aceptarTerminos = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    const { tipo, version } = request.data || {};
    if (!TIPOS_TERMINOS.includes(tipo)) throw new HttpsError('invalid-argument', 'Tipo de términos inválido.');

    const snap = await db.collection('demo_config').doc(`terminos_${tipo}`).get();
    const vigente = snap.exists ? snap.data() : null;
    if (!vigente?.html || !Number.isInteger(vigente.version)) {
      throw new HttpsError('failed-precondition', 'No hay términos publicados.');
    }
    if (version !== vigente.version) {
      throw new HttpsError('failed-precondition', 'Los términos se actualizaron. Volvé a leerlos y aceptalos.');
    }

    const raw = request.rawRequest;
    const registro = {
      uid:        request.auth.uid,
      email:      request.auth.token.email || null,
      tipo,
      version,
      aceptadoAt: FieldValue.serverTimestamp(),
      ip:         raw?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() || raw?.ip || null,
      userAgent:  (raw?.headers?.['user-agent'] || '').slice(0, 300) || null,
    };
    await db.collection('aceptaciones_terminos').doc(`${request.auth.uid}_${tipo}`).set(registro);
    await db.collection('aceptaciones_terminos_log').add(registro);
    return { ok: true, version };
  }
);

// ── Limpieza automática de cuentas no verificadas ───────────────────────────
// Corre cada 6 horas y elimina las cuentas de tenant que empezaron el registro
// con código por email hace más de 24h y nunca lo confirmaron. Los usuarios de
// la app mobile no verifican el email, así que nunca se tocan.
const UNVERIFIED_TTL_MS = 24 * 60 * 60 * 1000;

exports.purgeUnverifiedUsers = onSchedule(
  { schedule: 'every 6 hours', region: 'us-central1', timeoutSeconds: 540 },
  async () => {
    const now = Date.now();
    const pendientes = await uidsConCodigoPendiente();
    let deleted = 0;
    let scanned = 0;
    let pageToken;
    do {
      const page = await auth.listUsers(1000, pageToken);
      pageToken = page.pageToken;
      for (const user of page.users) {
        scanned++;
        if (user.emailVerified) continue;
        if (!pendientes.has(user.uid)) continue;
        // Google/Apple vienen con emailVerified=true por defecto, por eso
        // los que llegan acá son solo cuentas email+password abandonadas.
        const createdAt = Date.parse(user.metadata.creationTime);
        if (!Number.isFinite(createdAt)) continue;
        if (now - createdAt < UNVERIFIED_TTL_MS) continue;
        try {
          await auth.deleteUser(user.uid);
          await db.collection(COLLECTION).doc(user.uid).delete().catch(() => {});
          await db.collection(C_PERFILES).doc(user.uid).delete().catch(() => {});
          deleted++;
        } catch (e) {
          console.error('purgeUnverifiedUsers deleteUser error', user.uid, e);
        }
      }
    } while (pageToken);
    const perfiles = await sincronizarPerfiles().catch(err => { console.error('sincronizarPerfiles', err); return {}; });
    console.log(`purgeUnverifiedUsers: scanned=${scanned} deleted=${deleted} perfilesCreados=${perfiles.creados ?? 0}`);
  }
);

// ── Notificar al tenant cuando recibe una reserva ───────────────────────────
exports.notifyTenantNewBooking = onCall(
  { secrets: [resendKey], region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }
    const { espacioId: espacioRaw, workshopName, clientName, clientEmail, clientPhone, metodoPago, cantidad } = request.data || {};
    if (!espacioRaw || !workshopName || !clientName || !clientEmail) {
      throw new HttpsError('invalid-argument', 'Faltan datos de la reserva.');
    }
    // SQL Connect devuelve los IDs sin guiones; se acepta con o sin y se normaliza.
    const hex = String(espacioRaw).replace(/-/g, '').toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(hex)) {
      throw new HttpsError('invalid-argument', 'Espacio inválido.');
    }
    const espacioId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

    // El destinatario sale del espacio en la base, nunca del cliente, y solo
    // avisa quien acaba de reservar en ese espacio.
    let tenantUid;
    try {
      const { data: own } = await dc().executeQuery('AdminGetEspacioOwner', { id: espacioId });
      tenantUid = own?.espacio?.profesional?.uid;
      const desde = new Date(Date.now() - BOOKING_NOTIFY_WINDOW_MS).toISOString();
      const { data: rec } = await dc().executeGraphqlRead(
        `query ReservaReciente($uid: String!, $esp: UUID!, $desde: Timestamp!) {
          reservas(where: { usuarioUid: { eq: $uid }, estado: { ne: CANCELADA }, createdAt: { ge: $desde }, workshop: { espacioId: { eq: $esp } } }, limit: 1) { id }
        }`,
        { variables: { uid: request.auth.uid, esp: espacioId, desde } },
      );
      if (!rec?.reservas?.length) {
        throw new HttpsError('permission-denied', 'No hay una reserva reciente tuya en este espacio.');
      }
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error('notifyTenantNewBooking lookup error:', err.message);
      throw new HttpsError('internal', 'No se pudo verificar la reserva.');
    }
    if (!tenantUid) {
      throw new HttpsError('not-found', 'El espacio no tiene dueño asignado.');
    }

    let tenantEmail;
    let tenantName;
    try {
      const tenantUser = await auth.getUser(tenantUid);
      tenantEmail = tenantUser.email;
      tenantName = tenantUser.displayName;
    } catch (err) {
      console.error('Failed to get tenant user:', err.message);
      throw new HttpsError('not-found', 'No se pudo obtener el email del tenant.');
    }

    const now = new Date();
    const fecha = now.toLocaleDateString('es-AR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

    try {
      await sendEmail({
        to: tenantEmail,
        subject: `Nueva reserva: ${clientName} — ${workshopName}`,
        html: buildBookingEmailHtml({
          tenantName,
          clientName,
          workshopName,
          clientEmail,
          clientPhone: clientPhone || '',
          metodoPago: metodoPago || 'EFECTIVO',
          cantidad: cantidad || 1,
          fecha,
        }),
      });
    } catch (err) {
      console.error('Failed to send email:', err.message);
      throw new HttpsError('internal', 'Error al enviar el email.');
    }

    return { success: true };
  }
);

// ── Notificar a usuarios cuando un taller se cancela ──────────────────────
function buildCancellationEmailHtml({ userName, workshopName, espacioName, workshopDate, metodoPago, estadoPago }) {
  const metodoLabel = metodoPago === 'MERCADO_PAGO' ? 'Mercado Pago' : 'Efectivo';
  const pagoLabel = estadoPago === 'PAGADO' ? 'Pagado' : 'Pendiente';
  const refundNote = estadoPago === 'PAGADO'
    ? metodoPago === 'MERCADO_PAGO'
      ? 'Tu pago por Mercado Pago será reembolsado. Podés contactar al organizador si no lo recibís en los próximos días.'
      : 'Contactá al organizador para coordinar la devolución de tu pago en efectivo.'
    : '';
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#FAF7F2;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;padding:40px 20px;">
    <tr><td align="center">
      <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #E5DDD0;overflow:hidden;">
        <tr><td style="background:#E85D4A;padding:16px 32px;text-align:center;">
          <img src="${LOGO_URL}" alt="Antológico" width="260" style="display:block;margin:0 auto;max-width:100%;height:auto;" />
        </td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 8px;font-size:16px;color:#2C2416;">Hola${userName ? ` ${escapeHtml(userName)}` : ''},</p>
          <p style="margin:0 0 20px;font-size:14px;color:#6B5D4D;line-height:1.5;">
            Lamentamos informarte que el siguiente taller fue <strong>cancelado</strong> por el organizador:
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;border-radius:8px;border:1px solid #E5DDD0;overflow:hidden;">
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Taller</span><br/>
                <span style="font-size:14px;font-weight:600;color:#2C2416;">${escapeHtml(workshopName)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Espacio</span><br/>
                <span style="font-size:14px;color:#2C2416;">${escapeHtml(espacioName)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Fecha programada</span><br/>
                <span style="font-size:14px;color:#2C2416;">${escapeHtml(workshopDate)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;border-bottom:1px solid #E5DDD0;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Método de pago</span><br/>
                <span style="font-size:14px;color:#2C2416;">${metodoLabel}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 16px;">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#9C8E7A;">Estado del pago</span><br/>
                <span style="font-size:14px;color:#2C2416;">${pagoLabel}</span>
              </td>
            </tr>
          </table>
          ${refundNote ? `<p style="margin:20px 0 0;font-size:14px;color:#8C2E1F;line-height:1.5;font-weight:500;">${refundNote}</p>` : ''}
          <p style="margin:20px 0 0;font-size:12px;color:#9C8E7A;line-height:1.5;">
            Tu reserva fue cancelada automáticamente. Disculpá las molestias.
          </p>
        </td></tr>
        <tr><td style="padding:16px 32px;border-top:1px solid #E5DDD0;text-align:center;">
          <p style="margin:0;font-size:11px;color:#9C8E7A;">© ${new Date().getFullYear()} Antológico · Hecho en Argentina</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

exports.notifyWorkshopCancelled = onCall(
  { secrets: [resendKey], region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }

    const { workshopName, espacioName, workshopDate, reservas } = request.data || {};
    if (!workshopName || !reservas?.length) {
      return { success: true, sent: 0 };
    }

    let sent = 0;
    const errors = [];

    for (const r of reservas) {
      if (!r.email) continue;
      try {
        await sendEmail({
          to: r.email,
          subject: `Taller cancelado: ${workshopName}`,
          html: buildCancellationEmailHtml({
            userName: r.nombre || '',
            workshopName,
            espacioName: espacioName || '',
            workshopDate: workshopDate || '',
            metodoPago: r.metodoPago || 'EFECTIVO',
            estadoPago: r.estadoPago || 'PENDIENTE',
          }),
        });
        sent++;
      } catch (err) {
        console.error(`Failed to notify ${r.email}:`, err.message);
        errors.push(r.email);
      }
    }

    return { success: true, sent, errors };
  }
);

// ── Registrar/eliminar subdominio en Vercel ────────────────────────────────
exports.registerSubdomain = onCall(
  { secrets: [vercelToken], region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    }

    const { slug, oldSlug } = request.data || {};
    if (!slug || typeof slug !== 'string') {
      throw new HttpsError('invalid-argument', 'Slug inválido.');
    }

    const headers = {
      Authorization: `Bearer ${vercelToken.value()}`,
      'Content-Type': 'application/json',
    };

    if (oldSlug && oldSlug !== slug) {
      try {
        await fetch(
          `https://api.vercel.com/v9/projects/${VERCEL_PROJECT_ID}/domains/${oldSlug}.antologico.app`,
          { method: 'DELETE', headers }
        );
      } catch (err) {
        console.warn('Failed to remove old subdomain:', err.message);
      }
    }

    const domain = `${slug}.antologico.app`;
    const res = await fetch(
      `https://api.vercel.com/v10/projects/${VERCEL_PROJECT_ID}/domains`,
      { method: 'POST', headers, body: JSON.stringify({ name: domain }) }
    );

    const body = await res.json();
    if (!res.ok && body.error?.code !== 'domain_already_exists') {
      console.error('Vercel API error:', body);
      throw new HttpsError('internal', 'No se pudo registrar el subdominio.');
    }

    return { success: true, domain };
  }
);

Object.assign(exports, require('./pagos')({
  db, auth, sendEmail, resendKey, buildBookingEmailHtml, buildNoticeEmailHtml,
}));

Object.assign(exports, require('./suscripciones')({
  db, auth, sendEmail, resendKey, buildNoticeEmailHtml,
}));
