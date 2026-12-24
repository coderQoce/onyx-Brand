import multer from 'multer'
import { AppError } from './app-error.js'

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!['image/jpeg', 'image/png'].includes(file.mimetype)) {
      callback(new AppError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Only JPG and PNG images are allowed.'))
      return
    }
    callback(null, true)
  },
})

export function imageExtension(buffer, mimeType) {
  const isPng =
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff

  if (mimeType === 'image/png' && isPng) {
    return 'png'
  }
  if (mimeType === 'image/jpeg' && isJpeg) {
    return 'jpg'
  }
  return null
}
