const DEFAULT_CONNECTION_ERROR = 'An unexpected error occurred while reading the active connection.';

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  return DEFAULT_CONNECTION_ERROR;
}
