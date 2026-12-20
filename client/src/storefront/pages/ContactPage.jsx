import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Camera,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Section } from '../../design-system/components/layout/Section'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Button } from '../../design-system/components/buttons/Button'
import { AccordionItem } from '../../design-system/components/feedback/Accordion'
import { Notice } from '../../design-system/components/feedback/Notice'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { brand } from '../data/brand'
import { photo, photos } from '../data/images'
import { shopApi } from '../lib/api'
import { useCatalog } from '../lib/CatalogContext'
import { whatsappHref } from '../lib/whatsapp'
import {
  phoneHref,
  shopAddressLines,
  shopEmail,
  shopHours,
  shopMapsUrl,
  shopPhone,
  shopPickupNote,
} from '../lib/shopDetails'

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please tell us your name.'),
  phone: z
    .string()
    .trim()
    .refine((value) => /^[6-9]\d{9}$/.test(value.replace(/\D/g, '')), 'Enter a valid 10-digit mobile number.'),
  email: z.string().trim().email('Enter a valid email address.').optional().or(z.literal('')),
  message: z.string().trim().min(10, 'A little more detail helps us help you.'),
})

const defaultFaqs = [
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
      'Pickup is from our Koregaon Park studio during a two-hour window. Local delivery is available to selected PIN codes around Pune; charges and minimum order values are shown at checkout after you enter your PIN code.',
  },
  {
    question: 'How do custom cake quotations work?',
    answer:
      'Send a brief through the custom atelier. We review it, sketch a direction and send a versioned quotation within 24 hours. You can approve it or request a revision. Design work begins once the advance is approved.',
  },
  {
    question: 'How do I pay?',
    answer:
      'We use UPI. A 30% advance (minimum ₹300) reserves the cake, and the balance is paid before pickup or delivery. Upload the payment screenshot at checkout or from your order page. Every payment is verified manually — a screenshot alone does not confirm the transfer.',
  },
]

const defaultContactContent = {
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
  faqs: defaultFaqs,
}

export function ContactPage() {
  const { shop } = useCatalog()
  const contact = shop?.content?.contact ?? defaultContactContent
  useDocumentMeta(
    `Contact — ${shop?.name || 'The Cake Atelier'}`,
    `Visit ${shop?.name || 'The Cake Atelier'}. Ask about custom cakes, pickup, delivery and allergy-friendly options.`,
  )

  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: '', phone: '', email: '', message: '' },
  })

  function onInvalid(formErrors) {
    const first = Object.values(formErrors ?? {}).find((entry) => entry?.message)
    toast.error(first?.message || 'Please check the form before sending.', {
      description: 'Some details need another look.',
    })
  }

  async function onSubmit(values) {
    setSending(true)
    try {
      await shopApi.sendContactMessage({
        ...values,
        email: values.email || undefined,
      })
      setSent(true)
      reset()
      toast.success('Your note is with the studio', {
        description: 'We reply during studio hours, usually within a few hours.',
      })
    } catch (error) {
      toast.error(error?.message || 'Your note could not be sent.', {
        description: 'Please try again, or message us on WhatsApp.',
      })
    } finally {
      setSending(false)
    }
  }

  const waHref = whatsappHref(
    shop?.contact?.whatsapp || shop?.contact?.phone,
    `Hi ${shop?.name || 'the studio'}! I have a question about an order.`,
  )
  const addressLines = shopAddressLines(shop)
  const mapsUrl = shopMapsUrl(shop)
  const phone = shopPhone(shop)
  const email = shopEmail(shop)
  const hours = shopHours(shop)
  const pickupNote = shopPickupNote(shop)
  const instagramUrl = shop?.socialLinks?.instagram || brand.instagram
  const instagramName = instagramUrl?.replace(/\/$/, '').split('/').pop()
  const instagramHandle = instagramName ? `@${instagramName}` : brand.instagramHandle

  return (
    <div>
      <PageHeader
        eyebrow={contact.heroEyebrow}
        title={contact.heroTitle}
        description={contact.heroDescription}
      />

      <Container className="py-9">
        <div className="grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <section>
            <h2 className="font-display text-2xl text-ink">Send the studio a note</h2>
            <p className="mt-1.5 max-w-md text-[0.8rem] leading-relaxed text-muted">
              Tell us the date, the occasion and anything we should know. We reply during studio
              hours, usually within a few hours.
            </p>

            {sent ? (
              <div className="mt-5 rounded-md border border-success/25 bg-success/[0.06] p-5">
                <CheckCircle2 className="size-5 text-success" strokeWidth={1.6} />
                <p className="mt-2 font-display text-xl text-ink">Thank you — your note is in.</p>
                <p className="mt-1 text-[0.78rem] leading-relaxed text-muted">
                  Your note is in the studio inbox. We’ll reply during opening hours, usually within
                  a few hours.
                </p>
                <button
                  type="button"
                  onClick={() => setSent(false)}
                  className="mt-3 text-[0.66rem] uppercase tracking-[0.14em] text-brand hover:text-ink"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate className="mt-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Your name" htmlFor="contact-name" required error={errors.name?.message}>
                    <Input
                      id="contact-name"
                      autoComplete="name"
                      placeholder="Your full name"
                      {...register('name')}
                      invalid={Boolean(errors.name)}
                    />
                  </Field>
                  <Field label="Mobile" htmlFor="contact-phone" required error={errors.phone?.message}>
                    <Input
                      id="contact-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="10-digit mobile number"
                      {...register('phone')}
                      invalid={Boolean(errors.phone)}
                    />
                  </Field>
                </div>

                <Field label="Email" htmlFor="contact-email" optional error={errors.email?.message}>
                  <Input
                    id="contact-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@email.com"
                    {...register('email')}
                    invalid={Boolean(errors.email)}
                  />
                </Field>

                <Field
                  label="What are you planning?"
                  htmlFor="contact-message"
                  required
                  hint="Date, occasion, servings, flavours — anything helps."
                  error={errors.message?.message}
                >
                  <Textarea
                    id="contact-message"
                    rows={5}
                    placeholder="We’re celebrating my mother’s 60th on 22 December and would love a pistachio-rose cake for 20 people…"
                    {...register('message')}
                    invalid={Boolean(errors.message)}
                  />
                </Field>

                <Button type="submit" loading={sending} disabled={sending}>
                  Send message
                </Button>
                <p className="text-[0.64rem] leading-relaxed text-muted/65">
                  We use these details only to reply to your note.
                </p>
              </form>
            )}
          </section>

          <aside className="space-y-4">
            <div className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <Eyebrow rule>The studio</Eyebrow>
              <address className="mt-4 not-italic text-[0.84rem] leading-relaxed text-ink/85">
                {addressLines.map((line, index) => (
                  <span key={`${line}-${index}`}>
                    {line}
                    {index < addressLines.length - 1 ? <br /> : null}
                  </span>
                ))}
              </address>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
              >
                <MapPin className="size-3.5" /> Get directions
              </a>

              <div className="mt-5 space-y-2.5 border-t border-line/60 pt-4 text-[0.82rem]">
                {phoneHref(phone) ? (
                  <a
                    href={phoneHref(phone)}
                    className="flex items-center gap-2.5 text-ink hover:text-brand"
                  >
                    <Phone className="size-4 text-brand" /> {phone}
                  </a>
                ) : null}
                {email ? (
                  <a
                    href={`mailto:${email}`}
                    className="flex items-center gap-2.5 text-ink hover:text-brand"
                  >
                    <Mail className="size-4 text-brand" /> {email}
                  </a>
                ) : null}
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 text-ink hover:text-brand"
                >
                  <Camera className="size-4 text-brand" /> {instagramHandle}
                </a>
                {waHref ? (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2.5 text-ink hover:text-brand"
                  >
                    <MessageCircle className="size-4 text-brand" /> WhatsApp
                  </a>
                ) : null}
              </div>
            </div>

            <div className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <p className="flex items-center gap-2 text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                <Clock className="size-3.5 text-brand" /> Opening hours
              </p>
              <ul className="mt-3 space-y-2 text-[0.8rem]">
                {hours.map((entry, index) => (
                  <li key={`${entry.days}-${index}`} className="flex justify-between gap-4">
                    <span className="text-muted">{entry.days}</span>
                    <span className="text-ink">{entry.time}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[0.68rem] leading-relaxed text-muted">
                {pickupNote}
              </p>
            </div>

            <div className="relative overflow-hidden rounded-md">
              <SmartImage
                src={photo(photos.pastryCase, 900)}
                alt="The atelier pastry case"
                className="aspect-[4/3] w-full"
              />
              <div className="absolute inset-0 flex items-end bg-ink/35 p-4">
                <p className="font-display text-xl text-white">
                  Find us at
                  <br />
                  {shop?.location?.pickupLocation || shop?.name || brand.name}.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </Container>

      {contact.faqs?.length ? (
      <Section tone="sand" gap="compact" className="border-y border-line/45">
        <Container>
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <Eyebrow rule>{contact.eyebrow}</Eyebrow>
              <h2 className="mt-4 font-display text-section font-normal text-ink">
                {contact.heading}
              </h2>
              <p className="mt-3 max-w-sm text-[0.85rem] leading-relaxed text-muted">
                {contact.description}
              </p>
              <Ornament variant="flourish" className="mt-6" />
              <Notice tone="neutral" className="mt-5">
                {contact.notice}
              </Notice>
            </div>
            <div className="border-t border-line/60">
              {contact.faqs.map((faq) => (
                <AccordionItem key={faq.question} title={faq.question}>
                  {faq.answer}
                </AccordionItem>
              ))}
            </div>
          </div>
        </Container>
      </Section>
      ) : null}
    </div>
  )
}
