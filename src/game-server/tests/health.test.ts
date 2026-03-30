import request from "supertest";
import { httpServer, tickLoop } from "../src/index";

afterAll((done) => {
  tickLoop.stop();
  httpServer.close(done);
});

describe("GET /health", () => {
  it("returns 200 with status ok", async () => {
    const res = await request(httpServer).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});
