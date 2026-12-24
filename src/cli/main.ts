import * as fs from "fs";
import * as path from "path";
import { runCli } from "./program";
import { parseMcpArgs, runMcpServer } from "./mcp";

const argv = process.argv.slice(2);

const finish = (promise: Promise<number>) => {
  void promise.then((code) => {
    process.exitCode = code;
  });
};

if (argv[0] === "mcp") {
  const mcpArgs = parseMcpArgs(argv.slice(1));
  if (mcpArgs.error) {
    process.stderr.write(`Error: ${mcpArgs.error}\n`);
    process.exitCode = 1;
  } else if (mcpArgs.help) {
    finish(
      runCli(["help", "mcp"], {
        stdout: (text) => {
          process.stdout.write(text);
        },
        stderr: (text) => {
          process.stderr.write(text);
        },
        cwd: process.cwd(),
        env: process.env,
      }),
    );
  } else {
    let env = process.env;
    if (mcpArgs.workspace !== undefined) {
      const abs = path.resolve(process.cwd(), mcpArgs.workspace);
      let isDir = false;
      try {
        isDir = fs.statSync(abs).isDirectory();
      } catch {
        // Missing or unreadable workspace is reported just below.
      }
      if (!isDir) {
        process.stderr.write(`Error: Workspace not found: ${abs}\n`);
        process.exitCode = 1;
      } else {
        env = { ...process.env, FLOW_WORKSPACE_PATH: abs };
      }
    }
    if (!process.exitCode) {
      finish(
        runMcpServer({
          stdin: process.stdin,
          stdout: (line) => {
            process.stdout.write(line);
          },
          stderr: (text) => {
            process.stderr.write(text);
          },
          cwd: process.cwd(),
          env,
        }),
      );
    }
  }
} else {
  finish(
    runCli(argv, {
      stdout: (text) => {
        process.stdout.write(text);
      },
      stderr: (text) => {
        process.stderr.write(text);
      },
      cwd: process.cwd(),
      env: process.env,
      readStdin: async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of process.stdin) {
          chunks.push(
            Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)),
          );
        }
        return Buffer.concat(chunks).toString("utf8");
      },
    }),
  );
}
