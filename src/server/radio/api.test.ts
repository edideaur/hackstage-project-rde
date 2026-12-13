import {expect, test} from 'bun:test';
import type {RadioResult} from '../../shared/radio';
import {createRadioApiRoutes} from './api';

test('public radio endpoint shares one recognition across viewers', async () => {
  const recognition = Promise.withResolvers<RadioResult>();
  let samples = 0;
  const routes = createRadioApiRoutes(() => {
    samples += 1;
    return recognition.promise;
  });
  const read = routes['/api/radio/now-playing'].GET;
  const initial = read();
  expect(initial.headers.get('Cache-Control')).toBe('no-store');
  expect(read().status).toBe(200);
  expect(await initial.json()).toEqual({status: 'waiting', track: null, checkedAt: null});
  expect(samples).toBe(1);

  recognition.resolve({status: 'matched', track: {title: 'Example song', artist: 'Example artist'}});
  await recognition.promise;
  expect(await read().json()).toMatchObject({
    status: 'matched',
    track: {title: 'Example song', artist: 'Example artist'},
    checkedAt: expect.any(String),
  });
  expect(samples).toBe(1);
});
