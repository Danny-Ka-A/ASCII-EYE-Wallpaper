const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, screen, session, desktopCapturer, powerMonitor } = require("electron");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");

const wallpaperMode = process.argv.includes("--wallpaper");
app.commandLine.appendSwitch("enable-transparent-visuals");
let win = null;
let tray = null;
let watch = null;
let settingsOpen = false;
let overlayOpacity = 0.92;
let lastClick = 0;
let audioProc = null;
let senseProc = null;
let lastMedia = "";
let lastTyping = false;

function rootDir() {
  return path.join(__dirname, "..");
}

function nativePath() {
  if (process.platform === "darwin") {
    const arch = process.arch === "arm64" ? "arm64" : "x64";
    const named = path.join(rootDir(), "native", "DesktopWatch-" + arch);
    if (fs.existsSync(named)) return named;
    return path.join(rootDir(), "native", "DesktopWatch");
  }
  return path.join(rootDir(), "native", "DesktopWatch.exe");
}

function ensureNative() {
  const exe = nativePath();
  if (fs.existsSync(exe)) return exe;
  const built = spawnSync(process.execPath, [path.join(rootDir(), "scripts", "build-native.js")], {
    encoding: "utf8",
    env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: "1" })
  });
  if (built.status !== 0 || !fs.existsSync(exe)) {
    const fallback = process.platform === "win32"
      ? spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(rootDir(), "scripts", "build-native.ps1")], { encoding: "utf8" })
      : spawnSync("bash", [path.join(rootDir(), "scripts", "build-native-mac.sh")], { encoding: "utf8" });
    if (fallback.status !== 0 || !fs.existsSync(exe)) {
      throw new Error(fallback.stderr || built.stderr || fallback.stdout || built.stdout || "DesktopWatch build failed");
    }
  }
  return exe;
}

function createWindow() {
  const display = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    width: wallpaperMode ? display.width : 760,
    height: wallpaperMode ? display.height : 620,
    x: wallpaperMode ? display.x : display.x + display.width - 800,
    y: wallpaperMode ? display.y : display.y + 40,
    frame: wallpaperMode,
    transparent: false,
    backgroundColor: "#050406",
    opacity: wallpaperMode ? 1 : 0.92,
    alwaysOnTop: !wallpaperMode,
    resizable: true,
    hasShadow: false,
    skipTaskbar: false,
    fullscreen: wallpaperMode,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  if (!wallpaperMode) {
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  win.loadFile(path.join(rootDir(), wallpaperMode ? "index.html" : "overlay.html"));
  win.on("closed", function () { win = null; });
  if (!wallpaperMode) {
    win.on("focus", applyOverlayMode);
    win.on("blur", applyOverlayMode);
    win.on("show", applyOverlayMode);
  }
}

function overlayActive() {
  return !!(win && win.isFocused());
}

function applyOverlayMode() {
  if (!win || wallpaperMode) return;
  win.setOpacity(overlayOpacity);
  win.setIgnoreMouseEvents(!overlayActive(), { forward: true });
}

function setOverlayVisible(visible) {
  if (!win || wallpaperMode) return;
  if (visible) {
    win.show();
    win.focus();
    applyOverlayMode();
  } else if (win.isVisible()) {
    win.hide();
  }
}

function focusOverlay() {
  if (!win || wallpaperMode) return;
  setOverlayVisible(true);
}

function startWatch() {
  const exe = ensureNative();
  watch = spawn(exe, [], { stdio: ["ignore", "pipe", "pipe"] });
  let buf = "";
  watch.stdout.on("data", function (chunk) {
    buf += chunk.toString("utf8");
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    lines.forEach(function (line) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4 || !win) return;
      if (parts.length >= 5) {
        const typing = parts[4] === "1";
        if (typing !== lastTyping) {
          lastTyping = typing;
          sendSense(typing ? "type-on" : "type-off");
        }
      }
      if (wallpaperMode) return;
      const phys = { x: Number(parts[1]), y: Number(parts[2]) };
      const down = parts[3] === "1";
      const dip = process.platform === "win32" ? screen.screenToDipPoint(phys) : phys;
      const bounds = win.getContentBounds();
      const click = down && Date.now() - lastClick > 280;
      if (down) lastClick = Date.now();
      if (!settingsOpen) {
        win.webContents.send("overlay-cursor", {
          x: dip.x - bounds.x,
          y: dip.y - bounds.y,
          click: click && down
        });
      }
    });
  });
}

function startAudio() {
  session.defaultSession.setPermissionRequestHandler(function (_wc, permission, callback) {
    callback(permission === "media" || permission === "display-capture" || permission === "mediaKeySystem");
  });
  session.defaultSession.setDisplayMediaRequestHandler(function (_request, callback) {
    desktopCapturer.getSources({ types: ["screen"] }).then(function (sources) {
      callback({ video: sources[0], audio: "loopback" });
    }).catch(function () {
      callback({});
    });
  });
}

function sendSense(type) {
  if (win) win.webContents.send("overlay-sense", { type: type });
}

function startSense() {
  const mac = process.platform === "darwin";
  const script = path.join(rootDir(), "scripts", mac ? "system-sense-mac.sh" : "system-sense.ps1");
  if (!fs.existsSync(script)) return;
  senseProc = mac
    ? spawn("bash", [script], { stdio: ["ignore", "pipe", "pipe"] })
    : spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
  let buf = "";
  senseProc.stdout.on("data", function (chunk) {
    buf += chunk.toString("utf8");
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    lines.forEach(function (line) {
      const text = line.trim();
      if (text === "mute 1") sendSense("mute");
      else if (text === "track") sendSense("track");
      else if (text.indexOf("media ") === 0) {
        const status = text.slice(6);
        if (lastMedia === "playing" && (status === "paused" || status === "stopped")) sendSense("pause");
        else if ((lastMedia === "paused" || lastMedia === "stopped") && status === "playing") sendSense("resume");
        lastMedia = status;
      }
    });
  });
}

function loginArgs() {
  const args = [];
  if (!app.isPackaged) args.push(path.resolve(rootDir()));
  if (wallpaperMode) args.push("--wallpaper");
  return args;
}

function applyAutostart(enabled) {
  app.setLoginItemSettings({
    openAtLogin: !!enabled,
    path: process.execPath,
    args: loginArgs()
  });
}

function buildTray() {
  if (wallpaperMode) return;
  const icon = nativeImage.createFromDataURL("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAOFSURBVFhH1VdPSJRBFN9bfn/Wz/1219Vd/5ay9OdgQSEIkRAdqoN0MCECCaI/h+rgYaGDFUh0KIMkqQyKILtIkIeUKAs0CQxDMC1KhSSJgo4dp/mNM7Mz336ru+166MGP3X3z5v3evHnvDRv4b8U1gs1hy9qngi9tjERNsyJk2Kddw37umjbJhpBpTYZMO+Vscur41sLEcZyykGFdok7/+BGuDasfgXNX+QvS6hrWb3/nuQGBh0qsDu4yd3HNYOe/ndofyCJ3vb6A3M9JoaAH6uUU2QVpL+bJvUAhc6pMQcEUeufrAYdzTLOJU+qCFPltKjZoqz7llGlhfZ5H6neVuqTFiUjscVxfu2zIyAIlT/kZAvW2Q9rDFaQ3voWM1G5jGGtuJRNtRyVe7z0g1+4kGsixSCVJBh1ff6uw+jn1qmCCeY1ay6KkL96gkc713SY/Fz6TX8tL5NvYK7I4PMw+8Rv4dG+AvNl/WAvmkFuu+QVoMa5w6tVp5zXoKq+RToCZyz2S5Mf8LJlsP66tjx88QpYnxrVA1PWeinoSs4Iah7wGPCzqgpf8442b0jEw0dYh165XbibParay77gGkR1gYWhI2gHXKuu1AOSEDBt2m1DuCIa0TS93tmjkS6MjTA/SJK0Nu8QkMbrvSXWS6b88HtTskRnVH65VBmFYF1gA7JXjShSbumHqzDnNIWoA+hTNEsgFTkUSTD9zJX1VwIeL3Zq/k9GEDECOZ6RCKNFS6gakVXX4lacVJ6YnkAHc4h0yf3dAs3/rqZU2N5YOgHYeC4C9elwJqJUPIO3CIe4Y3QD9/UQjORGOk6u0wPB7tLGJrMxMS9vvU++YTvh5VJX0FGKwkwXARrASQLVVytpHbHyxfTdrN+EYAaE2xDoAos8PHmrkIlAA5BlzgRY/CwBCFYvqIiI9G63SCN6f72KOQYBWnKXdgTvHpzg5PtGyaoDoKhxK9Y+pWxsIlHD67O8AAsEg6Y7VkWHebqhsFCeIBBAcJqIgRd/jvr3EAhnvAYaCn6EKBCNmP0YtKlqgMxKXa9lIVaD1OXVaEJWfcdFh2NOcUpdcslAM+J5eyFqvYnHgeQX9hBoOZm4sHHhxtcrPJjCiG4oaBMjx6nKK3ASz2s9Z/rD6czq5n/AxPZbpdH3QA8ytWXD5CH+yBzHBvEQZYP8f+ZzfCOH/HVLsP6MC6PNLdSDwFxrvXnAqMFTWAAAAAElFTkSuQmCC");
  tray = new Tray(icon);
  const menu = Menu.buildFromTemplate([
    { label: "Показать оверлей", click: function () { focusOverlay(); } },
    { label: "Скрыть оверлей", click: function () { setOverlayVisible(false); } },
    {
      label: "Настройки",
      click: function () {
        if (!win) return;
        focusOverlay();
        settingsOpen = true;
        applyOverlayMode();
        win.webContents.send("overlay-open-settings");
      }
    },
    {
      label: process.platform === "darwin" ? "Запускать при входе" : "Запускать с Windows",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: function (item) { applyAutostart(item.checked); }
    },
    { type: "separator" },
    { label: "Выход", click: function () { app.quit(); } }
  ]);
  tray.setToolTip("ASCII Eye");
  tray.setContextMenu(menu);
  tray.on("click", function () {
    if (!win) return;
    focusOverlay();
    settingsOpen = true;
    applyOverlayMode();
    win.webContents.send("overlay-open-settings");
  });
}

app.whenReady().then(function () {
  startAudio();
  createWindow();
  applyOverlayMode();
  startWatch();
  startSense();
  powerMonitor.on("lock-screen", function () { sendSense("lock"); });
  powerMonitor.on("unlock-screen", function () { sendSense("unlock"); });
  buildTray();
  if (!wallpaperMode) applyAutostart(true);
});

ipcMain.on("overlay-opacity", function (_e, value) {
  overlayOpacity = Math.max(0.35, Math.min(1, Number(value) || 1));
  applyOverlayMode();
});

ipcMain.on("overlay-settings-open", function (_e, value) {
  settingsOpen = !!value;
  if (settingsOpen) focusOverlay();
  else applyOverlayMode();
});

ipcMain.on("overlay-minimize", function () {
  if (win && !wallpaperMode) win.minimize();
});

ipcMain.on("overlay-close", function () {
  app.quit();
});

function stopHelpers() {
  if (watch) watch.kill();
  if (senseProc) senseProc.kill();
}

app.on("activate", function () {
  if (!win) {
    createWindow();
    applyOverlayMode();
  }
});

app.on("window-all-closed", function () {
  stopHelpers();
  app.quit();
});

app.on("before-quit", function () {
  stopHelpers();
});
