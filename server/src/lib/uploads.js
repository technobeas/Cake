import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ApiError } from './apiError.js'

export const UPLOADS_ROOT = fileURLToPath(new URL('../../uploads', import.meta.url))

const CUSTOM_REQUEST_DIR = 'custom-cakes'
const MAX_IMAGE_BYTES = 350 * 1024

const imageTypes = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function decodeImage(dataUrl) {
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

  return { buffer, extension }
}

export async function saveCustomRequestImages(images = [], requestCode) {
  if (!images.length) return []

  const directory = `${UPLOADS_ROOT}/${CUSTOM_REQUEST_DIR}`
  await mkdir(directory, { recursive: true })

  const saved = []
  try {
    for (const [index, image] of images.entries()) {
      const { buffer, extension } = decodeImage(image.dataUrl)
      const filename = `${requestCode.toLowerCase()}-${index + 1}-${randomUUID()}.${extension}`
      await writeFile(`${directory}/${filename}`, buffer)
      saved.push({
        url: `/uploads/${CUSTOM_REQUEST_DIR}/${filename}`,
        alt: image.name || `Reference ${index + 1}`,
        position: index,
      })
    }
    return saved
  } catch (error) {
    await removeUploadedImages(saved)
    throw error
  }
}

export async function removeUploadedImages(images = []) {
  await Promise.all(
    images.map(async (image) => {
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
