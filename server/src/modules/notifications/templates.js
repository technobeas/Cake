/**
 * One catalogue for notification types, their category, the preference that
 * governs them and the extra consent a marketing message needs. The API, the
 * preference screen and the broadcast composer all read from here.
 */

export const TRANSACTIONAL_TYPES = [
  'ORDER_RECEIVED',
  'PAYMENT_SUBMITTED',
  'PAYMENT_APPROVED',
  'PAYMENT_REJECTED',
  'ORDER_CONFIRMED',
  'PREPARATION_STARTED',
  'READY_FOR_PICKUP',
  'DELIVERY_UPDATE',
  'ORDER_COMPLETED',
  'ORDER_CANCELLED',
]

export const MARKETING_TYPES = [
  'NEW_PRODUCT',
  'SPECIAL_OFFER',
  'COUPON_ANNOUNCEMENT',
  'BIRTHDAY_OFFER',
  'FESTIVAL_PROMOTION',
]

export const ADMIN_TYPES = [
  'NEW_ORDER',
  'NEW_PAYMENT_PROOF',
  'NEW_CUSTOM_REQUEST',
  'QUOTATION_APPROVED',
  'CUSTOM_REQUEST_REVISION',
  'ORDER_CANCELLED',
  'LOW_STOCK',
  'BIRTHDAY_REMINDER',
]

export const BROADCAST_TYPES = [
  'NEW_PRODUCT',
  'SPECIAL_OFFER',
  'COUPON_ANNOUNCEMENT',
  'FESTIVAL_PROMOTION',
]

export const NOTIFICATION_TYPE_META = {
  ORDER_RECEIVED: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  PAYMENT_SUBMITTED: {
    category: 'TRANSACTIONAL',
    preference: 'paymentUpdates',
    pushPreference: 'pushTransactional',
  },
  PAYMENT_APPROVED: {
    category: 'TRANSACTIONAL',
    preference: 'paymentUpdates',
    pushPreference: 'pushTransactional',
  },
  PAYMENT_REJECTED: {
    category: 'TRANSACTIONAL',
    preference: 'paymentUpdates',
    pushPreference: 'pushTransactional',
  },
  ORDER_CONFIRMED: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  PREPARATION_STARTED: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  READY_FOR_PICKUP: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  DELIVERY_UPDATE: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  ORDER_COMPLETED: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  ORDER_CANCELLED: {
    category: 'TRANSACTIONAL',
    preference: 'orderUpdates',
    pushPreference: 'pushTransactional',
  },
  NEW_PRODUCT: {
    category: 'MARKETING',
    preference: 'bakeryUpdates',
    consent: 'MARKETING',
    pushPreference: 'pushMarketing',
  },
  SPECIAL_OFFER: {
    category: 'MARKETING',
    preference: 'offers',
    consent: 'MARKETING',
    pushPreference: 'pushMarketing',
  },
  COUPON_ANNOUNCEMENT: {
    category: 'MARKETING',
    preference: 'offers',
    consent: 'MARKETING',
    pushPreference: 'pushMarketing',
  },
  BIRTHDAY_OFFER: {
    category: 'MARKETING',
    preference: 'birthdayOffers',
    consent: 'BIRTHDAY',
    pushPreference: 'pushMarketing',
  },
  FESTIVAL_PROMOTION: {
    category: 'MARKETING',
    preference: 'offers',
    consent: 'MARKETING',
    pushPreference: 'pushMarketing',
  },
  NEW_ORDER: { category: 'ADMIN' },
  NEW_PAYMENT_PROOF: { category: 'ADMIN' },
  NEW_CUSTOM_REQUEST: { category: 'ADMIN' },
  QUOTATION_APPROVED: { category: 'ADMIN' },
  CUSTOM_REQUEST_REVISION: { category: 'ADMIN' },
  LOW_STOCK: { category: 'ADMIN' },
  BIRTHDAY_REMINDER: { category: 'ADMIN' },
}

export const PREFERENCE_KEYS = [
  'orderUpdates',
  'paymentUpdates',
  'offers',
  'birthdayOffers',
  'bakeryUpdates',
  'pushEnabled',
  'pushTransactional',
  'pushMarketing',
]

export function notificationMeta(type) {
  const meta = NOTIFICATION_TYPE_META[type]
  if (!meta) throw new Error(`Unknown notification type: ${type}`)
  return meta
}

export function isMarketingType(type) {
  return MARKETING_TYPES.includes(type)
}

export function isBroadcastType(type) {
  return BROADCAST_TYPES.includes(type)
}

export const DEFAULT_PREFERENCES = {
  orderUpdates: true,
  paymentUpdates: true,
  offers: true,
  birthdayOffers: true,
  bakeryUpdates: true,
  pushEnabled: false,
  pushTransactional: true,
  pushMarketing: false,
}

export function preferenceForType(type) {
  return notificationMeta(type).preference
}

export function requiredConsentForType(type) {
  return notificationMeta(type).consent ?? null
}

/** The browser pop-up switch for one category, separate from inbox delivery. */
export function pushPreferenceForType(type) {
  return notificationMeta(type).pushPreference ?? null
}

export function orderStatusNotification(status, fulfilment) {
  if (status === 'CONFIRMED') return 'ORDER_CONFIRMED'
  if (status === 'PREPARING') return 'PREPARATION_STARTED'
  if (status === 'READY') return fulfilment === 'DELIVERY' ? 'DELIVERY_UPDATE' : 'READY_FOR_PICKUP'
  if (status === 'COMPLETED') return 'ORDER_COMPLETED'
  if (status === 'CANCELLED') return 'ORDER_CANCELLED'
  return null
}

export function orderNotificationCopy(type, order) {
  const window = order?.pickupWindow?.label || order?.deliveryWindow || null
  switch (type) {
    case 'ORDER_RECEIVED':
      return {
        title: 'Order received',
        body: `We have order ${order.code}. The studio will check your payment and confirm shortly.`,
        link: `/order/${order.code}`,
      }
    case 'PAYMENT_SUBMITTED':
      return {
        title: 'Payment proof received',
        body: `Your payment proof for ${order.code} is with the studio for verification.`,
        link: `/order/${order.code}`,
      }
    case 'PAYMENT_APPROVED':
      return {
        title: 'Payment approved',
        body: `The payment for ${order.code} has been verified.`,
        link: `/order/${order.code}`,
      }
    case 'PAYMENT_REJECTED':
      return {
        title: 'Payment needs attention',
        body: `The studio could not verify the payment for ${order.code}. Open the order to submit new proof.`,
        link: `/order/${order.code}`,
      }
    case 'ORDER_CONFIRMED':
      return {
        title: 'Order confirmed',
        body: `Order ${order.code} is confirmed and on the studio books.`,
        link: `/order/${order.code}`,
      }
    case 'PREPARATION_STARTED':
      return {
        title: 'Preparation started',
        body: `The studio has started preparing order ${order.code}.`,
        link: `/order/${order.code}`,
      }
    case 'READY_FOR_PICKUP':
      return {
        title: 'Ready for pickup',
        body: `Order ${order.code} is ready${window ? ` for the ${window} window` : ''}.`,
        link: `/order/${order.code}`,
      }
    case 'DELIVERY_UPDATE':
      return {
        title: 'Delivery update',
        body: `Order ${order.code} is being prepared for delivery${window ? ` (${window})` : ''}.`,
        link: `/order/${order.code}`,
      }
    case 'ORDER_COMPLETED':
      return {
        title: 'Order completed',
        body: `Order ${order.code} is complete. Thank you for celebrating with us.`,
        link: `/order/${order.code}`,
      }
    case 'ORDER_CANCELLED':
      return {
        title: 'Order cancelled',
        body: `Order ${order.code} has been cancelled. Contact the studio if you need help with a refund.`,
        link: `/order/${order.code}`,
      }
    default:
      return null
  }
}

export function adminNotificationCopy(type, data = {}) {
  switch (type) {
    case 'NEW_ORDER':
      return {
        title: `New order ${data.code}`,
        body: `${data.customerName || 'A customer'} placed an order for ${data.totalLabel || 'a cake'}${data.pickupLabel ? ` · ${data.pickupLabel}` : ''}.`,
        link: '/admin/orders',
      }
    case 'NEW_PAYMENT_PROOF':
      return {
        title: `Payment proof for ${data.code}`,
        body: `${data.customerName || 'A customer'} submitted a UTR. Review and approve it.`,
        link: '/admin/payments',
      }
    case 'NEW_CUSTOM_REQUEST':
      return {
        title: `New custom cake request ${data.code}`,
        body: `${data.customerName || 'A customer'} sent a new brief for review.`,
        link: '/admin/custom-requests',
      }
    case 'QUOTATION_APPROVED':
      return {
        title: `Quotation approved · ${data.code}`,
        body: `${data.customerName || 'The customer'} approved the quotation. Convert it into an order.`,
        link: '/admin/custom-requests',
      }
    case 'CUSTOM_REQUEST_REVISION':
      return {
        title: `Revision requested · ${data.code}`,
        body: `${data.customerName || 'The customer'} asked for changes. Review the note and revise the quote.`,
        link: '/admin/custom-requests',
      }
    case 'ORDER_CANCELLED':
      return {
        title: `Order cancelled · ${data.code}`,
        body: `${data.customerName || 'A customer'} cancelled an order. Capacity was released automatically.`,
        link: '/admin/orders',
      }
    case 'LOW_STOCK':
      return {
        title: `${data.ingredientName || 'Ingredient'} is running low`,
        body: `${data.onHandLabel || 'Stock'} left${data.reorderLabel ? ` · reorder at ${data.reorderLabel}` : ''}.`,
        link: '/admin/inventory',
      }
    case 'BIRTHDAY_REMINDER':
      return {
        title: `Birthday coming up · ${data.customerName || 'Customer'}`,
        body: `${data.customerName || 'A customer'} has a birthday on ${data.dateLabel || 'the coming days'}.`,
        link: '/admin/birthdays',
      }
    default:
      return null
  }
}

export function marketingNotificationCopy(type, data = {}) {
  const suffix = data.couponCode ? ` Use code ${data.couponCode}.` : ''
  switch (type) {
    case 'NEW_PRODUCT':
      return {
        title: data.title || 'A new cake has arrived',
        body: data.body || `A new cake is on the menu today.${suffix}`,
        link: data.link || '/shop',
      }
    case 'SPECIAL_OFFER':
      return {
        title: data.title || 'A little something from the studio',
        body: data.body || `A special offer is waiting for you.${suffix}`,
        link: data.link || '/shop',
      }
    case 'COUPON_ANNOUNCEMENT':
      return {
        title: data.title || 'Your cake coupon is here',
        body: data.body || `A new coupon is ready for your next celebration.${suffix}`,
        link: data.link || '/shop',
      }
    case 'FESTIVAL_PROMOTION':
      return {
        title: data.title || 'A festive cake for the season',
        body: data.body || `Order a festival cake from the studio.${suffix}`,
        link: data.link || '/shop',
      }
    case 'BIRTHDAY_OFFER':
      return {
        title: data.title || 'A birthday treat from the studio',
        body: data.body || `Happy birthday! ${suffix}`,
        link: data.link || '/shop',
      }
    default:
      return {
        title: data.title || 'Studio update',
        body: data.body || 'A new update from the bakery.',
        link: data.link || '/shop',
      }
  }
}
