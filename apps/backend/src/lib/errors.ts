export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string) => new AppError(400, 'bad_request', message);
export const unauthorized = (message = 'Authentication required') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'You do not have access to this resource') => new AppError(403, 'forbidden', message);
export const notFound = (what = 'Resource') => new AppError(404, 'not_found', `${what} not found`);
export const conflict = (message: string) => new AppError(409, 'conflict', message);
export const tooMany = (message: string) => new AppError(429, 'limit_reached', message);

/** Raised when no AI model could serve a request. Callers degrade gracefully. */
export class AiUnavailableError extends AppError {
  constructor(message = 'The AI coach is temporarily unavailable. Your workout data is safe — try again shortly.') {
    super(503, 'ai_unavailable', message);
    this.name = 'AiUnavailableError';
  }
}
