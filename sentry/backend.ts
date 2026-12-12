import {init} from '@sentry/bun';
import {dataCollection} from './data-collection';

init({
  dsn: Bun.env.SENTRY_DSN ?? 'https://572ee67a75ab46b48f18a33aae5bfbcb@rustrak.edideaur.works/5',
  environment: Bun.env.NODE_ENV ?? 'production',
  dataCollection,
});
