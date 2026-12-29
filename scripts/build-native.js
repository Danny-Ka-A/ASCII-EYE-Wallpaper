const { spawnSync } = require("child_process");
const path = require("path");

const root = path.join(__dirname, "..");

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", shell: false });
  if (result.status !== 0) process.exit(result.status || 1);
}

if (process.platform === "win32") {
  run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "scripts", "build-native.ps1")]);
} else if (process.platform === "darwin") {
  run("bash", [path.join(root, "scripts", "build-native-mac.sh")]);
} else {
  console.error("Native watcher is only built for Windows and macOS.");
  process.exit(1);
}
