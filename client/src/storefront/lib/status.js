export const orderStatusMeta = {
  PAYMENT_REVIEW: {
    label: 'Payment review',
    tone: 'warning',
    description: 'We’re checking your payment proof. This usually takes a few hours.',
  },
  CONFIRMED: {
    label: 'Confirmed',
    tone: 'info',
    description: 'Your cake is confirmed and has a place in our production schedule.',
  },
  PREPARING: {
    label: 'In the kitchen',
    tone: 'info',
    description: 'Your cake is being baked, filled and finished by hand.',
  },
  READY: {
    label: 'Ready',
    tone: 'success',
    description: 'Your cake is boxed and ready for pickup or delivery.',
  },
  COMPLETED: {
    label: 'Completed',
    tone: 'success',
    description: 'We hope it made the moment feel a little more special.',
  },
  CANCELLED: {
    label: 'Cancelled',
    tone: 'danger',
    description: 'This order has been cancelled.',
  },
}

export const orderTimeline = ['PAYMENT_REVIEW', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED']

export function describePayment(order) {
  const payments = order?.payments ?? []
  const pending = payments.some((payment) => payment.status === 'AWAITING_VERIFICATION')
  const paid = order?.paidAmount ?? order?.totals?.paidPaise ?? 0

  if (order?.paymentStatus === 'PAID') {
    return { label: 'Paid in full', tone: 'success' }
  }
  if (order?.paymentStatus === 'REFUNDED') {
    return { label: 'Refunded', tone: 'neutral' }
  }
  if (pending && paid > 0) {
    return { label: 'Balance under review', tone: 'warning' }
  }
  if (pending) {
    return { label: 'Verification pending', tone: 'warning' }
  }
  if (paid > 0) {
    return { label: 'Partially paid', tone: 'warning' }
  }
  return { label: 'Payment pending', tone: 'danger' }
}

export const paymentStatusMeta = {
  PENDING: { label: 'Payment pending', tone: 'danger' },
  AWAITING_VERIFICATION: { label: 'Verification pending', tone: 'warning' },
  PARTIALLY_PAID: { label: 'Partially paid', tone: 'warning' },
  PAID: { label: 'Paid in full', tone: 'success' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
}

export const requestStatusMeta = {
  NEW: {
    label: 'Under review',
    tone: 'warning',
    description: 'Our cake artist is reading through your brief.',
  },
  UNDER_REVIEW: {
    label: 'In consultation',
    tone: 'warning',
    description: 'We’re sketching and costing your design.',
  },
  INFO_REQUESTED: {
    label: 'More information needed',
    tone: 'warning',
    description: 'The studio has a question before it can quote your design.',
  },
  QUOTATION_PREPARED: {
    label: 'Quotation prepared',
    tone: 'info',
    description: 'Your design has been priced and the quotation is being finalised.',
  },
  QUOTE_SENT: {
    label: 'Quotation ready',
    tone: 'info',
    description: 'Your quotation is ready for review and approval.',
  },
  REVISION_REQUESTED: {
    label: 'Revision requested',
    tone: 'warning',
    description: 'We’re updating the quotation based on your notes.',
  },
  APPROVED: {
    label: 'Approved',
    tone: 'success',
    description: 'Your design and quotation are approved. We’ll convert this to an order next.',
  },
  CONVERTED: {
    label: 'Converted to order',
    tone: 'success',
    description: 'Your custom cake is now a confirmed order.',
  },
  REJECTED: {
    label: 'Not proceeding',
    tone: 'danger',
    description: 'This custom cake request has been closed.',
  },
  CANCELLED: {
    label: 'Cancelled',
    tone: 'danger',
    description: 'This request has been closed.',
  },
}

export const requestTimeline = ['NEW', 'QUOTE_SENT', 'APPROVED', 'CONVERTED']
