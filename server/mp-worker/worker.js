const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const REDIRECT_URI   = 'https://antologico-mp.franriv2388.workers.dev/oauth/callback';
const CONFIRM_URL    = 'https://us-central1-antologico.cloudfunctions.net/mpConfirmarPago';
const APP_SCHEME     = 'antologico';
const APP_PACKAGE    = 'app.antologico.android';
const REF_RE         = /^bk_[a-f0-9]{32}$/;
const OAUTH_STATE_TTL = 600;
const PREFERENCE_TTL_MS = 60 * 60 * 1000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// Los endpoints /internal/* solo los llaman las Cloud Functions, con un secreto compartido.
function internalOk(request, env) {
  const given    = request.headers.get('X-Internal-Secret') || '';
  const expected = env.INTERNAL_SECRET || '';
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// ── Tokens de tenants ─────────────────────────────────────────────────────────

async function saveTenant(env, tenantId, t, prev = {}) {
  const record = {
    accessToken:  t.access_token,
    publicKey:    t.public_key ?? prev.publicKey ?? null,
    userId:       t.user_id ?? prev.userId ?? null,
    refreshToken: t.refresh_token ?? prev.refreshToken ?? null,
    expiresAt:    t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : (prev.expiresAt ?? null),
    connectedAt:  prev.connectedAt ?? new Date().toISOString(),
  };
  await env.MP_TENANTS.put(`tenant:${tenantId}`, JSON.stringify(record));
  if (record.userId) await env.MP_TENANTS.put(`mpuser:${record.userId}`, tenantId);
}

async function refreshTenantToken(env, tenantId, data) {
  const res = await fetch('https://api.mercadopago.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id:     env.MP_APP_ID,
      client_secret: env.MP_CLIENT_SECRET,
      grant_type:    'refresh_token',
      refresh_token: data.refreshToken,
    }),
  });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token) {
    console.error('Token refresh failed', tenantId, res.status, JSON.stringify(t));
    return null;
  }
  await saveTenant(env, tenantId, t, data);
  return t.access_token;
}

// Nunca cae al token de la plataforma: un pago de taller sin tenant conectado no se crea.
async function getTenantToken(env, tenantId) {
  if (!tenantId) return null;
  const data = await env.MP_TENANTS.get(`tenant:${tenantId}`, 'json');
  if (!data?.accessToken) return null;
  const expiringSoon = data.expiresAt && Date.now() > Date.parse(data.expiresAt) - 7 * 86400000;
  if (data.refreshToken && expiringSoon) {
    const refreshed = await refreshTenantToken(env, tenantId, data);
    if (refreshed) return refreshed;
  }
  return data.accessToken;
}

function summarizePayment(p) {
  return {
    id:                 p.id,
    status:             p.status,
    status_detail:      p.status_detail ?? null,
    transaction_amount: p.transaction_amount,
    currency_id:        p.currency_id,
    external_reference: p.external_reference ?? null,
    payment_type_id:    p.payment_type_id ?? null,
    date_approved:      p.date_approved ?? null,
  };
}

async function fetchPayment(token, paymentId) {
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });
  if (res.status === 404) return { notFound: true };
  if (!res.ok) return { error: res.status };
  return { payment: await res.json() };
}

// ── OAuth ─────────────────────────────────────────────────────────────────────

async function internalOauthUrl(request, env) {
  const { tenantId } = await request.json();
  if (!tenantId) return json({ error: 'Missing tenantId' }, 400);

  const state = crypto.randomUUID().replace(/-/g, '');
  await env.MP_TENANTS.put(`oauthstate:${state}`, tenantId, { expirationTtl: OAUTH_STATE_TTL });

  const authUrl = new URL('https://auth.mercadopago.com/authorization');
  authUrl.searchParams.set('client_id',     env.MP_APP_ID);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('platform_id',   'mp');
  authUrl.searchParams.set('redirect_uri',  REDIRECT_URI);
  authUrl.searchParams.set('state',         state);
  return json({ url: authUrl.toString() });
}

function oauthConnectLegacy(env) {
  const detail = encodeURIComponent('Actualizá la página e intentá conectar de nuevo.');
  return Response.redirect(`${env.TENANT_APP_URL}/config?mp=error&detail=${detail}`, 302);
}

async function oauthCallback(request, env) {
  const { searchParams } = new URL(request.url);
  const code     = searchParams.get('code');
  const state    = searchParams.get('state');
  const errorUrl = `${env.TENANT_APP_URL}/config?mp=error`;

  if (!code || !state) return Response.redirect(errorUrl, 302);

  const tenantId = await env.MP_TENANTS.get(`oauthstate:${state}`);
  if (!tenantId) {
    const detail = encodeURIComponent('La solicitud de conexión expiró. Intentá de nuevo.');
    return Response.redirect(`${errorUrl}&detail=${detail}`, 302);
  }
  await env.MP_TENANTS.delete(`oauthstate:${state}`);

  const tokenRes = await fetch('https://api.mercadopago.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_secret: env.MP_CLIENT_SECRET,
      client_id:     env.MP_APP_ID,
      grant_type:    'authorization_code',
      code,
      redirect_uri:  REDIRECT_URI,
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    console.error('OAuth token exchange failed', JSON.stringify(tokenData));
    const detail = encodeURIComponent(tokenData.message || tokenData.error || tokenData.error_description || JSON.stringify(tokenData));
    return Response.redirect(`${errorUrl}&detail=${detail}`, 302);
  }

  const prev = await env.MP_TENANTS.get(`tenant:${tenantId}`, 'json');
  if (prev?.userId && String(prev.userId) !== String(tokenData.user_id)) {
    await env.MP_TENANTS.delete(`mpuser:${prev.userId}`);
  }
  await saveTenant(env, tenantId, tokenData);

  return Response.redirect(`${env.TENANT_APP_URL}/config?mp=connected`, 302);
}

async function getTenantMpConfig(request, env) {
  const { searchParams } = new URL(request.url);
  const tenantId = searchParams.get('tenantId');
  if (!tenantId) return json({ connected: false });
  const data = await env.MP_TENANTS.get(`tenant:${tenantId}`, 'json');
  return json({ connected: !!data?.accessToken, publicKey: data?.publicKey ?? null });
}

async function internalDesconectar(request, env) {
  const { tenantId } = await request.json();
  if (!tenantId) return json({ error: 'Missing tenantId' }, 400);
  const data = await env.MP_TENANTS.get(`tenant:${tenantId}`, 'json');
  if (data?.userId) await env.MP_TENANTS.delete(`mpuser:${data.userId}`);
  await env.MP_TENANTS.delete(`tenant:${tenantId}`);
  return json({ ok: true });
}

// ── Pagos de talleres ─────────────────────────────────────────────────────────

async function internalPreferenciaTaller(request, env) {
  const { tenantId, ref, workshopId, title, quantity, unitPrice, payerEmail, backUrl } = await request.json();
  if (!tenantId || !REF_RE.test(ref || '') || !backUrl) return json({ error: 'bad_request' }, 400);

  const token = await getTenantToken(env, tenantId);
  if (!token) return json({ error: 'tenant_not_connected' }, 409);

  const origin = new URL(request.url).origin;
  const now = Date.now();
  const prefBody = {
    items: [{
      id:          workshopId,
      title:       String(title).slice(0, 250),
      quantity:    Number(quantity),
      unit_price:  Number(unitPrice),
      currency_id: 'ARS',
    }],
    external_reference: ref,
    notification_url:   `${origin}/webhook?tenant=${encodeURIComponent(tenantId)}`,
    back_urls:          { success: backUrl, failure: backUrl, pending: backUrl },
    expires:              true,
    expiration_date_from: new Date(now - 60000).toISOString(),
    expiration_date_to:   new Date(now + PREFERENCE_TTL_MS).toISOString(),
    metadata:           { booking_ref: ref, tenant_id: tenantId },
  };
  if (backUrl.startsWith('https://')) prefBody.auto_return = 'approved';
  if (payerEmail) prefBody.payer = { email: payerEmail };

  const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      'Authorization':     `Bearer ${token}`,
      'Content-Type':      'application/json',
      'X-Idempotency-Key': `pref-${ref}`,
    },
    body: JSON.stringify(prefBody),
  });
  const data = await mpRes.json();
  if (!mpRes.ok) {
    console.error('MP /checkout/preferences error', mpRes.status, JSON.stringify(data));
    return json({ error: data.message ?? 'Error al crear preferencia' }, 502);
  }
  return json({ preferenceId: data.id, initPoint: data.init_point, sandboxInitPoint: data.sandbox_init_point });
}

async function internalBuscarPago(request, env) {
  const { tenantId, ref, paymentId } = await request.json();
  if (!tenantId || !REF_RE.test(ref || '')) return json({ error: 'bad_request' }, 400);
  const token = await getTenantToken(env, tenantId);
  if (!token) return json({ error: 'tenant_not_connected' }, 409);

  if (paymentId) {
    const r = await fetchPayment(token, paymentId);
    if (r.payment && r.payment.external_reference === ref) return json({ payment: summarizePayment(r.payment) });
  }

  const url = `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc&limit=20`;
  const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
  if (!res.ok) return json({ error: `search_${res.status}` }, 502);
  const results = (await res.json()).results ?? [];
  const pick = results.find(p => p.status === 'approved') ?? results[0] ?? null;
  return json({ payment: pick ? summarizePayment(pick) : null });
}

async function internalReembolsar(request, env) {
  const { tenantId, paymentId } = await request.json();
  if (!tenantId || !paymentId) return json({ error: 'bad_request' }, 400);
  const token = await getTenantToken(env, tenantId);
  if (!token) return json({ error: 'tenant_not_connected' }, 409);

  const current = await fetchPayment(token, paymentId);
  if (current.payment?.status === 'refunded') return json({ ok: true, alreadyRefunded: true });

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {
    method: 'POST',
    headers: {
      'Authorization':     `Bearer ${token}`,
      'Content-Type':      'application/json',
      'X-Idempotency-Key': `refund-${paymentId}`,
    },
    body: '{}',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('MP refund error', paymentId, res.status, JSON.stringify(data));
    return json({ error: data.message ?? 'refund_failed' }, 502);
  }
  return json({ ok: true, refundId: data.id ?? null });
}

// Puente de regreso a la app mobile: Mercado Pago solo acepta back_urls https.
function retornoApp(request) {
  const { searchParams } = new URL(request.url);
  const ref    = REF_RE.test(searchParams.get('ref') || '') ? searchParams.get('ref') : '';
  const status = (searchParams.get('collection_status') || searchParams.get('status') || '').replace(/[^a-z_]/gi, '');
  const query  = `ref=${ref}&status=${status}`;
  const appUrl    = `${APP_SCHEME}://pago?${query}`;
  const intentUrl = `intent://pago?${query}#Intent;scheme=${APP_SCHEME};package=${APP_PACKAGE};end`;

  return html(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Volver a Antológico</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FAF7F2;color:#2C2416;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;padding:24px;box-sizing:border-box}
  .card{max-width:360px;width:100%;background:#fff;border:1px solid #E5DDD0;border-radius:16px;padding:32px 24px;text-align:center}
  h1{font-size:20px;margin:0 0 8px}
  p{font-size:14px;color:#6B5D4D;line-height:1.5;margin:0 0 24px}
  a{display:block;background:#E85D4A;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:14px;border-radius:12px}
</style></head>
<body><div class="card">
  <h1>Volviendo a Antológico</h1>
  <p>Estamos confirmando tu pago. Si la app no se abre sola, tocá el botón.</p>
  <a id="open" href="${intentUrl}">Abrir la app</a>
</div>
<script>
  var isAndroid = /android/i.test(navigator.userAgent);
  if (!isAndroid) document.getElementById('open').href = ${JSON.stringify(appUrl)};
  location.replace(isAndroid ? ${JSON.stringify(intentUrl)} : ${JSON.stringify(appUrl)});
</script>
</body></html>`);
}

// ── Suscripciones recurrentes (Preapproval) ─────────────────────────────────

async function crearSuscripcion(request, env) {
  const { reason, amount, frequency, frequencyType, payerEmail, externalReference, backUrl } = await request.json();
  const accessToken = env.MP_ACCESS_TOKEN;

  const body = {
    reason,
    external_reference: externalReference,
    auto_recurring: {
      frequency:          Number(frequency),
      frequency_type:     frequencyType || 'months',
      transaction_amount: Number(amount),
      currency_id:        'ARS',
    },
    back_url: backUrl,
  };
  if (payerEmail) body.payer_email = payerEmail;

  const mpRes = await fetch('https://api.mercadopago.com/preapproval', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await mpRes.json();
  if (!mpRes.ok) {
    console.error('MP /preapproval error', mpRes.status, JSON.stringify(data));
    return json({ error: data.message ?? 'Error al crear suscripción' }, 500);
  }

  if (data.id && externalReference) {
    await env.MP_TENANTS.put(`sub:${data.id}`, JSON.stringify({
      externalReference,
      status: data.status,
      createdAt: new Date().toISOString(),
    }));
  }

  return json({
    preapprovalId: data.id,
    initPoint:     data.init_point,
    status:        data.status,
  });
}

async function verificarSuscripcion(request, env) {
  const { searchParams } = new URL(request.url);
  const preapprovalId = searchParams.get('preapprovalId');
  if (!preapprovalId) return json({ error: 'Missing preapprovalId' }, 400);

  const accessToken = env.MP_ACCESS_TOKEN;
  const mpRes = await fetch(`https://api.mercadopago.com/preapproval/${preapprovalId}`, {
    headers: { 'Authorization': `Bearer ${accessToken}` },
  });

  const data = await mpRes.json();
  if (!mpRes.ok) return json({ error: data.message ?? 'Error al verificar suscripción' }, 500);

  return json({
    preapprovalId: data.id,
    status:        data.status,
    payerEmail:    data.payer_email,
    reason:        data.reason,
    externalReference: data.external_reference,
    nextPaymentDate:   data.next_payment_date,
  });
}

// ── Webhook ──────────────────────────────────────────────────────────────────

async function handleSubscriptionNotification(env, id) {
  const mpRes = await fetch(`https://api.mercadopago.com/preapproval/${id}`, {
    headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}` },
  });
  if (!mpRes.ok) return;
  const sub = await mpRes.json();
  await env.MP_TENANTS.put(`sub:${sub.id}`, JSON.stringify({
    externalReference: sub.external_reference,
    status:            sub.status,
    payerEmail:        sub.payer_email,
    nextPaymentDate:   sub.next_payment_date,
    updatedAt:         new Date().toISOString(),
  }));
  console.log(`Subscription ${sub.id} updated to ${sub.status}`);
}

// Nunca confiamos en el cuerpo del webhook: el pago se vuelve a leer de la API
// de Mercado Pago con el token del tenant antes de reenviarlo a Firebase.
async function handlePaymentNotification(env, url, body, paymentId) {
  let tenantId = url.searchParams.get('tenant');
  if (!tenantId && body.user_id) tenantId = await env.MP_TENANTS.get(`mpuser:${body.user_id}`);
  if (!tenantId) return new Response('OK', { status: 200 });

  const token = await getTenantToken(env, tenantId);
  if (!token) return new Response('OK', { status: 200 });

  const r = await fetchPayment(token, paymentId);
  if (r.notFound) return new Response('OK', { status: 200 });
  if (r.error) return new Response('MP unavailable', { status: 502 });

  const payment = summarizePayment(r.payment);
  if (!REF_RE.test(payment.external_reference || '')) return new Response('OK', { status: 200 });

  const res = await fetch(CONFIRM_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': env.INTERNAL_SECRET },
    body: JSON.stringify({ ref: payment.external_reference, tenantId, payment }),
  });
  if (!res.ok) {
    console.error('mpConfirmarPago failed', res.status, await res.text().catch(() => ''));
    return new Response('Retry', { status: 500 });
  }
  return new Response('OK', { status: 200 });
}

async function webhookHandler(request, env) {
  const url = new URL(request.url);
  let body = {};
  try { body = await request.json(); } catch { /* IPN sin cuerpo */ }

  const type = body.type || body.topic || url.searchParams.get('type') || url.searchParams.get('topic');
  const id   = body.data?.id || url.searchParams.get('data.id') || url.searchParams.get('id');
  console.log('Webhook received', type, id, url.searchParams.get('tenant') || '');

  if (!id) return new Response('OK', { status: 200 });
  if (type === 'subscription_preapproval') {
    await handleSubscriptionNotification(env, id);
    return new Response('OK', { status: 200 });
  }
  if (type === 'payment') return handlePaymentNotification(env, url, body, id);
  return new Response('OK', { status: 200 });
}

// ── Router ────────────────────────────────────────────────────────────────────

const INTERNAL_ROUTES = {
  '/internal/oauth-url':          internalOauthUrl,
  '/internal/desconectar':        internalDesconectar,
  '/internal/preferencia-taller': internalPreferenciaTaller,
  '/internal/buscar-pago':        internalBuscarPago,
  '/internal/reembolsar':         internalReembolsar,
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const { pathname } = new URL(request.url);

    if (request.method === 'GET') {
      if (pathname === '/oauth/connect')        return oauthConnectLegacy(env);
      if (pathname === '/oauth/callback')       return oauthCallback(request, env);
      if (pathname === '/tenant-mp-config')     return getTenantMpConfig(request, env);
      if (pathname === '/suscripcion-status')   return verificarSuscripcion(request, env);
      if (pathname === '/retorno-app')          return retornoApp(request);
    }

    if (request.method === 'POST') {
      if (INTERNAL_ROUTES[pathname]) {
        if (!internalOk(request, env)) return json({ error: 'unauthorized' }, 401);
        return INTERNAL_ROUTES[pathname](request, env);
      }
      if (pathname === '/crear-suscripcion')    return crearSuscripcion(request, env);
      if (pathname === '/webhook')              return webhookHandler(request, env);
      if (pathname === '/crear-preferencia' || pathname === '/procesar-pago' || pathname === '/tenant-mp-disconnect') {
        return json({ error: 'Actualizá la app o recargá la página para continuar.' }, 410);
      }
    }

    return new Response('Not found', { status: 404 });
  },
};
