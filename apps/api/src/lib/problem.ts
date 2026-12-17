// RFC 9457 problem details; every error response has this shape (see openapi Problem schema).
export class ProblemError extends Error {
  constructor(
    public readonly status: number,
    public readonly title: string,
    public readonly detail?: string,
    public readonly errors?: { path: string; message: string }[],
    public readonly extra?: Record<string, unknown>,
  ) {
    super(detail ?? title);
  }
}

export const notFound = (what = 'Resource') => new ProblemError(404, 'Not Found', `${what} not found`);
export const conflict = (detail: string, extra?: Record<string, unknown>) =>
  new ProblemError(409, 'Conflict', detail, undefined, extra);
export const unauthorized = (detail = 'Missing or invalid credentials') =>
  new ProblemError(401, 'Unauthorized', detail);
