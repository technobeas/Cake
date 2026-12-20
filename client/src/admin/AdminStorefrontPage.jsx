import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ExternalLink,
  GalleryHorizontalEnd,
  Home,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Mail,
  Megaphone,
  MessageSquareQuote,
  Plus,
  Save,
  Trash2,
  BookOpen,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { prepareReferenceImage } from '../storefront/lib/imageUpload'
import { assetUrl } from '../storefront/lib/api'
import { storefrontPath } from '../lib/tenant'
import { story as editorialStory } from '../storefront/data/story'
import { gallery as editorialGallery } from '../storefront/data/gallery'
import { adminApi } from './lib/adminApi'

const TABS = [
  { id: 'home', label: 'Home & banner', icon: Home },
  { id: 'homeSections', label: 'Home sections', icon: LayoutGrid },
  { id: 'announcement', label: 'Announcement', icon: Megaphone },
  { id: 'story', label: 'Story', icon: BookOpen },
  { id: 'gallery', label: 'Gallery', icon: GalleryHorizontalEnd },
  { id: 'contact', label: 'Contact & FAQ', icon: Mail },
  { id: 'testimonials', label: 'Kind words', icon: MessageSquareQuote },
]

/** A shop that has never saved content starts from the editorial copy it
 * already shows on the storefront, so the first save does not flatten the
 * design into empty placeholders. */
function initialContent(shop) {
  const content = shop?.content
  if (!content || shop?.settings?.storefront) return content
  return {
    ...content,
    story: {
      ...content.story,
      ...editorialStory,
      quote: { ...editorialStory.quote },
      images: { ...editorialStory.images },
      values: [...editorialStory.values],
      milestones: [...editorialStory.milestones],
    },
    gallery: {
      ...content.gallery,
      heading: 'A few recent celebrations.',
      description:
        'A little of what leaves our studio — the tiers, the details, and the flowers that made the final cut.',
      items: [...editorialGallery],
    },
  }
}

function ImageField({
  label,
  hint = 'Uploads are stored in Cloudinary.',
  value,
  onChange,
  uploadLabel = 'Upload image',
}) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)

  async function pick(file) {
    setUploading(true)
    try {
      const prepared = await prepareReferenceImage(file)
      const url = await adminApi.uploadShopImage('gallery', prepared.dataUrl)
      onChange(url)
      toast.success(`${label} uploaded. Save to publish it.`)
    } catch (error) {
      toast.error(error?.message || 'That image could not be uploaded.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="rounded-sm border border-line/70 bg-canvas/45 p-3">
      <p className="text-[0.64rem] font-medium uppercase tracking-[0.14em] text-ink">{label}</p>
      <div className="mt-2 flex items-start gap-3">
        {value ? (
          <img
            src={assetUrl(value)}
            alt=""
            className="size-16 shrink-0 rounded-sm border border-line/60 object-cover"
          />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-sm border border-dashed border-line bg-paper text-muted">
            <ImagePlus className="size-4" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="truncate text-[0.62rem] text-muted">
            {value
              ? value.includes('res.cloudinary.com')
                ? 'Stored in Cloudinary'
                : 'Current image'
              : 'No image uploaded yet'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) pick(file)
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploadLabel}
            </Button>
            {value ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange('')}>
                Remove
              </Button>
            ) : null}
          </div>
          {hint ? <p className="text-[0.66rem] leading-relaxed text-muted">{hint}</p> : null}
        </div>
      </div>
    </div>
  )
}

function RepeatableRow({ children, onRemove, label }) {
  return (
    <div className="relative rounded-sm border border-line/60 bg-canvas/35 p-3">
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full text-muted hover:bg-sand hover:text-danger"
      >
        <Trash2 className="size-3.5" aria-hidden="true" />
      </button>
      <div className="space-y-2 pr-7">{children}</div>
    </div>
  )
}

function SectionCard({ title, description, children }) {
  return (
    <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
      <h2 className="font-display text-xl text-ink">{title}</h2>
      {description ? <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">{description}</p> : null}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  )
}

export function AdminStorefrontPage() {
  const [shop, setShop] = useState(null)
  const [form, setForm] = useState(null)
  const [tab, setTab] = useState('home')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    adminApi
      .getShop()
      .then((result) => {
        if (!active) return
        setShop(result.shop)
        setForm(initialContent(result.shop))
      })
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'The storefront content could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function update(section, patch) {
    setForm((current) => ({ ...current, [section]: { ...current[section], ...patch } }))
  }

  function updateNested(section, nested, patch) {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [nested]: { ...current[section][nested], ...patch },
      },
    }))
  }

  function updateList(section, key, index, patch) {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [key]: current[section][key].map((entry, entryIndex) =>
          entryIndex === index ? { ...entry, ...patch } : entry,
        ),
      },
    }))
  }

  function removeList(section, key, index) {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [key]: current[section][key].filter((_, entryIndex) => entryIndex !== index),
      },
    }))
  }

  function addList(section, key, entry) {
    setForm((current) => ({
      ...current,
      [section]: { ...current[section], [key]: [...current[section][key], entry] },
    }))
  }

  async function save() {
    if (!form) return
    setError('')
    if (!form.announcement.messages.length || form.announcement.messages.some((message) => !message.trim())) {
      setError('Add at least one announcement message, or switch the bar off.')
      return
    }
    if (form.gallery.items.some((item) => !item.src || !item.alt || !item.caption || !item.category)) {
      setError('Every gallery item needs an image, description, category and caption.')
      return
    }
    if (form.contact.faqs.some((faq) => !faq.question.trim() || !faq.answer.trim())) {
      setError('Every contact question needs both a question and an answer.')
      return
    }
    if (
      form.testimonials.items.some(
        (item) => !item.quote.trim() || !item.name.trim() || !item.rating,
      )
    ) {
      setError('Every kind word needs a quote, a customer name and a star rating.')
      return
    }
    if (!form.homeSections.values.length || form.homeSections.values.some((item) => !item.title.trim() || !item.body.trim())) {
      setError('Add at least one promise with both a title and a short line.')
      return
    }
    if (
      !form.homeSections.customSteps.length ||
      form.homeSections.customSteps.some((item) => !item.title.trim() || !item.body.trim())
    ) {
      setError('Add at least one custom-cake step with a title and description.')
      return
    }

    setSaving(true)
    try {
      const result = await adminApi.updateStorefrontContent(form)
      if (result?.content) setForm(result.content)
      if (result?.shop) setShop(result.shop)
      toast.success('Storefront content published.')
    } catch (saveError) {
      setError(saveError?.message || 'The storefront content could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <Loader2 className="size-5 animate-spin text-brand" aria-label="Loading storefront content" />
      </div>
    )
  }

  if (!form) {
    return (
      <Container className="py-10">
        <Notice tone="warning" title="Storefront content unavailable">
          {error || 'This studio could not be loaded.'}
        </Notice>
      </Container>
    )
  }

  return (
    <div>
      <header className="border-b border-line/60 pb-7">
        <Container>
          <div className="flex flex-col gap-5 pt-2 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <Eyebrow rule className="mb-4">
                Studio desk
              </Eyebrow>
              <h1 className="font-display text-3xl text-ink sm:text-4xl">Storefront content</h1>
              <p className="mt-3 max-w-2xl text-[0.9rem] leading-relaxed text-muted">
                Every home-page section, announcement, story, gallery, contact page and the Kind
                words feedback block is managed here. Saving publishes immediately to every open
                storefront tab.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                to={storefrontPath('/')}
                variant="outline"
                size="sm"
                icon={ExternalLink}
                className="no-underline"
              >
                Preview storefront
              </Button>
              <Button variant="brand" size="sm" icon={Save} loading={saving} onClick={save}>
                Save & publish
              </Button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-1.5">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                aria-pressed={tab === id}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[0.64rem] font-medium uppercase tracking-[0.13em] transition-colors',
                  tab === id
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-line bg-paper text-muted hover:border-ink/40 hover:text-ink',
                )}
              >
                <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </Container>
      </header>

      <Container className="py-8">
        {error ? (
          <Notice tone="warning" title="That did not save" className="mb-5">
            {error}
          </Notice>
        ) : null}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="space-y-6">
            {tab === 'home' ? (
              <>
                <SectionCard
                  title="Home hero"
                  description="The first promise customers read. Keep the accent short — it is rendered in the italic display face."
                >
                  <Field label="Eyebrow" htmlFor="home-eyebrow" required>
                    <Input
                      id="home-eyebrow"
                      value={form.home.eyebrow}
                      maxLength={160}
                      onChange={(event) => update('home', { eyebrow: event.target.value })}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Heading" htmlFor="home-heading" required>
                      <Input
                        id="home-heading"
                        value={form.home.heading}
                        maxLength={80}
                        onChange={(event) => update('home', { heading: event.target.value })}
                      />
                    </Field>
                    <Field label="Italic accent" htmlFor="home-accent" required>
                      <Input
                        id="home-accent"
                        value={form.home.headingAccent}
                        maxLength={80}
                        onChange={(event) => update('home', { headingAccent: event.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="home-description" required>
                    <Textarea
                      id="home-description"
                      rows={3}
                      value={form.home.description}
                      maxLength={600}
                      onChange={(event) => update('home', { description: event.target.value })}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Primary button" htmlFor="home-primary" required>
                      <Input
                        id="home-primary"
                        value={form.home.primaryLabel}
                        maxLength={60}
                        onChange={(event) => update('home', { primaryLabel: event.target.value })}
                      />
                    </Field>
                    <Field label="Secondary button" htmlFor="home-secondary" required>
                      <Input
                        id="home-secondary"
                        value={form.home.secondaryLabel}
                        maxLength={60}
                        onChange={(event) => update('home', { secondaryLabel: event.target.value })}
                      />
                    </Field>
                  </div>
                  <ImageField
                    label="Hero image"
                    hint="Landscape or portrait works best. Leave empty to keep the editorial photograph."
                    value={form.home.heroImage}
                    onChange={(value) => update('home', { heroImage: value })}
                  />
                </SectionCard>

                <SectionCard
                  title="Story preview"
                  description="The home-page story block uses the first and third story paragraphs."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="story-eyebrow-home" required>
                      <Input
                        id="story-eyebrow-home"
                        value={form.story.eyebrow}
                        maxLength={80}
                        onChange={(event) => update('story', { eyebrow: event.target.value })}
                      />
                    </Field>
                    <Field label="Signature" htmlFor="story-signature-home" required>
                      <Input
                        id="story-signature-home"
                        value={form.story.signature}
                        maxLength={120}
                        onChange={(event) => update('story', { signature: event.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Story heading" htmlFor="story-heading-home" required>
                    <Input
                      id="story-heading-home"
                      value={form.story.heading}
                      maxLength={140}
                      onChange={(event) => update('story', { heading: event.target.value })}
                    />
                  </Field>
                </SectionCard>
              </>
            ) : null}

            {tab === 'homeSections' ? (
              <>
                <SectionCard
                  title="Hero proof"
                  description="The rating, review label and cake count under the hero buttons."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Rating" htmlFor="proof-rating" required>
                      <Input
                        id="proof-rating"
                        type="number"
                        min="0"
                        max="5"
                        step="0.1"
                        value={form.homeSections.proof.rating}
                        onChange={(event) =>
                          updateNested('homeSections', 'proof', { rating: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Review label" htmlFor="proof-reviews" required>
                      <Input
                        id="proof-reviews"
                        value={form.homeSections.proof.reviewsLabel}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'proof', {
                            reviewsLabel: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Cake count — line 1" htmlFor="proof-line1" required>
                      <Input
                        id="proof-line1"
                        value={form.homeSections.proof.cakesLine1}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'proof', {
                            cakesLine1: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Cake count — line 2" htmlFor="proof-line2" required>
                      <Input
                        id="proof-line2"
                        value={form.homeSections.proof.cakesLine2}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'proof', {
                            cakesLine2: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                </SectionCard>

                <SectionCard
                  title="Promise strip"
                  description="The four short promises directly under the hero. Icons stay fixed; text is yours."
                >
                  <div className="space-y-3">
                    {form.homeSections.values.map((value, index) => (
                      <RepeatableRow
                        key={`value-${index}`}
                        label={`Promise ${index + 1}`}
                        onRemove={() => removeList('homeSections', 'values', index)}
                      >
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Title" htmlFor={`value-title-${index}`} required>
                            <Input
                              id={`value-title-${index}`}
                              value={value.title}
                              maxLength={80}
                              onChange={(event) =>
                                updateList('homeSections', 'values', index, {
                                  title: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label="Supporting line" htmlFor={`value-body-${index}`} required>
                            <Input
                              id={`value-body-${index}`}
                              value={value.body}
                              maxLength={120}
                              onChange={(event) =>
                                updateList('homeSections', 'values', index, {
                                  body: event.target.value,
                                })
                              }
                            />
                          </Field>
                        </div>
                      </RepeatableRow>
                    ))}
                  </div>
                  {form.homeSections.values.length < 6 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      onClick={() => addList('homeSections', 'values', { title: '', body: '' })}
                    >
                      Add a promise
                    </Button>
                  ) : null}
                </SectionCard>

                <SectionCard title="Collections heading">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="collections-eyebrow" required>
                      <Input
                        id="collections-eyebrow"
                        value={form.homeSections.collections.eyebrow}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'collections', {
                            eyebrow: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Link label" htmlFor="collections-link" required>
                      <Input
                        id="collections-link"
                        value={form.homeSections.collections.linkLabel}
                        maxLength={60}
                        onChange={(event) =>
                          updateNested('homeSections', 'collections', {
                            linkLabel: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Heading" htmlFor="collections-title" required>
                    <Input
                      id="collections-title"
                      value={form.homeSections.collections.title}
                      maxLength={140}
                      onChange={(event) =>
                        updateNested('homeSections', 'collections', { title: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Description" htmlFor="collections-description" required>
                    <Textarea
                      id="collections-description"
                      rows={2}
                      value={form.homeSections.collections.description}
                      maxLength={400}
                      onChange={(event) =>
                        updateNested('homeSections', 'collections', {
                          description: event.target.value,
                        })
                      }
                    />
                  </Field>
                </SectionCard>

                <SectionCard title="Bestsellers heading">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="bestsellers-eyebrow" required>
                      <Input
                        id="bestsellers-eyebrow"
                        value={form.homeSections.bestsellers.eyebrow}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'bestsellers', {
                            eyebrow: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Link label" htmlFor="bestsellers-link" required>
                      <Input
                        id="bestsellers-link"
                        value={form.homeSections.bestsellers.linkLabel}
                        maxLength={60}
                        onChange={(event) =>
                          updateNested('homeSections', 'bestsellers', {
                            linkLabel: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Heading" htmlFor="bestsellers-title" required>
                    <Input
                      id="bestsellers-title"
                      value={form.homeSections.bestsellers.title}
                      maxLength={140}
                      onChange={(event) =>
                        updateNested('homeSections', 'bestsellers', { title: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Description" htmlFor="bestsellers-description" required>
                    <Textarea
                      id="bestsellers-description"
                      rows={2}
                      value={form.homeSections.bestsellers.description}
                      maxLength={400}
                      onChange={(event) =>
                        updateNested('homeSections', 'bestsellers', {
                          description: event.target.value,
                        })
                      }
                    />
                  </Field>
                </SectionCard>

                <SectionCard
                  title="Custom cake section"
                  description="The image, headline, steps and buttons for the custom-cake feature on the home page."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Image badge" htmlFor="custom-badge" required>
                      <Input
                        id="custom-badge"
                        value={form.homeSections.customCake.badge}
                        maxLength={60}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', { badge: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Eyebrow" htmlFor="custom-eyebrow" required>
                      <Input
                        id="custom-eyebrow"
                        value={form.homeSections.customCake.eyebrow}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', {
                            eyebrow: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Heading — line 1" htmlFor="custom-title1" required>
                      <Input
                        id="custom-title1"
                        value={form.homeSections.customCake.titleLine1}
                        maxLength={100}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', {
                            titleLine1: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Heading — line 2" htmlFor="custom-title2" required>
                      <Input
                        id="custom-title2"
                        value={form.homeSections.customCake.titleLine2}
                        maxLength={100}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', {
                            titleLine2: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="custom-description" required>
                    <Textarea
                      id="custom-description"
                      rows={4}
                      value={form.homeSections.customCake.description}
                      maxLength={700}
                      onChange={(event) =>
                        updateNested('homeSections', 'customCake', {
                          description: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Button label" htmlFor="custom-button" required>
                      <Input
                        id="custom-button"
                        value={form.homeSections.customCake.buttonLabel}
                        maxLength={60}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', {
                            buttonLabel: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Note — line 1" htmlFor="custom-note1" required>
                      <Input
                        id="custom-note1"
                        value={form.homeSections.customCake.noteLine1}
                        maxLength={100}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', {
                            noteLine1: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Note — line 2" htmlFor="custom-note2" required>
                      <Input
                        id="custom-note2"
                        value={form.homeSections.customCake.noteLine2}
                        maxLength={100}
                        onChange={(event) =>
                          updateNested('homeSections', 'customCake', {
                            noteLine2: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <ImageField
                    label="Custom cake photograph"
                    hint="Leave empty to keep the editorial photograph."
                    value={form.homeSections.customCake.image}
                    onChange={(value) =>
                      updateNested('homeSections', 'customCake', { image: value })
                    }
                  />
                  <div className="space-y-3">
                    {form.homeSections.customSteps.map((step, index) => (
                      <RepeatableRow
                        key={`step-${index}`}
                        label={`Step ${index + 1}`}
                        onRemove={() => removeList('homeSections', 'customSteps', index)}
                      >
                        <Field label="Title" htmlFor={`step-title-${index}`} required>
                          <Input
                            id={`step-title-${index}`}
                            value={step.title}
                            maxLength={100}
                            onChange={(event) =>
                              updateList('homeSections', 'customSteps', index, {
                                title: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Description" htmlFor={`step-body-${index}`} required>
                          <Textarea
                            id={`step-body-${index}`}
                            rows={2}
                            value={step.body}
                            maxLength={300}
                            onChange={(event) =>
                              updateList('homeSections', 'customSteps', index, {
                                body: event.target.value,
                              })
                            }
                          />
                        </Field>
                      </RepeatableRow>
                    ))}
                  </div>
                  {form.homeSections.customSteps.length < 6 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      onClick={() =>
                        addList('homeSections', 'customSteps', { title: '', body: '' })
                      }
                    >
                      Add a step
                    </Button>
                  ) : null}
                </SectionCard>

                <SectionCard title="Contact strip">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="contact-strip-eyebrow" required>
                      <Input
                        id="contact-strip-eyebrow"
                        value={form.homeSections.contactStrip.eyebrow}
                        maxLength={80}
                        onChange={(event) =>
                          updateNested('homeSections', 'contactStrip', {
                            eyebrow: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Heading" htmlFor="contact-strip-title" required>
                      <Input
                        id="contact-strip-title"
                        value={form.homeSections.contactStrip.title}
                        maxLength={140}
                        onChange={(event) =>
                          updateNested('homeSections', 'contactStrip', {
                            title: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="contact-strip-description" required>
                    <Textarea
                      id="contact-strip-description"
                      rows={2}
                      value={form.homeSections.contactStrip.description}
                      maxLength={400}
                      onChange={(event) =>
                        updateNested('homeSections', 'contactStrip', {
                          description: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Contact link label" htmlFor="contact-strip-label" required>
                      <Input
                        id="contact-strip-label"
                        value={form.homeSections.contactStrip.contactLabel}
                        maxLength={60}
                        onChange={(event) =>
                          updateNested('homeSections', 'contactStrip', {
                            contactLabel: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Directions label" htmlFor="contact-strip-directions" required>
                      <Input
                        id="contact-strip-directions"
                        value={form.homeSections.contactStrip.directionsLabel}
                        maxLength={60}
                        onChange={(event) =>
                          updateNested('homeSections', 'contactStrip', {
                            directionsLabel: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                </SectionCard>
              </>
            ) : null}

            {tab === 'announcement' ? (
              <SectionCard
                title="Announcement bar"
                description="A quiet marquee above the header. Add up to six short messages; each one gets its own field and character count."
              >
                <div className="flex items-center justify-between gap-4 rounded-sm border border-line/60 bg-canvas/40 px-4 py-3">
                  <div>
                    <p className="text-[0.78rem] font-medium text-ink">Show the announcement bar</p>
                    <p className="mt-0.5 text-[0.68rem] text-muted">
                      Off hides the marquee across the storefront.
                    </p>
                  </div>
                  <Toggle
                    checked={form.announcement.enabled}
                    onChange={(value) => update('announcement', { enabled: value })}
                    label="Show announcement bar"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[0.64rem] font-medium uppercase tracking-[0.14em] text-ink">
                      Messages
                    </p>
                    <span className="text-[0.62rem] text-muted">
                      {form.announcement.messages.length}/6 · 140 characters each
                    </span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {form.announcement.messages.map((message, index) => (
                      <RepeatableRow
                        key={`announcement-${index}`}
                        label={`announcement ${index + 1}`}
                        onRemove={() => removeList('announcement', 'messages', index)}
                      >
                        <Field
                          label={`Message ${index + 1}`}
                          htmlFor={`announcement-message-${index}`}
                          required
                        >
                          <Input
                            id={`announcement-message-${index}`}
                            value={message}
                            maxLength={140}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                announcement: {
                                  ...current.announcement,
                                  messages: current.announcement.messages.map((entry, entryIndex) =>
                                    entryIndex === index ? event.target.value : entry,
                                  ),
                                },
                              }))
                            }
                          />
                        </Field>
                        <p className="text-right text-[0.6rem] tabular-nums text-muted">
                          {message.length}/140
                        </p>
                      </RepeatableRow>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    icon={Plus}
                    className="mt-3"
                    disabled={form.announcement.messages.length >= 6}
                    onClick={() =>
                      addList('announcement', 'messages', 'Free delivery on orders over ₹1,500.')
                    }
                  >
                    Add message
                  </Button>
                </div>

                <Field
                  label="Link"
                  htmlFor="announcement-link"
                  hint="Where the bar should take customers, for example /shop or /custom-cakes."
                >
                  <Input
                    id="announcement-link"
                    value={form.announcement.link}
                    maxLength={160}
                    onChange={(event) => update('announcement', { link: event.target.value })}
                  />
                </Field>

                <div>
                  <p className="text-[0.64rem] font-medium uppercase tracking-[0.14em] text-ink">
                    Live preview
                  </p>
                  <div
                    className={`mt-2 overflow-hidden border border-ink/15 bg-ink text-canvas/75 transition-opacity ${
                      form.announcement.enabled ? 'opacity-100' : 'opacity-40'
                    }`}
                  >
                    <div className="flex items-center gap-6 overflow-hidden whitespace-nowrap px-4 py-2.5 text-[0.58rem] font-medium uppercase tracking-[0.24em]">
                      {form.announcement.messages.length ? (
                        form.announcement.messages.map((message, index) => (
                          <span key={`preview-${index}`} className="flex items-center gap-6">
                            <span>{message}</span>
                            <span className="text-champagne/80">✦</span>
                          </span>
                        ))
                      ) : (
                        <span className="text-canvas/45">Add a message to preview the bar.</span>
                      )}
                    </div>
                  </div>
                  <p className="mt-2 text-[0.66rem] leading-relaxed text-muted">
                    {form.announcement.enabled
                      ? `Links to ${form.announcement.link || '/shop'}. Saving publishes to every open storefront.`
                      : 'The bar is hidden. Messages are kept for next time.'}
                  </p>
                </div>
              </SectionCard>
            ) : null}

            {tab === 'story' ? (
              <>
                <SectionCard title="Story page">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="story-eyebrow" required>
                      <Input
                        id="story-eyebrow"
                        value={form.story.eyebrow}
                        maxLength={80}
                        onChange={(event) => update('story', { eyebrow: event.target.value })}
                      />
                    </Field>
                    <Field label="Heading" htmlFor="story-heading" required>
                      <Input
                        id="story-heading"
                        value={form.story.heading}
                        maxLength={140}
                        onChange={(event) => update('story', { heading: event.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Introduction" htmlFor="story-intro" required>
                    <Textarea
                      id="story-intro"
                      rows={3}
                      value={form.story.intro}
                      maxLength={900}
                      onChange={(event) => update('story', { intro: event.target.value })}
                    />
                  </Field>
                  <Field
                    label="Story paragraphs"
                    htmlFor="story-paragraphs"
                    hint="Separate paragraphs with a blank line. Up to ten."
                  >
                    <Textarea
                      id="story-paragraphs"
                      rows={9}
                      value={form.story.paragraphs.join('\n\n')}
                      onChange={(event) =>
                        update('story', {
                          paragraphs: event.target.value
                            .split(/\n\s*\n/)
                            .map((paragraph) => paragraph.trim())
                            .filter(Boolean)
                            .slice(0, 10),
                        })
                      }
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Quote" htmlFor="story-quote" required>
                      <Textarea
                        id="story-quote"
                        rows={3}
                        value={form.story.quote.text}
                        maxLength={500}
                        onChange={(event) => updateNested('story', 'quote', { text: event.target.value })}
                      />
                    </Field>
                    <Field label="Quote attribution" htmlFor="story-attribution" required>
                      <Input
                        id="story-attribution"
                        value={form.story.quote.attribution}
                        maxLength={120}
                        onChange={(event) =>
                          updateNested('story', 'quote', { attribution: event.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Signature" htmlFor="story-signature" required>
                      <Input
                        id="story-signature"
                        value={form.story.signature}
                        maxLength={120}
                        onChange={(event) => update('story', { signature: event.target.value })}
                      />
                    </Field>
                    <Field label="Signature note" htmlFor="story-signature-note" required>
                      <Input
                        id="story-signature-note"
                        value={form.story.signatureNote}
                        maxLength={160}
                        onChange={(event) => update('story', { signatureNote: event.target.value })}
                      />
                    </Field>
                  </div>
                </SectionCard>

                <SectionCard title="Story images" description="The large studio image, the detail image and the small craft image.">
                  <div className="grid gap-3 lg:grid-cols-3">
                    <ImageField
                      label="Hero image"
                      value={form.story.images.hero}
                      onChange={(value) => updateNested('story', 'images', { hero: value })}
                    />
                    <ImageField
                      label="Detail image"
                      value={form.story.images.detail}
                      onChange={(value) => updateNested('story', 'images', { detail: value })}
                    />
                    <ImageField
                      label="Craft image"
                      value={form.story.images.craft}
                      onChange={(value) => updateNested('story', 'images', { craft: value })}
                    />
                  </div>
                </SectionCard>

                <SectionCard title="Promises" description="The numbered values on the story page.">
                  {form.story.values.map((value, index) => (
                    <RepeatableRow
                      key={`value-${index}`}
                      label={`promise ${index + 1}`}
                      onRemove={() => removeList('story', 'values', index)}
                    >
                      <Field label={`Promise ${index + 1} title`} htmlFor={`value-title-${index}`} required>
                        <Input
                          id={`value-title-${index}`}
                          value={value.title}
                          maxLength={80}
                          onChange={(event) =>
                            updateList('story', 'values', index, { title: event.target.value })
                          }
                        />
                      </Field>
                      <Field label="Body" htmlFor={`value-body-${index}`} required>
                        <Textarea
                          id={`value-body-${index}`}
                          rows={2}
                          value={value.body}
                          maxLength={400}
                          onChange={(event) =>
                            updateList('story', 'values', index, { body: event.target.value })
                          }
                        />
                      </Field>
                    </RepeatableRow>
                  ))}
                  {form.story.values.length < 8 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      onClick={() => addList('story', 'values', { title: '', body: '' })}
                    >
                      Add a promise
                    </Button>
                  ) : null}
                </SectionCard>

                <SectionCard title="Milestones" description="The year-by-year history. Leave empty to hide the section.">
                  {form.story.milestones.map((milestone, index) => (
                    <RepeatableRow
                      key={`milestone-${index}`}
                      label={`milestone ${index + 1}`}
                      onRemove={() => removeList('story', 'milestones', index)}
                    >
                      <div className="grid gap-3 sm:grid-cols-[6rem_1fr]">
                        <Field label="Year" htmlFor={`milestone-year-${index}`} required>
                          <Input
                            id={`milestone-year-${index}`}
                            value={milestone.year}
                            maxLength={12}
                            onChange={(event) =>
                              updateList('story', 'milestones', index, { year: event.target.value })
                            }
                          />
                        </Field>
                        <Field label="Title" htmlFor={`milestone-title-${index}`} required>
                          <Input
                            id={`milestone-title-${index}`}
                            value={milestone.title}
                            maxLength={100}
                            onChange={(event) =>
                              updateList('story', 'milestones', index, { title: event.target.value })
                            }
                          />
                        </Field>
                      </div>
                      <Field label="Body" htmlFor={`milestone-body-${index}`} required>
                        <Textarea
                          id={`milestone-body-${index}`}
                          rows={2}
                          value={milestone.body}
                          maxLength={400}
                          onChange={(event) =>
                            updateList('story', 'milestones', index, { body: event.target.value })
                          }
                        />
                      </Field>
                    </RepeatableRow>
                  ))}
                  {form.story.milestones.length < 12 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      onClick={() => addList('story', 'milestones', { year: '', title: '', body: '' })}
                    >
                      Add a milestone
                    </Button>
                  ) : null}
                </SectionCard>
              </>
            ) : null}

            {tab === 'gallery' ? (
              <SectionCard
                title="Gallery"
                description="Upload the photographs customers should see. Every image needs a short description for screen readers."
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Gallery heading" htmlFor="gallery-heading" required>
                    <Input
                      id="gallery-heading"
                      value={form.gallery.heading}
                      maxLength={140}
                      onChange={(event) => update('gallery', { heading: event.target.value })}
                    />
                  </Field>
                  <Field label="Description" htmlFor="gallery-description" required>
                    <Textarea
                      id="gallery-description"
                      rows={2}
                      value={form.gallery.description}
                      maxLength={500}
                      onChange={(event) => update('gallery', { description: event.target.value })}
                    />
                  </Field>
                </div>

                <div className="space-y-4">
                  {form.gallery.items.map((item, index) => (
                    <RepeatableRow
                      key={item.id}
                      label={`gallery image ${index + 1}`}
                      onRemove={() => removeList('gallery', 'items', index)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="outline">Image {index + 1}</Badge>
                        {item.src ? (
                          <img
                            src={assetUrl(item.src)}
                            alt=""
                            className="size-12 rounded-sm border border-line/60 object-cover"
                          />
                        ) : null}
                      </div>
                      <ImageField
                        label="Photograph"
                        value={item.src}
                        onChange={(value) => updateList('gallery', 'items', index, { src: value })}
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Description (alt)" htmlFor={`gallery-alt-${index}`} required>
                          <Input
                            id={`gallery-alt-${index}`}
                            value={item.alt}
                            maxLength={200}
                            onChange={(event) =>
                              updateList('gallery', 'items', index, { alt: event.target.value })
                            }
                          />
                        </Field>
                        <Field label="Category" htmlFor={`gallery-category-${index}`} required>
                          <Input
                            id={`gallery-category-${index}`}
                            value={item.category}
                            maxLength={40}
                            onChange={(event) =>
                              updateList('gallery', 'items', index, { category: event.target.value })
                            }
                          />
                        </Field>
                      </div>
                      <Field label="Caption" htmlFor={`gallery-caption-${index}`} required>
                        <Input
                          id={`gallery-caption-${index}`}
                          value={item.caption}
                          maxLength={120}
                          onChange={(event) =>
                            updateList('gallery', 'items', index, { caption: event.target.value })
                          }
                        />
                      </Field>
                    </RepeatableRow>
                  ))}
                </div>

                {form.gallery.items.length < 30 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    icon={Plus}
                    onClick={() =>
                      addList('gallery', 'items', {
                        id: `gallery-${Date.now()}`,
                        src: '',
                        alt: '',
                        category: 'Cakes',
                        caption: '',
                      })
                    }
                  >
                    Add a gallery image
                  </Button>
                ) : null}
              </SectionCard>
            ) : null}

            {tab === 'contact' ? (
              <>
                <SectionCard
                  title="Contact page header"
                  description="The opening promise on the contact page. Contact details, hours and WhatsApp come from Shop settings and stay live."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="contact-hero-eyebrow" required>
                      <Input
                        id="contact-hero-eyebrow"
                        value={form.contact.heroEyebrow}
                        maxLength={80}
                        onChange={(event) =>
                          update('contact', { heroEyebrow: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Heading" htmlFor="contact-hero-title" required>
                      <Input
                        id="contact-hero-title"
                        value={form.contact.heroTitle}
                        maxLength={140}
                        onChange={(event) => update('contact', { heroTitle: event.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="contact-hero-description" required>
                    <Textarea
                      id="contact-hero-description"
                      rows={3}
                      value={form.contact.heroDescription}
                      maxLength={400}
                      onChange={(event) =>
                        update('contact', { heroDescription: event.target.value })
                      }
                    />
                  </Field>
                </SectionCard>

                <SectionCard
                  title="FAQ section"
                  description="Answers shown below the contact form. Keep each answer short enough to scan on a phone."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="contact-faq-eyebrow" required>
                      <Input
                        id="contact-faq-eyebrow"
                        value={form.contact.eyebrow}
                        maxLength={80}
                        onChange={(event) => update('contact', { eyebrow: event.target.value })}
                      />
                    </Field>
                    <Field label="Heading" htmlFor="contact-faq-heading" required>
                      <Input
                        id="contact-faq-heading"
                        value={form.contact.heading}
                        maxLength={140}
                        onChange={(event) => update('contact', { heading: event.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="contact-faq-description" required>
                    <Textarea
                      id="contact-faq-description"
                      rows={2}
                      value={form.contact.description}
                      maxLength={400}
                      onChange={(event) => update('contact', { description: event.target.value })}
                    />
                  </Field>
                  <Field
                    label="Inbox notice"
                    htmlFor="contact-faq-notice"
                    hint="The small notice beside the questions. Explains where contact form messages go."
                    required
                  >
                    <Textarea
                      id="contact-faq-notice"
                      rows={3}
                      value={form.contact.notice}
                      maxLength={600}
                      onChange={(event) => update('contact', { notice: event.target.value })}
                    />
                  </Field>

                  <div className="space-y-4">
                    {form.contact.faqs.map((faq, index) => (
                      <RepeatableRow
                        key={`contact-faq-${index}`}
                        label={`Question ${index + 1}`}
                        onRemove={() => removeList('contact', 'faqs', index)}
                      >
                        <Field label="Question" htmlFor={`contact-question-${index}`} required>
                          <Input
                            id={`contact-question-${index}`}
                            value={faq.question}
                            maxLength={160}
                            onChange={(event) =>
                              updateList('contact', 'faqs', index, { question: event.target.value })
                            }
                          />
                        </Field>
                        <Field label="Answer" htmlFor={`contact-answer-${index}`} required>
                          <Textarea
                            id={`contact-answer-${index}`}
                            rows={3}
                            value={faq.answer}
                            maxLength={1200}
                            onChange={(event) =>
                              updateList('contact', 'faqs', index, { answer: event.target.value })
                            }
                          />
                        </Field>
                      </RepeatableRow>
                    ))}
                  </div>

                  {form.contact.faqs.length < 10 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      onClick={() => addList('contact', 'faqs', { question: '', answer: '' })}
                    >
                      Add a question
                    </Button>
                  ) : null}
                </SectionCard>
              </>
            ) : null}

            {tab === 'testimonials' ? (
              <>
                <SectionCard
                  title="Kind words"
                  description="The feedback block on the home page. Its heading, aggregate rating, review count and every quote are published from here."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Eyebrow" htmlFor="testimonials-eyebrow" required>
                      <Input
                        id="testimonials-eyebrow"
                        value={form.testimonials.eyebrow}
                        maxLength={80}
                        onChange={(event) =>
                          update('testimonials', { eyebrow: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Heading" htmlFor="testimonials-title" required>
                      <Input
                        id="testimonials-title"
                        value={form.testimonials.title}
                        maxLength={140}
                        onChange={(event) => update('testimonials', { title: event.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="testimonials-description" required>
                    <Textarea
                      id="testimonials-description"
                      rows={2}
                      value={form.testimonials.description}
                      maxLength={400}
                      onChange={(event) =>
                        update('testimonials', { description: event.target.value })
                      }
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Overall rating"
                      htmlFor="testimonials-rating"
                      hint="Shown beside the heading, from 0 to 5."
                      required
                    >
                      <Input
                        id="testimonials-rating"
                        type="number"
                        min="0"
                        max="5"
                        step="0.1"
                        value={form.testimonials.rating}
                        onChange={(event) =>
                          update('testimonials', { rating: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Review count label" htmlFor="testimonials-reviews" required>
                      <Input
                        id="testimonials-reviews"
                        value={form.testimonials.reviewsLabel}
                        maxLength={60}
                        onChange={(event) =>
                          update('testimonials', { reviewsLabel: event.target.value })
                        }
                        placeholder="240+ reviews"
                      />
                    </Field>
                  </div>
                </SectionCard>

                <SectionCard
                  title="Customer feedback"
                  description="Add the notes you want to show. Empty blocks are hidden automatically, but published items must have a quote and a name."
                >
                  <div className="space-y-4">
                    {form.testimonials.items.map((item, index) => (
                      <RepeatableRow
                        key={`testimonial-${index}`}
                        label={`Review ${index + 1}`}
                        onRemove={() => removeList('testimonials', 'items', index)}
                      >
                        <Field label="Quote" htmlFor={`testimonial-quote-${index}`} required>
                          <Textarea
                            id={`testimonial-quote-${index}`}
                            rows={3}
                            value={item.quote}
                            maxLength={600}
                            onChange={(event) =>
                              updateList('testimonials', 'items', index, {
                                quote: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Customer name" htmlFor={`testimonial-name-${index}`} required>
                            <Input
                              id={`testimonial-name-${index}`}
                              value={item.name}
                              maxLength={80}
                              onChange={(event) =>
                                updateList('testimonials', 'items', index, {
                                  name: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label="Stars" htmlFor={`testimonial-rating-${index}`} required>
                            <Input
                              id={`testimonial-rating-${index}`}
                              type="number"
                              min="1"
                              max="5"
                              step="1"
                              value={item.rating}
                              onChange={(event) =>
                                updateList('testimonials', 'items', index, {
                                  rating: event.target.value,
                                })
                              }
                            />
                          </Field>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field
                            label="Context"
                            htmlFor={`testimonial-context-${index}`}
                            hint="For example: Birthday cake · Koregaon Park"
                          >
                            <Input
                              id={`testimonial-context-${index}`}
                              value={item.context}
                              maxLength={120}
                              onChange={(event) =>
                                updateList('testimonials', 'items', index, {
                                  context: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field
                            label="Cake ordered"
                            htmlFor={`testimonial-occasion-${index}`}
                            hint="Shown after the context line."
                          >
                            <Input
                              id={`testimonial-occasion-${index}`}
                              value={item.occasion}
                              maxLength={120}
                              onChange={(event) =>
                                updateList('testimonials', 'items', index, {
                                  occasion: event.target.value,
                                })
                              }
                            />
                          </Field>
                        </div>
                      </RepeatableRow>
                    ))}
                  </div>

                  {form.testimonials.items.length < 12 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      onClick={() =>
                        addList('testimonials', 'items', {
                          quote: '',
                          name: '',
                          context: '',
                          occasion: '',
                          rating: 5,
                        })
                      }
                    >
                      Add customer feedback
                    </Button>
                  ) : null}
                </SectionCard>
              </>
            ) : null}
          </div>

          <aside className="space-y-4 xl:sticky xl:top-24">
            <div className="rounded-md border border-line/70 bg-paper p-5">
              <p className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-brand">
                Live storefront
              </p>
              <p className="mt-2 text-[0.82rem] font-medium text-ink">{shop?.name}</p>
              <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">
                Saved content appears at the bakery&apos;s own URL and refreshes open tabs
                automatically.
              </p>
              <Button
                to={storefrontPath('/')}
                variant="outline"
                size="sm"
                trailingIcon={ArrowUpRight}
                className="mt-4 w-full"
              >
                Open storefront
              </Button>
            </div>
            <div className="rounded-md border border-line/60 bg-sand/30 p-4 text-[0.68rem] leading-relaxed text-muted">
              Uploads are compressed under 350 KB. For the sharpest result, use a wide studio
              photograph at least 1400 pixels across.
            </div>
          </aside>
        </div>
      </Container>
    </div>
  )
}
