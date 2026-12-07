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
const CANCEL_NOTIFY_WINDOW_MS  = 60 * 60 * 1000; // aviso de cancelación: taller cancelado en la última hora
const CODE_RESEND_MS   = 60 * 1000;               // un código por minuto
const CODE_DAILY_MAX   = 8;                       // y como mucho 8 por día por cuenta
const CODE_DAY_MS      = 24 * 60 * 60 * 1000;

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
  const metodoLabel = metodoPago === 'MERCADO_PAGO' ? 'Mercado Pago' : metodoPago === 'LINK' ? 'Link de pago' : 'Efectivo';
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

// Límite de envío de códigos de verificación: uno por minuto y CODE_DAILY_MAX por
// día por cuenta. Lo comparten sendVerificationCode y resendVerificationCode.
async function reservarEnvioCodigo(uid) {
  const ref = db.collection('verification_rate').doc(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const d = snap.exists ? snap.data() : {};
    if (d.lastAt && now - d.lastAt < CODE_RESEND_MS) {
      throw new HttpsError('resource-exhausted', 'Esperá un minuto antes de solicitar otro código.');
    }
    const enVentana = d.windowStart && now - d.windowStart < CODE_DAY_MS;
    const count = enVentana ? (d.count || 0) : 0;
    if (count >= CODE_DAILY_MAX) {
      throw new HttpsError('resource-exhausted', 'Pediste demasiados códigos. Probá de nuevo mañana.');
    }
    tx.set(ref, { lastAt: now, windowStart: enVentana ? d.windowStart : now, count: count + 1 });
  });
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

    await reservarEnvioCodigo(uid);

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

    const user = await auth.getUser(uid);
    if (user.emailVerified) {
      throw new HttpsError('already-exists', 'El email ya está verificado.');
    }

    await reservarEnvioCodigo(uid);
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
    return { success: true, alreadySet };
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

// ── Fotos de los alumnos para el reporte de Reservas del tenant ─────────────
// Los perfiles (demo_usuarios) no son públicos: el dueño del espacio recibe solo
// la foto de quienes tienen reservas en su espacio.
function uuidConGuiones(raw) {
  const hex = String(raw || '').replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

exports.fotosAlumnos = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    const espacioId = uuidConGuiones(request.data?.espacioId);
    if (!espacioId) throw new HttpsError('invalid-argument', 'Espacio inválido.');

    const { data: own } = await dc().executeQuery('AdminGetEspacioOwner', { id: espacioId });
    if (!own?.espacio) throw new HttpsError('not-found', 'Espacio no encontrado.');
    if (own.espacio.profesional?.uid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'No sos dueño de este espacio.');
    }

    const { data } = await dc().executeGraphqlRead(
      `query AlumnosDelEspacio($esp: UUID!) {
        reservas(where: { workshop: { espacioId: { eq: $esp } } }, limit: 2000) { usuarioUid }
      }`,
      { variables: { esp: espacioId } },
    );
    const uids = [...new Set((data?.reservas ?? []).map(r => r.usuarioUid).filter(Boolean))];
    if (!uids.length) return { fotos: {}, nombres: {} };

    // Foto y, para la exportación a CSV, nombre y apellido por separado (solo de
    // quienes reservaron en este espacio; perfiles viejos sin apellido no van).
    const snaps = await db.getAll(...uids.map(uid => db.collection(C_PERFILES).doc(uid)), { fieldMask: ['photoURL', 'nombre', 'apellido'] });
    const fotos = {};
    const nombres = {};
    const texto = (s, campo) => (typeof s.get(campo) === 'string' ? s.get(campo).trim() : '');
    snaps.forEach(s => {
      fotos[s.id] = s.exists ? texto(s, 'photoURL') : '';
      if (s.exists && texto(s, 'apellido')) nombres[s.id] = { nombre: texto(s, 'nombre'), apellido: texto(s, 'apellido') };
    });
    return { fotos, nombres };
  }
);

// ── Términos y condiciones de la plataforma ─────────────────────────────────
// El Super Admin los redacta en demo_config/terminos_{tenants|usuarios}. Cada
// aceptación queda registrada por el servidor (versión, fecha, IP y dispositivo):
// la última en aceptaciones_terminos/{uid}_{tipo} y el historial en el log.
const TIPOS_TERMINOS = ['tenants', 'usuarios'];
// La aceptación queda también en el token (custom claim) para que SQL Connect la
// exija del lado del servidor: tyc_t = versión aceptada como tenant, tyc_u = como
// usuario. Las operaciones de tenant requieren tyc_t (ver mutations.gql).
const CLAIM_TERMINOS = { tenants: 'tyc_t', usuarios: 'tyc_u' };

async function fijarClaimTerminos(uid, versiones) {
  const user = await auth.getUser(uid);
  const actuales = user.customClaims || {};
  const nuevos = { ...actuales };
  let cambio = false;
  for (const [tipo, version] of Object.entries(versiones)) {
    const k = CLAIM_TERMINOS[tipo];
    if (k && Number.isInteger(version) && (actuales[k] === undefined || actuales[k] < version)) { nuevos[k] = version; cambio = true; }
  }
  if (cambio) await auth.setCustomUserClaims(uid, nuevos);
  return cambio;
}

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
    // El cliente renueva su token después de esta llamada para llevar la marca.
    await fijarClaimTerminos(request.auth.uid, { [tipo]: version });
    return { ok: true, version };
  }
);

// Quien aceptó los términos antes de que existiera la marca en el token la recibe
// acá (la web la pide al entrar al panel si el token no la tiene). Solo copia lo
// que ya está registrado en aceptaciones_terminos; no acepta nada por el usuario.
exports.sincronizarClaimTerminos = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    const uid = request.auth.uid;
    const versiones = {};
    for (const tipo of TIPOS_TERMINOS) {
      const snap = await db.collection('aceptaciones_terminos').doc(`${uid}_${tipo}`).get();
      const v = snap.exists ? snap.data().version : null;
      if (Number.isInteger(v)) {
        versiones[tipo] = v;
      } else {
        // Sin términos publicados no hay nada que aceptar: versión 0 ("no aplica").
        const pub = await db.collection('demo_config').doc(`terminos_${tipo}`).get();
        if (!pub.exists || !pub.data()?.html) versiones[tipo] = 0;
      }
    }
    const changed = await fijarClaimTerminos(uid, versiones);
    return { changed };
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
    // Del cliente solo se usa el espacio. Destinatario, taller, nombre, email,
    // teléfono, método de pago y cantidad salen de la reserva en la base, y solo
    // avisa quien acaba de reservar en ese espacio, una vez por reserva.
    const espacioId = uuidConGuiones(request.data?.espacioId);
    if (!espacioId) {
      throw new HttpsError('invalid-argument', 'Espacio inválido.');
    }

    let tenantUid;
    let grupo;
    try {
      const { data: own } = await dc().executeQuery('AdminGetEspacioOwner', { id: espacioId });
      tenantUid = own?.espacio?.profesional?.uid;
      const desde = new Date(Date.now() - BOOKING_NOTIFY_WINDOW_MS).toISOString();
      const { data: rec } = await dc().executeGraphqlRead(
        `query ReservasRecientes($uid: String!, $esp: UUID!, $desde: Timestamp!) {
          reservas(
            where: { usuarioUid: { eq: $uid }, estado: { ne: CANCELADA }, createdAt: { ge: $desde }, workshop: { espacioId: { eq: $esp } } }
            orderBy: [{ createdAt: DESC }]
            limit: 50
          ) {
            id createdAt telefono metodoPago cantidad participante
            usuario { nombre email }
            workshop { id nombre }
          }
        }`,
        { variables: { uid: request.auth.uid, esp: espacioId, desde } },
      );
      const lista = rec?.reservas ?? [];
      if (!lista.length) {
        throw new HttpsError('permission-denied', 'No hay una reserva reciente tuya en este espacio.');
      }
      // La reserva de varias personas crea una fila por participante, en el mismo
      // momento: se agrupan las del mismo taller hechas en el mismo minuto.
      const ultima = lista[0];
      const t0 = new Date(ultima.createdAt).getTime();
      grupo = lista.filter(r => r.workshop?.id === ultima.workshop?.id && Math.abs(new Date(r.createdAt).getTime() - t0) < 60 * 1000);
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      console.error('notifyTenantNewBooking lookup error:', err.message);
      throw new HttpsError('internal', 'No se pudo verificar la reserva.');
    }
    if (!tenantUid) {
      throw new HttpsError('not-found', 'El espacio no tiene dueño asignado.');
    }

    // Un solo aviso por reserva, aunque la función se llame varias veces.
    const principal = grupo[grupo.length - 1];
    try {
      await db.collection('avisos_enviados').doc(`reserva_${principal.id}`).create({ tipo: 'reserva', uid: request.auth.uid, at: FieldValue.serverTimestamp() });
    } catch (err) {
      if (err.code === 6 || /already exists/i.test(err.message)) return { success: true, already: true };
      throw err;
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

    const clientName = principal.participante || principal.usuario?.nombre || '';
    const workshopName = principal.workshop?.nombre || '';
    const cantidad = grupo.reduce((n, r) => n + (r.cantidad || 1), 0);
    const fecha = new Date(principal.createdAt).toLocaleDateString('es-AR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires',
    });

    try {
      await sendEmail({
        to: tenantEmail,
        subject: `Nueva reserva: ${clientName} — ${workshopName}`.slice(0, 200),
        html: buildBookingEmailHtml({
          tenantName,
          clientName,
          workshopName,
          clientEmail: principal.usuario?.email || '',
          clientPhone: principal.telefono || '',
          metodoPago: principal.metodoPago || 'EFECTIVO',
          cantidad,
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
  const metodoLabel = metodoPago === 'MERCADO_PAGO' ? 'Mercado Pago' : metodoPago === 'LINK' ? 'Link de pago' : 'Efectivo';
  const pagoLabel = estadoPago === 'PAGADO' ? 'Pagado' : 'Pendiente';
  const refundNote = estadoPago === 'PAGADO'
    ? metodoPago === 'MERCADO_PAGO'
      ? 'Tu pago por Mercado Pago será reembolsado. Podés contactar al organizador si no lo recibís en los próximos días.'
      : metodoPago === 'LINK'
        ? 'Contactá al organizador para coordinar la devolución de lo que pagaste con el link de pago.'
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
    // Del cliente solo se usa el ID del taller. El servidor comprueba que quien
    // llama sea el dueño, que el taller esté cancelado (en la última hora) y
    // toma de la base los destinatarios y los textos. Se envía una sola vez.
    const workshopId = uuidConGuiones(request.data?.workshopId);
    if (!workshopId) {
      throw new HttpsError('invalid-argument', 'Taller inválido.');
    }

    let ws;
    let reservas;
    try {
      const { data } = await dc().executeGraphqlRead(
        `query TallerCancelado($id: UUID!) {
          workshop(id: $id) { id nombre fecha estado updatedAt espacio { nombre profesional { uid } } }
          reservas(where: { workshopId: { eq: $id }, estado: { eq: CANCELADA }, canceladaPor: { eq: "TENANT" } }, limit: 1000) {
            participante metodoPago estadoPago usuario { nombre email }
          }
        }`,
        { variables: { id: workshopId } },
      );
      ws = data?.workshop;
      reservas = data?.reservas ?? [];
    } catch (err) {
      console.error('notifyWorkshopCancelled lookup error:', err.message);
      throw new HttpsError('internal', 'No se pudo leer el taller.');
    }
    if (!ws) throw new HttpsError('not-found', 'Taller no encontrado.');
    if (ws.espacio?.profesional?.uid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'No sos dueño de este taller.');
    }
    if (ws.estado !== 'CANCELADO') {
      throw new HttpsError('failed-precondition', 'El taller no está cancelado.');
    }
    if (Date.now() - new Date(ws.updatedAt).getTime() > CANCEL_NOTIFY_WINDOW_MS) {
      throw new HttpsError('failed-precondition', 'El aviso de cancelación se envía al cancelar el taller.');
    }
    if (!reservas.length) return { success: true, sent: 0 };

    try {
      await db.collection('avisos_enviados').doc(`cancelacion_${workshopId}`).create({ tipo: 'cancelacion', uid: request.auth.uid, at: FieldValue.serverTimestamp() });
    } catch (err) {
      if (err.code === 6 || /already exists/i.test(err.message)) return { success: true, sent: 0, already: true };
      throw err;
    }

    const workshopDate = ws.fecha
      ? new Date(ws.fecha).toLocaleDateString('es-AR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' })
      : '';

    let sent = 0;
    let errors = 0;
    for (const r of reservas) {
      const to = r.usuario?.email;
      if (!to) continue;
      try {
        await sendEmail({
          to,
          subject: `Taller cancelado: ${ws.nombre}`.slice(0, 200),
          html: buildCancellationEmailHtml({
            userName: r.participante || r.usuario?.nombre || '',
            workshopName: ws.nombre,
            espacioName: ws.espacio?.nombre || '',
            workshopDate,
            metodoPago: r.metodoPago || 'EFECTIVO',
            estadoPago: r.estadoPago || 'PENDIENTE',
          }),
        });
        sent++;
      } catch (err) {
        console.error('notifyWorkshopCancelled send error:', err.message);
        errors++;
      }
    }

    return { success: true, sent, errors };
  }
);

// ── Subdominio del espacio ──────────────────────────────────────────────────
// El slug es el subdominio público ({slug}.antologico.app): lo cambia solo esta
// función, que comprueba dueño, formato, nombres reservados y que no esté en uso
// (además, la columna es única en la base). Después lo registra en Vercel.
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const SLUGS_RESERVADOS = new Set([
  'www', 'www2', 'app', 'api', 'admin', 'superadmin', 'super-admin', 'sa', 'root', 'panel', 'dashboard',
  'mail', 'email', 'webmail', 'smtp', 'imap', 'pop', 'ftp', 'ns1', 'ns2', 'mx', 'cdn', 'static', 'assets',
  'img', 'media', 'files', 'storage', 'auth', 'login', 'logout', 'registro', 'register', 'signup', 'cuenta',
  'account', 'config', 'configuracion', 'soporte', 'support', 'help', 'ayuda', 'contacto', 'blog', 'status',
  'docs', 'dev', 'test', 'testing', 'staging', 'beta', 'preview', 'antologico', 'antológico', 'oficial',
  'pagos', 'pago', 'billing', 'checkout', 'mp', 'mercadopago', 'seguridad', 'security', 'legal', 'terminos',
  'privacidad', 'inicio', 'explorar', 'mobile', 'm', 'apk', 'play', 'download', 'descargas',
]);

async function registrarEnVercel(slug, oldSlug) {
  const headers = { Authorization: `Bearer ${vercelToken.value()}`, 'Content-Type': 'application/json' };
  if (oldSlug && oldSlug !== slug) {
    try {
      await fetch(`https://api.vercel.com/v9/projects/${VERCEL_PROJECT_ID}/domains/${oldSlug}.antologico.app`, { method: 'DELETE', headers });
    } catch (err) {
      console.warn('Failed to remove old subdomain:', err.message);
    }
  }
  const res = await fetch(`https://api.vercel.com/v10/projects/${VERCEL_PROJECT_ID}/domains`, {
    method: 'POST', headers, body: JSON.stringify({ name: `${slug}.antologico.app` }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok && body.error?.code !== 'domain_already_exists') {
    console.error('Vercel API error:', body);
    return false;
  }
  return true;
}

async function espacioPorSlug(slug) {
  const { data } = await dc().executeGraphqlRead(
    'query EspacioPorSlug($slug: String!) { espacios(where: { slug: { eq: $slug } }, limit: 1) { id profesional { uid } } }',
    { variables: { slug } },
  );
  return data?.espacios?.[0] ?? null;
}

exports.cambiarSlugEspacio = onCall(
  { secrets: [vercelToken], region: 'us-central1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    const espacioId = uuidConGuiones(request.data?.espacioId);
    if (!espacioId) throw new HttpsError('invalid-argument', 'Espacio inválido.');
    const slug = String(request.data?.slug ?? '').trim().toLowerCase();
    if (!SLUG_RE.test(slug) || slug.includes('--')) {
      throw new HttpsError('invalid-argument', 'El subdominio debe tener entre 3 y 40 caracteres: letras minúsculas, números y guiones (sin guion al principio ni al final).');
    }
    if (SLUGS_RESERVADOS.has(slug)) {
      throw new HttpsError('invalid-argument', 'Ese subdominio está reservado. Elegí otro.');
    }

    const { data } = await dc().executeGraphqlRead(
      'query EspacioSlug($id: UUID!) { espacio(id: $id) { id slug profesional { uid } } }',
      { variables: { id: espacioId } },
    );
    const esp = data?.espacio;
    if (!esp) throw new HttpsError('not-found', 'Espacio no encontrado.');
    if (esp.profesional?.uid !== request.auth.uid) throw new HttpsError('permission-denied', 'No sos dueño de este espacio.');
    if (esp.slug === slug) return { slug, domain: `${slug}.antologico.app`, sinCambios: true };

    const otro = await espacioPorSlug(slug);
    if (otro && uuidConGuiones(otro.id) !== espacioId) {
      throw new HttpsError('already-exists', 'Ese subdominio ya está en uso. Elegí otro.');
    }
    try {
      await dc().executeMutation('UpdateEspacioSlug', { id: espacioId, slug });
    } catch (err) {
      // Dos pedidos simultáneos por el mismo slug: la columna única frena al segundo.
      if (/unique|duplicate/i.test(err.message)) throw new HttpsError('already-exists', 'Ese subdominio ya está en uso. Elegí otro.');
      console.error('cambiarSlugEspacio update error:', err.message);
      throw new HttpsError('internal', 'No se pudo guardar el subdominio.');
    }

    const registrado = await registrarEnVercel(slug, esp.slug).catch(() => false);
    return { slug, domain: `${slug}.antologico.app`, registrado };
  }
);

// Versión anterior (la usaban las webs viejas en caché): ahora solo registra en
// Vercel el slug que el propio espacio de quien llama ya tiene guardado, y solo
// borra el anterior si ningún espacio lo usa.
exports.registerSubdomain = onCall(
  { secrets: [vercelToken], region: 'us-central1' },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    const slug = String(request.data?.slug ?? '').trim().toLowerCase();
    if (!SLUG_RE.test(slug)) throw new HttpsError('invalid-argument', 'Slug inválido.');
    const esp = await espacioPorSlug(slug);
    if (!esp || esp.profesional?.uid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Ese subdominio no es de tu espacio.');
    }
    let oldSlug = String(request.data?.oldSlug ?? '').trim().toLowerCase();
    if (!SLUG_RE.test(oldSlug) || await espacioPorSlug(oldSlug)) oldSlug = null;
    const ok = await registrarEnVercel(slug, oldSlug);
    if (!ok) throw new HttpsError('internal', 'No se pudo registrar el subdominio.');
    return { success: true, domain: `${slug}.antologico.app` };
  }
);

Object.assign(exports, require('./pagos')({
  db, auth, sendEmail, resendKey, buildBookingEmailHtml, buildNoticeEmailHtml,
}));

Object.assign(exports, require('./suscripciones')({
  db, auth, sendEmail, resendKey, buildNoticeEmailHtml,
}));

// Notificaciones push: se disparan con las mutaciones de SQL Connect.
const notificaciones = require('./notificaciones')({ db, auth, dc });
Object.assign(exports, notificaciones.exports);

// Reservas con link de pago: el alumno adjunta el comprobante y el tenant lo aprueba a mano.
Object.assign(exports, require('./pagosLink')({
  auth, enviar: notificaciones._internos.enviar, sendEmail, resendKey, buildNoticeEmailHtml,
}).exports);

// Recordatorio 24 h antes de cada encuentro (push + email), según el plan del espacio.
Object.assign(exports, require('./recordatorios')({
  db, dc, enviar: notificaciones._internos.enviar, sendEmail, resendKey, buildNoticeEmailHtml,
}).exports);
