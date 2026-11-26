import {cleanEnv, num, str} from 'envalid';
import {debugLevels} from './types';

const DEFAULT_CONFIG_API_RESPONSE_TTL_MS = 600000; // 10 minutes

// Express's own default is 100kb, which real AIR events exceed (a wallet with
// many accounts, a large basket) and which are then rejected with a 413
// before reaching any handler. 10mb is Pub/Sub's maximum message size.
const DEFAULT_JSON_BODY_LIMIT = '10mb';

const env = cleanEnv(process.env, {
  LOG_LEVEL: str({choices: debugLevels, default: 'info'}),
  CONFIG_API_RESPONSE_TTL_MS: num({
    default: DEFAULT_CONFIG_API_RESPONSE_TTL_MS,
  }),
  JSON_BODY_LIMIT: str({default: DEFAULT_JSON_BODY_LIMIT}),
});

export {env};
export default env;
