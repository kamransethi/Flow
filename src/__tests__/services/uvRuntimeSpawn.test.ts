/** @jest-environment node */
/**
 * Spawn options of the shared process helpers: no console window flashes on
 * Windows when Flow runs uv, Python or a probe from the extension host.
 */
import { EventEmitter } from "events";
import { spawn, spawnSync } from "child_process";
import { captureProcess, commandResolves } from "../../services/uvRuntime";

jest.mock("child_process");

const mockedSpawn = spawn as jest.MockedFunction<typeof spawn>;
const mockedSpawnSync = spawnSync as jest.MockedFunction<typeof spawnSync>;

function fakeChild() {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  setTimeout(() => child.emit("close", 0), 0);
  return child;
}

describe("windowsHide", () => {
  it("captureProcess spawns with windowsHide and no shell", async () => {
    mockedSpawn.mockImplementation(() => fakeChild() as never);
    await captureProcess("uv.exe", ["--version"]);
    const options = mockedSpawn.mock.calls[0][2] as { shell?: boolean };
    expect(options).toMatchObject({ windowsHide: true });
    expect(options.shell).toBeUndefined();
  });

  it("commandResolves hides the window too", () => {
    mockedSpawnSync.mockReturnValue({ status: 0 } as never);
    expect(commandResolves("uv.exe")).toBe(true);
    expect(mockedSpawnSync.mock.calls[0][2]).toMatchObject({
      windowsHide: true,
    });
  });
});
