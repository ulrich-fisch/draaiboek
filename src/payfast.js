// PayFast: payment form signature, ITN (payment notification) checks and subscription cancelling.
// Ported from Stroom. Keys come from Cloudflare secrets, never from the code.
import { createHash } from 'node:crypto';

// Draaiboek Pro prices (rand). PLACEHOLDERS until Ulrich decides: change here and in site/js/i18n.js (plan_price_*).
// frequency 3 = monthly, 6 = annually. No PayFast trial: every new account already gets a 14-day Pro trial in the app.
export const PLANS = {
  monthly: { item: 'Draaiboek Pro (monthly)', recurring: '99.00', frequency: '3', trialDays: 0, allowed: ['99.00'] },
  annual:  { item: 'Draaiboek Pro (annual)',  recurring: '990.00', frequency: '6', trialDays: 0, allowed: ['990.00'] },
};

// The order PayFast expects fields in when signing
const FIELD_ORDER = ['merchant_id', 'merchant_key', 'return_url', 'cancel_url', 'notify_url', 'name_first', 'name_last',
  'email_address', 'cell_number', 'm_payment_id', 'amount', 'item_name', 'item_description',
  'custom_int1', 'custom_int2', 'custom_int3', 'custom_int4', 'custom_int5',
  'custom_str1', 'custom_str2', 'custom_str3', 'custom_str4', 'custom_str5',
  'email_confirmation', 'confirmation_address', 'payment_method',
  'subscription_type', 'billing_date', 'recurring_amount', 'frequency', 'cycles'];

export const md5 = (s) => createHash('md5').update(s).digest('hex');

// Like PHP urlencode(): space -> +, everything outside A-Z a-z 0-9 - _ . becomes %XX (upper case)
export function pfEncode(v) {
  return encodeURIComponent(String(v).trim())
    .replace(/%20/g, '+')
    .replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

export function config(env) {
  if (!env.PAYFAST_MERCHANT_ID || !env.PAYFAST_MERCHANT_KEY || !env.PAYFAST_PASSPHRASE) return null;
  const live = env.PAYFAST_MODE === 'live';
  return {
    live, merchantId: env.PAYFAST_MERCHANT_ID, merchantKey: env.PAYFAST_MERCHANT_KEY, passphrase: env.PAYFAST_PASSPHRASE,
    process: live ? 'https://www.payfast.co.za/eng/process' : 'https://sandbox.payfast.co.za/eng/process',
    validate: live ? 'https://www.payfast.co.za/eng/query/validate' : 'https://sandbox.payfast.co.za/eng/query/validate',
    api: 'https://api.payfast.co.za', apiQuery: live ? '' : '?testing=true',
  };
}

// Signature for the payment form (empty values left out, fixed field order)
export function formSignature(fields, passphrase) {
  const keys = Object.keys(fields).filter((k) => k !== 'signature' && String(fields[k]).trim() !== '')
    .sort((a, b) => (FIELD_ORDER.indexOf(a) + 1 || 999) - (FIELD_ORDER.indexOf(b) + 1 || 999));
  const str = keys.map((k) => `${k}=${pfEncode(fields[k])}`).join('&') + `&passphrase=${pfEncode(passphrase)}`;
  return md5(str);
}

// Date in South African time (UTC+2) as YYYY-MM-DD, plus a number of days
export function saDate(daysAhead = 0, now = Date.now()) {
  return new Date(now + 2 * 3600e3 + daysAhead * 86400e3).toISOString().slice(0, 10);
}

export function buildCheckout({ cfg, user, orderId, planKey, origin, now }) {
  const p = PLANS[planKey];
  // Some characters ('+' in an email, accents or quotes in names) cause PayFast signature errors.
  // Names are cleaned; an unusual email is left out (PayFast then asks the buyer for it).
  const clean = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .-]/g, '').replace(/\s+/g, ' ').trim();
  const [first, ...rest] = (clean(user.name) || clean(user.email.split('@')[0]) || 'Member').split(' ');
  const safeEmail = /^[A-Za-z0-9._@-]+$/.test(user.email) ? user.email : '';
  const fields = {
    merchant_id: cfg.merchantId, merchant_key: cfg.merchantKey,
    return_url: `${origin}/app.html?payment=return`,
    cancel_url: `${origin}/app.html?payment=cancelled`,
    notify_url: `${origin}/api/payfast-itn`,
    name_first: first, name_last: rest.join(' '), email_address: safeEmail,
    m_payment_id: orderId,
    amount: p.trialDays ? '0.00' : p.recurring,
    item_name: p.item,
    subscription_type: '1',
    billing_date: saDate(p.trialDays, now),
    recurring_amount: p.recurring, frequency: p.frequency, cycles: '0',
  };
  // Empty fields are not sent at all (PayFast might otherwise count them in its own calculation)
  for (const k of Object.keys(fields)) if (String(fields[k]).trim() === '') delete fields[k];
  fields.signature = formSignature(fields, cfg.passphrase);
  return { action: cfg.process, fields };
}

// ITN: check the signature using the fields in the order they arrived
export function itnParams(bodyText) { return [...new URLSearchParams(bodyText).entries()]; }

export function itnParamString(pairs) {
  return pairs.filter(([k]) => k !== 'signature').map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');
}

export function itnSignatureOk(pairs, passphrase) {
  const sig = (pairs.find(([k]) => k === 'signature') || [])[1];
  if (!sig) return false;
  return md5(itnParamString(pairs) + `&passphrase=${pfEncode(passphrase)}`) === sig;
}

// Ask PayFast itself whether the ITN is genuine (expects the answer "VALID")
export async function confirmWithPayfast(cfg, pairs, fetchImpl = fetch) {
  const res = await fetchImpl(cfg.validate, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: itnParamString(pairs) });
  return (await res.text()).trim() === 'VALID';
}

// Handle one ITN. Returns { status, note }; only changes the database for a valid, confirmed payment.
export async function processItn({ db, cfg, bodyText, fetchImpl }) {
  const pairs = itnParams(bodyText);
  const f = Object.fromEntries(pairs);
  if (!itnSignatureOk(pairs, cfg.passphrase)) return { status: 400, note: 'signature' };
  if (f.merchant_id !== cfg.merchantId) return { status: 400, note: 'merchant' };
  const order = await db.prepare('SELECT id AS m_payment_id, user_id, plan, status FROM orders WHERE id = ?').bind(f.m_payment_id || '').first();
  if (!order) return { status: 400, note: 'order' };
  if (!(await confirmWithPayfast(cfg, pairs, fetchImpl))) return { status: 400, note: 'confirmation' };

  const plan = PLANS[order.plan];
  const gross = Number(f.amount_gross).toFixed(2);
  if (f.payment_status === 'COMPLETE') {
    if (!plan || !plan.allowed.includes(gross)) return { status: 400, note: 'amount' };
    await db.prepare("UPDATE users SET plan = 'pro', plan_period = ?, pf_token = ? WHERE id = ?").bind(order.plan, f.token || null, order.user_id).run();
    await db.prepare("UPDATE orders SET status = 'complete' WHERE id = ?").bind(order.m_payment_id).run();
    return { status: 200, note: 'activated' };
  }
  if (f.payment_status === 'CANCELLED') {
    await db.prepare("UPDATE users SET plan = 'free', plan_period = NULL, pf_token = NULL WHERE id = ? AND plan = 'pro'").bind(order.user_id).run();
    await db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").bind(order.m_payment_id).run();
    return { status: 200, note: 'cancelled' };
  }
  return { status: 200, note: 'no change' };
}

// Cancel a subscription through PayFast's API
export async function cancelSubscription(cfg, token, fetchImpl = fetch, now = Date.now()) {
  const timestamp = new Date(now + 2 * 3600e3).toISOString().slice(0, 19);
  const headers = { 'merchant-id': cfg.merchantId, version: 'v1', timestamp };
  const sigStr = Object.entries({ ...headers, passphrase: cfg.passphrase }).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');
  const res = await fetchImpl(`${cfg.api}/subscriptions/${encodeURIComponent(token)}/cancel${cfg.apiQuery}`,
    { method: 'PUT', headers: { ...headers, signature: md5(sigStr) } });
  return res.ok;
}
