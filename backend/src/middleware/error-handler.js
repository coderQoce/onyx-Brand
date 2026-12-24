import multer from 'multer'
import { ZodError } from 'zod'
import { AppError } from '../lib/app-error.js'

export function notFoundHandler(request, _response, next) {
  next(new AppError(404, 'NOT_FOUND', `No route matches ${request.method} ${request.path}.`))
}

export function errorHandler(error, request, response, next) {
  if (response.headersSent) {
    return next(error)
  }

  let status = 500
  let code = 'INTERNAL_SERVER_ERROR'
  let message = 'An unexpected error occurred.'
  let details

  if (error instanceof AppError) {
    status = error.status
    code = error.code
    message = error.message
    details = error.details
  } else if (error instanceof ZodError) {
    status = 400
    code = 'VALIDATION_ERROR'
    message = 'Request validation failed.'
    details = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }))
  } else if (error instanceof multer.MulterError) {
    status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    code = error.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD'
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded images must be 5 MB or smaller.'
        : 'The image upload request is invalid.'
  } else if (error?.type === 'entity.too.large') {
    status = 413
    code = 'REQUEST_TOO_LARGE'
    message = 'The request body is too large.'
  } else if (error instanceof SyntaxError && 'body' in error) {
    status = 400
    code = 'INVALID_JSON'
    message = 'The request body must contain valid JSON.'
  }

  if (status >= 500) {
    console.error(`[api] ${request.method} ${request.originalUrl}`, error.cause ?? error)
  }

  const body = { error: { code, message } }
  if (details) {
    body.error.details = details
  }

  response.status(status).json(body)
}
