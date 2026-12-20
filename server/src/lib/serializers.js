import { dateToISO } from './dates.js'
import { effectivePermissions } from './permissions.js'
import { productPreparationHours } from './preparation.js'
import { priceRangePaise, productAvailability } from './productAvailability.js'

export function serializeUser(user) {
  if (!user) return null
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    name: user.name,
    isActive: user.isActive,
    isPlatformAdmin: user.isPlatformAdmin,
    platformRole: user.platformRole ?? null,
    memberships: (user.memberships ?? []).map((membership) => ({
      id: membership.id,
      userId: membership.userId,
      role: membership.role,
      isActive: membership.isActive,
      permissions: membership.permissions,
      effectivePermissions: [...effectivePermissions(membership)],
      shop: membership.shop
        ? {
            id: membership.shop.id,
            slug: membership.shop.slug,
            name: membership.shop.name,
            status: membership.shop.status,
          }
        : undefined,
    })),
  }
}

export function serializeProduct(product, { today = null } = {}) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    basePricePaise: product.basePricePaise,
    status: product.status,
    servesMin: product.servesMin,
    servesMax: product.servesMax,
    preparationDays: product.preparationDays,
    preparationHours: productPreparationHours(product),
    flags: {
      featured: product.isFeatured,
      trending: product.isTrending,
      bestseller: product.isBestseller,
      newArrival: product.isNewArrival,
    },
    tags: product.tags,
    pairsWith: (product.pairings ?? [])
      .map((pairing) => pairing.pairedProduct?.slug)
      .filter(Boolean),
    availability: productAvailability(product, today),
    priceRange: priceRangePaise(product),
    category: product.category
      ? { id: product.category.id, name: product.category.name, slug: product.category.slug }
      : null,
    images: (product.images ?? []).map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt,
    })),
    options: (product.options ?? []).map((option) => ({
      id: option.id,
      name: option.name,
      slug: option.slug,
      type: option.type,
      isRequired: option.isRequired,
      minSelections: option.minSelections,
      maxSelections: option.maxSelections,
      values: (option.values ?? []).map((value) => ({
        id: value.id,
        label: value.label,
        slug: value.slug,
        priceDeltaPaise: value.priceDeltaPaise,
        isDefault: value.isDefault,
        isAvailable: value.isAvailable,
      })),
    })),
  }
}

export function serializeOrder(order) {
  return {
    id: order.id,
    code: order.code,
    status: order.status,
    paymentStatus: order.paymentStatus,
    fulfilment: order.fulfilment,
    totals: {
      subtotalPaise: order.subtotalPaise,
      discountPaise: order.discountPaise,
      deliveryFeePaise: order.deliveryFeePaise,
      loyaltyDiscountPaise: order.loyaltyDiscountPaise ?? 0,
      loyaltyPointsRedeemed: order.loyaltyPointsRedeemed ?? 0,
      loyaltyPointsAwarded: order.loyaltyPointsAwarded ?? 0,
      totalPaise: order.totalPaise,
      advancePaise: order.advancePaise,
      paidPaise: order.paidPaise,
      balancePaise: order.balancePaise,
    },
    customer: {
      name: order.customerName,
      phone: order.customerPhone,
      email: order.customerEmail,
    },
    coupon: order.couponCode ? { code: order.couponCode } : null,
    notes: order.notes,
    items: (order.items ?? []).map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      slug: item.slug,
      imageUrl: item.imageUrl,
      options: item.optionsSnapshot,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      totalPaise: item.totalPaise,
      message: item.message,
      notes: item.notes,
    })),
    payments: (order.payments ?? []).map((payment) => ({
      id: payment.id,
      kind: payment.kind,
      method: payment.method,
      amountPaise: payment.amountPaise,
      status: payment.status,
      reference: payment.reference,
      utr: payment.utr,
      proofUrl: payment.proofUrl,
      submittedAt: payment.submittedAt,
      reviewedAt: payment.reviewedAt,
      note: payment.note,
    })),
    pickup: order.pickupDate
      ? {
          date: dateToISO(order.pickupDate),
          window: order.pickupWindow
            ? {
                id: order.pickupWindow.id,
                label: order.pickupWindow.label,
                startMinute: order.pickupWindow.startMinute,
                endMinute: order.pickupWindow.endMinute,
              }
            : null,
          address: order.pickupAddress ?? null,
          instructions: order.pickupInstructions,
        }
      : null,
    delivery: order.deliveryAddress
      ? {
          date: dateToISO(order.deliveryDate),
          window: order.deliveryWindow
            ? { id: order.deliveryWindowId ?? null, label: order.deliveryWindow }
            : null,
          address: order.deliveryAddress,
          eta: order.deliveryEta,
          instructions: order.deliveryAddress.instructions ?? null,
        }
      : null,
    statusHistory: (order.statusHistory ?? []).map((entry) => ({
      status: entry.status,
      note: entry.note,
      at: entry.createdAt,
    })),
    placedAt: order.placedAt,
    updatedAt: order.updatedAt,
  }
}

function serializeQuotation(quotation) {
  return {
    id: quotation.id,
    version: quotation.version,
    status: quotation.status,
    totalPaise: quotation.totalPaise,
    advancePaise: quotation.advancePaise,
    notes: quotation.notes,
    validUntil: quotation.validUntil,
    issuedAt: quotation.issuedAt,
    approvedAt: quotation.approvedAt,
    items: (quotation.items ?? []).map((item) => ({
      id: item.id,
      label: item.label,
      amountPaise: item.amountPaise,
    })),
  }
}

export function serializeCustomRequest(request, { includeDrafts = false } = {}) {
  const quotations = [...(request.quotations ?? [])]
    .filter((quotation) => includeDrafts || quotation.status !== 'DRAFT')
    .sort((a, b) => b.version - a.version)
  const currentQuotation = quotations[0] ?? null

  return {
    id: request.id,
    code: request.code,
    status: request.status,
    occasion: request.occasion,
    eventDate: dateToISO(request.eventDate),
    servings: request.servings,
    size: request.size,
    shape: request.shape,
    flavour: request.flavour,
    egg: request.egg,
    dietary: request.dietary,
    theme: request.theme,
    colours: request.colours,
    tiers: request.tiers,
    message: request.message,
    description: request.description,
    budget: {
      minPaise: request.budgetMinPaise,
      maxPaise: request.budgetMaxPaise,
    },
    pickup: request.pickupDate
      ? { date: dateToISO(request.pickupDate), window: request.pickupWindow }
      : null,
    notes: request.notes,
    adminNote: request.adminNote,
    revisionNote: request.revisionNote,
    customer: request.customer
      ? {
          name: request.customer.name,
          phone: request.customer.phone,
          email: request.customer.email,
        }
      : null,
    images: (request.images ?? []).map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt,
    })),
    quotation: currentQuotation ? serializeQuotation(currentQuotation) : null,
    quotations: quotations.map(serializeQuotation),
    events: [...(request.events ?? [])]
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .map((event) => ({
        id: event.id,
        status: event.status,
        note: event.note,
        at: event.createdAt,
      })),
    order: request.order
      ? {
          id: request.order.id,
          code: request.order.code,
          status: request.order.status,
          paymentStatus: request.order.paymentStatus,
          totalPaise: request.order.totalPaise,
        }
      : null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  }
}
