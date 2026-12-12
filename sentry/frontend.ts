import {close, init, reactErrorHandler} from '@sentry/react';
import {dataCollection} from './data-collection';

const consentStorageKey = 'quorum_error_reporting_consent';
let isInitialized = false;
let isClosed = false;

function hasStoredConsent() {
  try {
    return globalThis.localStorage?.getItem(consentStorageKey) === '1';
  } catch {
    return false;
  }
}

// Error reporting is a third-party service, so it stays off until the member
// ticks the consent box. The sign-up flow calls startErrorReporting().
export function startErrorReporting() {
  if (isInitialized || isClosed) return;
  isInitialized = true;
  init({
    dsn: 'https://55fb5506c3e648c59d5631fb52735ad0@rustrak.edideaur.works/6',
    environment: process.env.NODE_ENV ?? 'production',
    dataCollection,
  });
}

export function stopErrorReporting() {
  isClosed = true;
  if (isInitialized) void close(0);
}

if (hasStoredConsent()) startErrorReporting();

export {reactErrorHandler};
