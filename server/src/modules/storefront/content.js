const MAX_GALLERY_ITEMS = 30

function text(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

/**
 * Storefront copy lives in Shop.settings.storefront so each bakery owns its
 * announcement bar, home hero, story and gallery without a schema migration.
 * A shop that has never saved content gets sensible defaults derived from its
 * own profile; the public storefront keeps its editorial fallback until then.
 */
export function defaultStorefrontContent(shop = {}) {
  const name = shop.name || 'The studio'
  const place = shop.pickupLocation || String(shop.address || '').split(',')[0] || 'our studio'
  return {
    announcement: {
      enabled: true,
      link: '/shop',
      messages: [
        `Handcrafted by ${name}`,
        'Pre-order your celebration cake',
        `Pickup from ${place}`,
      ],
    },
    home: {
      eyebrow: `Handcrafted at ${place} · Small batch`,
      heading: 'Made to be',
      headingAccent: 'remembered.',
      description:
        'Handcrafted cakes, thoughtfully created for your most beautiful celebrations. Small-batch, seasonal and finished by hand.',
      primaryLabel: 'Discover the collection',
      secondaryLabel: 'Create a custom cake',
      heroImage: shop.bannerUrl || '',
    },
    story: {
      eyebrow: 'Our story',
      heading: 'Baked slowly, remembered longer.',
      intro: `${name} began with one oven, a stack of recipe books and a belief that a cake should feel like it was made for one person.`,
      paragraphs: [
        `Every cake at ${name} is baked in a small batch, finished by hand and made for the person receiving it.`,
        'We build our cakes around flavour first: real vanilla, good chocolate, seasonal fruit and cream whipped the morning it is needed. The decoration follows the cake, never the other way around.',
      ],
      quote: {
        text: 'A cake is a small piece of theatre. The best ones feel personal before the first slice is cut.',
        attribution: name,
      },
      values: [
        {
          title: 'Small batch',
          body: 'We take a limited number of cakes each day so every one gets the time it deserves.',
        },
        {
          title: 'Real ingredients',
          body: 'Butter, chocolate, seasonal fruit and cream. No shortcuts.',
        },
        {
          title: 'Made by hand',
          body: 'Every cake is levelled, filled, coated and finished by a person, not a machine.',
        },
        {
          title: 'Considered',
          body: 'From the ribbon to the message card, everything is designed to make the moment feel complete.',
        },
      ],
      milestones: [],
      images: {
        hero: shop.bannerUrl || '',
        detail: '',
        craft: '',
      },
      signature: name,
      signatureNote: 'The studio team',
    },
    gallery: {
      heading: 'A few recent celebrations.',
      description:
        'A little of what leaves our studio — the tiers, the details, and the flowers that made the final cut.',
      items: [],
    },
    contact: {
      heroEyebrow: 'Say hello',
      heroTitle: 'Come for the cake. Stay for the conversation.',
      heroDescription:
        'Questions about a date, a flavour or a design? Call, message or send a note below — we’re happiest talking about cake.',
      eyebrow: 'Before you ask',
      heading: 'A few useful answers.',
      description:
        'If your question isn’t here, the studio phone is the fastest way to reach a human.',
      notice:
        'Notes sent here appear in the studio inbox. For an order already placed, message us on WhatsApp with the order code.',
      faqs: [
        {
          question: 'How much notice do you need?',
          answer:
            'Catalogue cakes usually need 48 hours. Custom cakes and mirror glazes need 72 hours, and multi-tier designs may need longer. The earliest available pickup dates are shown at checkout.',
        },
        {
          question: 'Do you make eggless cakes?',
          answer:
            'Almost every cake on the menu can be made eggless for a small additional charge. Tiramisu is the exception because its structure depends on eggs. Eggless is not automatically dairy-free or nut-free — tell us about allergies before ordering.',
        },
        {
          question: 'Is pickup or delivery available?',
          answer:
            'Pickup is from our studio during your chosen window. Local delivery is available to selected PIN codes; charges and minimum order values are shown at checkout after you enter your PIN code.',
        },
        {
          question: 'How do custom cake quotations work?',
          answer:
            'Send a brief through the custom atelier. We review it, sketch a direction and send a versioned quotation within 24 hours. You can approve it or request a revision. Design work begins once the advance is approved.',
        },
        {
          question: 'How do I pay?',
          answer:
            'We use UPI. An advance reserves the cake, and the balance is paid before pickup or delivery. Upload the payment screenshot at checkout or from your order page. Every payment is verified manually — a screenshot alone does not confirm the transfer.',
        },
      ],
    },
    testimonials: {
      eyebrow: 'Kind words',
      title: 'Celebrations, remembered.',
      description: 'A few notes from the people who took a cake home.',
      rating: 0,
      reviewsLabel: '',
      items: [],
    },
    homeSections: {
      proof: {
        rating: 4.9,
        reviewsLabel: '4.9 from 240+ celebrations',
        cakesLine1: 'Over 4,000 cakes,',
        cakesLine2: 'still no shortcuts.',
      },
      values: [
        { title: 'Baked in small batches', body: 'Limited orders each day' },
        { title: 'Eggless options', body: 'Same tender crumb' },
        { title: '48-hour notice', body: 'Made fresh for your date' },
        { title: 'Koregaon Park pickup', body: 'Or local delivery' },
      ],
      collections: {
        eyebrow: 'The collections',
        title: 'A cake for every kind of celebration.',
        description:
          'From quietly indulgent chocolate to full-tier celebrations — browse the edits our customers return to.',
        linkLabel: 'Shop all cakes',
      },
      bestsellers: {
        eyebrow: 'Most loved',
        title: 'The cakes people come back for.',
        description:
          'Our four most-ordered cakes — each one still made to order, never from a freezer.',
        linkLabel: 'View the collection',
      },
      customCake: {
        badge: 'Custom atelier',
        eyebrow: 'Made just for you',
        titleLine1: 'Dream it.',
        titleLine2: 'We’ll bake it.',
        description:
          'A cake that’s uniquely yours, from the flavour to the smallest finishing detail. Tell us about the moment you’re planning and we’ll design something worth remembering.',
        buttonLabel: 'Create your custom cake',
        noteLine1: 'Quotes within 24 hours',
        noteLine2: 'Up to 3 reference photos',
        image: '',
      },
      customSteps: [
        {
          title: 'Share the occasion',
          body: 'The date, the guest count and the feeling you want the cake to carry.',
        },
        {
          title: 'Choose a direction',
          body: 'Themes, colours, flavours and up to three inspiration photographs.',
        },
        {
          title: 'We sketch & quote',
          body: 'A considered design and a clear quotation within 24 hours, revisions included.',
        },
      ],
      contactStrip: {
        eyebrow: 'Planning something?',
        title: 'Come say hello.',
        description:
          'Questions about a date, a flavour or a design? The studio is happiest when it’s talking about cake.',
        contactLabel: 'Contact the studio',
        directionsLabel: 'Get directions',
      },
    },
  }
}

function cleanString(value, fallback = '') {
  const next = text(value, fallback).trim()
  return next || fallback
}

function cleanArray(value, fallback = []) {
  return Array.isArray(value) ? value : fallback
}

export function normalizeStorefrontContent(shop, saved) {
  const defaults = defaultStorefrontContent(shop)
  if (!saved || typeof saved !== 'object') return defaults

  const announcement = saved.announcement ?? {}
  const home = saved.home ?? {}
  const story = saved.story ?? {}
  const gallery = saved.gallery ?? {}
  const contact = saved.contact ?? {}
  const testimonials = saved.testimonials ?? {}
  const homeSections = saved.homeSections ?? {}
  const proof = homeSections.proof ?? {}
  const collections = homeSections.collections ?? {}
  const bestsellers = homeSections.bestsellers ?? {}
  const customCake = homeSections.customCake ?? {}
  const contactStrip = homeSections.contactStrip ?? {}
  const quote = story.quote ?? {}
  const images = story.images ?? {}

  return {
    announcement: {
      enabled:
        typeof announcement.enabled === 'boolean' ? announcement.enabled : defaults.announcement.enabled,
      link: cleanString(announcement.link, defaults.announcement.link),
      messages: cleanArray(announcement.messages, defaults.announcement.messages)
        .map((message) => text(message).trim())
        .filter(Boolean)
        .slice(0, 6),
    },
    home: {
      eyebrow: cleanString(home.eyebrow, defaults.home.eyebrow),
      heading: cleanString(home.heading, defaults.home.heading),
      headingAccent: cleanString(home.headingAccent, defaults.home.headingAccent),
      description: cleanString(home.description, defaults.home.description),
      primaryLabel: cleanString(home.primaryLabel, defaults.home.primaryLabel),
      secondaryLabel: cleanString(home.secondaryLabel, defaults.home.secondaryLabel),
      heroImage: text(home.heroImage, defaults.home.heroImage).trim(),
    },
    story: {
      eyebrow: cleanString(story.eyebrow, defaults.story.eyebrow),
      heading: cleanString(story.heading, defaults.story.heading),
      intro: cleanString(story.intro, defaults.story.intro),
      paragraphs: cleanArray(story.paragraphs, defaults.story.paragraphs)
        .map((paragraph) => text(paragraph).trim())
        .filter(Boolean)
        .slice(0, 10),
      quote: {
        text: cleanString(quote.text, defaults.story.quote.text),
        attribution: cleanString(quote.attribution, defaults.story.quote.attribution),
      },
      values: cleanArray(story.values, defaults.story.values)
        .map((value) => ({
          title: text(value?.title).trim(),
          body: text(value?.body).trim(),
        }))
        .filter((value) => value.title || value.body)
        .slice(0, 8),
      milestones: cleanArray(story.milestones, defaults.story.milestones)
        .map((milestone) => ({
          year: text(milestone?.year).trim(),
          title: text(milestone?.title).trim(),
          body: text(milestone?.body).trim(),
        }))
        .filter((milestone) => milestone.year || milestone.title || milestone.body)
        .slice(0, 12),
      images: {
        hero: text(images.hero, defaults.story.images.hero).trim(),
        detail: text(images.detail, defaults.story.images.detail).trim(),
        craft: text(images.craft, defaults.story.images.craft).trim(),
      },
      signature: cleanString(story.signature, defaults.story.signature),
      signatureNote: cleanString(story.signatureNote, defaults.story.signatureNote),
    },
    gallery: {
      heading: cleanString(gallery.heading, defaults.gallery.heading),
      description: cleanString(gallery.description, defaults.gallery.description),
      items: cleanArray(gallery.items, [])
        .map((item, index) => ({
          id: cleanString(item?.id, `gallery-${index + 1}`),
          src: text(item?.src).trim(),
          alt: text(item?.alt).trim(),
          category: cleanString(item?.category, 'Cakes'),
          caption: text(item?.caption).trim(),
        }))
        .filter((item) => item.src)
        .slice(0, MAX_GALLERY_ITEMS),
    },
    contact: {
      heroEyebrow: cleanString(contact.heroEyebrow, defaults.contact.heroEyebrow),
      heroTitle: cleanString(contact.heroTitle, defaults.contact.heroTitle),
      heroDescription: cleanString(contact.heroDescription, defaults.contact.heroDescription),
      eyebrow: cleanString(contact.eyebrow, defaults.contact.eyebrow),
      heading: cleanString(contact.heading, defaults.contact.heading),
      description: cleanString(contact.description, defaults.contact.description),
      notice: cleanString(contact.notice, defaults.contact.notice),
      faqs: cleanArray(contact.faqs, defaults.contact.faqs)
        .map((faq) => ({ question: text(faq?.question).trim(), answer: text(faq?.answer).trim() }))
        .filter((faq) => faq.question && faq.answer)
        .slice(0, 10),
    },
    testimonials: {
      eyebrow: cleanString(testimonials.eyebrow, defaults.testimonials.eyebrow),
      title: cleanString(testimonials.title, defaults.testimonials.title),
      description: cleanString(testimonials.description, defaults.testimonials.description),
      rating: Number.isFinite(Number(testimonials.rating))
        ? Math.min(5, Math.max(0, Number(testimonials.rating)))
        : defaults.testimonials.rating,
      reviewsLabel: cleanString(testimonials.reviewsLabel, defaults.testimonials.reviewsLabel),
      items: cleanArray(testimonials.items, defaults.testimonials.items)
        .map((item) => ({
          quote: text(item?.quote).trim(),
          name: text(item?.name).trim(),
          context: text(item?.context).trim(),
          occasion: text(item?.occasion).trim(),
          rating: Number.isFinite(Number(item?.rating))
            ? Math.min(5, Math.max(1, Number(item?.rating)))
            : 5,
        }))
        .filter((item) => item.quote && item.name)
        .slice(0, 12),
    },
    homeSections: {
      proof: {
        rating: Number.isFinite(Number(proof.rating))
          ? Math.min(5, Math.max(0, Number(proof.rating)))
          : defaults.homeSections.proof.rating,
        reviewsLabel: cleanString(proof.reviewsLabel, defaults.homeSections.proof.reviewsLabel),
        cakesLine1: cleanString(proof.cakesLine1, defaults.homeSections.proof.cakesLine1),
        cakesLine2: cleanString(proof.cakesLine2, defaults.homeSections.proof.cakesLine2),
      },
      values: cleanArray(homeSections.values, defaults.homeSections.values)
        .map((value) => ({ title: text(value?.title).trim(), body: text(value?.body).trim() }))
        .filter((value) => value.title && value.body)
        .slice(0, 6),
      collections: {
        eyebrow: cleanString(collections.eyebrow, defaults.homeSections.collections.eyebrow),
        title: cleanString(collections.title, defaults.homeSections.collections.title),
        description: cleanString(
          collections.description,
          defaults.homeSections.collections.description,
        ),
        linkLabel: cleanString(collections.linkLabel, defaults.homeSections.collections.linkLabel),
      },
      bestsellers: {
        eyebrow: cleanString(bestsellers.eyebrow, defaults.homeSections.bestsellers.eyebrow),
        title: cleanString(bestsellers.title, defaults.homeSections.bestsellers.title),
        description: cleanString(
          bestsellers.description,
          defaults.homeSections.bestsellers.description,
        ),
        linkLabel: cleanString(bestsellers.linkLabel, defaults.homeSections.bestsellers.linkLabel),
      },
      customCake: {
        badge: cleanString(customCake.badge, defaults.homeSections.customCake.badge),
        eyebrow: cleanString(customCake.eyebrow, defaults.homeSections.customCake.eyebrow),
        titleLine1: cleanString(customCake.titleLine1, defaults.homeSections.customCake.titleLine1),
        titleLine2: cleanString(customCake.titleLine2, defaults.homeSections.customCake.titleLine2),
        description: cleanString(
          customCake.description,
          defaults.homeSections.customCake.description,
        ),
        buttonLabel: cleanString(customCake.buttonLabel, defaults.homeSections.customCake.buttonLabel),
        noteLine1: cleanString(customCake.noteLine1, defaults.homeSections.customCake.noteLine1),
        noteLine2: cleanString(customCake.noteLine2, defaults.homeSections.customCake.noteLine2),
        image: text(customCake.image, defaults.homeSections.customCake.image).trim(),
      },
      customSteps: cleanArray(homeSections.customSteps, defaults.homeSections.customSteps)
        .map((step) => ({ title: text(step?.title).trim(), body: text(step?.body).trim() }))
        .filter((step) => step.title && step.body)
        .slice(0, 6),
      contactStrip: {
        eyebrow: cleanString(contactStrip.eyebrow, defaults.homeSections.contactStrip.eyebrow),
        title: cleanString(contactStrip.title, defaults.homeSections.contactStrip.title),
        description: cleanString(
          contactStrip.description,
          defaults.homeSections.contactStrip.description,
        ),
        contactLabel: cleanString(
          contactStrip.contactLabel,
          defaults.homeSections.contactStrip.contactLabel,
        ),
        directionsLabel: cleanString(
          contactStrip.directionsLabel,
          defaults.homeSections.contactStrip.directionsLabel,
        ),
      },
    },
  }
}

export function getSavedStorefrontContent(shop) {
  const saved = shop?.settings?.storefront
  return saved && typeof saved === 'object' ? normalizeStorefrontContent(shop, saved) : null
}

export function getAdminStorefrontContent(shop) {
  const saved = shop?.settings?.storefront
  return normalizeStorefrontContent(shop, saved)
}

export { MAX_GALLERY_ITEMS }
