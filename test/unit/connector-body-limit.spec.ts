import supertest from 'supertest';
import {Request, Response} from 'express';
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

const ENV_VARS = ['EE_AIR_EVENT_BODY_LIMIT', 'INTERNAL_MESSAGE_BODY_LIMIT'];

async function appWithLimits(limits: Record<string, string> = {}) {
  jest.resetModules();
  for (const name of ENV_VARS) {
    delete process.env[name];
  }
  Object.assign(process.env, limits);
  const {connector} = await import('../../src/connector');
  // Handlers are mocked: reaching one means the body parser accepted the body.
  const mocked = await import('../../src/handlers');
  const reply = (_req: Request, res: Response) => {
    res.status(200).send({ok: true});
  };
  (mocked.handleEeAirOutboundRequest as jest.Mock).mockImplementation(reply);
  (mocked.handleCdpOutboundRequest as jest.Mock).mockImplementation(reply);
  (mocked.handleInternalMessage as jest.Mock).mockImplementation(reply);
  return connector(appConfig);
}

describe('connector JSON body limits', () => {
  afterEach(() => {
    for (const name of ENV_VARS) {
      delete process.env[name];
    }
  });

  describe('EE AIR event route (/out/<platform>/:connectorId)', () => {
    it('accepts bodies well over Express’s 100kb default (real events reach ~250kb)', async () => {
      const app = await appWithLimits();

      const response = await supertest(app)
        .post('/out/generic/some-connector')
        .send(jsonBody(300));

      expect(response.status).toBe(200);
    });

    it('rejects bodies over its own limit with 413', async () => {
      const app = await appWithLimits({EE_AIR_EVENT_BODY_LIMIT: '200kb'});

      const accepted = await supertest(app)
        .post('/out/generic/some-connector')
        .send(jsonBody(150));
      const rejected = await supertest(app)
        .post('/out/generic/some-connector')
        .send(jsonBody(300));

      expect(accepted.status).toBe(200);
      expect(rejected.status).toBe(413);
    });
  });

  describe('internal Pub/Sub route', () => {
    it('accepts the same event wrapped in base64 (a third larger)', async () => {
      const app = await appWithLimits();

      const response = await supertest(app)
        .post('/internal')
        .send(jsonBody(1500));

      expect(response.status).toBe(200);
    });

    it('rejects bodies over its own limit with 413', async () => {
      const app = await appWithLimits({INTERNAL_MESSAGE_BODY_LIMIT: '200kb'});

      const rejected = await supertest(app)
        .post('/internal')
        .send(jsonBody(300));

      expect(rejected.status).toBe(413);
    });

    it('has more headroom than the AIR route by default', async () => {
      const app = await appWithLimits();
      // ~6.4mb: over the AIR route's 5mb, under the internal route's 15mb
      const body = jsonBody(6500);

      const internal = await supertest(app).post('/internal').send(body);
      const air = await supertest(app)
        .post('/out/generic/some-connector')
        .send(body);

      expect(internal.status).toBe(200);
      expect(air.status).toBe(413);
    });
  });

  describe('every other route', () => {
    it('keeps Express’s 100kb default, so the larger limits are not exposed there', async () => {
      const app = await appWithLimits();

      const small = await supertest(app)
        .post('/in/generic/x')
        .send(jsonBody(50));
      const large = await supertest(app)
        .post('/in/generic/x')
        .send(jsonBody(300));

      expect(small.status).toBe(200);
      expect(large.status).toBe(413);
    });
  });
});
