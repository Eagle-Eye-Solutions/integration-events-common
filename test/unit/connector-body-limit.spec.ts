import supertest from 'supertest';
import {ApplicationConfig} from '../../src/types';

jest.mock('../../src/handlers');

const appConfig = {
  platformConfig: {
    platform: 'GCP',
    projectId: 'some-project',
    internalMessagesTopicName: 'internal-messages-topic',
    cdpDeadLetterQueue: 'internal-messages-dlq-topic',
    pubSubAuthenticatedPushServiceAccount: 'fake@example.org',
    pubSubAuthenticatedPushAudience: 'https://example.org/internal',
  },
  configPlatform: 'GENERIC',
  configUrl: 'https://example.org/api',
  routes: {
    internal: {
      path: '/internal',
      getInternalMessageFromRequest: jest.fn(),
      handlers: {},
    },
  },
  appMetadata: {name: 'app', version: 'v', tagline: 't'},
  handlePermanentMessageDeliveryFailure: jest.fn(),
  traceIdName: 'x-ees-connector-trace-id',
  includeTraceIdInHttpResponseHeaders: true,
} as unknown as ApplicationConfig;

// A JSON body of roughly `kb` kilobytes.
const jsonBody = (kb: number) => ({data: 'x'.repeat(kb * 1024)});

async function appWithBodyLimit(limit?: string) {
  jest.resetModules();
  if (limit === undefined) {
    delete process.env.JSON_BODY_LIMIT;
  } else {
    process.env.JSON_BODY_LIMIT = limit;
  }
  const {connector} = await import('../../src/connector');
  return connector(appConfig);
}

// No route matches the path: a body that gets past the parser ends in 404, a
// body the parser rejects ends in 413 - without needing any handler.
describe('connector JSON body limit', () => {
  afterEach(() => {
    delete process.env.JSON_BODY_LIMIT;
  });

  it('accepts bodies well over Express’s 100kb default (real AIR events reach ~250kb)', async () => {
    const app = await appWithBodyLimit();

    const response = await supertest(app).post('/nowhere').send(jsonBody(300));

    expect(response.status).toBe(404);
  });

  it('still rejects bodies over the configured limit with 413', async () => {
    const app = await appWithBodyLimit('200kb');

    const accepted = await supertest(app).post('/nowhere').send(jsonBody(150));
    const rejected = await supertest(app).post('/nowhere').send(jsonBody(300));

    expect(accepted.status).toBe(404);
    expect(rejected.status).toBe(413);
  });
});
