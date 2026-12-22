import React, { useEffect, useRef, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import type { StripeCheckoutSession, StripeCheckoutLoadActionsSuccess } from '@stripe/stripe-js';
import { CHECKOUT_API, SHOP_TEXT, BuyOption } from './shopContent';

// Stripe's fields styled like the rest of the site: black, square, monospace, green accent.
const APPEARANCE = {
  theme: 'night' as const,
  variables: {
    colorPrimary: '#1fd47a',
    colorBackground: '#09090b',
    colorText: '#ffffff',
    colorTextSecondary: '#a1a1aa',
    colorDanger: '#f87171',
    fontFamily: '"Courier New", Courier, monospace',
    borderRadius: '0px',
    spacingUnit: '4px',
  },
  rules: {
    '.Input': { border: '2px solid #3f3f46', boxShadow: 'none' },
    '.Input:focus': { border: '2px solid #ffffff', boxShadow: 'none' },
    '.Tab': { border: '2px solid #3f3f46', boxShadow: 'none' },
    '.Tab--selected': { border: '2px solid #ffffff' },
    '.Label': { letterSpacing: '0.1em' },
  },
};

// Opening an order with Stripe takes over a second, so the page starts it as soon as
// the buy buttons are on screen and the checkout picks up the result.
const startCheckout = async (item: BuyOption['item']) => {
  const res = await fetch(`${CHECKOUT_API}/create-checkout-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error('create failed');
  const { clientSecret, publishableKey } = await res.json();
  const stripe = await loadStripe(publishableKey);
  if (!stripe) throw new Error('Stripe did not load');
  const checkout = stripe.initCheckoutElementsSdk({
    clientSecret,
    elementsOptions: { appearance: APPEARANCE },
  });
  const loaded = await checkout.loadActions();
  if (loaded.type !== 'success') throw new Error(loaded.error.message);
  return { stripe, checkout, loaded };
};

const MAX_AGE = 30 * 60 * 1000; // start over rather than use an order opened long ago
const started = new Map<BuyOption['item'], { at: number; checkout: ReturnType<typeof startCheckout> }>();

export const prepareCheckout = (item: BuyOption['item']) => {
  if (!CHECKOUT_API || !item) return;
  const ready = started.get(item);
  if (ready && Date.now() - ready.at < MAX_AGE) return;
  const checkout = startCheckout(item);
  started.set(item, { at: Date.now(), checkout });
  checkout.catch(() => started.get(item)?.checkout === checkout && started.delete(item));
};

// Each prepared order is used once, so closing and reopening always gets a fresh one.
const takeCheckout = async (item: BuyOption['item']) => {
  const ready = started.get(item);
  started.delete(item);
  if (ready && Date.now() - ready.at < MAX_AGE) {
    try {
      return await ready.checkout;
    } catch (e) {
      console.error(e); // preparing failed: try once more now
    }
  }
  return startCheckout(item);
};

type Phase = 'loading' | 'ready' | 'paying' | 'done' | 'error';

const Row: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
  <div className={`flex justify-between gap-4 tracking-widest ${strong ? 'text-white font-bold' : 'text-zinc-400'}`}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
);

export const ShopCheckout: React.FC<{ option: BuyOption; onClose: () => void }> = ({ option, onClose }) => {
  const addressRef = useRef<HTMLDivElement>(null);
  const paymentRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<StripeCheckoutLoadActionsSuccess | null>(null);
  const formAddressRef = useRef(''); // what the address form holds right now, '' while incomplete
  const timerRef = useRef<number | undefined>(undefined);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve()); // address saves run one at a time
  const retryRef = useRef<() => void>(() => {});
  const payingRef = useRef(false); // blocks a second payment from a double click

  const [phase, setPhase] = useState<Phase>('loading');
  const [session, setSession] = useState<StripeCheckoutSession | null>(null);
  const [email, setEmail] = useState('');
  const [addressError, setAddressError] = useState<'' | 'refused' | 'failed'>('');
  const [addressSaved, setAddressSaved] = useState(false); // the form matches the address on the order
  const [payError, setPayError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      try {
        const { stripe, checkout, loaded } = await takeCheckout(option.item);
        if (cancelled) return;
        checkout.on('change', (s) => !cancelled && setSession(s));
        actionsRef.current = loaded.actions;
        setSession(loaded.actions.getSession());

        // A standalone address form, not the checkout's own: with update_shipping_details
        // set to server_only, Stripe refuses confirm() while the checkout's address form
        // is on the page. The address reaches the order through the Worker instead.
        const addressEl = stripe
          .elements({ appearance: APPEARANCE })
          .create('address', { mode: 'shipping' });
        const paymentEl = checkout.createPaymentElement();
        addressEl.mount(addressRef.current!);
        paymentEl.mount(paymentRef.current!);

        // When the address is complete, ask the Worker to save it and set the shipping price.
        addressEl.on('change', (ev) => {
          window.clearTimeout(timerRef.current);
          const value = { name: ev.value.name, address: ev.value.address };
          const key = ev.complete ? JSON.stringify(value) : '';
          if (key && key === formAddressRef.current) return;
          // No paying until the new address is saved, or the order would ship to the old one.
          formAddressRef.current = key;
          setAddressSaved(false);
          setAddressError('');
          if (!key) return;
          const save = () => {
            saveQueueRef.current = saveQueueRef.current.then(() => updateShipping(value, key));
          };
          retryRef.current = save;
          timerRef.current = window.setTimeout(save, 500);
        });

        cleanup = () => {
          addressEl.destroy();
          paymentEl.destroy();
        };
        setPhase('ready');
      } catch (e) {
        console.error(e);
        if (cancelled) return;
        // On-page checkout is unavailable: fall back to the Stripe payment link.
        if (option.checkoutUrl) window.location.href = option.checkoutUrl;
        else setPhase('error');
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timerRef.current);
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Never throws, so one failed save can't block the ones queued after it.
  const updateShipping = async (value: unknown, key: string) => {
    const actions = actionsRef.current;
    if (!actions || formAddressRef.current !== key) return; // a newer address is already waiting
    setAddressError('');
    let saved = false;
    let refused = false;
    for (let attempt = 0; attempt < 2 && !saved && !refused; attempt++) {
      try {
        const result = await actions.runServerUpdate(async () => {
          const res = await fetch(`${CHECKOUT_API}/calculate-shipping-options`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ checkout_session_id: actions.getSession().id, shipping_details: value }),
          });
          const body = await res.json();
          if (body.type === 'error') {
            refused = body.message === 'country_not_served';
            throw new Error(body.message);
          }
          return body;
        });
        if (result.type === 'success') {
          setSession(result.session);
          saved = true;
        }
      } catch (e) {
        console.error(e);
      }
    }
    if (formAddressRef.current !== key) return; // the address changed again meanwhile
    if (saved) setAddressSaved(true);
    else setAddressError(refused ? 'refused' : 'failed');
  };

  const pay = async () => {
    const actions = actionsRef.current;
    if (!actions || payingRef.current) return;
    payingRef.current = true;
    setPayError('');
    setPhase('paying');
    try {
      const result = await actions.confirm({ email: email.trim(), redirect: 'if_required' });
      if (result.type === 'success') {
        setPhase('done');
        return;
      }
      setPayError(result.error.message || SHOP_TEXT.checkoutErrorLabel);
    } catch (e) {
      console.error(e);
      setPayError(SHOP_TEXT.checkoutErrorLabel);
    }
    payingRef.current = false;
    setPhase('ready');
  };

  // Browser Back from a payment page (Klarna, Cash App) can restore this page frozen mid-step.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const hasShipping = !!session?.shipping && addressSaved;
  // Until the address is saved, leave out shipping left over from an earlier address.
  const shownTotal = session ? (hasShipping ? session.total.total.amount : session.total.subtotal.amount) : '';
  const canPay = phase === 'ready' && hasShipping && /\S+@\S+\.\S+/.test(email.trim());

  if (phase === 'done') {
    return (
      <div className="flex flex-col gap-3 p-4 border-2 border-white">
        <h3 className="text-lg md:text-xl font-bold tracking-widest">{SHOP_TEXT.thanksHeading}</h3>
        <p className="text-zinc-400 text-sm md:text-base leading-relaxed tracking-widest">{SHOP_TEXT.thanksLine}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 p-4 border-2 border-zinc-600">
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-bold tracking-widest text-base md:text-lg">
          {SHOP_TEXT.checkoutHeading} // {option.label}
        </h3>
        <button
          onClick={onClose}
          disabled={phase === 'paying'}
          className="text-zinc-500 hover:text-white tracking-widest font-bold text-sm transition-colors disabled:invisible"
        >
          [x] {SHOP_TEXT.closeLabel}
        </button>
      </div>

      {phase === 'loading' && <p className="text-zinc-500 tracking-widest text-sm">{SHOP_TEXT.loadingLabel}</p>}
      {phase === 'error' && <p className="text-red-400 tracking-widest text-sm">{SHOP_TEXT.checkoutErrorLabel}</p>}

      <div className={phase === 'loading' || phase === 'error' ? 'hidden' : `flex flex-col gap-5 ${phase === 'paying' ? 'pointer-events-none' : ''}`}>
        <label className="flex flex-col gap-2">
          <span className="text-zinc-300 font-bold tracking-widest text-sm">{SHOP_TEXT.emailLabel}</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full p-3 bg-zinc-950 border-2 border-zinc-700 focus:border-white outline-none text-white tracking-widest"
          />
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-zinc-300 font-bold tracking-widest text-sm">{SHOP_TEXT.shippingAddressLabel}</span>
          <div ref={addressRef} />
          {addressError === 'refused' && <p className="text-red-400 tracking-widest text-sm">{SHOP_TEXT.addressErrorLabel}</p>}
          {addressError === 'failed' && (
            <button type="button" onClick={() => retryRef.current()} className="text-red-400 tracking-widest text-sm text-left underline">
              {SHOP_TEXT.checkoutErrorLabel}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-zinc-300 font-bold tracking-widest text-sm">{SHOP_TEXT.paymentLabel}</span>
          <div ref={paymentRef} />
        </div>

        {session && (
          <div className="flex flex-col gap-2 pt-4 border-t-2 border-zinc-800 text-sm md:text-base">
            <Row label={SHOP_TEXT.subtotalLabel} value={session.total.subtotal.amount} />
            <Row
              label={SHOP_TEXT.shippingCostLabel}
              value={hasShipping ? session.total.shippingRate.amount : SHOP_TEXT.shippingPendingLabel}
            />
            <Row label={SHOP_TEXT.totalLabel} value={shownTotal} strong />
          </div>
        )}

        {payError && <p className="text-red-400 tracking-widest text-sm">{payError}</p>}

        <button
          onClick={pay}
          disabled={!canPay}
          className="w-full p-4 border-2 font-bold tracking-widest text-base md:text-lg transition-all duration-200 border-[#1fd47a] text-[#1fd47a] hover:bg-[#1fd47a] hover:text-black disabled:border-zinc-800 disabled:text-zinc-600 disabled:hover:bg-transparent disabled:cursor-not-allowed"
        >
          {phase === 'paying' ? SHOP_TEXT.payingLabel : `${SHOP_TEXT.payButton} ${shownTotal}`}
        </button>
      </div>
    </div>
  );
};

// Result of a payment that left the page (Klarna, Cash App...) and came back to /shop/?session_id=...
export const useReturnedPayment = (): '' | 'paid' | 'failed' => {
  const [status, setStatus] = useState<'' | 'paid' | 'failed'>('');
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('session_id');
    if (!id || !CHECKOUT_API) return;
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const res = await fetch(`${CHECKOUT_API}/session-status?session_id=${encodeURIComponent(id)}`);
          const s = await res.json();
          if (s.status === 'complete') return !cancelled && setStatus('paid');
          // "open" can mean the payment is still landing, so only call it failed on the last look.
          if (attempt === 3 && s.status) return !cancelled && setStatus('failed');
        } catch (e) {
          console.error(e);
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
};
