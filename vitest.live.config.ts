import { defineConfig } from "vitest/config";

// Tests against a running labtrack-api (they need LABTRACK_API_URL, LABTRACK_READ_KEY and LABTRACK_WRITE_KEY):
//   npm run test:live
// jsdom only because the client of the app reads `location` for relative addresses; the requests are real ones.
export default defineConfig({
  test: {
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost:5173/" } },
    include: ["tests/live/**/*.live.ts"],
    testTimeout: 60_000,
  },
});
