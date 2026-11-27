import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadConfig } from '../src/config.ts'
import { HttpError, parseCookies, Router, serveStatic } from '../src/dashboard/http.ts'
import { safeNext } from '../src/dashboard/index.ts'
import { has, Permissions } from '../src/parley/permissions.ts'

test('the router matches paths, decodes params and knows wrong methods', () => {
  const r = new Router().on('GET', '/api/guilds/:id/tags/:name', async () => 1)
  const hit = r.match('GET', '/api/guilds/g1/tags/house%20rules')
  assert.ok(hit && hit !== 'method')
  assert.deepEqual(hit.params, { id: 'g1', name: 'house rules' })
  assert.equal(r.match('DELETE', '/api/guilds/g1/tags/x'), 'method')
  assert.equal(r.match('GET', '/api/guilds/g1/tags'), null)
  assert.throws(() => r.match('GET', '/api/guilds/%/tags/x'), (e) => e instanceof HttpError && e.status === 400)
})

test('cookies are read', () => {
  assert.deepEqual(parseCookies('a=1; envoy_session=abc%3D; b'), { a: '1', envoy_session: 'abc=' })
  assert.deepEqual(parseCookies(undefined), {})
  // Badly encoded cookies from another site on the same domain mustn't throw.
  assert.deepEqual(parseCookies('x=%; y=%E0%A4%A'), { x: '%', y: '%E0%A4%A' })
})

/** A stand-in response that records what was written. */
function fakeRes() {
  const out = { status: 0, headers: {} as Record<string, unknown>, body: '' }
  const res = {
    writeHead(s: number, h: Record<string, unknown>) { out.status = s; out.headers = h; return res },
    end(b?: string) { if (b) out.body += b },
    write(b: string) { out.body += b; return true },
    on() { return res }, once() { return res }, emit() { return true }, removeListener() { return res },
  }
  return { res: res as unknown as ServerResponse, out }
}

test('static files: real files, the app for routes, nothing outside the folder', async () => {
  const root = mkdtempSync(join(tmpdir(), 'envoy-web-'))
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'index.html'), '<!doctype html>app')
  writeFileSync(join(root, 'assets', 'a.js'), 'x')
  let r = fakeRes(); await serveStatic(root, '/servers/1/tags', r.res)
  assert.equal(r.out.status, 200); assert.equal(r.out.headers['Content-Type'], 'text/html; charset=utf-8')
  r = fakeRes(); await serveStatic(root, '/assets/a.js', r.res)
  assert.match(String(r.out.headers['Cache-Control']), /immutable/)
  await assert.rejects(serveStatic(root, '/assets/missing.js', fakeRes().res), (e) => e instanceof HttpError && e.status === 404)
  for (const evil of ['/../package.json', '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fsecret.txt']) {
    r = fakeRes()
    await serveStatic(root, evil, r.res).catch((e) => { assert.ok(e instanceof HttpError) })
    assert.ok(!r.out.body.includes('secret'), evil)
    if (r.out.status) assert.equal(r.out.headers['Content-Type'], 'text/html; charset=utf-8', evil)
  }
})

test('the dashboard is off without a client secret, and needs the client id with one', () => {
  assert.equal(loadConfig({ ENVOY_TOKEN: 'bot_x' }).dashboard, null)
  assert.throws(() => loadConfig({ ENVOY_TOKEN: 'bot_x', ENVOY_CLIENT_SECRET: 's' }), /ENVOY_CLIENT_ID/)
  const d = loadConfig({ ENVOY_TOKEN: 'bot_x', ENVOY_CLIENT_SECRET: 's', ENVOY_CLIENT_ID: 'app_1', ENVOY_DASHBOARD_URL: 'https://envoy.example.com/' }).dashboard!
  assert.equal(d.publicUrl, 'https://envoy.example.com')
  assert.equal(d.port, 3000)
})

test('Manage Server is what the dashboard asks for; Administrator has it', () => {
  assert.ok(has(String(Permissions.ADMINISTRATOR), Permissions.MANAGE_GUILD))
  assert.ok(!has(String(Permissions.KICK_MEMBERS), Permissions.MANAGE_GUILD))
})

test('after signing in, only paths on this site', () => {
  assert.ok(safeNext('/servers/abc/tags?new=1'))
  for (const evil of ['//evil.com', '/\\evil.com', 'https://evil.com', '/\\/evil.com', 'javascript:alert(1)']) assert.ok(!safeNext(evil), evil)
})
