import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    // In CI, name every test, to show which platform-specific ones ran and which were skipped.
    reporters: process.env['CI'] ? ['verbose', 'github-actions'] : ['default'],
  },
});
