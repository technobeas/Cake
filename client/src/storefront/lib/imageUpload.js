const MAX_UPLOAD_BYTES = 220 * 1024
const MAX_DIMENSIONS = [1400, 1100, 900, 720]
const QUALITIES = [0.78, 0.68, 0.58, 0.48]

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('That image could not be read.'))
    image.src = url
  })
}

function canvasBlob(canvas, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality)
  })
}

function blobDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('That image could not be prepared.'))
    reader.readAsDataURL(blob)
  })
}

export async function prepareReferenceImage(file) {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await loadImage(objectUrl)
    const longest = Math.max(image.naturalWidth, image.naturalHeight)

    for (const maxDimension of MAX_DIMENSIONS) {
      const scale = Math.min(1, maxDimension / longest)
      const width = Math.max(1, Math.round(image.naturalWidth * scale))
      const height = Math.max(1, Math.round(image.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.drawImage(image, 0, 0, width, height)

      for (const quality of QUALITIES) {
        const blob = await canvasBlob(canvas, quality)
        if (blob && blob.size <= MAX_UPLOAD_BYTES) {
          return {
            dataUrl: await blobDataUrl(blob),
            width,
            height,
            bytes: blob.size,
          }
        }
      }
    }

    throw new Error('That image is still too large after compression. Try a smaller photo.')
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
