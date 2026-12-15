import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', include: ['rules-test/**/*.check.mjs'], testTimeout: 20000 } });
