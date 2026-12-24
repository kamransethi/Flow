import { runCli } from "./program";
import { runMcpServer } from "./mcp";

const argv = process.argv.slice(2);

const finish = (promise: Promise<number>) => {
  void promise.then((code) => {
    process.exitCode = code;
  });
};

if (argv[0] === "mcp") {
  if (argv.includes("--help") || argv.includes("-h")) {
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
        env: process.env,
      }),
    );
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
