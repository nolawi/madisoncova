/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';
export default getViteConfig({
  test: {
    include: ['tests/**/*.test.{ts,js}'],
    // `npm run coverage` (CI web-checks): src/lib coverage may not drop below these floors (issue #117).
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts'],
      reporter: ['text-summary', 'text'],
      thresholds: { lines: 97, functions: 96, branches: 71, statements: 94 },
    },
  },
});
