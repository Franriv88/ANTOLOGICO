const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const REDIRECT_URI   = 'https://antologico-mp.franriv2388.workers.dev/oauth/callback';
const CONFIRM_URL    = 'https://us-central1-antologico.cloudfunctions.net/mpConfirmarPago';
const SUSCRIPCION_URL = 'https://us-central1-antologico.cloudfunctions.net/mpSuscripcionWebhook';
const SUB_REF_RE     = /^(su|pc)_[a-f0-9]{32}$/;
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

// ── Suscripciones de tenants a Antológico (cuenta de la plataforma) ────────
// Se usan planes de suscripción (preapproval_plan): el tenant paga con la cuenta
// de Mercado Pago que quiera, sin depender de su email de Antológico.

function summarizePreapproval(p) {
  return {
    id:                  p.id,
    status:              p.status,
    preapproval_plan_id: p.preapproval_plan_id ?? null,
    next_payment_date:   p.next_payment_date ?? null,
    transaction_amount:  p.auto_recurring?.transaction_amount ?? null,
    frequency:           p.auto_recurring?.frequency ?? null,
    reason:              p.reason ?? null,
    date_created:        p.date_created ?? null,
  };
}

async function mpPlatform(env, path, init = {}) {
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`,
      'Content-Type':  'application/json',
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function internalSuscripcionPlan(request, env) {
  const { ref, reason, amount, frequency, freeTrialDias, backUrl } = await request.json();
  if (!SUB_REF_RE.test(ref || '') || !(Number(amount) > 0) || !backUrl) return json({ error: 'bad_request' }, 400);
  const autoRecurring = {
    frequency:          Number(frequency),
    frequency_type:     'months',
    transaction_amount: Number(amount),
    currency_id:        'ARS',
  };
  if (Number(freeTrialDias) > 0) autoRecurring.free_trial = { frequency: Number(freeTrialDias), frequency_type: 'days' };

  const r = await mpPlatform(env, '/preapproval_plan', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': `plan-${ref}` },
    body: JSON.stringify({ reason: String(reason).slice(0, 250), auto_recurring: autoRecurring, back_url: backUrl }),
  });
  if (!r.ok) {
    console.error('MP /preapproval_plan error', r.status, JSON.stringify(r.data));
    return json({ error: r.data.message ?? 'No se pudo crear la suscripción' }, 502);
  }
  return json({ planMpId: r.data.id, initPoint: r.data.init_point });
}

async function internalSuscripcionGet(request, env) {
  const { preapprovalId } = await request.json();
  if (!preapprovalId) return json({ error: 'bad_request' }, 400);
  const r = await mpPlatform(env, `/preapproval/${encodeURIComponent(preapprovalId)}`);
  if (r.status === 404) return json({ preapproval: null });
  if (!r.ok) return json({ error: `get_${r.status}` }, 502);
  return json({ preapproval: summarizePreapproval(r.data) });
}

async function internalSuscripcionBuscar(request, env) {
  const { planMpId } = await request.json();
  if (!planMpId) return json({ error: 'bad_request' }, 400);
  const r = await mpPlatform(env, `/preapproval/search?preapproval_plan_id=${encodeURIComponent(planMpId)}&sort=date_created:desc&limit=20`);
  if (!r.ok) return json({ error: `search_${r.status}` }, 502);
  const results = (r.data.results ?? []).filter(p => p.preapproval_plan_id === planMpId);
  const pick = results.find(p => p.status === 'authorized') ?? results[0] ?? null;
  return json({ preapproval: pick ? summarizePreapproval(pick) : null });
}

async function internalSuscripcionUpdate(request, env) {
  const { preapprovalId, status, amount } = await request.json();
  if (!preapprovalId || (!status && !(Number(amount) > 0))) return json({ error: 'bad_request' }, 400);
  if (status && !['paused', 'authorized', 'cancelled'].includes(status)) return json({ error: 'bad_status' }, 400);
  const body = {};
  if (status) body.status = status;
  if (Number(amount) > 0) body.auto_recurring = { transaction_amount: Number(amount), currency_id: 'ARS' };
  const r = await mpPlatform(env, `/preapproval/${encodeURIComponent(preapprovalId)}`, { method: 'PUT', body: JSON.stringify(body) });
  if (!r.ok) {
    console.error('MP PUT /preapproval error', preapprovalId, r.status, JSON.stringify(r.data));
    return json({ error: r.data.message ?? 'update_failed' }, 502);
  }
  return json({ preapproval: summarizePreapproval(r.data) });
}

// Cobro único en la cuenta de la plataforma (diferencia proporcional de un upgrade).
async function internalPreferenciaPlataforma(request, env) {
  const { ref, title, amount, backUrl } = await request.json();
  if (!SUB_REF_RE.test(ref || '') || !(Number(amount) > 0) || !backUrl) return json({ error: 'bad_request' }, 400);
  const origin = new URL(request.url).origin;
  const now = Date.now();
  const body = {
    items: [{ title: String(title).slice(0, 250), quantity: 1, unit_price: Number(amount), currency_id: 'ARS' }],
    external_reference: ref,
    notification_url:   `${origin}/webhook?platform=1`,
    back_urls:          { success: backUrl, failure: backUrl, pending: backUrl },
    expires:              true,
    expiration_date_from: new Date(now - 60000).toISOString(),
    expiration_date_to:   new Date(now + PREFERENCE_TTL_MS).toISOString(),
  };
  if (backUrl.startsWith('https://')) body.auto_return = 'approved';
  const r = await mpPlatform(env, '/checkout/preferences', {
    method: 'POST', headers: { 'X-Idempotency-Key': `pref-${ref}` }, body: JSON.stringify(body),
  });
  if (!r.ok) {
    console.error('MP platform preference error', r.status, JSON.stringify(r.data));
    return json({ error: r.data.message ?? 'Error al crear el cobro' }, 502);
  }
  return json({ preferenceId: r.data.id, initPoint: r.data.init_point });
}

async function internalBuscarPagoPlataforma(request, env) {
  const { ref } = await request.json();
  if (!SUB_REF_RE.test(ref || '')) return json({ error: 'bad_request' }, 400);
  const r = await mpPlatform(env, `/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc&limit=20`);
  if (!r.ok) return json({ error: `search_${r.status}` }, 502);
  const results = r.data.results ?? [];
  const pick = results.find(p => p.status === 'approved') ?? results[0] ?? null;
  return json({ payment: pick ? summarizePayment(pick) : null });
}

async function internalReembolsarPlataforma(request, env) {
  const { paymentId } = await request.json();
  if (!paymentId) return json({ error: 'bad_request' }, 400);
  const cur = await mpPlatform(env, `/v1/payments/${encodeURIComponent(paymentId)}`);
  if (cur.ok && cur.data.status === 'refunded') return json({ ok: true, alreadyRefunded: true });
  const r = await mpPlatform(env, `/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {
    method: 'POST', headers: { 'X-Idempotency-Key': `refund-${paymentId}` }, body: '{}',
  });
  if (!r.ok) {
    console.error('MP platform refund error', paymentId, r.status, JSON.stringify(r.data));
    return json({ error: r.data.message ?? 'refund_failed' }, 502);
  }
  return json({ ok: true });
}

async function forwardSuscripcion(env, payload) {
  const res = await fetch(SUSCRIPCION_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': env.INTERNAL_SECRET },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error('mpSuscripcionWebhook failed', res.status, await res.text().catch(() => ''));
    return new Response('Retry', { status: 500 });
  }
  return new Response('OK', { status: 200 });
}

// ── Webhook ──────────────────────────────────────────────────────────────────

async function handleSubscriptionNotification(env, preapprovalId) {
  const r = await mpPlatform(env, `/preapproval/${encodeURIComponent(preapprovalId)}`);
  if (r.status === 404) return new Response('OK', { status: 200 });
  if (!r.ok) return new Response('MP unavailable', { status: 502 });
  return forwardSuscripcion(env, { preapproval: summarizePreapproval(r.data) });
}

async function handleAuthorizedPaymentNotification(env, id) {
  const r = await mpPlatform(env, `/authorized_payments/${encodeURIComponent(id)}`);
  if (r.status === 404) return new Response('OK', { status: 200 });
  if (!r.ok) return new Response('MP unavailable', { status: 502 });
  const preapprovalId = r.data.preapproval_id;
  if (!preapprovalId) return new Response('OK', { status: 200 });
  return handleSubscriptionNotification(env, preapprovalId);
}

async function handlePlatformPaymentNotification(env, paymentId) {
  const r = await mpPlatform(env, `/v1/payments/${encodeURIComponent(paymentId)}`);
  if (r.status === 404) return new Response('OK', { status: 200 });
  if (!r.ok) return new Response('MP unavailable', { status: 502 });
  const payment = summarizePayment(r.data);
  if (!SUB_REF_RE.test(payment.external_reference || '')) return new Response('OK', { status: 200 });
  return forwardSuscripcion(env, { payment });
}

// Nunca confiamos en el cuerpo del webhook: el pago se vuelve a leer de la API
// de Mercado Pago con el token del tenant antes de reenviarlo a Firebase.
async function handlePaymentNotification(env, url, body, paymentId) {
  if (url.searchParams.get('platform') === '1') return handlePlatformPaymentNotification(env, paymentId);
  let tenantId = url.searchParams.get('tenant');
  if (!tenantId && body.user_id) tenantId = await env.MP_TENANTS.get(`mpuser:${body.user_id}`);
  if (!tenantId) return handlePlatformPaymentNotification(env, paymentId);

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
  if (type === 'subscription_preapproval' || type === 'preapproval') return handleSubscriptionNotification(env, id);
  if (type === 'subscription_authorized_payment') return handleAuthorizedPaymentNotification(env, id);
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
  '/internal/suscripcion-plan':   internalSuscripcionPlan,
  '/internal/suscripcion-get':    internalSuscripcionGet,
  '/internal/suscripcion-buscar': internalSuscripcionBuscar,
  '/internal/suscripcion-update': internalSuscripcionUpdate,
  '/internal/preferencia-plataforma':  internalPreferenciaPlataforma,
  '/internal/buscar-pago-plataforma':  internalBuscarPagoPlataforma,
  '/internal/reembolsar-plataforma':   internalReembolsarPlataforma,
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const { pathname } = new URL(request.url);

    if (request.method === 'GET') {
      if (pathname === '/oauth/connect')        return oauthConnectLegacy(env);
      if (pathname === '/oauth/callback')       return oauthCallback(request, env);
      if (pathname === '/tenant-mp-config')     return getTenantMpConfig(request, env);
      if (pathname === '/suscripcion-status')   return json({ error: 'Recargá la página para continuar.' }, 410);
      if (pathname === '/retorno-app')          return retornoApp(request);
    }

    if (request.method === 'POST') {
      if (INTERNAL_ROUTES[pathname]) {
        if (!internalOk(request, env)) return json({ error: 'unauthorized' }, 401);
        return INTERNAL_ROUTES[pathname](request, env);
      }
      if (pathname === '/crear-suscripcion')    return json({ error: 'Recargá la página para continuar.' }, 410);
      if (pathname === '/webhook')              return webhookHandler(request, env);
      if (pathname === '/crear-preferencia' || pathname === '/procesar-pago' || pathname === '/tenant-mp-disconnect') {
        return json({ error: 'Actualizá la app o recargá la página para continuar.' }, 410);
      }
    }

    return new Response('Not found', { status: 404 });
  },
};
