// ============================================================
// SHOP CONTENT: every word and price on /shop lives in this file.
// Leave intro or contactLine empty ('') to hide that line.
// ============================================================

export interface BuyOption {
  label: string;        // button text, e.g. the "1 sticker" option
  price: string;        // display only. The real price is set in Stripe.
  checkoutUrl: string;  // Stripe Payment Link (US shipping). Used if the on-page checkout is off or down. Empty = button greyed out.
  item?: 'single' | 'pack'; // which item the on-page checkout sells (prices live in Stripe + worker/index.js)
}

// Address of the checkout Worker (see worker/index.js). Empty = buttons go to the Stripe payment links instead.
export const CHECKOUT_API = 'https://goblingrafix-shop.mitchell-ad3.workers.dev';

export interface ShopProduct {
  id: string;
  name: string;
  description: string;
  credit?: { text: string; linkText: string; url: string }; // artist credit under the description
  image: string;          // path under /public, e.g. "shop/sticker.jpg", or "" for the empty frame
  imageAlt: string;
  options: BuyOption[];
  soldOut?: boolean;
}

export const SHOP_TEXT = {
  heading: 'Shop',
  intro: '',
  soldOutLabel: 'Sold out',
  comingSoonLabel: 'Not available yet',
  shippingHeading: 'Shipping',
  shippingLines: [
    'US: $3.99',
    'Everywhere else: $11.99 (no EU or UK orders at the moment, sorry the tax and customs situation is too much right now 🥺)',
    'This is a pre-order, it will ship in 2-4 weeks.',
  ],
  contactLine: 'Questions?',
  contactEmail: 'goblingrafix@gmail.com',
  backLink: 'Back to home',

  // On-page checkout
  checkoutHeading: 'Checkout',
  emailLabel: 'Email',
  shippingAddressLabel: 'Ship to',
  paymentLabel: 'Pay with',
  subtotalLabel: 'Subtotal',
  shippingCostLabel: 'Shipping',
  shippingPendingLabel: 'Enter address',
  totalLabel: 'Total',
  payButton: 'Pay',
  payingLabel: 'Paying...',
  loadingLabel: 'Loading...',
  closeLabel: 'Close',
  addressErrorLabel: 'Can\'t ship to that address. I\'m not accepting EU or UK orders at this moment, sorry!',
  checkoutErrorLabel: 'Something went wrong. Try again.',
  thanksHeading: 'Thanks!',
  thanksLine: 'Your order went through. Thanks for believing!',
};

export const PRODUCTS: ShopProduct[] = [
  {
    id: 'sticker-1',
    name: 'Schwa 12" Vinyl Decal',
    description: 'This is a pre-order! It will ship in 2-4 weeks. Enjoy this beautiful, weather resistant, full-color sticker, available in one uncompromising size.',
    credit: { text: 'Art by the talented Alex Potorochin', linkText: '@artistpotorochin', url: 'https://www.instagram.com/artistpotorochin/' },
    image: 'shop/sticker.jpg',
    imageAlt: 'A hand holding a glossy sticker sheet of Schwa, a muscular man in a rainbow zigzag suit and red boots, standing on the moon',
    options: [
      { label: 'Buy 1 Sticker', price: '$14.99', checkoutUrl: 'https://buy.stripe.com/cNi00jexu6W25zm9Vk3gk00', item: 'single' },
      { label: 'Buy 2 Stickers', price: '$24.99', checkoutUrl: 'https://buy.stripe.com/7sY4gzcpma8e0f24B03gk01', item: 'pack' },
    ],
  },
];
