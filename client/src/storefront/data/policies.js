export const policies = {
  privacy: {
    id: 'privacy',
    label: 'Privacy',
    title: 'Privacy policy',
    intro:
      'We collect only the information needed to bake, prepare and hand over your cake. This page explains what we keep, why we keep it, and the choices you have.',
    sections: [
      {
        heading: 'What we collect',
        paragraphs: [
          'When you place an order or send a custom cake request, we collect your name, phone number, email address (if you share it), fulfilment details and the notes you choose to add. For custom cakes, this may include inspiration photos and dietary information you provide.',
          'We also keep a record of the cakes you ordered, the options you selected, payment references and order status history so we can fulfil the order and resolve any questions later.',
        ],
      },
      {
        heading: 'How we use it',
        paragraphs: [
          'Your details are used to prepare your order, contact you about payment or pickup, and keep the kitchen and front-of-house team aligned. If you opt in to occasional notes, we may send a short message about seasonal cakes or studio news.',
          'We do not sell personal information. We do not use your order notes for marketing.',
        ],
      },
      {
        heading: 'Payments',
        paragraphs: [
          'Payments are made by UPI to the bakery UPI ID shown at checkout. We receive the UPI reference and any payment proof you upload, and a member of the team reviews it before the payment is marked approved. We never ask for your UPI PIN, card number or banking password.',
        ],
      },
      {
        heading: 'Storage and retention',
        paragraphs: [
          'Order and payment records are kept for as long as required for accounting and tax purposes. Marketing consent records are kept until you withdraw them. You can ask us to delete non-financial personal data at any time, subject to any records we are required to retain.',
        ],
      },
      {
        heading: 'About this build',
        paragraphs: [
          'Placing an order sends your details, cake selections and pickup choice to the studio’s order system. Payment is made by UPI using the reference shown after checkout; we store the UTR you submit and review it manually. Cart contents, checkout progress and custom cake drafts are kept in your browser until you place or abandon them.',
        ],
      },
      {
        heading: 'Your choices',
        paragraphs: [
          'You can withdraw marketing or birthday consent from your account settings at any time. You can request a copy of the information we hold, ask for a correction, or ask us to delete data that we are not required to keep.',
        ],
      },
      {
        heading: 'Contact',
        paragraphs: [
          'For any privacy question, write to hello@thecakeatelier.in or call +91 98220 41206 between 10:00 and 19:00, Wednesday to Sunday.',
        ],
      },
    ],
  },

  terms: {
    id: 'terms',
    label: 'Terms',
    title: 'Terms & conditions',
    intro:
      'These terms cover orders placed with The Cake Atelier, including studio pickup, local delivery, advance payments and custom cake commissions.',
    sections: [
      {
        heading: 'Orders and acceptance',
        paragraphs: [
          'Placing an order online creates a request, not a confirmed booking. An order is confirmed once we have reviewed it and the required advance payment has been verified. We will contact you if an item is unavailable, a pickup slot has filled, or we need more detail.',
          'Cakes are made to order. Preparation begins after confirmation, and the lead time shown at checkout applies.',
        ],
      },
      {
        heading: 'Pricing and payment',
        paragraphs: [
          'All prices are shown in Indian rupees and include applicable taxes. The balance shown at checkout is the amount due before collection or delivery unless the full amount is paid upfront.',
          'A 30% advance (minimum ₹300) is required to reserve a cake. The remaining balance must be paid before handover. Payment screenshots are reviewed manually; a screenshot alone does not confirm that funds have reached the bakery.',
        ],
      },
      {
        heading: 'Pickup and delivery',
        paragraphs: [
          'Pickup is from our Koregaon Park studio during the two-hour window you select. Please arrive within your slot. If you are running late, call us — we can hold a cake for a short period, but we cannot guarantee freshness beyond the slot.',
          'Delivery is available to the PIN codes listed at checkout. Delivery charges and minimum order values are shown before you pay. Someone must be available to receive the cake at the delivery address; we cannot leave cakes unattended.',
        ],
      },
      {
        heading: 'Custom cakes',
        paragraphs: [
          'Custom cake requests are reviewed by our cake artist. A quotation is valid for seven days from issue. Design work begins only after you approve the quotation and pay the required advance. Approved quotations freeze the design, size, flavour and price for that order.',
          'We may decline a design that cannot be executed safely, that copies another artist’s protected work, or that cannot be delivered within the requested timeline.',
        ],
      },
      {
        heading: 'Allergies and ingredients',
        paragraphs: [
          'Our kitchen handles wheat, dairy, eggs, nuts, soy and food colouring. We take care with dietary requests but cannot guarantee an allergen-free environment. Please tell us about allergies before ordering, and note that an eggless cake is not automatically dairy-free or nut-free.',
        ],
      },
      {
        heading: 'Cancellation and quality',
        paragraphs: [
          'Cancellation and refund rules are set out in our refunds policy. If something is not right with your cake, contact us on the day of collection with a photo so we can understand what happened and make it right.',
        ],
      },
      {
        heading: 'Changes to these terms',
        paragraphs: [
          'We may update these terms as the studio grows. The version in force is the one published when you place your order. These terms are governed by the laws of India, with jurisdiction in Pune, Maharashtra.',
        ],
      },
    ],
  },

  refunds: {
    id: 'refunds',
    label: 'Refunds',
    title: 'Refunds & cancellation',
    intro:
      'Cakes are perishable and often made specifically for one celebration. We keep our cancellation rules simple and fair.',
    sections: [
      {
        heading: 'Catalogue cakes',
        paragraphs: [
          'Cancel more than 48 hours before your pickup or delivery slot for a full refund of any amount paid. Cancel between 48 and 24 hours before for a 50% refund. Less than 24 hours’ notice cannot be refunded because ingredients and production time have already been committed.',
        ],
      },
      {
        heading: 'Custom cake commissions',
        paragraphs: [
          'The advance for a custom cake is non-refundable once design work or the quotation has been approved, because the recipe, sketch and production slot are reserved for you. If you cancel before approval, any amount paid is refunded in full.',
        ],
      },
      {
        heading: 'Refund timing',
        paragraphs: [
          'Approved refunds are returned to the original UPI account within 5–7 working days. We will share a refund reference once the transfer is initiated. Payment processing delays are outside our control.',
        ],
      },
      {
        heading: 'If something is wrong',
        paragraphs: [
          'Contact us on the day of pickup or delivery with a photo of the cake and a short description. If the cake does not match the confirmed order or is not fit to serve, we will offer a replacement, a credit note or a refund depending on the circumstances.',
          'Because cakes are perishable, we cannot accept returns after the cake has been collected or delivered. Flavour preferences are personal; we are happy to guide you before ordering but cannot refund a cake that has simply been partially eaten.',
        ],
      },
      {
        heading: 'Failed pickup and delivery',
        paragraphs: [
          'If you miss your pickup slot without contacting us, the cake is held for two hours and then disposed of for food-safety reasons. Missed pickups are not refundable. If a delivery attempt fails because no one is available at the address, a re-delivery fee may apply.',
        ],
      },
    ],
  },
}

export const policyOrder = ['privacy', 'terms', 'refunds']
