import {cleanEnv, num, str} from 'envalid';
import {debugLevels} from './types';

const DEFAULT_CONFIG_API_RESPONSE_TTL_MS = 600000; // 10 minutes

// Express's own default is 100kb, which real AIR events exceed (a wallet with
// many accounts, a large basket) and which are then rejected with a 413
// before reaching any handler. The larger limits below are applied only to
// the two routes that carry whole events; every other route keeps Express's
// default. The internal route needs headroom over the AIR one because
// Pub/Sub pushes the event back wrapped in base64 (about a third larger);
// 15mb covers Pub/Sub's 10mb maximum message size once encoded.
const DEFAULT_EE_AIR_EVENT_BODY_LIMIT = '5mb';
const DEFAULT_INTERNAL_MESSAGE_BODY_LIMIT = '15mb';

const env = cleanEnv(process.env, {
  LOG_LEVEL: str({choices: debugLevels, default: 'info'}),
  CONFIG_API_RESPONSE_TTL_MS: num({
    default: DEFAULT_CONFIG_API_RESPONSE_TTL_MS,
  }),
  EE_AIR_EVENT_BODY_LIMIT: str({default: DEFAULT_EE_AIR_EVENT_BODY_LIMIT}),
  INTERNAL_MESSAGE_BODY_LIMIT: str({
    default: DEFAULT_INTERNAL_MESSAGE_BODY_LIMIT,
  }),
});

export {env};
export default env;
