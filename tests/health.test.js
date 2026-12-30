const request = require("supertest");
const app = require("../app");

describe("Health endpoint", () => {
  test("returns API status", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  test("unknown route returns 404", async () => {
    const response = await request(app).get("/not-a-route");
    expect(response.status).toBe(404);
  });
});
