import {captureException} from '@sentry/bun';
import {randomUUID} from 'node:crypto';

// One place that turns an unexpected exception into a safe response.
// The client only ever sees a Romanian message and a request id; the stack
// goes to the server log (tagged with the same id) and to Sentry.

export const internalErrorMessage =
  'A apărut o eroare neașteptată. Încearcă din nou; dacă se repetă, trimite-ne codul de eroare.';

type Reporter = (error: unknown, context: {requestId: string}) => void;
type Logger = (line: string) => void;

export type ErrorHandlerOptions = {
  report?: Reporter;
  log?: Logger;
};

const defaultReport: Reporter = (error, {requestId}) => {
  captureException(error, {tags: {requestId}});
};

export function handleServerError(error: unknown, options: ErrorHandlerOptions = {}): Response {
  const requestId = `req_${randomUUID()}`;
  const log = options.log ?? console.error;
  const report = options.report ?? defaultReport;
  const failure = error instanceof Error ? error : new Error(String(error));

  // Logging and reporting must never turn a 500 into a crash.
  try {
    log(JSON.stringify({
      level: 'error',
      requestId,
      name: failure.name,
      message: failure.message,
      stack: failure.stack,
    }));
  } catch {
    // ignore
  }
  try {
    report(failure, {requestId});
  } catch {
    // ignore
  }

  return Response.json({message: internalErrorMessage, requestId}, {
    status: 500,
    headers: {'Cache-Control': 'no-store', 'X-Request-Id': requestId},
  });
}
