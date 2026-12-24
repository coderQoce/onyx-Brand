export class AppError extends Error {
  constructor(status, code, message, options = {}) {
    super(message, { cause: options.cause })
    this.name = 'AppError'
    this.status = status
    this.code = code
    this.details = options.details
  }
}

export function databaseError(error) {
  if (error?.code === '23505') {
    return new AppError(409, 'CONFLICT', 'A record with these values already exists.', {
      cause: error,
    })
  }

  if (error?.code === '23503') {
    return new AppError(409, 'RELATED_RECORD_EXISTS', 'This record is still in use.', {
      cause: error,
    })
  }

  return new AppError(502, 'DATABASE_ERROR', 'The database request failed.', {
    cause: error,
  })
}
