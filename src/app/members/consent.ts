import {startErrorReporting, stopErrorReporting} from '../../../sentry/frontend';

export const consentStorageKey = 'quorum_error_reporting_consent';

export function recordConsent() {
  try {
    globalThis.localStorage?.setItem(consentStorageKey, '1');
  } catch {
    // A browser that blocks storage still gets the local session; it just
    // won't remember the error-reporting choice on the next visit.
  }
  startErrorReporting();
}

export function clearConsent() {
  try {
    globalThis.localStorage?.removeItem(consentStorageKey);
  } catch {
    // Nothing to clear.
  }
  stopErrorReporting();
}
