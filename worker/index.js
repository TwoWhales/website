// Goblin Grafix shop checkout: a small Cloudflare Worker that talks to Stripe.
//
// The shop page (GitHub Pages) can't hold a secret key, so it calls this Worker.
// The Worker:
//   POST /create-checkout-session      -> starts a Stripe Checkout Session for one shop item
//   POST /calculate-shipping-options   -> saves the buyer's address and picks the shipping price
//   GET  /session-status?session_id=   -> tells the page whether a payment went through
//
// Settings:
//   STRIPE_SECRET_KEY       a restricted Stripe key (Checkout Sessions: write)
//   STRIPE_PUBLISHABLE_KEY  the account's pk_live_... key (public by design)
//     Both live in the account's Cloudflare Secrets Store and are bound in
//     wrangler.toml; a plain Worker secret of the same name works too.
//   ALLOWED_ORIGINS         text: comma-separated sites allowed to call this Worker

import { SHIP_COUNTRIES } from './countries.js';

const STRIPE_API_VERSION = '2026-09-30.endive';

// What can be bought. The page only sends the key ("single" / "pack");
// prices always come from here and Stripe, never from the browser.
const ITEMS = {
  single: 'price_1UoUtRGzxwUdDPyh08aSEc85', // Sticker, $14.99
  pack: 'price_1UoUulGzxwUdDPyh9oFK52gG',   // Sticker 2-pack, $24.99
};

// Shipping prices in cents. Addresses in DOMESTIC_COUNTRIES get the domestic rate,
// everything else gets the international rate.
const SHIPPING = {
  domestic: { cents: 399, label: 'Shipping' },
  international: { cents: 1199, label: 'Shipping' },
};
// US plus territories that USPS delivers at domestic prices.
const DOMESTIC_COUNTRIES = ['US', 'PR', 'GU', 'VI', 'AS', 'MP'];
// No EU or UK orders for now (customs duty, VAT registration, product safety rules).
// These stay in the address form's country list so buyers there see the
// "not accepting EU or UK orders" message instead of a missing country.
const BLOCKED_COUNTRIES = [
  // UK, plus the Isle of Man (same VAT area)
  'GB', 'IM',
  // EU members
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  // Places inside the EU customs area with their own country code
  'AX', 'GF', 'GP', 'MC', 'MF', 'MQ', 'RE', 'YT',
];

const RETURN_URL = 'https://goblingrafix.com/shop/?session_id={CHECKOUT_SESSION_ID}';
const SESSION_TAG = 'goblingrafix-shop';

export default {
  async fetch(request, env) {
    env = await readKeys(env);
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || 'https://goblingrafix.com')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '7200',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });

    if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PUBLISHABLE_KEY) {
      return json({ type: 'error', message: 'checkout_not_configured' }, 503);
    }

    const url = new URL(request.url);
    try {
      if (request.method === 'POST' && url.pathname === '/create-checkout-session') {
        const { item } = await request.json();
        const price = ITEMS[item];
        if (!price) return json({ type: 'error', message: 'unknown_item' }, 400);

        const session = await stripe(env, 'POST', '/v1/checkout/sessions', {
          mode: 'payment',
          ui_mode: 'elements',
          line_items: [{ price, quantity: 1 }],
          shipping_address_collection: { allowed_countries: SHIP_COUNTRIES },
          permissions: { update_shipping_details: 'server_only' },
          return_url: RETURN_URL,
          metadata: { source: SESSION_TAG, item },
        });
        return json({ clientSecret: session.client_secret, publishableKey: env.STRIPE_PUBLISHABLE_KEY });
      }

      if (request.method === 'POST' && url.pathname === '/calculate-shipping-options') {
        const { checkout_session_id: id, shipping_details: details } = await request.json();
        if (typeof id !== 'string' || !id.startsWith('cs_')) {
          return json({ type: 'error', message: 'bad_session' }, 400);
        }
        const session = await stripe(env, 'GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`);
        if (session.metadata?.source !== SESSION_TAG || session.status !== 'open') {
          return json({ type: 'error', message: 'bad_session' }, 400);
        }

        const address = details?.address || {};
        const country = String(address.country || '').toUpperCase();
        if (!details?.name || !address.line1 || !SHIP_COUNTRIES.includes(country)) {
          return json({ type: 'error', message: 'bad_address' });
        }
        if (BLOCKED_COUNTRIES.includes(country)) {
          return json({ type: 'error', message: 'country_not_served' });
        }
        const rate = DOMESTIC_COUNTRIES.includes(country) ? SHIPPING.domestic : SHIPPING.international;

        // The address and the shipping price are saved together here, so the
        // price always matches the address the order ships to.
        await stripe(env, 'POST', `/v1/checkout/sessions/${encodeURIComponent(id)}`, {
          collected_information: {
            shipping_details: {
              name: String(details.name),
              address: {
                country,
                line1: String(address.line1),
                line2: address.line2 ? String(address.line2) : '',
                city: address.city ? String(address.city) : '',
                state: address.state ? String(address.state) : '',
                postal_code: address.postal_code ? String(address.postal_code) : '',
              },
            },
          },
          shipping_options: [
            {
              shipping_rate_data: {
                display_name: rate.label,
                type: 'fixed_amount',
                fixed_amount: { amount: rate.cents, currency: 'usd' },
              },
            },
          ],
        });
        return json({ type: 'object', value: { succeeded: true } });
      }

      if (request.method === 'GET' && url.pathname === '/session-status') {
        const id = url.searchParams.get('session_id') || '';
        if (!id.startsWith('cs_')) return json({ type: 'error', message: 'bad_session' }, 400);
        const session = await stripe(env, 'GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`);
        if (session.metadata?.source !== SESSION_TAG) return json({ type: 'error', message: 'bad_session' }, 400);
        return json({ status: session.status, paymentStatus: session.payment_status });
      }

      return json({ type: 'error', message: 'not_found' }, 404);
    } catch (err) {
      console.error(err);
      return json({ type: 'error', message: 'stripe_error' }, 502);
    }
  },
};

// Minimal Stripe API client (form-encoded, nested params like a[b][0][c]=d).
// A Secrets Store binding is an object with an async get(); a plain secret is a string.
async function readKeys(env) {
  const read = async (v) => {
    if (typeof v === 'string') return v;
    if (v && typeof v.get === 'function') return v.get().catch(() => undefined);
    return undefined;
  };
  const [STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY] = await Promise.all([
    read(env.STRIPE_SECRET_KEY),
    read(env.STRIPE_PUBLISHABLE_KEY),
  ]);
  return { ...env, STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY };
}

async function stripe(env, method, path, params) {
  const init = {
    method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Stripe-Version': STRIPE_API_VERSION,
    },
  };
  if (params) {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = encode(params).toString();
  }
  const res = await fetch(`https://api.stripe.com${path}`, init);
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data?.error?.message || 'unknown error'}`);
  return data;
}

function encode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (typeof v === 'object') encode(v, key, out); // arrays encode as a[0], a[1]...
    else out.append(key, String(v));
  }
  return out;
}
