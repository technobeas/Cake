import { toast } from 'sonner'

let batch = []
let timer = null

function labelFor(field) {
  const aria = field.getAttribute('aria-label')
  if (aria) return aria

  const id = field.id
  if (id) {
    const label = document.querySelector(`label[for="${CSS.escape(id)}"]`)
    const text = label?.textContent?.replace(/\s+/g, ' ').trim()
    if (text) return text
  }

  const name = field.getAttribute('name')
  if (name) return name.replace(/[-_]+/g, ' ')

  const placeholder = field.getAttribute('placeholder')
  if (placeholder) return placeholder

  return 'This field'
}

function messageFor(field) {
  const label = labelFor(field)
  const validity = field.validity
  if (validity?.valueMissing) return `${label} is required.`
  if (validity?.typeMismatch) return `Check the format of ${label.toLowerCase()}.`
  if (validity?.patternMismatch) return `${label} isn’t in the expected format.`
  if (validity?.tooShort) return `${label} needs a few more characters.`
  if (validity?.tooLong) return `${label} is too long.`
  if (validity?.rangeUnderflow) return `${label} is below the allowed value.`
  if (validity?.rangeOverflow) return `${label} is above the allowed value.`
  return `Check ${label.toLowerCase()}.`
}

/**
 * Native form validation stops a submit before React sees it. This listener
 * batches the `invalid` events from one attempt into a single toast, so every
 * form on the storefront tells the customer what to fix.
 */
export function installFormValidationToasts() {
  if (typeof document === 'undefined') return () => {}

  const onInvalid = (event) => {
    const field = event.target
    if (!field?.validity) return

    const message = messageFor(field)
    if (!batch.includes(message)) batch.push(message)

    if (timer) return
    timer = window.setTimeout(() => {
      const messages = batch
      batch = []
      timer = null
      if (!messages.length) return
      toast.error(messages[0], {
        description:
          messages.length > 1
            ? `Plus ${messages.length - 1} more ${messages.length - 1 === 1 ? 'field' : 'fields'} to check.`
            : 'Please fix this before continuing.',
      })
    }, 80)
  }

  document.addEventListener('invalid', onInvalid, true)
  return () => {
    document.removeEventListener('invalid', onInvalid, true)
    if (timer) window.clearTimeout(timer)
  }
}
