// PayFast: payment form signature, ITN (payment notification) checks and subscription cancelling.
// Ported from Stroom. Keys come from Cloudflare secrets, never from the code.
import { createHash } from 'node:crypto';

// Draaiboek plans and prices. Change prices HERE only: the app reads them from /api/me.
// PayFast only charges in rand. Dollar prices are for international visitors: PayFast then charges the fixed rand amount
// in `usdZar` (roughly the dollar price at R16.50/$) and the buyer's bank converts it. Proper dollar billing (e.g. Paddle) can come later.
// Studio includes 3 team logins; extra logins are the `seat` price each. No PayFast trial: every new account gets a 14-day trial in the app.
export const PRICES = {
  solo:   { zar: { monthly: 149, annual: 1490 }, usd: { monthly: 12, annual: 120 }, usdZar: { monthly: 199, annual: 1990 } },
  studio: { zar: { monthly: 449, annual: 4490 }, usd: { monthly: 35, annual: 350 }, usdZar: { monthly: 579, annual: 5790 } },
  seat:   { zar: { monthly: 79, annual: 790 },   usd: { monthly: 6, annual: 60 },    usdZar: { monthly: 99, annual: 990 } },
};
export const PAID_PLANS = ['solo', 'studio', 'broadcaster'];
export const MAX_SEATS = 22; // extra team logins on Studio (3 included + 22 = the 25-person team cap)
const FREQ = { monthly: '3', annual: '6' };

// A checkout choice as one string, e.g. "studio_annual_usd_2" (Studio, yearly, priced in dollars, 2 extra logins)
export function planKey({ plan, period, cur, seats }) { return `${plan}_${period}_${cur}_${plan === 'studio' ? Math.max(0, Math.min(MAX_SEATS, Number(seats) || 0)) : 0}`; }
// …and back: what PayFast charges (always rand), what we show, and the item name
export function parsePlan(key) {
  const m = /^(solo|studio)_(monthly|annual)_(zar|usd)_(\d+)$/.exec(String(key || ''));
  if (!m) return null;
  const [, plan, period, cur] = m, seats = plan === 'studio' ? Math.min(MAX_SEATS, Number(m[4])) : 0;
  const zarSide = cur === 'usd' ? 'usdZar' : 'zar';
  const rand = PRICES[plan][zarSide][period] + seats * PRICES.seat[zarSide][period];
  const shown = PRICES[plan][cur][period] + seats * PRICES.seat[cur][period];
  const name = plan === 'solo' ? 'Solo' : 'Studio';
  const item = `Draaiboek ${name} (${period === 'annual' ? 'yearly' : 'monthly'}${seats ? `, +${seats} logins` : ''})`;
  return { plan, period, cur, seats, recurring: rand.toFixed(2), shown, item, frequency: FREQ[period], trialDays: 0, allowed: [rand.toFixed(2)] };
}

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

export function buildCheckout({ cfg, user, orderId, planKey: key, origin, now }) {
  const p = parsePlan(key);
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

  const plan = parsePlan(order.plan);
  const gross = Number(f.amount_gross).toFixed(2);
  if (f.payment_status === 'COMPLETE') {
    if (!plan || !plan.allowed.includes(gross)) return { status: 400, note: 'amount' };
    const before = await db.prepare('SELECT pf_token FROM users WHERE id = ?').bind(order.user_id).first();
    await db.prepare('UPDATE users SET plan = ?, plan_period = ?, seats = ?, pf_token = ? WHERE id = ?').bind(plan.plan, order.plan, plan.seats, f.token || null, order.user_id).run();
    await db.prepare("UPDATE orders SET status = 'complete' WHERE id = ?").bind(order.m_payment_id).run();
    // Changed plan (e.g. Solo → Studio, or more logins)? Stop the old subscription so nobody pays twice.
    if (before && before.pf_token && f.token && before.pf_token !== f.token) { try { await cancelSubscription(cfg, before.pf_token, fetchImpl); } catch (e) { /* cancel by hand in PayFast */ } }
    return { status: 200, note: 'activated' };
  }
  if (f.payment_status === 'CANCELLED') {
    // Only the subscription the account is on right now (an old one being stopped after a plan change must not downgrade)
    await db.prepare("UPDATE users SET plan = 'free', plan_period = NULL, seats = 0, pf_token = NULL WHERE id = ? AND pf_token = ?").bind(order.user_id, f.token || '').run();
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
