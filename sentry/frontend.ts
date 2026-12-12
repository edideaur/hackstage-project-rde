import {init} from '@sentry/react';
import {dataCollection} from './data-collection';

init({
  dsn: 'https://55fb5506c3e648c59d5631fb52735ad0@rustrak.edideaur.works/6',
  environment: process.env.NODE_ENV ?? 'production',
  dataCollection,
});

export {reactErrorHandler} from '@sentry/react';
