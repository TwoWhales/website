// ============================================================
// SHOP CONTENT: every word and price on /shop lives in this file.
// Replace each [PLACEHOLDER] with your own text.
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
  image: string;          // path under /public, e.g. "shop/sticker.jpg", or "" for the empty frame
  imageAlt: string;
  options: BuyOption[];
  soldOut?: boolean;
}

export const SHOP_TEXT = {
  heading: '[SHOP HEADING]',
  intro: '[SHOP INTRO LINE]',
  soldOutLabel: '[SOLD OUT LABEL]',
  comingSoonLabel: '[CHECKOUT NOT SET UP YET]',
  shippingHeading: '[SHIPPING HEADING]',
  shippingLines: [
    '[SHIPPING LINE 1]',
    '[SHIPPING LINE 2]',
    '[SHIPPING LINE 3]',
  ],
  contactLine: '[CONTACT / QUESTIONS LINE]',
  backLink: '[BACK LINK]',

  // On-page checkout
  checkoutHeading: '[CHECKOUT HEADING]',
  emailLabel: '[EMAIL LABEL]',
  shippingAddressLabel: '[SHIPPING ADDRESS LABEL]',
  paymentLabel: '[PAYMENT LABEL]',
  subtotalLabel: '[SUBTOTAL LABEL]',
  shippingCostLabel: '[SHIPPING COST LABEL]',
  shippingPendingLabel: '[ENTER ADDRESS FOR SHIPPING]',
  totalLabel: '[TOTAL LABEL]',
  payButton: '[PAY BUTTON]',
  payingLabel: '[PAYING...]',
  loadingLabel: '[LOADING CHECKOUT...]',
  closeLabel: '[CLOSE]',
  addressErrorLabel: '[CAN\'T SHIP TO THAT ADDRESS]',
  checkoutErrorLabel: '[CHECKOUT ERROR, TRY AGAIN]',
  thanksHeading: '[THANK YOU HEADING]',
  thanksLine: '[THANK YOU LINE]',
};

export const PRODUCTS: ShopProduct[] = [
  {
    id: 'sticker-1',
    name: '[PRODUCT NAME]',
    description: '[PRODUCT DESCRIPTION]',
    image: 'shop/sticker.jpg',
    imageAlt: '[IMAGE DESCRIPTION]',
    options: [
      { label: '[1 STICKER BUTTON]', price: '$14.99', checkoutUrl: 'https://buy.stripe.com/cNi00jexu6W25zm9Vk3gk00', item: 'single' },
      { label: '[2 STICKERS BUTTON]', price: '$24.99', checkoutUrl: 'https://buy.stripe.com/7sY4gzcpma8e0f24B03gk01', item: 'pack' },
    ],
  },
];
