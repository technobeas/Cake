import { createHash, randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ApiError } from './apiError.js'

export const UPLOADS_ROOT = fileURLToPath(new URL('../../uploads', import.meta.url))

const CUSTOM_REQUEST_DIR = 'custom-cakes'
const SHOP_ASSET_DIR = 'shop-assets'
const PRODUCT_DIR = 'products'
const MAX_IMAGE_BYTES = 350 * 1024
const CLOUDINARY_FOLDER = 'cake-atelier'

const imageTypes = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/**
 * Cloudinary credentials can be supplied either as three separate variables or
 * as the single `CLOUDINARY_URL` the dashboard provides. Production must store
 * images in Cloudinary: a local disk on a serverless worker is ephemeral and
 * silently loses every uploaded cake photo. Set ALLOW_LOCAL_UPLOADS=true only
 * for a deliberate self-hosted install that serves its own uploads folder.
 */
function cloudinaryConfig() {
  let cloudName = process.env.CLOUDINARY_CLOUD_NAME
  let apiKey = process.env.CLOUDINARY_API_KEY
  let apiSecret = process.env.CLOUDINARY_API_SECRET

  if ((!cloudName || !apiKey || !apiSecret) && process.env.CLOUDINARY_URL) {
    const match = /^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/.exec(
      process.env.CLOUDINARY_URL.trim(),
    )
    if (match) {
      apiKey = match[1]
      apiSecret = match[2]
      cloudName = match[3]
    }
  }

  if (!cloudName || !apiKey || !apiSecret) return null
  return { cloudName, apiKey, apiSecret }
}

export function cloudinaryEnabled() {
  return Boolean(cloudinaryConfig())
}

function sign(params, secret) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&')
  return createHash('sha1').update(`${payload}${secret}`).digest('hex')
}

async function uploadToCloudinary(buffer, { directory, filename, mimeType }) {
  const config = cloudinaryConfig()
  if (!config) return null

  const timestamp = Math.floor(Date.now() / 1000)
  const params = {
    folder: `${CLOUDINARY_FOLDER}/${directory}`,
    public_id: filename.replace(/\.[^.]+$/, ''),
    timestamp,
    overwrite: 'true',
  }
  const form = new FormData()
  form.append('file', new Blob([buffer], { type: mimeType }), filename)
  form.append('api_key', config.apiKey)
  form.append('timestamp', String(timestamp))
  form.append('folder', params.folder)
  form.append('public_id', params.public_id)
  form.append('overwrite', 'true')
  form.append('signature', sign(params, config.apiSecret))

  let response
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
      { method: 'POST', body: form },
    )
  } catch {
    throw ApiError.badRequest(
      'IMAGE_UPLOAD_FAILED',
      'The image could not reach Cloudinary. Check the connection and try again.',
    )
  }

  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload?.secure_url) {
    throw ApiError.badRequest(
      'IMAGE_UPLOAD_FAILED',
      payload?.error?.message || 'Cloudinary rejected that image.',
    )
  }

  return { url: payload.secure_url, publicId: payload.public_id ?? null }
}

async function destroyCloudinary(publicId) {
  const config = cloudinaryConfig()
  if (!config || !publicId) return
  const timestamp = Math.floor(Date.now() / 1000)
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: config.apiKey,
    signature: sign({ public_id: publicId, timestamp }, config.apiSecret),
  })
  try {
    await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`, {
      method: 'POST',
      body,
    })
  } catch {
    // A file that is already gone is already clean.
  }
}

/** Recover the public id from a Cloudinary delivery URL. */
export function cloudinaryPublicId(url) {
  const match =
    /res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i.exec(
      String(url ?? ''),
    )
  return match ? match[1] : null
}

function hasImageSignature(buffer, mimeType) {
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (mimeType === 'image/png') {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    return buffer.length >= 8 && signature.every((byte, index) => buffer[index] === byte)
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    )
  }
  return false
}

function decodeImage(dataUrl) {
  if (String(dataUrl ?? '').length > 900_000) {
    throw ApiError.badRequest('IMAGE_TOO_LARGE', 'Each image must be under 350 KB after compression.')
  }
  const match = /^data:(image\/[a-z+]+);base64,([a-z0-9+/=]+)$/i.exec(String(dataUrl ?? ''))
  if (!match) {
    throw ApiError.badRequest(
      'INVALID_IMAGE',
      'Reference images must be JPG, PNG or WebP data URLs.',
    )
  }

  const mimeType = match[1].toLowerCase()
  const extension = imageTypes[mimeType]
  if (!extension) {
    throw ApiError.badRequest('INVALID_IMAGE_TYPE', 'Use JPG, PNG or WebP reference images.')
  }

  const buffer = Buffer.from(match[2], 'base64')
  if (!buffer.length) {
    throw ApiError.badRequest('INVALID_IMAGE', 'One of the reference images is empty.')
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw ApiError.badRequest(
      'IMAGE_TOO_LARGE',
      'Each reference image must be under 350 KB after compression.',
    )
  }
  if (!hasImageSignature(buffer, mimeType)) {
    throw ApiError.badRequest(
      'INVALID_IMAGE_CONTENT',
      'That file is not a valid JPG, PNG or WebP image.',
    )
  }

  return { buffer, extension, mimeType }
}

async function storeImage(buffer, { directory, filename, mimeType }) {
  const cloud = await uploadToCloudinary(buffer, { directory, filename, mimeType })
  if (cloud) return cloud

  // Local development falls back to the uploads folder when Cloudinary is not
  // configured, so admin photo uploads work out of the box on a laptop.
  // Production still requires Cloudinary unless ALLOW_LOCAL_UPLOADS=true is set
  // deliberately for a self-hosted install.
  const localUploadsAllowed =
    process.env.ALLOW_LOCAL_UPLOADS === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.ALLOW_LOCAL_UPLOADS !== 'false')
  if (!localUploadsAllowed) {
    throw ApiError.badRequest(
      'IMAGE_STORAGE_NOT_CONFIGURED',
      'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET (or CLOUDINARY_URL) to the API environment.',
    )
  }

  const target = `${UPLOADS_ROOT}/${directory}`
  await mkdir(target, { recursive: true })
  await writeFile(`${target}/${filename}`, buffer)
  return { url: `/uploads/${directory}/${filename}`, publicId: null }
}

export async function saveCustomRequestImages(images = [], requestCode) {
  if (!images.length) return []

  const saved = []
  try {
    for (const [index, image] of images.entries()) {
      const { buffer, extension, mimeType } = decodeImage(image.dataUrl)
      const filename = `${requestCode.toLowerCase()}-${index + 1}-${randomUUID()}.${extension}`
      const stored = await storeImage(buffer, {
        directory: CUSTOM_REQUEST_DIR,
        filename,
        mimeType,
      })
      saved.push({
        url: stored.url,
        publicId: stored.publicId,
        alt: image.name || `Reference ${index + 1}`,
        position: index,
        sizeBytes: buffer.length,
      })
    }
    return saved
  } catch (error) {
    await removeUploadedImages(saved)
    throw error
  }
}

export async function saveShopImage(dataUrl, kind) {
  const assetKind = ['banner', 'logo', 'gallery'].includes(kind) ? kind : null
  if (!assetKind) {
    throw ApiError.badRequest('INVALID_IMAGE_KIND', 'Choose a logo, banner or gallery image.')
  }

  const { buffer, extension, mimeType } = decodeImage(dataUrl)
  const filename = `${assetKind}-${randomUUID()}.${extension}`
  const stored = await storeImage(buffer, {
    directory: SHOP_ASSET_DIR,
    filename,
    mimeType,
  })
  return stored.url
}

/** Only files this API created may be removed; foreign URLs are ignored. */
export async function removeShopImage(url) {
  const value = String(url ?? '')
  const publicId = cloudinaryPublicId(value)
  if (publicId && cloudinaryEnabled()) {
    await destroyCloudinary(publicId)
    return
  }
  if (!value.startsWith(`/uploads/${SHOP_ASSET_DIR}/`)) return
  const filename = value.split('/').pop()
  if (!filename) return
  try {
    await unlink(`${UPLOADS_ROOT}/${SHOP_ASSET_DIR}/${filename}`)
  } catch {
    // A missing file is already clean.
  }
}

export async function saveProductImage(dataUrl) {
  const { buffer, extension, mimeType } = decodeImage(dataUrl)
  const filename = `cake-${randomUUID()}.${extension}`
  const stored = await storeImage(buffer, {
    directory: PRODUCT_DIR,
    filename,
    mimeType,
  })
  return stored.url
}

/** Only files this API wrote under the product folder can be removed. */
export async function removeProductImage(url) {
  const value = String(url ?? '')
  const publicId = cloudinaryPublicId(value)
  if (publicId && cloudinaryEnabled()) {
    await destroyCloudinary(publicId)
    return
  }
  if (!value.startsWith(`/uploads/${PRODUCT_DIR}/`)) return
  const filename = value.split('/').pop()
  if (!filename) return
  try {
    await unlink(`${UPLOADS_ROOT}/${PRODUCT_DIR}/${filename}`)
  } catch {
    // A missing file is already clean.
  }
}

export async function removeUploadedImages(images = []) {
  await Promise.all(
    images.map(async (image) => {
      const publicId =
        image.publicId ?? cloudinaryPublicId(image.url)
      if (publicId && cloudinaryEnabled()) {
        await destroyCloudinary(publicId)
        return
      }
      const filename = String(image.url ?? '').split('/').pop()
      if (!filename) return
      try {
        await unlink(`${UPLOADS_ROOT}/${CUSTOM_REQUEST_DIR}/${filename}`)
      } catch {
        // The database record is the source of truth; a missing file is already clean.
      }
    }),
  )
}
