import { configDefaults, defineConfig } from 'vitest/config';

// desktop/editor/ and the packaged app in dist/ hold generated copies of the source tree, tests included.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, 'desktop/**', 'dist/**'] } });
