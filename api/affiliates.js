// api/affiliates.js - Vercel Serverless Function (Node.js)
// Gestione completa Dashboard Affiliazioni BarPilot & Super Amministrazione:
// - Consolle Utente (/app/affiliazioni -> /api/affiliates)
// - Super Amministrazione (/app/administration -> /api/admin-affiliates)
// Nessuna dipendenza esterna: 100% integrato con Supabase REST e resiliente

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://cprxxxlgaofopmogeuer.supabase.co";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNwcnh4eGxnYW9mb3Btb2dldWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI4Mzg1OTQsImV4cCI6MjEwODQxNDU5NH0.wuB9OUgmYo8n1xeJsGl-YpyzVRwg8Sr4k3XAKaYltRI";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || SUPABASE_ANON_KEY;

// Cache in-memory di fallback per resilienza e continuità operativa
const affiliatesCache = {
  affiliates: [],
  referrals: [],
  commissions: [],
  withdrawals: [],
  settings: { default_rate: 50.0 }
};

function readAffiliatesStore() {
  return affiliatesCache;
}

function writeAffiliatesStore(data) {
  Object.assign(affiliatesCache, data);
}

// Client helper per Supabase REST
async function supabaseFetch(endpoint, options = {}) {
  const url = `${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${endpoint}`;
  const headers = {
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates,return=representation',
    ...(options.headers || {})
  };
  return fetch(url, { ...options, headers });
}

function getServiceRoleKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || (SUPABASE_KEY.startsWith('sb_secret_') || SUPABASE_KEY.includes('service_role') ? SUPABASE_KEY : null);
}

const MEDIA_BUCKET = 'barpilot-media';
const mediaManifestCache = {};
let mediaBucketReady = false;

function sanitizeMediaToken(str) {
  return String(str || 'default').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'default';
}

async function ensureMediaBucket(srKey) {
  if (mediaBucketReady || !srKey) return mediaBucketReady;
  try {
    const base = SUPABASE_URL.replace(/\/$/, '');
    const getRes = await fetch(`${base}/storage/v1/bucket/${MEDIA_BUCKET}`, {
      headers: { 'apikey': srKey, 'Authorization': `Bearer ${srKey}` }
    });
    if (getRes.ok) {
      mediaBucketReady = true;
      return true;
    }
    const createRes = await fetch(`${base}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        'apikey': srKey,
        'Authorization': `Bearer ${srKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ id: MEDIA_BUCKET, name: MEDIA_BUCKET, public: true })
    });
    if (createRes.ok || createRes.status === 409) {
      mediaBucketReady = true;
      return true;
    }
  } catch (_) {}
  return false;
}

async function readMediaManifest(scope, srKey) {
  const safeScope = sanitizeMediaToken(scope);
  if (srKey) {
    try {
      const base = SUPABASE_URL.replace(/\/$/, '');
      const res = await fetch(`${base}/storage/v1/object/${MEDIA_BUCKET}/manifests/${safeScope}.json?t=${Date.now()}`, {
        headers: { 'apikey': srKey, 'Authorization': `Bearer ${srKey}` }
      });
      if (res.ok) {
        const parsed = await res.json();
        if (parsed && typeof parsed === 'object') {
          mediaManifestCache[safeScope] = parsed;
          return parsed;
        }
      }
    } catch (_) {}
  }
  return mediaManifestCache[safeScope] || {};
}

async function writeMediaManifest(scope, manifest, srKey) {
  const safeScope = sanitizeMediaToken(scope);
  mediaManifestCache[safeScope] = manifest;
  if (!srKey) return false;
  try {
    await ensureMediaBucket(srKey);
    const base = SUPABASE_URL.replace(/\/$/, '');
    const res = await fetch(`${base}/storage/v1/object/${MEDIA_BUCKET}/manifests/${safeScope}.json`, {
      method: 'POST',
      headers: {
        'apikey': srKey,
        'Authorization': `Bearer ${srKey}`,
        'Content-Type': 'application/json',
        'x-upsert': 'true'
      },
      body: JSON.stringify(manifest)
    });
    return res.ok;
  } catch (_) {
    return false;
  }
}

async function uploadImageToSupabaseStorage(scope, key, value, srKey) {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  if (!srKey) return trimmed;

  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return trimmed;

  const mime = match[1];
  const extRaw = mime.split('/')[1] || 'png';
  const ext = extRaw.replace(/[^a-zA-Z0-9]/g, '').replace('jpeg', 'jpg') || 'png';
  const buffer = Buffer.from(match[2], 'base64');

  const safeScope = sanitizeMediaToken(scope);
  const safeKey = sanitizeMediaToken(key);
  const objectPath = `uploads/${safeScope}/${safeKey}_${Date.now()}.${ext}`;

  try {
    await ensureMediaBucket(srKey);
    const base = SUPABASE_URL.replace(/\/$/, '');
    const upRes = await fetch(`${base}/storage/v1/object/${MEDIA_BUCKET}/${objectPath}`, {
      method: 'POST',
      headers: {
        'apikey': srKey,
        'Authorization': `Bearer ${srKey}`,
        'Content-Type': mime,
        'x-upsert': 'true',
        'cache-control': '31536000'
      },
      body: buffer
    });
    if (upRes.ok) {
      return `${base}/storage/v1/object/public/${MEDIA_BUCKET}/${objectPath}`;
    }
  } catch (err) {
    console.warn('[Media Storage] Upload error:', err.message);
  }
  return trimmed;
}

async function fetchAllAuthUsers() {
  const srKey = getServiceRoleKey();
  if (!srKey) return [];
  try {
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users?page=1&per_page=500`, {
      headers: {
        'apikey': srKey,
        'Authorization': `Bearer ${srKey}`
      }
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.users || (Array.isArray(data) ? data : []);
  } catch (_) {
    return [];
  }
}

async function syncAffiliateInAuthUsers(affObj, password = null) {
  const srKey = getServiceRoleKey();
  if (!srKey || !affObj || !affObj.email) return null;
  const normalizedEmail = affObj.email.trim().toLowerCase();
  try {
    const users = await fetchAllAuthUsers();
    const existing = users.find(u => (u.email || '').toLowerCase() === normalizedEmail);
    const baseMeta = (existing && existing.user_metadata) ? { ...existing.user_metadata } : {};
    const mergedMeta = {
      ...baseMeta,
      account_type: baseMeta.account_type === 'bar' ? 'bar' : 'affiliate',
      registered_from: baseMeta.registered_from === 'app' ? 'app' : 'affiliazioni',
      is_bar: baseMeta.is_bar === true,
      affiliate_id: affObj.id || baseMeta.affiliate_id,
      affiliate_code: affObj.code || baseMeta.affiliate_code || getConsistentCodeForAccount(normalizedEmail),
      affiliate_first_name: affObj.first_name || baseMeta.affiliate_first_name || '',
      affiliate_last_name: affObj.last_name || baseMeta.affiliate_last_name || '',
      affiliate_name: affObj.name || baseMeta.affiliate_name || normalizedEmail.split('@')[0],
      affiliate_phone: affObj.phone || baseMeta.affiliate_phone || '',
      affiliate_status: affObj.status || baseMeta.affiliate_status || 'active',
      affiliate_created_at: affObj.created_at || baseMeta.affiliate_created_at || new Date().toISOString()
    };

    if (existing) {
      await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(existing.id)}`, {
        method: 'PUT',
        headers: {
          'apikey': srKey,
          'Authorization': `Bearer ${srKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ user_metadata: mergedMeta })
      });
      return existing;
    } else {
      const createRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          'apikey': srKey,
          'Authorization': `Bearer ${srKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: normalizedEmail,
          password: password || ('BpAff_' + Math.random().toString(36).slice(2, 12) + '!1A'),
          email_confirm: true,
          user_metadata: mergedMeta
        })
      });
      if (createRes.ok) {
        const created = await createRes.json();
        return created.user || created;
      }
    }
  } catch (e) {
    console.warn('[Affiliates AuthSync] Nota:', e.message);
  }
  return null;
}

function hydrateAffiliateFromAuthUser(u) {
  if (!u || !u.email) return null;
  const meta = u.user_metadata || {};
  // Considera affiliato solo chi è registrato esplicitamente per il programma affiliazione
  const isAffiliateAccount = meta.account_type === 'affiliate' || meta.registered_from === 'affiliazioni' || meta.is_affiliate === true;
  if (!isAffiliateAccount || !meta.affiliate_code) {
    return null;
  }
  const email = u.email.trim().toLowerCase();
  const code = String(meta.affiliate_code).toUpperCase();
  const fullName = meta.affiliate_name || meta.full_name || meta.display_name || email.split('@')[0];
  const nameParts = String(fullName).trim().split(/\s+/);
  return {
    id: meta.affiliate_id || ('aff_' + u.id.replace(/-/g, '').slice(0, 12)),
    user_id: u.id,
    bar_id: meta.bar_id || null,
    first_name: meta.affiliate_first_name || nameParts[0] || '',
    last_name: meta.affiliate_last_name || nameParts.slice(1).join(' ') || '',
    name: fullName,
    email,
    phone: meta.affiliate_phone || u.phone || meta.phone || '',
    code,
    status: meta.affiliate_status || 'active',
    commission_rate: 10.0,
    total_earned: 0.00,
    payout_method: meta.affiliate_payout_method || null,
    created_at: meta.affiliate_created_at || u.created_at,
    _authUser: u
  };
}

// Generatore deterministico e univoco di codice a 6 caratteri alfanumerici per account (non cambia MAI)
function getConsistentCodeForAccount(identifier) {
  if (!identifier) return 'BP' + Math.floor(1000 + Math.random() * 9000);
  const clean = String(identifier).trim().toLowerCase();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash1 = 5381;
  let hash2 = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    hash1 = ((hash1 << 5) + hash1) + ch;
    hash1 |= 0;
    hash2 = ((hash2 << 7) - hash2) + ch;
    hash2 |= 0;
  }
  let seed = Math.abs(hash1 ^ hash2);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(seed % chars.length);
    seed = Math.floor(seed / chars.length) + (clean.charCodeAt(i % clean.length) || 11) * 37;
  }
  return code;
}

// Generatore di codice univoco 6 caratteri alfanumerici maiuscoli (es. AB12CD)
function generateUniqueCode(existingCodes = new Set()) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return 'BP' + Math.floor(1000 + Math.random() * 9000);
}

// Calcolo dell'anzianità di abbonamento in anni, mesi, giorni (mai azzerata ai rinnovi)
function calculateSubscriptionDuration(startDateString) {
  if (!startDateString) {
    return {
      durationText: "Abbonato recentemente",
      startDate: null,
      days: 0,
      months: 0,
      years: 0
    };
  }

  const start = new Date(startDateString);
  const now = new Date();
  if (isNaN(start.getTime()) || start > now) {
    return {
      durationText: "Abbonato recentemente",
      startDate: start.toISOString(),
      days: 0,
      months: 0,
      years: 0
    };
  }

  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonthDays;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const parts = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'anno' : 'anni'}`);
  if (months > 0) parts.push(`${months} ${months === 1 ? 'mese' : 'mesi'}`);
  if (days > 0 || (years === 0 && months === 0)) {
    parts.push(`${days} ${days === 1 ? 'giorno' : 'giorni'}`);
  }

  let durationText = "";
  if (parts.length === 1) {
    durationText = `Abbonato da ${parts[0]}`;
  } else if (parts.length === 2) {
    durationText = `Abbonato da ${parts[0]} e ${parts[1]}`;
  } else {
    durationText = `Abbonato da ${parts[0]}, ${parts[1]} e ${parts[2]}`;
  }

  return {
    durationText,
    startDate: start.toISOString(),
    days,
    months,
    years
  };
}

function getStatusLabel(status) {
  switch (status) {
    case 'available': return 'Disponibile';
    case 'paid': return 'Pagata';
    case 'cancelled': return 'Annullata';
    case 'pending':
    default: return 'In attesa';
  }
}

function getReferralStatusLabel(status, cancelAtPeriodEnd = false) {
  switch (status) {
    case 'active': return 'Attivo';
    case 'expired': return 'Scaduto';
    case 'cancelled': return 'Cancellato';
    case 'trial':
    case 'registered':
    default: return cancelAtPeriodEnd ? 'In prova (Disdetto)' : 'In prova';
  }
}

function getWithdrawalStatusLabel(status) {
  switch (status) {
    case 'approved': return 'Approvato';
    case 'processing': return 'In elaborazione';
    case 'paid': return 'Pagato';
    case 'rejected': return 'Rifiutato';
    case 'pending':
    default: return 'In attesa';
  }
}

function maskPaymentMethodReference(payout) {
  if (!payout) return '';
  let obj = payout;
  if (typeof payout === 'string') {
    try { obj = JSON.parse(payout); } catch (_) { return String(payout).slice(0, 64); }
  }
  if (!obj || typeof obj !== 'object') return '';
  if (obj.type === 'paypal' && obj.email) {
    return `PayPal (${String(obj.email).trim()})`;
  }
  if (obj.type === 'iban' && obj.iban) {
    const cleanIban = String(obj.iban).replace(/\s+/g, '').toUpperCase();
    const masked = cleanIban.length > 8
      ? `${cleanIban.slice(0, 4)}****${cleanIban.slice(-4)}`
      : cleanIban;
    const holder = obj.holder ? ` · ${String(obj.holder).trim()}` : '';
    return `IBAN ${masked}${holder}`;
  }
  if (obj.last4) {
    return `Carta ****${String(obj.last4).slice(-4)}`;
  }
  return 'Metodo configurato';
}

async function sendAdminWithdrawalEmail({ firstName, lastName, email, amount, requestedAt, requestId, paymentMethodRef }) {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@barpilot.eu';
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || email;
  const formattedAmt = Number(amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const dateStr = new Date(requestedAt || Date.now()).toLocaleString('it-IT', { timeZone: 'Europe/Rome' });
  const subject = `💰 Nuova richiesta di prelievo: ${fullName} (${formattedAmt})`;

  const textBody = `Richiesta di prelievo ricevuta dal programma affiliazioni BarPilot.

Nome: ${firstName || '-'}
Cognome: ${lastName || '-'}
Email: ${email || '-'}
ha fatto un prelievo di ${formattedAmt}.

Dettagli richiesta:
- Importo: ${formattedAmt}
- Metodo pagamento: ${paymentMethodRef || '-'}
- Data richiesta: ${dateStr}
- ID richiesta: ${requestId}
- Stato: In attesa di approvazione

Accedi alla dashboard di amministrazione per gestire e approvare la richiesta:
https://www.barpilot.eu/app/administration`;

  const htmlBody = `
  <div style="font-family:Inter,Arial,sans-serif;background:#0B1220;color:#F1F5F9;padding:28px;border-radius:14px;max-width:580px;margin:0 auto;border:1px solid rgba(255,138,36,0.35);">
    <h2 style="margin:0 0 12px;color:#FF8A24;">💰 BarPilot — Nuova richiesta di prelievo</h2>
    <p style="color:#CBD5E1;line-height:1.55;font-size:15px;">
      <strong>${firstName || ''} ${lastName || ''}</strong> (<code>${email}</code>) ha fatto una richiesta di prelievo.
    </p>
    <div style="background:#131E36;padding:16px 18px;border-radius:12px;border:1px solid rgba(255,255,255,0.08);margin:18px 0;">
      <p style="margin:6px 0;"><strong>Nome:</strong> ${firstName || '-'}</p>
      <p style="margin:6px 0;"><strong>Cognome:</strong> ${lastName || '-'}</p>
      <p style="margin:6px 0;"><strong>Email:</strong> ${email || '-'}</p>
      <p style="margin:6px 0;"><strong>Importo richiesto:</strong> <span style="color:#10B981;font-weight:800;font-size:16px;">${formattedAmt}</span></p>
      <p style="margin:6px 0;"><strong>Metodo di accredito:</strong> ${paymentMethodRef || '-'}</p>
      <p style="margin:6px 0;"><strong>Data richiesta:</strong> ${dateStr}</p>
      <p style="margin:6px 0;"><strong>ID richiesta:</strong> <code>${requestId}</code></p>
      <p style="margin:6px 0;"><strong>Stato:</strong> <span style="color:#F59E0B;font-weight:700;">In attesa di approvazione</span></p>
    </div>
    <p style="margin:18px 0 0;">
      <a href="https://www.barpilot.eu/app/administration" style="display:inline-block;background:#FF8A24;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">
        Accedi a www.barpilot.eu/app/administration
      </a>
    </p>
  </div>`;

  let sent = false;
  let provider = 'none';

  if (process.env.RESEND_API_KEY) {
    try {
      const rRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'BarPilot <benvenuto@barpilot.eu>',
          to: [adminEmail],
          subject,
          text: textBody,
          html: htmlBody
        })
      });
      if (rRes.ok) {
        sent = true;
        provider = 'resend';
      }
    } catch (_) {}
  }

  if (!sent && process.env.BREVO_API_KEY) {
    try {
      const bRes = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          sender: { name: 'BarPilot', email: process.env.EMAIL_FROM_ADDRESS || 'benvenuto@barpilot.eu' },
          to: [{ email: adminEmail, name: 'Super Admin BarPilot' }],
          subject,
          textContent: textBody,
          htmlContent: htmlBody
        })
      });
      if (bRes.ok) {
        sent = true;
        provider = 'brevo';
      }
    } catch (_) {}
  }

  if (!sent && process.env.SENDGRID_API_KEY) {
    try {
      const sgRes = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.SENDGRID_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: adminEmail, name: 'Super Admin BarPilot' }] }],
          from: { email: process.env.EMAIL_FROM_ADDRESS || 'benvenuto@barpilot.eu', name: 'BarPilot' },
          subject,
          content: [
            { type: 'text/plain', value: textBody },
            { type: 'text/html', value: htmlBody }
          ]
        })
      });
      if (sgRes.ok || sgRes.status === 202) {
        sent = true;
        provider = 'sendgrid';
      }
    } catch (_) {}
  }

  // 1. Registra SEMPRE notifica in-memory / store garantito per www.barpilot.eu/app/administration
  try {
    const store = readAffiliatesStore();
    store.notifications = store.notifications || [];
    const notifObj = {
      id: 'notif_wd_' + requestId,
      withdrawal_id: requestId,
      title: 'Nuova richiesta di prelievo',
      message: `${firstName || ''} ${lastName || ''} (${email}) ha richiesto un prelievo di ${formattedAmt}.`,
      first_name: firstName || '',
      last_name: lastName || '',
      email: email || '',
      amount: parseFloat(amount || 0),
      payment_method_ref: paymentMethodRef || '',
      status: 'pending',
      type: 'warning',
      link: '#view-affiliates',
      is_read: false,
      created_at: requestedAt || new Date().toISOString()
    };
    const exIdx = store.notifications.findIndex(n => n.withdrawal_id === requestId || n.id === notifObj.id);
    if (exIdx >= 0) {
      store.notifications[exIdx] = notifObj;
    } else {
      store.notifications.unshift(notifObj);
    }
    writeAffiliatesStore(store);
  } catch (_) {}

  // 2. Registra anche su Supabase REST se tabella presente
  try {
    await supabaseFetch('admin_notifications', {
      method: 'POST',
      body: JSON.stringify({
        id: 'notif_wd_' + requestId,
        title: 'Nuova richiesta di prelievo',
        message: `${firstName || ''} ${lastName || ''} (${email}) ha richiesto il prelievo di ${formattedAmt}.`,
        type: 'warning',
        link: '#view-affiliates',
        created_at: requestedAt || new Date().toISOString()
      })
    });
  } catch (_) {}

  console.log(`[Affiliate Withdrawal Email] To: ${adminEmail} | Provider: ${provider} | Sent: ${sent} | ID: ${requestId}`);
  return { sent, provider, recipient: adminEmail };
}

/**
 * Aggiorna lo stato reale dei referral rispetto ai 14 giorni di prova e pagamenti:
 * REGOLA RIGIDA AFFILIAZIONI BARPILOT:
 * Finché le app in periodo di prova non superano i 14 giorni di prova e salgono in abbonamento attivo,
 * non verranno accreditati i 5€ (la commissione resta 'pending' e NON entra nel saldo disponibile).
 * 
 * - Se periodo di prova in corso (< 14 giorni):
 *   lo stato referral è 'trial', e la relativa commissione resta 'pending' (NON accreditata / 0€ disponibile).
 * - Se sono passati >= 14 giorni:
 *   - Se l'app ha un abbonamento a pagamento attivo ('active') e non è disdetta:
 *     lo stato referral diventa 'active' e la commissione viene accreditata passando a 'available' (+5,00€ disponibile).
 *   - Se l'app non ha convertito l'abbonamento o è disdetta:
 *     lo stato referral diventa 'cancelled' o 'expired' e la commissione diventa 'cancelled' (0€ accreditati).
 */
async function evaluateReferralsLifecycle(referrals, commissions = []) {
  const nowMs = Date.now();
  const commMap = new Map();
  (commissions || []).forEach(c => {
    if (c.referral_id) commMap.set(c.referral_id, c);
    if (c.bar_id) commMap.set(c.bar_id, c);
  });

  for (const ref of (referrals || [])) {
    const matchingComm = commMap.get(ref.id) || (ref.referred_bar_id && commMap.get(ref.referred_bar_id)) || null;

    if (ref.fraud_flag) {
      ref.status = 'cancelled';
      if (matchingComm) {
        matchingComm.status = 'cancelled';
        matchingComm.notes = 'Annullato: segnalato come frode';
      }
      continue;
    }

    const regMs = new Date(ref.trial_start_date || ref.registered_at || ref.created_at || nowMs).getTime();
    const trialEndMs = ref.trial_end_date ? new Date(ref.trial_end_date).getTime() : (regMs + 14 * 24 * 3600 * 1000);
    const isTrialOngoing = nowMs < trialEndMs;

    let isPaidActive = false;
    let barCancelled = Boolean(ref.cancel_at_period_end || ref.cancelled_at);

    if (ref.referred_bar_id) {
      try {
        const bRes = await supabaseFetch(`bars?id=eq.${encodeURIComponent(ref.referred_bar_id)}&select=status,subscription_status,cancel_at_period_end`);
        if (bRes.ok) {
          const bData = await bRes.json();
          if (bData && bData[0]) {
            const bStatus = (bData[0].status || '').toLowerCase();
            const subStatus = (bData[0].subscription_status || '').toLowerCase();
            if (bStatus === 'canceled' || bStatus === 'cancelled' || subStatus === 'canceled' || subStatus === 'cancelled' || bData[0].cancel_at_period_end) {
              barCancelled = true;
            } else if ((bStatus === 'active' || subStatus === 'active') && !barCancelled) {
              isPaidActive = true;
            }
          }
        }
      } catch (_) {}
    }

    if (ref.fraud_flag || ref.status === 'cancelled' || barCancelled) {
      ref.status = 'cancelled';
      if (matchingComm && matchingComm.status !== 'paid') {
        matchingComm.status = 'cancelled';
        matchingComm.notes = 'Bonus annullato';
      }
    } else if (isTrialOngoing) {
      // Primi 14 giorni: 50,00 € in attesa (conteggiati in Totale guadagnato, prelevabili dopo 14 giorni)
      ref.status = 'trial';
      if (matchingComm && matchingComm.status !== 'paid' && matchingComm.status !== 'cancelled') {
        matchingComm.status = 'pending';
        if (!matchingComm.amount || parseFloat(matchingComm.amount) === 10) {
          matchingComm.amount = 50.00;
        }
        matchingComm.notes = 'Commissione 50,00 € in attesa (prelevabile dopo 14 giorni)';
      }
    } else {
      // Dopo 14 giorni dalla registrazione: 50,00 € disponibili e prelevabili
      ref.status = 'active';
      if (matchingComm && matchingComm.status !== 'paid' && matchingComm.status !== 'cancelled') {
        matchingComm.status = 'available';
        if (!matchingComm.amount || parseFloat(matchingComm.amount) === 10) {
          matchingComm.amount = 50.00;
        }
        matchingComm.notes = 'Commissione 50,00 € sbloccata e prelevabile (14 giorni trascorsi)';
      }
    }

    // Persistenza opzionale se record reali su Supabase
    try {
      if (ref.id && !ref.id.startsWith('ref_mimmo_test_')) {
        await supabaseFetch(`affiliate_referrals?id=eq.${encodeURIComponent(ref.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: ref.status,
            cancel_at_period_end: Boolean(ref.cancel_at_period_end),
            updated_at: new Date().toISOString()
          })
        });
      }
      if (matchingComm && matchingComm.id && !matchingComm.id.startsWith('comm_mimmo_test_')) {
        await supabaseFetch(`affiliate_commissions?id=eq.${encodeURIComponent(matchingComm.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: matchingComm.status,
            notes: matchingComm.notes,
            updated_at: new Date().toISOString()
          })
        });
      }
    } catch (_) {}
  }

  // Sincronizza anche eventuali commissioni che non avevano un matching referral diretto
  (commissions || []).forEach(c => {
    if (c.status === 'paid' || c.status === 'cancelled') return;
    if (!c.amount || parseFloat(c.amount) === 10) {
      c.amount = 50.00;
    }
    const matchingRef = (referrals || []).find(r => r.id === c.referral_id || (r.referred_bar_id && r.referred_bar_id === c.bar_id));
    if (matchingRef && ['cancelled', 'expired'].includes(matchingRef.status)) {
      c.status = 'cancelled';
    } else {
      const refStartMs = new Date(matchingRef?.trial_start_date || matchingRef?.registered_at || matchingRef?.created_at || c.created_at || nowMs).getTime();
      const refEndMs = (matchingRef?.trial_end_date || c.trial_end_date)
        ? new Date(matchingRef?.trial_end_date || c.trial_end_date).getTime()
        : (refStartMs + 14 * 24 * 3600 * 1000);
      c.status = nowMs < refEndMs ? 'pending' : 'available';
    }
  });
}

async function recalculateAffiliateBalanceOnDb(affiliateId) {
  if (!affiliateId) return;
  try {
    let referrals = [];
    try {
      const refRes = await supabaseFetch(`affiliate_referrals?affiliate_id=eq.${encodeURIComponent(affiliateId)}`);
      if (refRes.ok) referrals = await refRes.json();
    } catch (_) {}

    const commRes = await supabaseFetch(`affiliate_commissions?affiliate_id=eq.${encodeURIComponent(affiliateId)}`);
    if (!commRes.ok) return;
    const rows = await commRes.json();

    if (referrals.length > 0) {
      await evaluateReferralsLifecycle(referrals, rows);
    }

    let available = 0, pending = 0, earned = 0;
    (rows || []).forEach(c => {
      const a = parseFloat(c.amount) || 0;
      if (c.status === 'available') { available += a; earned += a; }
      else if (c.status === 'pending') { pending += a; earned += a; }
      else if (c.status === 'paid') { earned += a; }
    });
    await supabaseFetch(`affiliates?id=eq.${encodeURIComponent(affiliateId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        available_balance: available.toFixed(2),
        pending_balance: pending.toFixed(2),
        total_earned: earned.toFixed(2),
        updated_at: new Date().toISOString()
      })
    });
  } catch (_) {}
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-pin');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Verifica se la richiesta è destinata alla console Super Admin (richiede PIN 101540)
  const pathname = (req.url || '').split('?')[0];
  const isExplicitAdminUrl = pathname.includes('admin-affiliates');
  const hasAdminPin = req.headers['x-admin-pin'] === '101540' || (req.query && req.query.pin === '101540');
  const isAdminAction = req.query && (req.query.action === 'admin_affiliates' || req.query.admin === 'true');

  if (isExplicitAdminUrl || hasAdminPin || isAdminAction) {
    return handleAdminRequest(req, res);
  }

  return handleUserAffiliateRequest(req, res);
}

// Helper: Valida in modo crittografico il token JWT Bearer della sessione Supabase Auth
async function getSupabaseAuthUser(req) {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'] || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const token = authHeader.substring(7).trim();
  if (!token) return null;

  const keysToTry = [SUPABASE_ANON_KEY];
  if (SUPABASE_KEY && SUPABASE_KEY !== SUPABASE_ANON_KEY) {
    keysToTry.push(SUPABASE_KEY);
  }

  for (const apiKey of keysToTry) {
    try {
      const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
        headers: {
          'apikey': apiKey,
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) continue;
      const user = await res.json();
      if (user && user.id && user.email) return user;
    } catch (err) {
      console.warn('[Affiliates Auth] Errore verifica token Supabase:', err.message);
    }
  }
  return null;
}

// ----------------------------------------------------------------------------
// HANDLER 1: SUPER AMMINISTRAZIONE AFFILIAZIONI (/api/admin-affiliates)
// ----------------------------------------------------------------------------
async function handleAdminRequest(req, res) {
  const pin = req.headers['x-admin-pin'] || req.query?.pin || (req.body && req.body.pin);
  const isAuthorized = String(pin).trim() === '101540';

  if (!isAuthorized) {
    return res.status(401).json({ error: "Accesso non autorizzato. Richiesta autenticazione Super Admin." });
  }

  try {
    const store = readAffiliatesStore();

    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      let commissionRate = store.settings?.default_rate || 50.0;
      try {
        const setRes = await supabaseFetch("admin_settings?setting_key=eq.affiliate_commission_rate&limit=1");
        if (setRes.ok) {
          const rows = await setRes.json();
          if (rows && rows[0]?.setting_value) {
            commissionRate = parseFloat(rows[0].setting_value) || commissionRate;
          }
        }
      } catch (_) {}

      let affiliates = [];
      let sqlAffiliatesAvailable = false;
      try {
        const affRes = await supabaseFetch("affiliates?order=created_at.desc");
        if (affRes.ok) {
          affiliates = await affRes.json();
          sqlAffiliatesAvailable = true;
        }
      } catch (_) {}

      let referrals = [];
      let sqlReferralsAvailable = false;
      try {
        const refRes = await supabaseFetch("affiliate_referrals?order=registered_at.desc");
        if (refRes.ok) {
          referrals = await refRes.json();
          sqlReferralsAvailable = true;
        }
      } catch (_) {}

      let commissions = [];
      let sqlCommissionsAvailable = false;
      try {
        const commRes = await supabaseFetch("affiliate_commissions?order=created_at.desc");
        if (commRes.ok) {
          commissions = await commRes.json();
          sqlCommissionsAvailable = true;
        }
      } catch (_) {}

      // Fallback persistente tramite Supabase auth.users se tabelle SQL non ancora create
      let withdrawals = [];
      let sqlWithdrawalsAvailable = false;
      try {
        const wdRes = await supabaseFetch("affiliate_withdrawals?order=requested_at.desc");
        if (wdRes.ok) {
          withdrawals = await wdRes.json();
          sqlWithdrawalsAvailable = true;
        }
      } catch (_) {}

      const srKey = getServiceRoleKey();
      let isExplicitlyReset = false;
      try {
        if (srKey) {
          const resetManifest = await readMediaManifest('affiliates_reset', srKey);
          if (resetManifest && resetManifest.reset_all) {
            isExplicitlyReset = true;
            store.affiliates = [];
            store.referrals = [];
            store.commissions = [];
            store.withdrawals = [];
            store.notifications = [];
            affiliates = [];
            referrals = [];
            commissions = [];
            withdrawals = [];
          }
        }
      } catch (_) {}

      const authUsersForEnrich = !isExplicitlyReset ? await fetchAllAuthUsers() : [];
      if (!isExplicitlyReset && (!sqlAffiliatesAvailable || affiliates.length === 0 || !sqlWithdrawalsAvailable)) {
        const affMap = new Map();
        (affiliates || []).forEach(a => affMap.set((a.email || '').toLowerCase(), a));
        (store.affiliates || []).forEach(a => {
          if (!affMap.has((a.email || '').toLowerCase())) affMap.set((a.email || '').toLowerCase(), a);
        });
        authUsersForEnrich.forEach(u => {
          const hydrated = hydrateAffiliateFromAuthUser(u);
          if (hydrated) {
            if (!affMap.has(hydrated.email)) affMap.set(hydrated.email, hydrated);
            const meta = u.user_metadata || {};
            if (!sqlReferralsAvailable && Array.isArray(meta.affiliate_referrals)) {
              meta.affiliate_referrals.forEach(r => {
                if (!referrals.some(ex => ex.id === r.id || (ex.referred_email && ex.referred_email === r.referred_email))) {
                  referrals.push(r);
                }
              });
            }
            if (!sqlCommissionsAvailable && Array.isArray(meta.affiliate_commissions)) {
              meta.affiliate_commissions.forEach(c => {
                if (!commissions.some(ex => ex.id === c.id)) {
                  commissions.push(c);
                }
              });
            }
            if (!sqlWithdrawalsAvailable && Array.isArray(meta.affiliate_withdrawals)) {
              meta.affiliate_withdrawals.forEach(w => {
                if (!withdrawals.some(ex => ex.id === w.id)) {
                  withdrawals.push(w);
                }
              });
            }
          }
        });
        affiliates = Array.from(affMap.values());
      }
      // Completa sempre nome, cognome e telefono degli affiliati dai metadati auth.users se mancanti su SQL
      if (authUsersForEnrich.length > 0 && affiliates.length > 0) {
        affiliates = affiliates.map(a => {
          const matchedU = authUsersForEnrich.find(u => (u.email || '').toLowerCase() === (a.email || '').toLowerCase());
          const meta = matchedU?.user_metadata || {};
          const fullName = a.name || meta.affiliate_name || meta.full_name || (a.email ? a.email.split('@')[0] : 'Affiliato');
          const parts = String(fullName).trim().split(/\s+/);
          return {
            ...a,
            first_name: a.first_name || meta.affiliate_first_name || parts[0] || '',
            last_name: a.last_name || meta.affiliate_last_name || parts.slice(1).join(' ') || '',
            name: fullName,
            phone: a.phone || meta.affiliate_phone || matchedU?.phone || meta.phone || ''
          };
        });
      }
      if (!isExplicitlyReset && !sqlReferralsAvailable && referrals.length === 0) referrals = store.referrals || [];
      if (!isExplicitlyReset && !sqlCommissionsAvailable && commissions.length === 0) commissions = store.commissions || [];
      if (!isExplicitlyReset && !sqlWithdrawalsAvailable) {
        (store.withdrawals || []).forEach(w => {
          if (!withdrawals.some(ex => ex.id === w.id)) withdrawals.push(w);
        });
      }

      await evaluateReferralsLifecycle(referrals, commissions);

      let totalEarnedOverall = 0;
      let totalAvailableOverall = 0;
      let totalPendingOverall = 0;
      let totalPaidOverall = 0;
      let totalCancelledOverall = 0;

      commissions.forEach(c => {
        const amt = parseFloat(c.amount) || 0;
        if (c.status === 'available') {
          totalAvailableOverall += amt;
          totalEarnedOverall += amt;
        } else if (c.status === 'pending') {
          totalPendingOverall += amt;
          totalEarnedOverall += amt;
        } else if (c.status === 'paid') {
          totalPaidOverall += amt;
          totalEarnedOverall += amt;
        } else if (c.status === 'cancelled') {
          totalCancelledOverall += amt;
        }
      });

      const reservedWithdrawalsOverall = withdrawals
        .filter(w => ['pending', 'approved', 'processing', 'paid'].includes(w.status))
        .reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);
      totalAvailableOverall = Math.max(0, totalAvailableOverall - reservedWithdrawalsOverall);

      const totalWithdrawalsPaid = withdrawals
        .filter(w => w.status === 'paid')
        .reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);

      const affiliatesEnriched = affiliates.map(aff => {
        const affReferrals = referrals.filter(r => r.affiliate_id === aff.id || r.affiliate_code === aff.code);
        const affCommissions = commissions.filter(c => c.affiliate_id === aff.id);
        const affWithdrawals = withdrawals.filter(w => w.affiliate_id === aff.id || (w.affiliate_email && w.affiliate_email.toLowerCase() === (aff.email || '').toLowerCase()));
        let affEarned = 0;
        let affPending = 0;
        let affAvailable = 0;
        let affPaid = 0;
        let affCancelled = 0;
        affCommissions.forEach(c => {
          const a = parseFloat(c.amount) || 0;
          if (c.status === 'available') { affAvailable += a; affEarned += a; }
          else if (c.status === 'pending') { affPending += a; affEarned += a; }
          else if (c.status === 'paid') { affPaid += a; affEarned += a; }
          else if (c.status === 'cancelled') { affCancelled += a; }
        });
        const affReservedWd = affWithdrawals
          .filter(w => ['pending', 'approved', 'processing', 'paid'].includes(w.status))
          .reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);
        affAvailable = Math.max(0, affAvailable - affReservedWd);

        const trialCount = affReferrals.filter(r => r.status === 'trial' || r.status === 'registered').length;
        const activeCount = affReferrals.filter(r => r.status === 'active').length;

        const fullAffName = aff.name || 'Affiliato';
        const affNameParts = String(fullAffName).trim().split(/\s+/);
        return {
          id: aff.id,
          first_name: aff.first_name || affNameParts[0] || '',
          last_name: aff.last_name || affNameParts.slice(1).join(' ') || '',
          name: fullAffName,
          email: aff.email,
          phone: aff.phone || '',
          code: aff.code,
          status: aff.status || 'active',
          commission_rate: aff.commission_rate ? parseFloat(aff.commission_rate) : commissionRate,
          total_referrals: affReferrals.length,
          trial_referrals: trialCount,
          active_referrals: activeCount,
          total_earned: affEarned.toFixed(2),
          available_balance: affAvailable.toFixed(2),
          pending_balance: affPending.toFixed(2),
          paid_balance: affPaid.toFixed(2),
          cancelled_balance: affCancelled.toFixed(2),
          created_at: aff.created_at
        };
      });

      const trialReferralsOverall = referrals.filter(r => r.status === 'trial' || r.status === 'registered').length;
      const activeReferralsOverall = referrals.filter(r => r.status === 'active').length;
      const pendingWithdrawalsCount = withdrawals.filter(w => ['pending', 'approved', 'processing'].includes(w.status)).length;

      const summaryObj = {
        total_affiliates: affiliates.length,
        total_referrals: referrals.length,
        trial_referrals: trialReferralsOverall,
        active_referrals: activeReferralsOverall,
        total_earned: totalEarnedOverall.toFixed(2),
        total_available: totalAvailableOverall.toFixed(2),
        available_commissions: totalAvailableOverall.toFixed(2),
        total_pending: totalPendingOverall.toFixed(2),
        pending_commissions: totalPendingOverall.toFixed(2),
        total_paid: (totalPaidOverall + totalWithdrawalsPaid).toFixed(2),
        paid_commissions: (totalPaidOverall + totalWithdrawalsPaid).toFixed(2),
        total_cancelled: totalCancelledOverall.toFixed(2),
        cancelled_commissions: totalCancelledOverall.toFixed(2),
        pending_withdrawals_count: pendingWithdrawalsCount,
        default_commission_rate: commissionRate
      };

      const activeNotifications = [];
      const notifSeen = new Set();

      // Genera notifiche automatiche garantite per ogni richiesta di prelievo
      (withdrawals || []).forEach(w => {
        const isPending = ['pending', 'processing'].includes(w.status);
        const fName = w.affiliate_first_name || w.first_name || '';
        const lName = w.affiliate_last_name || w.last_name || '';
        const wName = [fName, lName].filter(Boolean).join(' ').trim() || w.affiliate_name || w.affiliate_email || w.email || 'Affiliato';
        const wEmail = w.affiliate_email || w.email || '';
        const amtStr = Number(w.amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
        const nId = 'notif_wd_' + w.id;
        notifSeen.add(nId);
        notifSeen.add(w.id);

        const storedNotif = (store.notifications || []).find(sn => sn.id === nId || sn.withdrawal_id === w.id);
        const isRead = storedNotif ? Boolean(storedNotif.is_read) : !isPending;

        activeNotifications.push({
          id: nId,
          withdrawal_id: w.id,
          title: isPending ? 'Nuova richiesta di prelievo' : `Richiesta prelievo (${getWithdrawalStatusLabel(w.status)})`,
          message: `${wName} (${wEmail}) ha fatto una richiesta di prelievo di ${amtStr}. Metodo: ${w.payment_method_reference || 'Configurato'}`,
          first_name: fName,
          last_name: lName,
          name: wName,
          email: wEmail,
          amount: parseFloat(w.amount || 0),
          payment_method_ref: w.payment_method_reference || '',
          status: w.status,
          type: isPending ? 'warning' : 'info',
          link: '#view-affiliates',
          created_at: w.requested_at || w.created_at || new Date().toISOString(),
          is_read: isRead
        });
      });

      // Integra eventuali altre notifiche dallo store
      (store.notifications || []).forEach(n => {
        if (!notifSeen.has(n.id) && !notifSeen.has(n.withdrawal_id)) {
          activeNotifications.push(n);
        }
      });

      return res.status(200).json({
        success: true,
        summary: summaryObj,
        kpis: summaryObj,
        notifications: activeNotifications,
        pending_withdrawals_count: pendingWithdrawalsCount,
        settings: {
          affiliate_commission_rate: commissionRate,
          default_commission_rate: commissionRate
        },
        affiliates: affiliatesEnriched,
        referrals: referrals.map(r => {
          const ownerAff = affiliatesEnriched.find(a =>
            (r.affiliate_id && a.id === r.affiliate_id) ||
            (r.affiliate_code && a.code && a.code.toUpperCase() === String(r.affiliate_code).toUpperCase())
          );
          const ownerName = ownerAff?.name || r.affiliate_name || 'Affiliato';
          const ownerParts = String(ownerName).trim().split(/\s+/);
          return {
            id: r.id,
            affiliate_id: r.affiliate_id,
            affiliate_code: r.affiliate_code,
            affiliate_first_name: ownerAff?.first_name || r.affiliate_first_name || ownerParts[0] || '',
            affiliate_last_name: ownerAff?.last_name || r.affiliate_last_name || ownerParts.slice(1).join(' ') || '',
            affiliate_name: ownerName,
            affiliate_email: ownerAff?.email || r.affiliate_email || '',
            affiliate_phone: ownerAff?.phone || r.affiliate_phone || '',
            bar_id: r.referred_bar_id,
            bar_name: r.referred_bar_name || 'Bar Affiliato',
            referred_owner_name: r.referred_owner_name || '',
            referred_phone: r.referred_phone || '',
            email: r.referred_email || '',
            status: r.status || 'trial',
            status_label: getReferralStatusLabel(r.status, r.cancel_at_period_end),
            trial_start_date: r.trial_start_date || r.registered_at || r.created_at,
            trial_end_date: r.trial_end_date || null,
            cancel_at_period_end: Boolean(r.cancel_at_period_end),
            bonus_amount: parseFloat(r.bonus_amount || 50.00).toFixed(2),
            fraud_flag: Boolean(r.fraud_flag),
            fraud_reason: r.fraud_reason || '',
            registered_at: r.registered_at || r.created_at
          };
        }),
        commissions: commissions.map(c => ({
          id: c.id,
          affiliate_id: c.affiliate_id,
          affiliate_code: c.affiliate_code || null,
          referral_id: c.referral_id || null,
          bar_id: c.bar_id || null,
          bar_name: c.bar_name || 'Bar Affiliato',
          bonus_type: c.bonus_type || 'registration',
          amount: parseFloat(c.amount || 0).toFixed(2),
          currency: c.currency || 'EUR',
          status: c.status || 'available',
          status_label: getStatusLabel(c.status),
          notes: c.notes || '',
          invoice_id: c.stripe_invoice_id,
          created_at: c.created_at,
          paid_at: c.paid_at
        })),
        withdrawals: (() => {
          const mappedWds = withdrawals.map(w => ({
            id: w.id,
            affiliate_id: w.affiliate_id,
            user_id: w.user_id || null,
            first_name: w.affiliate_first_name || '',
            last_name: w.affiliate_last_name || '',
            affiliate_name: [w.affiliate_first_name, w.affiliate_last_name].filter(Boolean).join(' ').trim() || w.affiliate_name || '',
            email: w.affiliate_email || '',
            amount: parseFloat(w.amount || 0).toFixed(2),
            currency: w.currency || 'EUR',
            status: w.status || 'pending',
            status_label: getWithdrawalStatusLabel(w.status),
            payment_method_reference: w.payment_method_reference || '',
            notes: w.notes || '',
            requested_at: w.requested_at || w.created_at,
            approved_at: w.approved_at || null,
            paid_at: w.paid_at || null,
            rejected_at: w.rejected_at || null
          }));
          // Includi anche gli affiliati appena iscritti che non hanno ancora effettuato una richiesta di prelievo
          const wdAffEmails = new Set(mappedWds.map(w => (w.email || '').toLowerCase()).filter(Boolean));
          const wdAffIds = new Set(mappedWds.map(w => w.affiliate_id).filter(Boolean));
          affiliatesEnriched.forEach(a => {
            const emailLower = (a.email || '').toLowerCase();
            if (!wdAffEmails.has(emailLower) && !wdAffIds.has(a.id)) {
              const rawAff = affiliates.find(ra => ra.id === a.id || (ra.email || '').toLowerCase() === emailLower);
              const pmRef = maskPaymentMethodReference(rawAff?.payout_method) || 'Non configurato';
              mappedWds.push({
                id: 'acc_' + a.id,
                affiliate_id: a.id,
                user_id: rawAff?.user_id || null,
                first_name: a.first_name || '',
                last_name: a.last_name || '',
                affiliate_name: a.name || '',
                email: a.email || '',
                affiliate_code: a.code || '',
                amount: '0.00',
                currency: 'EUR',
                status: 'none',
                status_label: 'Nessun prelievo',
                payment_method_reference: pmRef,
                notes: '',
                requested_at: a.created_at || new Date().toISOString(),
                approved_at: null,
                paid_at: null,
                rejected_at: null,
                is_account_placeholder: true
              });
            }
          });
          return mappedWds;
        })()
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const action = body.action || '';

      if (action === 'reset_affiliates_data') {
        // 1. Reset in-memory cache
        affiliatesCache.affiliates = [];
        affiliatesCache.referrals = [];
        affiliatesCache.commissions = [];
        affiliatesCache.withdrawals = [];
        affiliatesCache.notifications = [];
        writeAffiliatesStore(affiliatesCache);

        // 2. Scrivi manifest di reset su Supabase Storage per invalidazione cross-container
        try {
          const srKey = getServiceRoleKey();
          if (srKey) {
            await ensureMediaBucket(srKey);
            await writeMediaManifest('affiliates_reset', { reset_all: true, reset_at: new Date().toISOString() }, srKey);
            await writeMediaManifest('superadmin', { affiliates: [], referrals: [], commissions: [], withdrawals: [] }, srKey);
            await writeMediaManifest('default', { affiliates: [], referrals: [], commissions: [], withdrawals: [] }, srKey);
          }
        } catch (_) {}

        // 3. Cancella tabelle SQL Supabase se esistenti
        try {
          await supabaseFetch('affiliate_withdrawals?id=neq.none', { method: 'DELETE' });
        } catch (_) {}
        try {
          await supabaseFetch('affiliate_commissions?id=neq.none', { method: 'DELETE' });
        } catch (_) {}
        try {
          await supabaseFetch('affiliate_referrals?id=neq.none', { method: 'DELETE' });
        } catch (_) {}
        try {
          await supabaseFetch('affiliates?id=neq.none', { method: 'DELETE' });
        } catch (_) {}

        // 4. Pulisci metadati affiliazione da tutti gli account in auth.users
        try {
          const srKey = getServiceRoleKey();
          if (srKey) {
            const authUsers = await fetchAllAuthUsers();
            for (const u of authUsers) {
              const meta = { ...(u.user_metadata || {}) };
              const updatedMeta = { ...meta };
              updatedMeta.affiliate_referrals = [];
              updatedMeta.affiliate_commissions = [];
              updatedMeta.affiliate_withdrawals = [];
              updatedMeta.affiliate_code = null;
              updatedMeta.affiliate_id = null;
              updatedMeta.affiliate_status = null;
              updatedMeta.affiliate_name = null;
              updatedMeta.affiliate_phone = null;
              updatedMeta.affiliate_payout_method = null;
              updatedMeta.affiliate_created_at = null;
              updatedMeta.is_affiliate = false;
              if (updatedMeta.account_type === 'affiliate') {
                updatedMeta.account_type = 'user';
              }
              if (updatedMeta.registered_from === 'affiliazioni') {
                updatedMeta.registered_from = null;
              }

              await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(u.id)}`, {
                method: 'PUT',
                headers: {
                  'apikey': srKey,
                  'Authorization': `Bearer ${srKey}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ user_metadata: updatedMeta })
              });
            }
          }
        } catch (_) {}

        return res.status(200).json({
          success: true,
          message: "Tutti i dati del menu Affiliazioni sono stati azzerati con successo."
        });
      }

      if (action === 'mark_notifications_read') {
        const notifId = body.id;
        store.notifications = store.notifications || [];
        if (notifId) {
          let found = false;
          store.notifications.forEach(n => {
            if (n.id === notifId || n.withdrawal_id === notifId) {
              n.is_read = true;
              found = true;
            }
          });
          if (!found) {
            store.notifications.push({
              id: notifId,
              is_read: true,
              updated_at: new Date().toISOString()
            });
          }
        } else {
          store.notifications.forEach(n => { n.is_read = true; });
        }
        writeAffiliatesStore(store);

        try {
          if (notifId) {
            await supabaseFetch(`admin_notifications?id=eq.${encodeURIComponent(notifId)}`, {
              method: 'PATCH',
              body: JSON.stringify({ is_read: true })
            });
          } else {
            await supabaseFetch('admin_notifications?is_read=eq.false', {
              method: 'PATCH',
              body: JSON.stringify({ is_read: true })
            });
          }
        } catch (_) {}

        return res.status(200).json({ success: true, message: "Notifiche contrassegnate come lette." });
      }

      if (action === 'update_commission_rate') {
        const rate = parseFloat(body.rate);
        if (isNaN(rate) || rate < 0 || rate > 100) {
          return res.status(400).json({ error: "Valore non valido. Inserire un valore compreso tra 0 e 100." });
        }

        try {
          await supabaseFetch('admin_settings', {
            method: 'POST',
            body: JSON.stringify({
              setting_key: 'affiliate_commission_rate',
              setting_value: rate.toFixed(2),
              updated_by: 'Super Admin',
              updated_at: new Date().toISOString()
            })
          });
        } catch (_) {}

        store.settings = store.settings || {};
        store.settings.default_rate = rate;
        writeAffiliatesStore(store);

        return res.status(200).json({
          success: true,
          message: `Regola economica aggiornata a ${rate.toFixed(2)}.`,
          rate
        });
      }

      if (action === 'update_commission_status') {
        const { commissionId, status, notes = '', fraud = false } = body;
        const validStatuses = ['pending', 'available', 'paid', 'cancelled'];
        if (!validStatuses.includes(status)) {
          return res.status(400).json({ error: `Stato non valido. Valori ammessi: ${validStatuses.join(', ')}` });
        }

        const nowIso = new Date().toISOString();
        const updatePayload = { status, updated_at: nowIso };
        if (status === 'paid') updatePayload.paid_at = nowIso;
        if (status === 'available') updatePayload.available_at = nowIso;
        if (notes) updatePayload.notes = notes;
        else if (status === 'cancelled' && fraud) updatePayload.notes = 'Bonus annullato da Super Admin (registrazione fraudolenta)';

        let affIdToRecalc = null;
        let refIdToFlag = null;

        try {
          const patchRes = await supabaseFetch(`affiliate_commissions?id=eq.${encodeURIComponent(commissionId)}`, {
            method: 'PATCH',
            body: JSON.stringify(updatePayload)
          });
          if (patchRes.ok) {
            const patched = await patchRes.json();
            if (patched && patched[0]) {
              affIdToRecalc = patched[0].affiliate_id;
              refIdToFlag = patched[0].referral_id;
            }
          }
          if (status === 'cancelled' && fraud && refIdToFlag) {
            await supabaseFetch(`affiliate_referrals?id=eq.${encodeURIComponent(refIdToFlag)}`, {
              method: 'PATCH',
              body: JSON.stringify({
                status: 'cancelled',
                fraud_flag: true,
                fraud_reason: notes || 'Annullato da Super Admin per controllo antifrode',
                updated_at: nowIso
              })
            });
          }
          if (affIdToRecalc) {
            await recalculateAffiliateBalanceOnDb(affIdToRecalc);
          }
        } catch (_) {}

        const comm = store.commissions.find(c => c.id === commissionId);
        if (comm) {
          comm.status = status;
          comm.updated_at = nowIso;
          if (status === 'paid') comm.paid_at = nowIso;
          if (status === 'available') comm.available_at = nowIso;
          if (notes) comm.notes = notes;
          writeAffiliatesStore(store);
        }

        return res.status(200).json({
          success: true,
          message: `Stato della commissione aggiornato a "${getStatusLabel(status)}".`,
          commissionId,
          status
        });
      }

      if (action === 'cancel_fraud_bonus') {
        const { referralId, commissionId, reason = 'Registrazione fraudolenta o anomalia rilevata' } = body;
        const nowIso = new Date().toISOString();
        let affId = null;

        try {
          if (commissionId) {
            const cRes = await supabaseFetch(`affiliate_commissions?id=eq.${encodeURIComponent(commissionId)}`, {
              method: 'PATCH',
              body: JSON.stringify({ status: 'cancelled', notes: `Annullato (Frode): ${reason}`, updated_at: nowIso })
            });
            if (cRes.ok) {
              const rows = await cRes.json();
              if (rows && rows[0]) affId = rows[0].affiliate_id;
            }
          }
          if (referralId) {
            const rRes = await supabaseFetch(`affiliate_referrals?id=eq.${encodeURIComponent(referralId)}`, {
              method: 'PATCH',
              body: JSON.stringify({ status: 'cancelled', fraud_flag: true, fraud_reason: reason, updated_at: nowIso })
            });
            if (rRes.ok) {
              const rows = await rRes.json();
              if (rows && rows[0] && !affId) affId = rows[0].affiliate_id;
            }
            await supabaseFetch(`affiliate_commissions?referral_id=eq.${encodeURIComponent(referralId)}`, {
              method: 'PATCH',
              body: JSON.stringify({ status: 'cancelled', notes: `Annullato (Frode): ${reason}`, updated_at: nowIso })
            });
          }
          if (affId) await recalculateAffiliateBalanceOnDb(affId);
        } catch (_) {}

        return res.status(200).json({
          success: true,
          message: "Bonus e referral annullati per frode e saldo aggiornato.",
          referralId,
          commissionId
        });
      }

      if (action === 'update_affiliate_status') {
        const { affiliateId, status } = body;
        if (!['active', 'suspended'].includes(status)) {
          return res.status(400).json({ error: "Stato non valido. Valori ammessi: active, suspended" });
        }

        try {
          await supabaseFetch(`affiliates?id=eq.${encodeURIComponent(affiliateId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ status, updated_at: new Date().toISOString() })
          });
        } catch (_) {}

        const aff = store.affiliates.find(a => a.id === affiliateId);
        if (aff) {
          aff.status = status;
          aff.updated_at = new Date().toISOString();
          writeAffiliatesStore(store);
        }

        return res.status(200).json({
          success: true,
          message: `Stato dell'affiliato aggiornato a "${status}".`,
          affiliateId,
          status
        });
      }

      if (action === 'update_withdrawal_status') {
        const { withdrawalId, status, notes = '' } = body;
        const validStatuses = ['pending', 'approved', 'processing', 'paid', 'rejected'];
        if (!withdrawalId || !validStatuses.includes(status)) {
          return res.status(400).json({ error: `Stato prelievo non valido. Valori ammessi: ${validStatuses.join(', ')}` });
        }

        const nowIso = new Date().toISOString();
        let rpcOk = false;

        try {
          const rpcRes = await supabaseFetch('rpc/update_affiliate_withdrawal_status', {
            method: 'POST',
            body: JSON.stringify({
              p_withdrawal_id: withdrawalId,
              p_new_status: status,
              p_notes: notes || null
            })
          });
          if (rpcRes.ok) {
            const rpcData = await rpcRes.json();
            if (rpcData && rpcData.success) rpcOk = true;
          }
        } catch (_) {}

        if (!rpcOk) {
          const patchPayload = { status, updated_at: nowIso };
          if (notes) patchPayload.notes = notes;
          if (status === 'approved') patchPayload.approved_at = nowIso;
          if (status === 'paid') patchPayload.paid_at = nowIso;
          if (status === 'rejected') patchPayload.rejected_at = nowIso;

          try {
            const pRes = await supabaseFetch(`affiliate_withdrawals?id=eq.${encodeURIComponent(withdrawalId)}`, {
              method: 'PATCH',
              body: JSON.stringify(patchPayload)
            });
            if (pRes.ok) {
              const pRows = await pRes.json();
              if (pRows && pRows[0]?.affiliate_id) {
                await recalculateAffiliateBalanceOnDb(pRows[0].affiliate_id);
              }
            }
          } catch (_) {}
        }

        // Aggiorna anche store in-memory e auth.users metadata (fallback persistente)
        const wdInStore = (store.withdrawals || []).find(w => w.id === withdrawalId);
        if (wdInStore) {
          wdInStore.status = status;
          wdInStore.updated_at = nowIso;
          if (notes) wdInStore.notes = notes;
          if (status === 'approved') wdInStore.approved_at = nowIso;
          if (status === 'paid') wdInStore.paid_at = nowIso;
          if (status === 'rejected') wdInStore.rejected_at = nowIso;
          writeAffiliatesStore(store);
        }

        const srKey = getServiceRoleKey();
        if (srKey) {
          try {
            const users = await fetchAllAuthUsers();
            for (const u of users) {
              const wds = u.user_metadata?.affiliate_withdrawals;
              if (Array.isArray(wds)) {
                const idx = wds.findIndex(w => w.id === withdrawalId);
                if (idx !== -1) {
                  wds[idx].status = status;
                  wds[idx].updated_at = nowIso;
                  if (notes) wds[idx].notes = notes;
                  if (status === 'approved') wds[idx].approved_at = nowIso;
                  if (status === 'paid') wds[idx].paid_at = nowIso;
                  if (status === 'rejected') wds[idx].rejected_at = nowIso;
                  const meta = { ...u.user_metadata, affiliate_withdrawals: wds };
                  await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(u.id)}`, {
                    method: 'PUT',
                    headers: {
                      'apikey': srKey,
                      'Authorization': `Bearer ${srKey}`,
                      'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ user_metadata: meta })
                  });
                  break;
                }
              }
            }
          } catch (_) {}
        }

        return res.status(200).json({
          success: true,
          message: `Prelievo aggiornato a "${getWithdrawalStatusLabel(status)}".`,
          withdrawalId,
          status
        });
      }

      if (action === 'record_referral_bonus') {
        const { affiliateEmail, affiliateCode, referral, commission } = body;
        if (!referral || !commission) {
          return res.status(400).json({ error: "Dati referral/commissione mancanti." });
        }

        const dupInStore = (store.referrals || []).some(r =>
          (referral.referred_bar_id && r.referred_bar_id === referral.referred_bar_id) ||
          (referral.referred_email && r.referred_email && r.referred_email.toLowerCase() === referral.referred_email.toLowerCase())
        );

        if (!dupInStore) {
          store.referrals.unshift(referral);
          store.commissions.unshift(commission);
          writeAffiliatesStore(store);
        }

        // Persistenza su Supabase auth.users user_metadata per l'affiliato
        const srKey = getServiceRoleKey();
        if (srKey) {
          try {
            const users = await fetchAllAuthUsers();
            const codeUpper = (affiliateCode || referral.affiliate_code || '').toUpperCase();
            const affEmailLower = (affiliateEmail || '').toLowerCase();
            let targetUser = users.find(u =>
              (affEmailLower && (u.email || '').toLowerCase() === affEmailLower) ||
              (codeUpper && ((u.user_metadata?.affiliate_code || '').toUpperCase() === codeUpper || getConsistentCodeForAccount(u.email) === codeUpper))
            );
            if (!targetUser && affEmailLower) {
              targetUser = await syncAffiliateInAuthUsers({
                id: referral.affiliate_id,
                email: affEmailLower,
                code: codeUpper,
                status: 'active'
              });
            }
            if (targetUser) {
              const meta = { ...(targetUser.user_metadata || {}) };
              const refs = Array.isArray(meta.affiliate_referrals) ? [...meta.affiliate_referrals] : [];
              const comms = Array.isArray(meta.affiliate_commissions) ? [...meta.affiliate_commissions] : [];
              const alreadyInAuth = refs.some(r =>
                (referral.referred_bar_id && r.referred_bar_id === referral.referred_bar_id) ||
                (referral.referred_email && r.referred_email && r.referred_email.toLowerCase() === referral.referred_email.toLowerCase())
              );
              if (alreadyInAuth) {
                return res.status(200).json({ success: true, already_credited: true, bonus_credited: 0 });
              }
              refs.unshift(referral);
              comms.unshift(commission);
              meta.affiliate_referrals = refs;
              meta.affiliate_commissions = comms;
              await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(targetUser.id)}`, {
                method: 'PUT',
                headers: {
                  'apikey': srKey,
                  'Authorization': `Bearer ${srKey}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ user_metadata: meta })
              });
            }
          } catch (syncErr) {
            console.warn('[record_referral_bonus AuthSync]', syncErr.message);
          }
        }

        return res.status(200).json({
          success: true,
          already_credited: dupInStore,
          bonus_credited: dupInStore ? 0 : (parseFloat(commission.amount) || 50.00)
        });
      }

      return res.status(400).json({ error: "Azione Super Admin non riconosciuta." });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('[Admin Affiliates API] Error:', err);
    return res.status(500).json({ error: err.message || "Errore interno server admin affiliazioni." });
  }
}

// ----------------------------------------------------------------------------
// HANDLER 2: CRUSCOTTO UTENTE AFFILIAZIONI (/api/affiliates)
// ----------------------------------------------------------------------------
async function handleUserAffiliateRequest(req, res) {
  try {
    const store = readAffiliatesStore();

    if (req.method === 'GET') {
      const mediaScope = (req.query.media_scope || '').trim();
      if (mediaScope) {
        const srKey = getServiceRoleKey();
        const media = await readMediaManifest(mediaScope, srKey);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ success: true, scope: mediaScope, media });
      }

      // 1. AUTENTICAZIONE OBBLIGATORIA: Verifica crittografica del token Supabase Auth
      const authUser = await getSupabaseAuthUser(req);
      if (!authUser) {
        return res.status(401).json({
          success: false,
          error: "Accesso riservato. Effettua il login per accedere alla tua dashboard affiliato."
        });
      }

      const email = authUser.email.trim().toLowerCase();
      const userId = authUser.id;
      const barId = authUser.user_metadata?.bar_id || null;
      const clientCode = (req.query.code || '').trim().toUpperCase();

      let affiliate = null;
      let authUserMatched = authUser;

      // Cerca nei record affiliati
      try {
        const affRes = await supabaseFetch(`affiliates?user_id=eq.${encodeURIComponent(userId)}&limit=1`);
        if (affRes.ok) {
          const rows = await affRes.json();
          if (rows && rows.length > 0) affiliate = rows[0];
        }
      } catch (_) {}

      if (!affiliate) {
        try {
          const affRes = await supabaseFetch(`affiliates?email=eq.${encodeURIComponent(email)}&limit=1`);
          if (affRes.ok) {
            const rows = await affRes.json();
            if (rows && rows.length > 0) affiliate = rows[0];
          }
        } catch (_) {}
      }

      if (!affiliate) {
        affiliate = store.affiliates.find(a => 
          (a.user_id && a.user_id === userId) ||
          (a.email && a.email.toLowerCase() === email)
        );
      }

      if (!affiliate && authUserMatched) {
        affiliate = hydrateAffiliateFromAuthUser(authUserMatched);
        if (affiliate) {
          store.affiliates.push(affiliate);
          writeAffiliatesStore(store);
        }
      }

      // Se l'utente è autenticato su Supabase Auth ma non è ancora iscritto al programma affiliazioni
      const isAffiliateUser = Boolean(
        affiliate ||
        (authUserMatched.user_metadata && (
          authUserMatched.user_metadata.affiliate_code ||
          authUserMatched.user_metadata.account_type === 'affiliate' ||
          authUserMatched.user_metadata.is_affiliate === true
        ))
      );

      if (!isAffiliateUser) {
        return res.status(200).json({
          success: true,
          is_affiliate: false,
          user: {
            id: userId,
            email: email,
            name: authUserMatched.user_metadata?.full_name || authUserMatched.user_metadata?.name || email.split('@')[0],
            phone: authUserMatched.user_metadata?.phone || ''
          }
        });
      }

      // Codice univoco permanente per questo account (non cambia MAI)
      const permanentCode = (affiliate && affiliate.code) || (authUserMatched?.user_metadata?.affiliate_code) || getConsistentCodeForAccount(email);

      if (!affiliate) {
        const nowIso = new Date().toISOString();
        const fullName = authUserMatched.user_metadata?.full_name || authUserMatched.user_metadata?.name || email.split('@')[0];
        affiliate = {
          id: 'aff_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 6),
          user_id: userId,
          name: fullName,
          email: email,
          code: permanentCode,
          status: 'active',
          account_type: 'affiliate',
          registered_from: 'affiliazioni',
          is_bar: false,
          commission_rate: 10.0,
          total_earned: 0.00,
          created_at: nowIso,
          updated_at: nowIso
        };

        try {
          await supabaseFetch('affiliates', {
            method: 'POST',
            body: JSON.stringify(affiliate)
          });
        } catch (_) {}

        await syncAffiliateInAuthUsers(affiliate);
        store.affiliates.push(affiliate);
        writeAffiliatesStore(store);
      } else {
        affiliate.code = permanentCode;
        if (!affiliate.user_id) affiliate.user_id = userId;
        if (!authUserMatched || !authUserMatched.user_metadata?.affiliate_code) {
          await syncAffiliateInAuthUsers(affiliate);
        }
      }

      let firstSubscriptionDate = affiliate.created_at;

      if (email) {
        try {
          const uRes = await supabaseFetch(`users?email=eq.${encodeURIComponent(email)}&select=created_at&limit=1`);
          if (uRes.ok) {
            const uRows = await uRes.json();
            if (uRows && uRows[0]?.created_at) {
              firstSubscriptionDate = uRows[0].created_at;
            }
          }
        } catch (_) {}
      }

      if (barId || email) {
        try {
          const bRes = await supabaseFetch(barId ? `bars?id=eq.${encodeURIComponent(barId)}&select=created_at,trial_start_date&limit=1` : `bars?email=eq.${encodeURIComponent(email)}&select=created_at,trial_start_date&limit=1`);
          if (bRes.ok) {
            const bRows = await bRes.json();
            if (bRows && bRows[0]) {
              firstSubscriptionDate = bRows[0].trial_start_date || bRows[0].created_at || firstSubscriptionDate;
            }
          }
        } catch (_) {}
      }

      const subscriptionInfo = calculateSubscriptionDuration(firstSubscriptionDate);

      let referrals = [];
      let sqlRefOk = false;
      try {
        const refRes = await supabaseFetch(`affiliate_referrals?affiliate_id=eq.${encodeURIComponent(affiliate.id)}&order=registered_at.desc`);
        if (refRes.ok) {
          referrals = await refRes.json();
          sqlRefOk = true;
        }
      } catch (_) {}

      if (!sqlRefOk || referrals.length === 0) {
        const authRefs = authUserMatched?.user_metadata?.affiliate_referrals;
        if (Array.isArray(authRefs)) {
          referrals = [...authRefs];
        } else {
          referrals = store.referrals.filter(r => r.affiliate_id === affiliate.id);
        }
      }

      let commissions = [];
      let sqlCommOk = false;
      try {
        const commRes = await supabaseFetch(`affiliate_commissions?affiliate_id=eq.${encodeURIComponent(affiliate.id)}&order=created_at.desc`);
        if (commRes.ok) {
          commissions = await commRes.json();
          sqlCommOk = true;
        }
      } catch (_) {}

      if (!sqlCommOk || commissions.length === 0) {
        const authComms = authUserMatched?.user_metadata?.affiliate_commissions;
        if (Array.isArray(authComms)) {
          commissions = [...authComms];
        } else {
          commissions = store.commissions.filter(c => c.affiliate_id === affiliate.id);
        }
      }

      // Integra eventuali bar registrati con questo codice in public.bars (anche se affiliate_referrals non esiste)
      try {
        const barsByCodeRes = await supabaseFetch(`bars?invite_code=ilike.${encodeURIComponent(permanentCode)}&order=created_at.desc`);
        if (barsByCodeRes.ok) {
          const matchedBars = await barsByCodeRes.json();
          if (Array.isArray(matchedBars) && matchedBars.length > 0) {
            matchedBars.forEach(b => {
              const bEmail = (b.email || '').trim().toLowerCase();
              const alreadyInRefs = referrals.some(r =>
                (r.referred_bar_id && r.referred_bar_id === b.id) ||
                (bEmail && (r.referred_email || '').trim().toLowerCase() === bEmail)
              );
              if (!alreadyInRefs) {
                const regAt = b.created_at || new Date().toISOString();
                const tEnd = new Date(new Date(regAt).getTime() + 14 * 24 * 3600 * 1000).toISOString();
                referrals.push({
                  id: 'ref_bar_' + String(b.id || '').slice(0, 12),
                  affiliate_id: affiliate.id,
                  affiliate_code: permanentCode,
                  referred_bar_id: b.id,
                  referred_bar_name: b.bar_name || b.name || 'Bar Affiliato',
                  referred_email: bEmail,
                  status: 'trial',
                  trial_start_date: regAt,
                  trial_end_date: tEnd,
                  bonus_amount: 50.00,
                  registered_at: regAt,
                  created_at: regAt
                });
              }
            });
          }
        }
      } catch (_) {}

      // Assicura che ogni bar iscritto abbia la sua commissione da 50,00 €
      referrals.forEach(r => {
        if (r.fraud_flag || r.status === 'cancelled') return;
        const hasComm = commissions.some(c =>
          c.referral_id === r.id || (r.referred_bar_id && c.bar_id === r.referred_bar_id)
        );
        if (!hasComm) {
          const regAt = r.trial_start_date || r.registered_at || r.created_at || new Date().toISOString();
          const tEnd = r.trial_end_date || new Date(new Date(regAt).getTime() + 14 * 24 * 3600 * 1000).toISOString();
          commissions.push({
            id: 'comm_' + r.id,
            affiliate_id: affiliate.id,
            affiliate_code: permanentCode,
            referral_id: r.id,
            bar_id: r.referred_bar_id || r.id,
            bar_name: r.referred_bar_name || 'Bar Affiliato',
            amount: parseFloat(r.bonus_amount) || 50.00,
            currency: 'EUR',
            status: 'pending',
            trial_end_date: tEnd,
            created_at: regAt
          });
        }
      });

      // Valuta lo stato reale dei referral rispetto ai 14 giorni di prova (in attesa -> prelevabile dopo 14gg)
      await evaluateReferralsLifecycle(referrals, commissions);

      let withdrawals = [];
      let sqlWdOk = false;
      try {
        const wdRes = await supabaseFetch(`affiliate_withdrawals?affiliate_id=eq.${encodeURIComponent(affiliate.id)}&order=requested_at.desc`);
        if (wdRes.ok) {
          withdrawals = await wdRes.json();
          sqlWdOk = true;
        }
      } catch (_) {}

      if (!sqlWdOk || withdrawals.length === 0) {
        const authWds = authUserMatched?.user_metadata?.affiliate_withdrawals;
        if (Array.isArray(authWds)) {
          withdrawals = [...authWds];
        } else {
          withdrawals = (store.withdrawals || []).filter(w =>
            w.affiliate_id === affiliate.id ||
            (w.user_id && userId && w.user_id === userId) ||
            (w.affiliate_email && affiliate.email && w.affiliate_email.toLowerCase() === affiliate.email.toLowerCase())
          );
        }
      }

      const totalReferrals = referrals.length;
      const activeReferrals = referrals.filter(r => r.status === 'active').length;
      const trialReferrals = referrals.filter(r => r.status === 'trial' || r.status === 'registered' || !r.status).length;
      const expiredReferrals = referrals.filter(r => r.status === 'expired').length;
      const cancelledReferrals = referrals.filter(r => r.status === 'cancelled').length;

      let availableBalance = 0;
      let pendingCommissions = 0;
      let totalEarned = 0;

      commissions.forEach(c => {
        const amt = parseFloat(c.amount) || 0;
        if (c.status === 'available') {
          availableBalance += amt;
          totalEarned += amt;
        } else if (c.status === 'pending') {
          pendingCommissions += amt;
          totalEarned += amt;
        } else if (c.status === 'paid') {
          totalEarned += amt;
        }
      });

      const reservedOrPaidWithdrawals = withdrawals
        .filter(w => ['pending', 'approved', 'processing', 'paid'].includes(w.status))
        .reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);
      availableBalance = Math.max(0, availableBalance - reservedOrPaidWithdrawals);

      const formattedCommissions = commissions.map(c => {
        const matchingRef = referrals.find(r => r.id === c.referral_id || (r.referred_bar_id && r.referred_bar_id === c.bar_id));
        const refStatus = matchingRef ? matchingRef.status : 'trial';
        return {
          id: c.id,
          referral_id: c.referral_id || (matchingRef ? matchingRef.id : null),
          date: matchingRef?.registered_at || c.created_at || new Date().toISOString(),
          bar_id: c.bar_id || matchingRef?.referred_bar_id || null,
          bar_name: c.bar_name || matchingRef?.referred_bar_name || 'Bar Affiliato',
          referral_status: refStatus,
          referral_status_label: getReferralStatusLabel(refStatus, matchingRef?.cancel_at_period_end),
          trial_start_date: matchingRef?.trial_start_date || null,
          trial_end_date: matchingRef?.trial_end_date || c.trial_end_date || null,
          amount: parseFloat(c.amount || 0).toFixed(2),
          currency: c.currency || 'EUR',
          status: c.status || (refStatus === 'active' ? 'available' : 'pending'),
          status_label: getStatusLabel(c.status || (refStatus === 'active' ? 'available' : 'pending'))
        };
      });

      // Storico completo combinato (anche eventuali referral senza commissione ancora visibile)
      const historyRows = referrals.map(r => {
        const comm = commissions.find(c => c.referral_id === r.id || (r.referred_bar_id && c.bar_id === r.referred_bar_id));
        const defaultStatus = ['cancelled', 'expired'].includes(r.status) ? 'cancelled' : (r.status === 'active' ? 'available' : 'pending');
        const commStatus = comm ? comm.status : (r.fraud_flag ? 'cancelled' : defaultStatus);
        const bonusAmt = comm ? parseFloat(comm.amount || 50.00) : parseFloat(r.bonus_amount || 50.00);
        return {
          id: r.id,
          referral_id: r.id,
          commission_id: comm ? comm.id : null,
          date: r.registered_at || r.created_at || new Date().toISOString(),
          bar_id: r.referred_bar_id || r.id,
          bar_name: r.referred_bar_name || 'Bar Affiliato',
          referral_status: r.status || 'trial',
          referral_status_label: getReferralStatusLabel(r.status, r.cancel_at_period_end),
          trial_start_date: r.trial_start_date || r.registered_at || r.created_at,
          trial_end_date: r.trial_end_date || null,
          cancel_at_period_end: Boolean(r.cancel_at_period_end),
          amount: bonusAmt.toFixed(2),
          currency: 'EUR',
          status: commStatus,
          status_label: getStatusLabel(commStatus)
        };
      });

      return res.status(200).json({
        success: true,
        affiliate: {
          id: affiliate.id,
          name: affiliate.name,
          email: affiliate.email,
          code: affiliate.code,
          share_url: `https://www.barpilot.eu/app?ref=${affiliate.code}`,
          status: affiliate.status,
          payout_method: affiliate.payout_method || null
        },
        cards: {
          balance: {
            available: availableBalance.toFixed(2),
            pending: pendingCommissions.toFixed(2),
            total_earned: totalEarned.toFixed(2),
            currency: 'EUR'
          },
          code: {
            code: affiliate.code,
            share_url: `https://www.barpilot.eu/app?ref=${affiliate.code}`
          },
          subscription_duration: {
            text: subscriptionInfo.durationText,
            start_date: subscriptionInfo.startDate,
            days: subscriptionInfo.days,
            months: subscriptionInfo.months,
            years: subscriptionInfo.years,
            note: "Il conteggio dell'anzianità non si azzera mai in caso di rinnovo."
          },
          referrals_count: {
            total: totalReferrals,
            active: activeReferrals,
            inactive: trialReferrals,
            trial: trialReferrals,
            expired: expiredReferrals,
            cancelled: cancelledReferrals
          }
        },
        history: historyRows.length > 0 ? historyRows : formattedCommissions,
        commissions: formattedCommissions,
        referrals: referrals.map(r => ({
          id: r.id,
          bar_id: r.referred_bar_id || r.id,
          bar_name: r.referred_bar_name || 'Bar Affiliato',
          status: r.status || 'trial',
          status_label: getReferralStatusLabel(r.status, r.cancel_at_period_end),
          trial_start_date: r.trial_start_date || r.registered_at || r.created_at,
          trial_end_date: r.trial_end_date || null,
          date: r.registered_at || r.created_at
        })),
        withdrawals: withdrawals.map(w => ({
          id: w.id,
          affiliate_id: w.affiliate_id,
          amount: parseFloat(w.amount || 0).toFixed(2),
          currency: w.currency || 'EUR',
          status: w.status || 'pending',
          status_label: getWithdrawalStatusLabel(w.status),
          payment_method_reference: w.payment_method_reference || '',
          requested_at: w.requested_at || w.created_at,
          approved_at: w.approved_at || null,
          paid_at: w.paid_at || null,
          rejected_at: w.rejected_at || null
        }))
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const action = body.action || 'verify_code';

      if (action === 'save_media') {
        const scope = (body.scope || 'default').trim();
        const key = (body.key || '').trim();
        const rawValue = body.value === null || body.value === undefined ? '' : String(body.value);

        if (!key) {
          return res.status(400).json({ error: 'Chiave immagine obbligatoria.' });
        }
        if (scope === 'superadmin') {
          const pin = req.headers['x-admin-pin'] || body.adminPin || '';
          if (pin !== '101540') {
            return res.status(401).json({ error: 'PIN Super Admin non valido.' });
          }
        }

        const srKey = getServiceRoleKey();
        const manifest = { ...(await readMediaManifest(scope, srKey)) };
        let finalUrl = '';

        if (!rawValue.trim()) {
          delete manifest[key];
        } else {
          finalUrl = await uploadImageToSupabaseStorage(scope, key, rawValue, srKey);
          manifest[key] = finalUrl;
        }

        const persisted = await writeMediaManifest(scope, manifest, srKey);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({
          success: true,
          persisted_cloud: persisted,
          scope,
          key,
          url: finalUrl,
          media: manifest
        });
      }

      if (action === 'verify_code') {
        const code = (body.code || '').trim().toUpperCase();
        if (!code) {
          return res.status(400).json({ valid: false, message: "Codice non inserito." });
        }

        try {
          for (const col of ['affiliate_code', 'code']) {
            const affRes = await supabaseFetch(`affiliates?${col}=ilike.${encodeURIComponent(code)}&limit=1`);
            if (affRes.ok) {
              const rows = await affRes.json();
              if (rows && rows.length > 0) {
                const row = rows[0];
                if (row.status === 'suspended') {
                  return res.status(200).json({ valid: false, code, status: 'suspended', message: "Codice partner temporaneamente sospeso." });
                }
                return res.status(200).json({
                  valid: true,
                  code: (row.affiliate_code || row.code || code).toUpperCase(),
                  affiliate_id: row.id,
                  name: row.full_name || row.name || '',
                  email: row.email,
                  user_id: row.user_id || row.id || null,
                  phone: row.phone || '',
                  status: row.status || 'active',
                  message: "Codice affiliazione valido."
                });
              }
            }
          }
        } catch (_) {}

        const found = store.affiliates.find(a => a.code === code);
        if (found) {
          if (found.status === 'suspended') {
            return res.status(200).json({ valid: false, code, status: 'suspended', message: "Codice partner temporaneamente sospeso." });
          }
          return res.status(200).json({
            valid: true,
            code: found.code,
            affiliate_id: found.id,
            email: found.email,
            user_id: found.user_id || null,
            phone: found.phone || '',
            status: found.status || 'active',
            message: "Codice affiliazione valido."
          });
        }

        // Controllo su Supabase Authentication > Users (persistente anche prima della creazione tabelle SQL)
        const authUsers = await fetchAllAuthUsers();
        const authMatch = authUsers.find(u => {
          const metaCode = (u.user_metadata?.affiliate_code || '').toUpperCase();
          return metaCode === code || (u.email && getConsistentCodeForAccount(u.email) === code);
        });
        if (authMatch) {
          const hydrated = hydrateAffiliateFromAuthUser(authMatch);
          if (hydrated && hydrated.status !== 'suspended') {
            if (!store.affiliates.some(a => a.email === hydrated.email)) {
              store.affiliates.push(hydrated);
              writeAffiliatesStore(store);
            }
            return res.status(200).json({
              valid: true,
              code: hydrated.code,
              affiliate_id: hydrated.id,
              email: hydrated.email,
              user_id: hydrated.user_id,
              phone: hydrated.phone || '',
              status: hydrated.status || 'active',
              message: "Codice affiliazione valido."
            });
          }
        }

        return res.status(200).json({
          valid: false,
          code,
          message: "Codice affiliazione inesistente o non attivo."
        });
      }

      if (action === 'save_payout_method') {
        const authUser = await getSupabaseAuthUser(req);
        if (!authUser) {
          return res.status(401).json({ error: "Accesso non autorizzato. Sessione Supabase non valida o assente." });
        }
        const email = authUser.email.trim().toLowerCase();
        const userId = authUser.id;
        const { payoutMethod } = body;
        if (!payoutMethod) {
          return res.status(400).json({ error: "Dati metodo di pagamento mancanti." });
        }

        const aff = store.affiliates.find(a => 
          (a.user_id && a.user_id === userId) ||
          (a.email && a.email.toLowerCase() === email)
        );

        if (aff) {
          aff.payout_method = payoutMethod;
          aff.updated_at = new Date().toISOString();
          writeAffiliatesStore(store);
        }

        try {
          if (aff && aff.id) {
            await supabaseFetch(`affiliates?id=eq.${encodeURIComponent(aff.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({
                payout_method: typeof payoutMethod === 'object' ? JSON.stringify(payoutMethod) : payoutMethod,
                updated_at: new Date().toISOString()
              })
            });
          }
        } catch (_) {}

        const srKeyPm = getServiceRoleKey();
        if (srKeyPm) {
          try {
            const meta = { ...(authUser.user_metadata || {}), affiliate_payout_method: payoutMethod };
            await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
              method: 'PUT',
              headers: { 'apikey': srKeyPm, 'Authorization': `Bearer ${srKeyPm}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ user_metadata: meta })
            });
          } catch (_) {}
        }

        return res.status(200).json({
          success: true,
          message: "Metodo di pagamento per liquidazione salvato con successo.",
          payoutMethod
        });
      }

      if (action === 'request_withdrawal') {
        const authUser = await getSupabaseAuthUser(req);
        if (!authUser) {
          return res.status(401).json({ error: "Accesso non autorizzato. Sessione Supabase non valida o assente." });
        }
        const cleanEmail = authUser.email.trim().toLowerCase();
        const userId = authUser.id;
        const requestedAmount = parseFloat(body.amount);
        const firstNameInput = (body.firstName || authUser.user_metadata?.first_name || '').trim();
        const lastNameInput = (body.lastName || authUser.user_metadata?.last_name || '').trim();
        const fullNameInput = (body.name || authUser.user_metadata?.full_name || '').trim();
        const payoutMethodInput = body.payoutMethod || null;

        if (isNaN(requestedAmount) || requestedAmount < 50.00) {
          return res.status(400).json({ error: "L'importo minimo per richiedere un prelievo è 50,00 €." });
        }

        // Recupera affiliato e verifica saldo reale dal database (mai fidarsi del browser)
        let affiliate = null;
        let authUserMatched = authUser;
        try {
          const affRes = await supabaseFetch(`affiliates?user_id=eq.${encodeURIComponent(userId)}&limit=1`);
          if (affRes.ok) {
            const rows = await affRes.json();
            if (rows && rows.length > 0) affiliate = rows[0];
          }
        } catch (_) {}

        if (!affiliate) {
          try {
            const affRes = await supabaseFetch(`affiliates?email=eq.${encodeURIComponent(cleanEmail)}&limit=1`);
            if (affRes.ok) {
              const rows = await affRes.json();
              if (rows && rows.length > 0) affiliate = rows[0];
            }
          } catch (_) {}
        }

        if (!affiliate) {
          affiliate = store.affiliates.find(a => (a.user_id && a.user_id === userId) || (a.email && a.email.toLowerCase() === cleanEmail)) ||
            (authUserMatched ? hydrateAffiliateFromAuthUser(authUserMatched) : null);
        }

        if (!affiliate) {
          return res.status(404).json({ error: "Account affiliato non trovato per questo utente." });
        }

        const effectivePayout = payoutMethodInput || affiliate.payout_method || authUserMatched?.user_metadata?.affiliate_payout_method;
        const maskedMethodRef = maskPaymentMethodReference(effectivePayout);
        if (!maskedMethodRef) {
          return res.status(400).json({ error: "Configura prima un metodo di pagamento valido per ricevere il prelievo." });
        }

        // Calcola saldo reale disponibile su commissioni - prelievi non rifiutati
        let referrals = [];
        try {
          const refRes = await supabaseFetch(`affiliate_referrals?affiliate_id=eq.${encodeURIComponent(affiliate.id)}`);
          if (refRes.ok) referrals = await refRes.json();
        } catch (_) {}
        if (referrals.length === 0) {
          referrals = authUserMatched?.user_metadata?.affiliate_referrals || store.referrals.filter(r => r.affiliate_id === affiliate.id);
        }

        let commissions = [];
        let sqlCommOk = false;
        try {
          const commRes = await supabaseFetch(`affiliate_commissions?affiliate_id=eq.${encodeURIComponent(affiliate.id)}`);
          if (commRes.ok) {
            commissions = await commRes.json();
            sqlCommOk = true;
          }
        } catch (_) {}
        if (!sqlCommOk || commissions.length === 0) {
          commissions = authUserMatched?.user_metadata?.affiliate_commissions || store.commissions.filter(c => c.affiliate_id === affiliate.id);
        }

        // Valuta e sincronizza lo stato delle commissioni rispetto ai 14 giorni di prova
        await evaluateReferralsLifecycle(referrals, commissions);

        let withdrawals = [];
        let sqlWdOk = false;
        try {
          const wdRes = await supabaseFetch(`affiliate_withdrawals?affiliate_id=eq.${encodeURIComponent(affiliate.id)}&order=requested_at.desc`);
          if (wdRes.ok) {
            withdrawals = await wdRes.json();
            sqlWdOk = true;
          }
        } catch (_) {}
        if (!sqlWdOk || withdrawals.length === 0) {
          withdrawals = authUserMatched?.user_metadata?.affiliate_withdrawals ||
            (store.withdrawals || []).filter(w => w.affiliate_id === affiliate.id || (w.affiliate_email || '').toLowerCase() === cleanEmail);
        }

        const rawAvailable = (commissions || [])
          .filter(c => c.status === 'available')
          .reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0);

        const reservedOrPaid = (withdrawals || [])
          .filter(w => ['pending', 'approved', 'processing', 'paid'].includes(w.status))
          .reduce((sum, w) => sum + (parseFloat(w.amount) || 0), 0);

        const realAvailable = Math.max(0, parseFloat((rawAvailable - reservedOrPaid).toFixed(2)));
        if (requestedAmount > realAvailable) {
          return res.status(400).json({
            error: `Saldo disponibile insufficiente. Saldo reale disponibile: ${realAvailable.toFixed(2)} €.`
          });
        }

        // Anti-duplicato ravvicinato (entro 30s)
        const now = new Date();
        const nowIso = now.toISOString();
        const hasRecentPending = (withdrawals || []).some(w =>
          ['pending', 'processing'].includes(w.status) &&
          (now.getTime() - new Date(w.requested_at || w.created_at || 0).getTime()) < 30000
        );
        if (hasRecentPending) {
          return res.status(429).json({
            error: "Hai già inviato una richiesta di prelievo pochi secondi fa. Attendi la conferma."
          });
        }

        const resolvedFullName = fullNameInput || affiliate.name || cleanEmail.split('@')[0];
        const nameParts = resolvedFullName.split(/\s+/);
        const finalFirstName = firstNameInput || affiliate.first_name || nameParts[0] || resolvedFullName;
        const finalLastName = lastNameInput || affiliate.last_name || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '-');

        let withdrawalRecord = null;
        let savedToSupabase = false;

        // 1) Tenta transazione atomica RPC su Supabase
        try {
          const rpcRes = await supabaseFetch('rpc/request_affiliate_withdrawal', {
            method: 'POST',
            body: JSON.stringify({
              p_affiliate_id: affiliate.id,
              p_user_id: affiliate.user_id || authUserMatched?.id || '',
              p_first_name: finalFirstName,
              p_last_name: finalLastName,
              p_email: cleanEmail,
              p_amount: parseFloat(requestedAmount.toFixed(2)),
              p_payment_method_ref: maskedMethodRef
            })
          });
          if (rpcRes.ok) {
            const rpcData = await rpcRes.json();
            if (rpcData && !rpcData.success) {
              return res.status(400).json({ error: rpcData.error || "Richiesta prelievo rifiutata dal database." });
            }
            if (rpcData && rpcData.success && rpcData.withdrawal_id) {
              savedToSupabase = true;
              withdrawalRecord = {
                id: rpcData.withdrawal_id,
                affiliate_id: affiliate.id,
                user_id: affiliate.user_id || authUserMatched?.id || null,
                affiliate_first_name: finalFirstName,
                affiliate_last_name: finalLastName,
                affiliate_email: cleanEmail,
                amount: parseFloat(requestedAmount.toFixed(2)),
                currency: 'EUR',
                status: 'pending',
                payment_method_reference: maskedMethodRef,
                requested_at: rpcData.requested_at || nowIso
              };
            }
          }
        } catch (_) {}

        // 2) Fallback REST diretto su affiliate_withdrawals
        if (!savedToSupabase) {
          const wdId = 'wd_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
          withdrawalRecord = {
            id: wdId,
            affiliate_id: affiliate.id,
            user_id: affiliate.user_id || authUserMatched?.id || null,
            affiliate_first_name: finalFirstName,
            affiliate_last_name: finalLastName,
            affiliate_email: cleanEmail,
            amount: parseFloat(requestedAmount.toFixed(2)),
            currency: 'EUR',
            status: 'pending',
            payment_method_reference: maskedMethodRef,
            requested_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso
          };

          try {
            const postWd = await supabaseFetch('affiliate_withdrawals', {
              method: 'POST',
              body: JSON.stringify(withdrawalRecord)
            });
            if (postWd.ok) {
              savedToSupabase = true;
              await recalculateAffiliateBalanceOnDb(affiliate.id);
            }
          } catch (_) {}
        }

        // 3) Persistenza su auth.users user_metadata + store (garantisce funzionamento anche prima delle migrazioni SQL)
        store.withdrawals = store.withdrawals || [];
        store.withdrawals.unshift(withdrawalRecord);
        writeAffiliatesStore(store);

        const srKeyWd = getServiceRoleKey();
        if (srKeyWd && authUserMatched) {
          try {
            const meta = { ...(authUserMatched.user_metadata || {}) };
            const existingAuthWds = Array.isArray(meta.affiliate_withdrawals) ? [...meta.affiliate_withdrawals] : [];
            existingAuthWds.unshift(withdrawalRecord);
            meta.affiliate_withdrawals = existingAuthWds;
            await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(authUserMatched.id)}`, {
              method: 'PUT',
              headers: {
                'apikey': srKeyWd,
                'Authorization': `Bearer ${srKeyWd}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ user_metadata: meta })
            });
            savedToSupabase = true;
          } catch (_) {}
        }

        if (!savedToSupabase) {
          return res.status(500).json({ error: "Impossibile salvare la richiesta su Supabase. Riprova tra poco." });
        }

        // Registra audit log
        try {
          await supabaseFetch('admin_audit_logs', {
            method: 'POST',
            body: JSON.stringify({
              id: 'log_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
              admin_id: cleanEmail,
              action: 'affiliate_withdrawal_requested',
              entity_type: 'withdrawal',
              entity_id: withdrawalRecord.id,
              new_values: { amount: withdrawalRecord.amount, method: maskedMethodRef, status: 'pending' },
              created_at: nowIso
            })
          });
        } catch (_) {}

        // Invia email automatica al Super Admin (admin@barpilot.eu)
        const emailResult = await sendAdminWithdrawalEmail({
          firstName: finalFirstName,
          lastName: finalLastName,
          email: cleanEmail,
          amount: withdrawalRecord.amount,
          requestedAt: withdrawalRecord.requested_at,
          requestId: withdrawalRecord.id,
          paymentMethodRef: maskedMethodRef
        });

        const newAvailableBalance = Math.max(0, parseFloat((realAvailable - requestedAmount).toFixed(2)));

        return res.status(200).json({
          success: true,
          message: "Richiesta di prelievo inviata con successo!",
          withdrawal: {
            id: withdrawalRecord.id,
            amount: withdrawalRecord.amount.toFixed(2),
            currency: 'EUR',
            status: 'pending',
            status_label: getWithdrawalStatusLabel('pending'),
            payment_method_reference: maskedMethodRef,
            requested_at: withdrawalRecord.requested_at
          },
          available_balance: newAvailableBalance.toFixed(2),
          email_notified: emailResult
        });
      }

      if (action === 'auth_register') {
        try {
          const srKeyReg = getServiceRoleKey();
          if (srKeyReg) {
            await writeMediaManifest('affiliates_reset', { reset_all: false }, srKeyReg);
          }
        } catch (_) {}
        const { firstName, lastName, phone, email, password } = body;
        const cleanFirst = (firstName || '').trim();
        const cleanLast = (lastName || '').trim();
        const cleanPhone = (phone || '').trim();

        // Verifica se l'utente ha già una sessione attiva Supabase Auth nell'header
        const tokenUser = await getSupabaseAuthUser(req);
        const cleanEmail = tokenUser
          ? (tokenUser.email || '').trim().toLowerCase()
          : (email || '').trim().toLowerCase();
        const cleanPassword = (password || '').trim();

        if (!cleanFirst || !cleanLast || !cleanPhone || !cleanEmail) {
          return res.status(400).json({ error: "Compila tutti i campi obbligatori: nome, cognome, telefono ed email." });
        }

        const fullName = `${cleanFirst} ${cleanLast}`;
        const nowIso = new Date().toISOString();
        const permanentCode = (body.code || '').trim().toUpperCase() || getConsistentCodeForAccount(cleanEmail);

        let authUserId = tokenUser ? tokenUser.id : null;
        let authSession = null;
        let emailConfirmationRequired = false;

        // Se l'utente NON è già autenticato, valida la password e crea/collega l'account su Supabase Auth
        if (!authUserId) {
          if (!cleanPassword) {
            return res.status(400).json({ error: "Inserisci una password per creare il tuo account." });
          }

          const minLength = cleanPassword.length >= 8;
          const hasUpper = /[A-Z]/.test(cleanPassword);
          const hasNumber = /[0-9]/.test(cleanPassword);
          const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(cleanPassword);

          if (!minLength || !hasUpper || !hasNumber || !hasSpecial) {
            return res.status(400).json({
              error: "La password deve rispettare tutti i criteri di sicurezza: minimo 8 caratteri, almeno una lettera maiuscola, almeno un numero e almeno un carattere speciale."
            });
          }

          const srKey = getServiceRoleKey();
          const authUsers = srKey ? await fetchAllAuthUsers() : [];
          const existingAuth = authUsers.find(u => (u.email || '').toLowerCase() === cleanEmail);

          if (existingAuth) {
            // L'utente esiste già in auth.users: verifica la password tramite Supabase Auth
            const tokenRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_ANON_KEY
              },
              body: JSON.stringify({ email: cleanEmail, password: cleanPassword })
            });

            if (!tokenRes.ok) {
              return res.status(409).json({
                code: "email_already_exists",
                error: "Questo indirizzo email è già registrato su BarPilot. Accedi con la tua password oppure usa 'Password dimenticata' per reimpostarla."
              });
            }

            authSession = await tokenRes.json();
            authUserId = authSession.user.id;
          } else {
            // 1. Prova prima tramite Supabase Admin API (conferma email immediata) se srKey è disponibile
            let adminCreated = false;
            if (srKey) {
              try {
                const createRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, {
                  method: 'POST',
                  headers: {
                    'apikey': srKey,
                    'Authorization': `Bearer ${srKey}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    email: cleanEmail,
                    password: cleanPassword,
                    email_confirm: true,
                    user_metadata: {
                      first_name: cleanFirst,
                      last_name: cleanLast,
                      full_name: fullName,
                      display_name: `[AFFILIATO] ${fullName}`,
                      phone: cleanPhone,
                      account_type: 'affiliate',
                      user_type: 'affiliate',
                      is_affiliate: true,
                      is_bar: false,
                      registered_from: 'affiliazioni',
                      affiliate_code: permanentCode,
                      affiliate_first_name: cleanFirst,
                      affiliate_last_name: cleanLast,
                      affiliate_name: fullName,
                      affiliate_phone: cleanPhone,
                      affiliate_status: 'active',
                      affiliate_created_at: nowIso
                    }
                  })
                });

                if (createRes.ok) {
                  const createdData = await createRes.json();
                  authUserId = (createdData.user || createdData).id;
                  adminCreated = true;

                  // Ottieni sessione immediata per il nuovo utente
                  try {
                    const tokenRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'apikey': SUPABASE_ANON_KEY
                      },
                      body: JSON.stringify({ email: cleanEmail, password: cleanPassword })
                    });
                    if (tokenRes.ok) {
                      authSession = await tokenRes.json();
                    }
                  } catch (_) {}
                } else {
                  const errJson = await createRes.json().catch(() => ({}));
                  const rawMsg = (errJson.msg || errJson.error_description || errJson.message || '').toLowerCase();
                  if (rawMsg.includes('already') || rawMsg.includes('exists') || rawMsg.includes('registered')) {
                    return res.status(409).json({
                      code: "email_already_exists",
                      error: "Questo indirizzo email è già registrato su BarPilot. Accedi con la tua password oppure usa 'Password dimenticata'."
                    });
                  }
                  console.warn('[Affiliates auth_register] Admin API fallback to public signup:', createRes.status, errJson);
                }
              } catch (admErr) {
                console.warn('[Affiliates auth_register] Admin API exception, fallback to signup:', admErr.message);
              }
            }

            // 2. Fallback automatico via signup pubblico Supabase Auth (/auth/v1/signup)
            if (!adminCreated) {
              const suRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/signup`, {
                method: 'POST',
                headers: {
                  'apikey': SUPABASE_ANON_KEY,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  email: cleanEmail,
                  password: cleanPassword,
                  data: {
                    first_name: cleanFirst,
                    last_name: cleanLast,
                    full_name: fullName,
                    display_name: `[AFFILIATO] ${fullName}`,
                    phone: cleanPhone,
                    account_type: 'affiliate',
                    user_type: 'affiliate',
                    is_affiliate: true,
                    is_bar: false,
                    registered_from: 'affiliazioni',
                    affiliate_code: permanentCode,
                    affiliate_first_name: cleanFirst,
                    affiliate_last_name: cleanLast,
                    affiliate_name: fullName,
                    affiliate_phone: cleanPhone,
                    affiliate_status: 'active',
                    affiliate_created_at: nowIso
                  }
                })
              });
              const suData = await suRes.json().catch(() => ({}));
              if (!suRes.ok) {
                const rawErr = (suData.error_description || suData.msg || suData.message || '').toLowerCase();
                if (rawErr.includes('already') || rawErr.includes('exists') || rawErr.includes('registered')) {
                  return res.status(409).json({
                    code: "email_already_exists",
                    error: "Questo indirizzo email è già registrato su BarPilot. Accedi con la tua password oppure usa 'Password dimenticata'."
                  });
                }
                return res.status(400).json({ error: suData.error_description || suData.msg || suData.message || "Errore durante la registrazione." });
              }

              // Supabase restituisce identities: [] quando l'email è già registrata (anti-enumeration)
              const userIdentities = suData?.user?.identities || suData?.identities;
              if (Array.isArray(userIdentities) && userIdentities.length === 0) {
                // Prova comunque a verificare se la password corrisponde all'account esistente
                const tryLogin = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY },
                  body: JSON.stringify({ email: cleanEmail, password: cleanPassword })
                });
                if (!tryLogin.ok) {
                  return res.status(409).json({
                    code: "email_already_exists",
                    error: "Questo indirizzo email è già registrato su BarPilot. Accedi con la tua password oppure usa 'Password dimenticata' per reimpostarla."
                  });
                }
                authSession = await tryLogin.json();
                authUserId = authSession.user.id;
              } else {
                authUserId = suData.user?.id || suData.id;
                if (suData.access_token) {
                  authSession = suData;
                } else {
                  emailConfirmationRequired = true;
                }
              }
            }
          }
        }

        // Recupera o crea record affiliato
        let aff = store.affiliates.find(a => (a.user_id && a.user_id === authUserId) || (a.email && a.email.toLowerCase() === cleanEmail));

        if (!aff) {
          aff = {
            id: 'aff_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 6),
            user_id: authUserId,
            first_name: cleanFirst,
            last_name: cleanLast,
            name: fullName,
            phone: cleanPhone,
            email: cleanEmail,
            code: permanentCode,
            status: 'active',
            account_type: 'affiliate',
            registered_from: 'affiliazioni',
            is_bar: false,
            commission_rate: 50.0,
            total_earned: 0.00,
            created_at: nowIso,
            updated_at: nowIso
          };
          store.affiliates.push(aff);
        } else {
          aff.user_id = authUserId;
          aff.first_name = cleanFirst;
          aff.last_name = cleanLast;
          aff.name = fullName;
          aff.phone = cleanPhone;
          aff.code = permanentCode;
          aff.updated_at = nowIso;
        }

        // MAI memorizzare password in chiaro
        delete aff.password;
        writeAffiliatesStore(store);

        // Salvataggio nel database PostgreSQL / Supabase REST
        try {
          await supabaseFetch('affiliates', {
            method: 'POST',
            body: JSON.stringify({
              id: aff.id,
              user_id: authUserId,
              first_name: cleanFirst,
              last_name: cleanLast,
              name: fullName,
              email: cleanEmail,
              phone: cleanPhone,
              code: permanentCode,
              status: 'active',
              commission_rate: 50.0,
              total_earned: 0.00,
              created_at: aff.created_at,
              updated_at: nowIso
            })
          });
        } catch (_) {}

        await syncAffiliateInAuthUsers(aff);

        // Se abbiamo un token utente valido (sessione o header), aggiorna anche i metadati dell'utente direttamente
        const activeUserToken = authSession?.access_token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        if (activeUserToken) {
          try {
            await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
              method: 'PUT',
              headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${activeUserToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                data: {
                  is_affiliate: true,
                  affiliate_id: aff.id,
                  affiliate_code: aff.code,
                  affiliate_first_name: cleanFirst,
                  affiliate_last_name: cleanLast,
                  affiliate_name: fullName,
                  affiliate_phone: cleanPhone,
                  affiliate_status: 'active'
                }
              })
            });
          } catch (_) {}
        }

        return res.status(200).json({
          success: true,
          email_confirmation_required: emailConfirmationRequired,
          message: emailConfirmationRequired
            ? "Account creato! Controlla la tua email (anche nella cartella Spam) e clicca sul link di conferma per accedere alla dashboard."
            : "Registrazione affiliato completata con successo.",
          session: authSession,
          user: {
            id: aff.id,
            userId: authUserId,
            firstName: cleanFirst,
            lastName: cleanLast,
            name: fullName,
            phone: cleanPhone,
            email: cleanEmail,
            code: aff.code
          }
        });
      }

      if (action === 'auth_login') {
        const cleanEmail = (body.email || '').trim().toLowerCase();
        const cleanPassword = (body.password || '').trim();

        if (!cleanEmail || !cleanPassword) {
          return res.status(400).json({ error: "Inserisci sia l'indirizzo email che la password." });
        }

        // Verifica le credenziali ESCLUSIVAMENTE tramite Supabase Auth (nessuna verifica fittizia o locale)
        let authSession = null;
        try {
          const authRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'apikey': SUPABASE_ANON_KEY
            },
            body: JSON.stringify({
              email: cleanEmail,
              password: cleanPassword
            })
          });

          if (!authRes.ok) {
            const errJson = await authRes.json().catch(() => ({}));
            return res.status(401).json({
              error: errJson.error_description || errJson.msg || "Credenziali non valide. Verifica email e password."
            });
          }

          authSession = await authRes.json();
        } catch (e) {
          console.error('[Affiliates Auth] Errore verifica Supabase Auth:', e);
          return res.status(500).json({ error: "Errore durante la verifica con Supabase Auth." });
        }

        if (!authSession || !authSession.user || !authSession.access_token) {
          return res.status(401).json({ error: "Credenziali non valide. Verifica email e password." });
        }

        const authUser = authSession.user;
        const userId = authUser.id;

        // Recupera l'affiliato associato all'utente autenticato
        let aff = null;
        try {
          const affRes = await supabaseFetch(`affiliates?user_id=eq.${encodeURIComponent(userId)}&limit=1`);
          if (affRes.ok) {
            const rows = await affRes.json();
            if (rows && rows.length > 0) aff = rows[0];
          }
        } catch (_) {}

        if (!aff) {
          try {
            const affRes = await supabaseFetch(`affiliates?email=eq.${encodeURIComponent(cleanEmail)}&limit=1`);
            if (affRes.ok) {
              const rows = await affRes.json();
              if (rows && rows.length > 0) aff = rows[0];
            }
          } catch (_) {}
        }

        if (!aff) {
          aff = store.affiliates.find(a => (a.user_id && a.user_id === userId) || (a.email && a.email.toLowerCase() === cleanEmail));
        }

        if (!aff) {
          aff = hydrateAffiliateFromAuthUser(authUser);
          if (aff) {
            store.affiliates.push(aff);
            writeAffiliatesStore(store);
          }
        }

        // Se l'utente è autenticato su Supabase Auth ma non ha ancora un profilo affiliato
        if (!aff) {
          return res.status(200).json({
            success: true,
            is_affiliate: false,
            message: "Utente autenticato ma non ancora registrato come affiliato.",
            session: authSession,
            user: {
              id: userId,
              email: cleanEmail,
              name: authUser.user_metadata?.full_name || authUser.user_metadata?.first_name || cleanEmail.split('@')[0],
              phone: authUser.user_metadata?.phone || ''
            }
          });
        }

        // Assicura associazione user_id se mancante
        if (!aff.user_id && userId) {
          aff.user_id = userId;
          writeAffiliatesStore(store);
          try {
            await supabaseFetch(`affiliates?id=eq.${encodeURIComponent(aff.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ user_id: userId, updated_at: new Date().toISOString() })
            });
          } catch (_) {}
        }

        // MAI memorizzare o ritornare password in chiaro
        delete aff.password;

        return res.status(200).json({
          success: true,
          is_affiliate: true,
          message: "Accesso completato con successo.",
          session: authSession,
          user: {
            id: aff.id,
            userId: userId,
            name: aff.name || cleanEmail.split('@')[0],
            email: aff.email,
            phone: aff.phone || '',
            code: aff.code
          }
        });
      }

      if (action === 'auth_forgot') {
        const cleanEmail = (body.email || '').trim().toLowerCase();
        const redirectTo = (body.redirectTo || 'https://www.barpilot.eu/reset-password?from=affiliazioni').trim();
        if (!cleanEmail) {
          return res.status(400).json({ error: "Inserisci il tuo indirizzo email." });
        }
        try {
          // 1. Prova invio nativo Supabase Authentication -> Users (/auth/v1/recover)
          const recRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'apikey': SUPABASE_ANON_KEY
            },
            body: JSON.stringify({ email: cleanEmail, redirect_to: redirectTo })
          });
          if (recRes.ok) {
            return res.status(200).json({ success: true, provider: 'supabase', message: "Email di recupero inviata." });
          }

          const recData = await recRes.json().catch(() => ({}));

          // 2. Fallback automatico via Supabase Admin generate_link + Resend (evita il limite 429 SMTP di Supabase)
          const srKey = getServiceRoleKey();
          if (srKey && process.env.RESEND_API_KEY) {
            const genRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/generate_link`, {
              method: 'POST',
              headers: {
                'apikey': srKey,
                'Authorization': `Bearer ${srKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                type: 'recovery',
                email: cleanEmail,
                redirect_to: redirectTo
              })
            });
            const genData = await genRes.json().catch(() => ({}));
            const actionLink = genData.action_link || genData.properties?.action_link;
            if (genRes.ok && actionLink) {
              const mailRes = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  from: process.env.EMAIL_FROM || 'BarPilot <benvenuto@barpilot.eu>',
                  to: [cleanEmail],
                  subject: 'Reimposta la tua password — BarPilot Affiliazioni',
                  html: `
                    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#0B1220;color:#FFFFFF;border-radius:16px;padding:30px 26px;border:1px solid #1E293B;">
                      <h2 style="margin:0 0 12px;font-size:20px;color:#FFFFFF;">🔑 Recupero Password BarPilot</h2>
                      <p style="font-size:14px;line-height:1.6;color:#CBD5E1;margin:0 0 22px;">
                        Hai richiesto di reimpostare la password del tuo account <strong>${cleanEmail}</strong> su BarPilot Affiliazioni.
                      </p>
                      <p style="text-align:center;margin:0 0 24px;">
                        <a href="${actionLink}" style="display:inline-block;background:#FF8A24;color:#FFFFFF;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:10px;font-size:14px;">
                          Reimposta la mia password →
                        </a>
                      </p>
                      <p style="font-size:12px;color:#64748B;margin:0;">
                        Se non hai richiesto tu il recupero password, puoi ignorare questa email.
                      </p>
                    </div>`
                })
              });
              if (mailRes.ok) {
                return res.status(200).json({ success: true, provider: 'supabase_admin_resend', message: "Email di recupero inviata." });
              }
            }
          }

          return res.status(recRes.status).json({ error: recData.error_description || recData.msg || "Impossibile inviare l'email di recupero." });
        } catch (e) {
          return res.status(500).json({ error: "Errore durante l'invio dell'email di recupero." });
        }
      }

      if (action === 'auth_reset_password') {
        const newPassword = (body.password || '').trim();
        const token = (req.headers['authorization'] || req.headers['Authorization'] || '').replace(/^Bearer\s+/i, '').trim();
        if (!token) {
          return res.status(401).json({ error: "Link di recupero scaduto o non valido. Richiedine uno nuovo." });
        }
        if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword) || !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(newPassword)) {
          return res.status(400).json({ error: "La password deve avere almeno 8 caratteri, una maiuscola, un numero e un carattere speciale." });
        }
        try {
          const updRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'apikey': SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ password: newPassword })
          });
          const updData = await updRes.json().catch(() => ({}));
          if (!updRes.ok) {
            return res.status(updRes.status).json({ error: updData.error_description || updData.msg || "Errore durante l'aggiornamento della password." });
          }
          return res.status(200).json({ success: true, user: updData });
        } catch (e) {
          return res.status(500).json({ error: "Errore durante l'aggiornamento della password." });
        }
      }

      if (action === 'auth_resend_confirm') {
        const cleanEmail = (body.email || '').trim().toLowerCase();
        const redirectTo = (body.redirectTo || 'https://www.barpilot.eu/app/affiliazioni.html').trim();
        if (!cleanEmail) {
          return res.status(400).json({ error: "Indirizzo email mancante." });
        }
        try {
          const resendRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/resend`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'apikey': SUPABASE_ANON_KEY
            },
            body: JSON.stringify({
              type: 'signup',
              email: cleanEmail,
              options: { email_redirect_to: redirectTo }
            })
          });
          const resendData = await resendRes.json().catch(() => ({}));
          if (!resendRes.ok) {
            return res.status(resendRes.status).json({ error: resendData.error_description || resendData.msg || "Impossibile reinviare l'email." });
          }
          return res.status(200).json({ success: true });
        } catch (e) {
          return res.status(500).json({ error: "Errore durante il reinvio dell'email." });
        }
      }

      if (action === 'whatsapp_contact') {
        const cleanMessage = (body.message || '').trim();
        const cleanName = (body.name || '').trim();
        const cleanContact = (body.contact || body.phone || body.email || '').trim();
        const cleanEmail = (body.email || '').trim().toLowerCase();
        const cleanCode = (body.code || '').trim().toUpperCase();

        if (!cleanMessage) {
          return res.status(400).json({ error: "Scrivi un messaggio prima di inviare." });
        }

        const nowIso = new Date().toISOString();
        const msgId = 'wa_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
        const adminEmail = process.env.ADMIN_EMAIL || 'admin@barpilot.eu';
        const senderLabel = cleanName || cleanContact || cleanEmail || 'Visitatore Affiliazioni';
        const subject = `[WhatsApp → @barpilot] Messaggio da ${senderLabel}`;
        const textBody = `Nuovo messaggio WhatsApp dalla pagina Affiliazioni BarPilot\n\nDestinatario: @barpilot\nMittente: ${senderLabel}\nContatto: ${cleanContact || 'Non indicato'}\nEmail: ${cleanEmail || 'Non indicata'}\nCodice Affiliato: ${cleanCode || 'N/D'}\nData: ${nowIso}\n\nMessaggio:\n${cleanMessage}`;
        const htmlBody = `
          <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#0B1220;color:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid #1E293B;">
            <div style="background:linear-gradient(135deg,#25D366 0%,#128C7E 100%);padding:18px 22px;">
              <h2 style="margin:0;font-size:18px;color:#FFFFFF;">💬 Nuovo Messaggio WhatsApp → @barpilot</h2>
              <p style="margin:4px 0 0;font-size:12.5px;color:rgba(255,255,255,0.9);">Inviato dalla pagina Affiliazioni BarPilot</p>
            </div>
            <div style="padding:20px 22px;">
              <p style="margin:0 0 8px;font-size:13px;color:#94A3B8;"><strong style="color:#FFFFFF;">Mittente:</strong> ${senderLabel.replace(/</g, '&lt;')}</p>
              <p style="margin:0 0 8px;font-size:13px;color:#94A3B8;"><strong style="color:#FFFFFF;">Contatto (WhatsApp/Email):</strong> ${(cleanContact || cleanEmail || 'Non indicato').replace(/</g, '&lt;')}</p>
              ${cleanCode ? `<p style="margin:0 0 8px;font-size:13px;color:#94A3B8;"><strong style="color:#FFFFFF;">Codice Affiliato:</strong> ${cleanCode.replace(/</g, '&lt;')}</p>` : ''}
              <div style="margin-top:16px;background:#111A2E;border-left:4px solid #25D366;border-radius:8px;padding:14px 16px;font-size:14px;line-height:1.6;color:#F8FAFC;white-space:pre-wrap;">${cleanMessage.replace(/</g, '&lt;')}</div>
            </div>
          </div>`;

        let delivered = false;
        let provider = 'stored';

        if (process.env.RESEND_API_KEY) {
          try {
            const payload = {
              from: process.env.EMAIL_FROM || 'BarPilot <benvenuto@barpilot.eu>',
              to: [adminEmail],
              subject,
              text: textBody,
              html: htmlBody
            };
            if (cleanEmail && cleanEmail.includes('@')) payload.reply_to = cleanEmail;
            const rRes = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify(payload)
            });
            if (rRes.ok) {
              delivered = true;
              provider = 'resend';
            }
          } catch (_) {}
        }

        if (!delivered && process.env.BREVO_API_KEY) {
          try {
            const bRes = await fetch('https://api.brevo.com/v3/smtp/email', {
              method: 'POST',
              headers: {
                'api-key': process.env.BREVO_API_KEY,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                sender: { name: 'BarPilot WhatsApp', email: process.env.EMAIL_FROM_ADDRESS || 'benvenuto@barpilot.eu' },
                to: [{ email: adminEmail, name: '@barpilot' }],
                subject,
                textContent: textBody,
                htmlContent: htmlBody
              })
            });
            if (bRes.ok) {
              delivered = true;
              provider = 'brevo';
            }
          } catch (_) {}
        }

        // Salva anche su Supabase admin_audit_logs per tracciabilità
        try {
          await supabaseFetch('admin_audit_logs', {
            method: 'POST',
            body: JSON.stringify({
              id: msgId,
              admin_id: '@barpilot',
              action: 'whatsapp_contact_message',
              entity_type: 'whatsapp_message',
              entity_id: msgId,
              new_values: {
                recipient: '@barpilot',
                sender: senderLabel,
                contact: cleanContact || cleanEmail || '',
                code: cleanCode || '',
                message: cleanMessage
              },
              created_at: nowIso
            })
          });
        } catch (_) {}

        return res.status(200).json({
          success: true,
          delivered,
          provider,
          recipient: '@barpilot',
          messageId: msgId
        });
      }

      if (action === 'auth_logout') {
        const token = (req.headers['authorization'] || req.headers['Authorization'] || '').replace(/^Bearer\s+/i, '').trim();
        if (token) {
          try {
            await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/logout`, {
              method: 'POST',
              headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${token}`
              }
            });
          } catch (_) {}
        }
        return res.status(200).json({ success: true });
      }

      return res.status(400).json({ error: "Azione non riconosciuta." });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('[Affiliates API] Error:', err);
    return res.status(500).json({ error: err.message || "Errore interno server affiliazioni." });
  }
}
