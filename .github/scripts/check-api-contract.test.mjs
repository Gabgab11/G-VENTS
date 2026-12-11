// node --test .github/scripts/check-api-contract.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from './check-api-contract.mjs';

const contract = () => ({
  info: { version: '1.0.0' },
  paths: {
    '/v1/events/{id}': {
      get: { parameters: [{ name: 'id', in: 'path', required: true }], responses: { 200: {} } },
      patch: {
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateEvent' } } } },
        responses: { 200: {} },
      },
    },
    '/v1/tickets/{code}/email': { post: { responses: { 202: {} } } },
  },
  components: { schemas: { UpdateEvent: { type: 'object', required: ['title'] } } },
});

test('an identical API is compatible', () => {
  assert.deepEqual(compare(contract(), contract()).problems, []);
});

test('additions on the API side are compatible', () => {
  const deployed = contract();
  deployed.paths['/v1/new'] = { get: { responses: { 200: {} } } };
  deployed.paths['/v1/events/{id}'].get.parameters.push({ name: 'expand', in: 'query', required: false });
  deployed.paths['/v1/events/{id}'].get.responses[404] = {};
  assert.deepEqual(compare(contract(), deployed).problems, []);
});

test('a renamed path parameter is the same route', () => {
  const deployed = contract();
  deployed.paths['/v1/events/{eventId}'] = deployed.paths['/v1/events/{id}'];
  delete deployed.paths['/v1/events/{id}'];
  assert.deepEqual(compare(contract(), deployed).problems, []);
});

test('a missing operation is reported with its real path', () => {
  const deployed = contract();
  delete deployed.paths['/v1/tickets/{code}/email'];
  assert.deepEqual(compare(contract(), deployed).problems, ['POST /v1/tickets/{code}/email: missing from the deployed API']);
});

test('new required parameters, body fields and removed success statuses are reported', () => {
  const deployed = contract();
  deployed.paths['/v1/events/{id}'].get.parameters.push({ name: 'tenant', in: 'query', required: true });
  deployed.components.schemas.UpdateEvent.required.push('timezone');
  deployed.paths['/v1/tickets/{code}/email'].post.responses = { 200: {} };
  assert.deepEqual(compare(contract(), deployed).problems, [
    'GET /v1/events/{id}: now requires query parameter tenant',
    'PATCH /v1/events/{id}: request body now requires "timezone"',
    'POST /v1/tickets/{code}/email: no longer answers 202',
  ]);
});

test('a newly required request body is reported', () => {
  const deployed = contract();
  deployed.paths['/v1/tickets/{code}/email'].post.requestBody = { required: true, content: {} };
  assert.deepEqual(compare(contract(), deployed).problems, ['POST /v1/tickets/{code}/email: now requires a request body']);
});

// Audit 2026-12-11 (P2): the release that sent currentPassword before production accepted it.
test('a request-body field the deployed API does not know is reported', () => {
  const withFields = (fields) => {
    const c = contract();
    c.paths['/v1/me/password'] = {
      post: { requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/SetPassword' } } } }, responses: { 204: {} } },
    };
    c.components.schemas.SetPassword = { type: 'object', required: ['password'], properties: Object.fromEntries(fields.map((f) => [f, { type: 'string' }])) };
    return c;
  };
  const pinned = withFields(['password', 'currentPassword', 'captchaToken']);
  const deployed = withFields(['password']);
  assert.deepEqual(compare(pinned, deployed).problems, [
    'POST /v1/me/password: request body field "currentPassword" is unknown to the deployed API',
    'POST /v1/me/password: request body field "captchaToken" is unknown to the deployed API',
  ]);
  // The other way round (the API knows more fields than the website) is fine.
  assert.deepEqual(compare(deployed, pinned).problems, []);
});
