import type { NextFunction, Request, RequestHandler, Response } from 'express'

/** An answer to send as is: a status, a short code the web can switch on, and words for people. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const bad = (code: string, message: string) => new HttpError(400, code, message)

/** A text field from the request body, trimmed unless told not to; anything else is "". */
export function text(req: Request, key: string, trim = true): string {
  const v = (req.body as Record<string, unknown> | undefined)?.[key]
  if (typeof v !== 'string') return ''
  return trim ? v.trim() : v
}

/**
 * Requests that change something must come from one of our own pages. Browsers
 * send Origin with them; a call without one (curl, a server) has no cookies to abuse.
 */
export function ownOrigin(origins: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const origin = req.get('origin')
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !origin || origins.includes(origin)) return next()
    next(new HttpError(403, 'origin', 'This request came from somewhere else.'))
  }
}
