const net = require("net");
const path = require("path");
const { spawn } = require("child_process");
const { tmpDir } = require("../helpers");

const SERVER = path.join(__dirname, "..", "..", "server.js");
const EXIT_TIMEOUT_MS = 10000;

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const spawnServer = (extraEnv = {}) => {
  const env = { ...process.env, ...extraEnv };
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete env[name];
  }
  return spawn(process.execPath, [SERVER], {
    cwd: tmpDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
};

const startServer = async (extraEnv = {}) => {
  const port = await freePort();
  const child = spawnServer({ ...extraEnv, PORT: String(port) });
  await new Promise((resolve, reject) => {
    let out = "";
    child.stdout.on("data", (d) => {
      out += d;
      if (out.includes("Admin panel")) resolve();
    });
    child.on("exit", (code) => reject(new Error(`server exited with ${code}`)));
  });
  return {
    port,
    base: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        child.once("exit", resolve);
        child.kill();
      }),
  };
};

const exitOf = (extraEnv = {}) =>
  new Promise((resolve) => {
    const child = spawnServer({ ...extraEnv, PORT: "0" });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: "still running", stderr });
    }, EXIT_TIMEOUT_MS);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });

module.exports = { freePort, spawnServer, startServer, exitOf };
