import { defineConfig } from 'vitest/config';
export default defineConfig({test:{environment:'node',include:['apps/frontend/src/components/launches/channel.reconnect.spec.ts'],maxWorkers:1,minWorkers:1}});
