import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {handleServerError, internalErrorMessage} from '../errors';
import {startTestServer, type TestServer} from '../test-helpers';

describe('handleServerError', () => {
  test('returns a Romanian JSON message and a request id, never the stack', async () => {
    const logged: string[] = [];
    const reported: Array<{error: unknown; requestId: string}> = [];
    const error = new Error('parola bazei de date este hunter2');
    const response = handleServerError(error, {
      log: line => logged.push(line),
      report: (reportedError, {requestId}) => reported.push({error: reportedError, requestId}),
    });

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json() as {message: string; requestId: string};
    expect(body.message).toBe(internalErrorMessage);
    expect(body.requestId).toMatch(/^req_[0-9a-f-]{36}$/);
    expect(response.headers.get('x-request-id')).toBe(body.requestId);
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(JSON.stringify(body)).not.toContain('at ');

    // The stack goes to the log and to Sentry, tagged with the same id.
    expect(logged).toHaveLength(1);
    const line = JSON.parse(logged[0]);
    expect(line).toMatchObject({level: 'error', requestId: body.requestId, message: error.message});
    expect(line.stack).toContain('errors.test.ts');
    expect(reported).toEqual([{error, requestId: body.requestId}]);
  });

  test('gives every failure its own id and tolerates non-Error throws', async () => {
    const options = {log: () => {}, report: () => {}};
    const first = await handleServerError('boom', options).json() as {requestId: string};
    const second = await handleServerError(undefined, options).json() as {requestId: string};
    expect(first.requestId).not.toBe(second.requestId);
  });

  test('a broken logger or reporter cannot turn the error response into a crash', async () => {
    const response = handleServerError(new Error('x'), {
      log: () => { throw new Error('log down'); },
      report: () => { throw new Error('sentry down'); },
    });
    expect(response.status).toBe(500);
  });
});

describe('unexpected exceptions in a running server', () => {
  let server: TestServer;
  beforeAll(async () => {
    // Nothing listens on port 1, so the earnings handler throws on fetch.
    server = await startTestServer({env: {ENGINE_API_URL: 'http://127.0.0.1:1'}});
  }, 60_000);
  afterAll(async () => {
    await server.stop();
  });

  test('a thrown handler becomes {message, requestId}; the stack stays in the server log', async () => {
    const client = server.client.fresh();
    await client.joinAsMember();
    const response = await client.get('/api/earnings');
    expect(response.status).toBe(500);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(Object.keys(response.body).sort()).toEqual(['message', 'requestId']);
    expect(response.body.message).toBe(internalErrorMessage);
    expect(response.text).not.toMatch(/\bat \S+ \(|\.ts:\d+/);

    const logs = server.logs();
    expect(logs).toContain(response.body.requestId);
    expect(logs).toContain('"stack"');
  });
});
