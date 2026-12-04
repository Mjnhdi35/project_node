import { createConfig } from '@project-node/eslint-config';

export default createConfig({
  env: ['browser', 'node'],
  ignores: ['next-env.d.ts'],
});
