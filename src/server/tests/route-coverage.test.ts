import {describe, expect, test} from 'bun:test';
import {Glob} from 'bun';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createAdminRoutes} from '../admin-api';
import {askApiRoutes} from '../ask-api';
import {earningsApiRoutes} from '../earnings-api';
import {memberApiRoutes} from '../member-api';
import {publicApiRoutes} from '../public-api';

// Route coverage guard: every `/api/...` route registered in server.ts or in a
// src/server route map must be called by at least one test through the test
// client (`client.get('/api/x')`, `.post`, `.put`, `.delete`). Adding a route
// without a test fails this file.

const root = join(import.meta.dir, '..', '..', '..');
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

function sourceFiles(pattern: string) {
  return [...new Glob(pattern).scanSync({cwd: root})].filter(file => !file.includes('node_modules'));
}

// Text between the braces that follow `start`, balanced.
function balanced(text: string, start: number) {
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') depth -= 1;
    if (depth === 0) return text.slice(open + 1, index);
  }
  return '';
}

function registeredRoutes() {
  const routes = new Set<string>();
  const files = ['server.ts', 'src/server/royalty/api.ts', 'src/server/radio/api.ts',
    ...sourceFiles('src/server/*.ts').filter(file => !file.endsWith('.test.ts') && !file.includes('test-helpers'))];
  for (const file of files) {
    const text = readFileSync(join(root, file), 'utf8');
    for (const match of text.matchAll(/'(\/api\/[^']+)'\s*:/g)) {
      const body = balanced(text, match.index + match[0].length - 1);
      for (const method of methods) {
        if (new RegExp(`\\b${method}\\s*:`).test(body)) routes.add(`${method} ${match[1]}`);
      }
    }
  }
  return routes;
}

function testedRoutes() {
  const tested = new Set<string>();
  for (const file of sourceFiles('src/**/*.test.ts')) {
    if (file.endsWith('route-coverage.test.ts')) continue;
    const text = readFileSync(join(root, file), 'utf8');
    for (const match of text.matchAll(/\.(get|post|put|patch|delete)\(\s*['"`](\/api\/[^'"`?\s$]+)/g)) {
      tested.add(`${match[1].toUpperCase()} ${match[2]}`);
    }
    // Offline handler tests call the route map directly, e.g.
    // `Routes['/api/uncounted-views'].GET(request)`; treat the path as covered.
    for (const match of text.matchAll(/\[\s*['"`](\/api\/[^'"`?\s$]+)/g)) {
      tested.add(`PATH ${match[1]}`);
    }
  }
  return tested;
}

describe('API route coverage', () => {
  const registered = registeredRoutes();

  test('finds the routes the server really registers', () => {
    const runtime = new Set<string>();
    const maps: Array<Record<string, Record<string, unknown>>> = [
      memberApiRoutes, publicApiRoutes, askApiRoutes, earningsApiRoutes, createAdminRoutes(null),
    ];
    for (const map of maps) {
      for (const [path, handlers] of Object.entries(map)) {
        for (const method of Object.keys(handlers)) runtime.add(`${method} ${path}`);
      }
    }
    expect(runtime.size).toBeGreaterThan(15);
    for (const route of runtime) expect(registered).toContain(route);
  });

  test('every registered API route has at least one test', () => {
    const tested = testedRoutes();
    const missing = [...registered]
      .filter(route => !tested.has(route) && !tested.has(`PATH ${route.split(' ')[1]}`))
      .sort();
    expect(missing).toEqual([]);
  });

  test('no test calls a route that is not registered (typos, removed routes)', () => {
    const unknown = [...testedRoutes()]
      .filter(route => !route.startsWith('PATH ') && !registered.has(route))
      .sort();
    expect(unknown).toEqual([]);
  });
});
