import { createApp } from './app.js';
import { env } from './env.js';

const port = env().PORT;
createApp().listen(port, () => {
  console.log(`⚓ SafeShip API on http://localhost:${port}/api/health`);
});
