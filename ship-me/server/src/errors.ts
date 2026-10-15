export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>
  ) {
    super(message)
  }
}

export const notFound = (what = 'Shipment'): ApiError => new ApiError(404, 'not_found', `${what} not found`)
export const forbidden = (message: string): ApiError => new ApiError(403, 'forbidden', message)
export const conflict = (code: string, message: string): ApiError => new ApiError(409, code, message)
export const invalid = (fields: Record<string, string>, message = 'Please fix the highlighted fields'): ApiError =>
  new ApiError(400, 'invalid', message, fields)
