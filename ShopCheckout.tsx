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

  const [phase, setPhase] = useState<Phase>('loading');
  const [session, setSession] = useState<StripeCheckoutSession | null>(null);
  const [email, setEmail] = useState('');
  const [addressError, setAddressError] = useState(false);
  const [addressSaved, setAddressSaved] = useState(false); // the form matches the address on the order
  const [payError, setPayError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      try {
        const res = await fetch(`${CHECKOUT_API}/create-checkout-session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ item: option.item }),
        });
        if (!res.ok) throw new Error('create failed');
        const { clientSecret, publishableKey } = await res.json();

        const stripe = await loadStripe(publishableKey);
        if (!stripe || cancelled) return;

        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret,
          elementsOptions: { appearance: APPEARANCE },
        });
        checkout.on('change', (s) => !cancelled && setSession(s));

        const loaded = await checkout.loadActions();
        if (loaded.type !== 'success') throw new Error(loaded.error.message);
        if (cancelled) return;
        actionsRef.current = loaded.actions;
        setSession(loaded.actions.getSession());

        const addressEl = checkout.createShippingAddressElement();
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
          setAddressError(false);
          if (!key) return;
          timerRef.current = window.setTimeout(() => updateShipping(value, key), 500);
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

  const updateShipping = async (value: unknown, key: string) => {
    const actions = actionsRef.current;
    if (!actions) return;
    setAddressError(false);
    const result = await actions.runServerUpdate(async () => {
      const res = await fetch(`${CHECKOUT_API}/calculate-shipping-options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkout_session_id: actions.getSession().id, shipping_details: value }),
      });
      const body = await res.json();
      if (body.type === 'error') throw new Error(body.message);
      return body;
    }).catch(() => ({ type: 'error' as const }));
    if (result.type !== 'error') setSession(result.session);
    if (formAddressRef.current !== key) return; // the address changed again meanwhile
    if (result.type === 'error') setAddressError(true);
    else setAddressSaved(true);
  };

  const pay = async () => {
    const actions = actionsRef.current;
    if (!actions) return;
    setPayError('');
    setPhase('paying');
    const result = await actions.confirm({ email: email.trim(), redirect: 'if_required' });
    if (result.type === 'success') {
      setPhase('done');
    } else {
      setPayError(result.error.message || SHOP_TEXT.checkoutErrorLabel);
      setPhase('ready');
    }
  };

  const hasShipping = !!session?.shipping && addressSaved;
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
          className="text-zinc-500 hover:text-white tracking-widest font-bold text-sm transition-colors"
        >
          [x] {SHOP_TEXT.closeLabel}
        </button>
      </div>

      {phase === 'loading' && <p className="text-zinc-500 tracking-widest text-sm">{SHOP_TEXT.loadingLabel}</p>}
      {phase === 'error' && <p className="text-red-400 tracking-widest text-sm">{SHOP_TEXT.checkoutErrorLabel}</p>}

      <div className={phase === 'loading' || phase === 'error' ? 'hidden' : 'flex flex-col gap-5'}>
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
          {addressError && <p className="text-red-400 tracking-widest text-sm">{SHOP_TEXT.addressErrorLabel}</p>}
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
            <Row label={SHOP_TEXT.totalLabel} value={session.total.total.amount} strong />
          </div>
        )}

        {payError && <p className="text-red-400 tracking-widest text-sm">{payError}</p>}

        <button
          onClick={pay}
          disabled={!canPay}
          className="w-full p-4 border-2 font-bold tracking-widest text-base md:text-lg transition-all duration-200 border-[#1fd47a] text-[#1fd47a] hover:bg-[#1fd47a] hover:text-black disabled:border-zinc-800 disabled:text-zinc-600 disabled:hover:bg-transparent disabled:cursor-not-allowed"
        >
          {phase === 'paying' ? SHOP_TEXT.payingLabel : `${SHOP_TEXT.payButton} ${session ? session.total.total.amount : ''}`}
        </button>
      </div>
    </div>
  );
};

// Shown when Stripe sends the buyer back to /shop/?session_id=... after a redirect payment.
export const useReturnedPayment = () => {
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('session_id');
    if (!id || !CHECKOUT_API) return;
    fetch(`${CHECKOUT_API}/session-status?session_id=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((s) => setPaid(s.status === 'complete'))
      .catch(() => {});
  }, []);
  return paid;
};
