import React, { Suspense, Component, ReactNode, useEffect, useRef, useState } from 'react';
import { Masthead3D } from './components/Masthead3D';
import { PRODUCTS, SHOP_TEXT, ShopProduct, BuyOption, CHECKOUT_API } from './shopContent';
import { ShopCheckout, prepareCheckout, useReturnedPayment } from './ShopCheckout';

// Same safety net as the home page: if WebGL fails, the shop still works.
class ErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

// Corner accents copied from the home page link bars
const Corners = () => (
  <>
    <div className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-transparent group-hover:border-white transition-all duration-300" />
    <div className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-transparent group-hover:border-white transition-all duration-300" />
  </>
);

const BUY_CLASS =
  'flex items-center justify-between gap-4 w-full p-4 border-2 border-zinc-600 hover:border-white hover:bg-zinc-900 transition-all duration-200 font-bold tracking-widest text-base md:text-lg text-left';

const BuyButton: React.FC<{ option: BuyOption; soldOut?: boolean; onBuy: () => void }> = ({ option, soldOut, onBuy }) => {
  const onPage = !!CHECKOUT_API && !!option.item;
  const ready = (onPage || !!option.checkoutUrl) && !soldOut;
  const inner = (
    <>
      <span>{soldOut ? SHOP_TEXT.soldOutLabel : option.label}</span>
      <span className="flex items-center gap-3 whitespace-nowrap">
        <span>{option.price}</span>
        {ready && <span className="text-zinc-500">&gt;&gt;</span>}
      </span>
    </>
  );
  if (ready && onPage) {
    return (
      <button type="button" onClick={onBuy} className={BUY_CLASS}>
        {inner}
      </button>
    );
  }
  return ready ? (
    <a href={option.checkoutUrl} className={BUY_CLASS}>
      {inner}
    </a>
  ) : (
    <div
      className="flex items-center justify-between gap-4 w-full p-4 border-2 border-zinc-800 text-zinc-600 font-bold tracking-widest text-base md:text-lg cursor-not-allowed"
      title={SHOP_TEXT.comingSoonLabel}
    >
      {inner}
    </div>
  );
};

const ProductCard: React.FC<{ product: ShopProduct }> = ({ product }) => {
  const [buying, setBuying] = useState<BuyOption | null>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);

  // Get the checkout ready once the buy buttons are on screen, so it opens fast.
  useEffect(() => {
    if (buying || product.soldOut || !buttonsRef.current) return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      product.options.forEach((o) => prepareCheckout(o.item));
    });
    seen.observe(buttonsRef.current);
    return () => seen.disconnect();
  }, [buying, product]);
  return (
  <div className="group relative w-full bg-black/50 border-2 border-zinc-800 hover:border-white transition-all duration-300 backdrop-blur-sm">
    {/* Image frame */}
    <div className="w-full border-b-2 border-zinc-800 bg-black p-1 flex items-center justify-center">
      {product.image ? (
        <img
          src={`../${product.image}`}
          alt={product.imageAlt}
          className="w-full max-h-[70vh] object-contain"
        />
      ) : (
        <div className="w-full aspect-square bg-zinc-900 flex items-center justify-center text-zinc-600 tracking-widest text-sm">
          [ PRODUCT IMAGE ]
        </div>
      )}
    </div>

    {/* Details */}
    <div className="p-4 md:p-6 flex flex-col gap-3">
      <h2 className="text-xl md:text-2xl font-bold tracking-widest text-zinc-300 group-hover:text-white transition-colors">
        {product.name}
      </h2>
      <p className="text-zinc-400 text-sm md:text-base leading-relaxed tracking-widest">
        {product.description}
        {product.credit && (
          <>
            <br />
            <br />
            {product.credit.text}{' '}
            <a href={product.credit.url} target="_blank" rel="noopener noreferrer" className="text-zinc-300 underline hover:text-white break-words">
              {product.credit.linkText}
            </a>
          </>
        )}
      </p>
      <div ref={buttonsRef} className="mt-2 flex flex-col gap-3">
        {buying ? (
          <ShopCheckout key={buying.label} option={buying} onClose={() => setBuying(null)} />
        ) : (
          product.options.map((o, i) => (
            <BuyButton key={i} option={o} soldOut={product.soldOut} onBuy={() => setBuying(o)} />
          ))
        )}
      </div>
    </div>

    <Corners />
  </div>
  );
};

const ShopPage: React.FC = () => {
  const returned = useReturnedPayment();
  return (
    <div className="min-h-screen text-white selection:bg-white selection:text-black flex flex-col bg-transparent">
      <ErrorBoundary
        fallback={
          <div className="h-[170px] w-full flex items-center justify-center border-b-2 border-zinc-800">
            <h1 className="text-4xl md:text-6xl text-white font-bold">GOBLIN GRAFIX</h1>
          </div>
        }
      >
        <Suspense fallback={<div className="h-[170px] w-full flex items-center justify-center text-zinc-500">LOADING 3D ASSETS...</div>}>
          <a href="../" aria-label="Home" className="block">
            <Masthead3D />
          </a>
        </Suspense>
      </ErrorBoundary>

      <main className="flex-grow flex flex-col items-center px-4 pb-12 pt-0 max-w-2xl mx-auto w-full">
        <a
          href="../"
          className="self-start mb-6 text-zinc-500 hover:text-white tracking-widest font-bold text-sm transition-colors"
        >
          &lt;&lt; {SHOP_TEXT.backLink}
        </a>

        <div className="mb-8 text-center max-w-lg">
          <h1 className="text-2xl md:text-3xl font-bold tracking-widest mb-3">{SHOP_TEXT.heading}</h1>
          {SHOP_TEXT.intro && <p className="text-zinc-400 text-sm md:text-base leading-relaxed tracking-widest">{SHOP_TEXT.intro}</p>}
        </div>

        {returned === 'failed' && <p className="w-full max-w-lg mb-8 p-4 border-2 border-red-400 text-red-400 tracking-widest text-sm">{SHOP_TEXT.checkoutErrorLabel}</p>}
        {returned === 'paid' && (
          <div className="w-full max-w-lg mb-8 p-4 border-2 border-white flex flex-col gap-3">
            <h2 className="text-lg md:text-xl font-bold tracking-widest">{SHOP_TEXT.thanksHeading}</h2>
            <p className="text-zinc-400 text-sm md:text-base leading-relaxed tracking-widest">{SHOP_TEXT.thanksLine}</p>
          </div>
        )}

        <div className="flex flex-col w-full max-w-lg gap-8 mb-12">
          {PRODUCTS.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>

        {/* Shipping info */}
        <div className="w-full max-w-lg mb-12 p-4 md:p-6 border-2 border-zinc-800 bg-black/50 backdrop-blur-sm">
          <h3 className="font-bold tracking-widest text-zinc-300 mb-3">{SHOP_TEXT.shippingHeading}</h3>
          <ul className="flex flex-col gap-2 text-zinc-400 text-sm leading-relaxed tracking-widest">
            {SHOP_TEXT.shippingLines.map((line, i) => (
              <li key={i}>&gt; {line}</li>
            ))}
          </ul>
          {SHOP_TEXT.contactLine && <p className="mt-4 text-zinc-500 text-sm tracking-widest">{SHOP_TEXT.contactLine}{' '}<a href={`mailto:${SHOP_TEXT.contactEmail}`} className="text-zinc-300 underline hover:text-white break-words">{SHOP_TEXT.contactEmail}</a></p>}
        </div>

        <a
          href="../"
          className="text-zinc-500 hover:text-white tracking-widest font-bold transition-colors"
        >
          &lt;&lt; {SHOP_TEXT.backLink}
        </a>
      </main>
    </div>
  );
};

export default ShopPage;
