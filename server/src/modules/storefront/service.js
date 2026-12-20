import {
  formatMinute,
  normalizeWorkingDays,
  serializeHoliday,
  workingDaysLabel,
} from '../../lib/shopSchedule.js'
import { getPickupDays as loadPickupDays } from '../pickup/service.js'
import { normalizeCustomCakeConfig } from '../../lib/customCakeConfig.js'
import { cloudinaryEnabled } from '../../lib/uploads.js'
import { getSavedStorefrontContent } from './content.js'

export function serializePublicShop(shop, { deliveryEnabled = false, holidays = [] } = {}) {
  const mode = shop.checkoutMode ?? 'PICKUP_ONLY'
  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    description: shop.description,
    currency: shop.currency,
    timezone: shop.timezone,
    contact: {
      phone: shop.phone,
      whatsapp: shop.whatsapp,
      email: shop.email,
    },
    location: {
      address: shop.address,
      mapsUrl: shop.mapsUrl,
      pickupLocation: shop.pickupLocation,
      pickupInstructions: shop.pickupInstructions,
    },
    socialLinks: shop.socialLinks ?? {},
    logoUrl: shop.logoUrl,
    bannerUrl: shop.bannerUrl,
    content: getSavedStorefrontContent(shop),
    hours: {
      workingDays: normalizeWorkingDays(shop.workingDays),
      workingDaysLabel: workingDaysLabel(shop.workingDays),
      openingMinute: shop.openingMinute,
      closingMinute: shop.closingMinute,
      openingLabel: formatMinute(shop.openingMinute),
      closingLabel: formatMinute(shop.closingMinute),
      label: `${workingDaysLabel(shop.workingDays)}, ${formatMinute(shop.openingMinute)} – ${formatMinute(shop.closingMinute)}`,
    },
    holidays: holidays.map(serializeHoliday),
    checkout: {
      advancePercent: shop.advancePercent,
      minAdvancePaise: shop.minAdvancePaise,
      allowFullPayment: shop.allowFullPayment,
      paymentProofRequired: shop.paymentProofRequired,
      preparationLeadDays: shop.preparationLeadDays,
      maxAdvanceDays: shop.maxAdvanceDays,
      pickupHoldMinutes: shop.pickupHoldMinutes ?? 30,
      checkoutMode: mode,
      minimumOrderPaise: shop.minimumOrderPaise ?? 0,
      pickupEnabled: mode !== 'DELIVERY_ONLY',
      deliveryEnabled: deliveryEnabled && mode !== 'PICKUP_ONLY',
      customCakeRequestsEnabled: shop.customCakeRequestsEnabled ?? true,
      cancellationHours: shop.cancellationHours ?? 48,
      cancellationPolicy: shop.cancellationPolicy,
    },
    payment: {
      upiId: shop.upiId,
      upiName: shop.upiName,
    },
    customCake: normalizeCustomCakeConfig(shop.settings),
    images: {
      hostedOn: cloudinaryEnabled() ? 'cloudinary' : 'unconfigured',
    },
  }
}

export function getPickupDays(shop, limit = 10, preparationHours = 0) {
  return loadPickupDays(shop, limit, undefined, preparationHours)
}
