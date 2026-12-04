import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Fake values so tests never need a real .env or database.
    env: {
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://localhost:27017/test",
      API_KEY_PEPPER: "test-pepper-test-pepper-test-pepper",
    },
  },
});
