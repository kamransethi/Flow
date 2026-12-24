import {
  registerDoctorCheck,
  runAllDoctorChecks,
  __resetDoctorChecksForTest,
} from "../../services/doctorChecks";

beforeEach(() => __resetDoctorChecksForTest());

describe("doctorChecks registry", () => {
  it("runs every registered check and returns its result attached", async () => {
    registerDoctorCheck({
      id: "a",
      label: "Check A",
      description: "Describes check A",
      priority: 1,
      run: async () => ({ status: "pass", detail: "ok" }),
    });
    registerDoctorCheck({
      id: "b",
      label: "Check B",
      description: "Describes check B",
      priority: 2,
      run: async () => ({ status: "fail", detail: "bad", fixHint: "fix it" }),
    });

    const results = await runAllDoctorChecks();

    expect(results).toEqual([
      {
        id: "a",
        label: "Check A",
        description: "Describes check A",
        priority: 1,
        run: expect.any(Function),
        result: { status: "pass", detail: "ok" },
      },
      {
        id: "b",
        label: "Check B",
        description: "Describes check B",
        priority: 2,
        run: expect.any(Function),
        result: { status: "fail", detail: "bad", fixHint: "fix it" },
      },
    ]);
  });

  it("reports a check whose run() rejects as 'fail' instead of throwing", async () => {
    registerDoctorCheck({
      id: "throws",
      label: "Throws",
      description: "Throws on run",
      priority: 1,
      run: async () => {
        throw new Error("boom");
      },
    });

    const results = await runAllDoctorChecks();

    expect(results).toHaveLength(1);
    expect(results[0].result.status).toBe("fail");
    expect(results[0].result.detail).toContain("boom");
  });

  it("throws at registration time on a duplicate id", () => {
    registerDoctorCheck({
      id: "dup",
      label: "First",
      description: "First check",
      priority: 1,
      run: async () => ({ status: "pass", detail: "" }),
    });
    expect(() =>
      registerDoctorCheck({
        id: "dup",
        label: "Second",
        description: "Second check",
        priority: 2,
        run: async () => ({ status: "pass", detail: "" }),
      }),
    ).toThrow(/dup/);
  });

  it("returns an empty list when nothing is registered", async () => {
    expect(await runAllDoctorChecks()).toEqual([]);
  });

  it("returns results sorted by ascending priority, regardless of registration order", async () => {
    registerDoctorCheck({
      id: "low-priority",
      label: "Low priority",
      description: "Registered first, but should sort last",
      priority: 9,
      run: async () => ({ status: "pass", detail: "ok" }),
    });
    registerDoctorCheck({
      id: "high-priority",
      label: "High priority",
      description: "Registered second, but should sort first",
      priority: 1,
      run: async () => ({ status: "pass", detail: "ok" }),
    });

    const results = await runAllDoctorChecks();

    expect(results.map((r) => r.id)).toEqual(["high-priority", "low-priority"]);
  });
});
