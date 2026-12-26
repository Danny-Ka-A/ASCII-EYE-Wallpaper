const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, screen, session, desktopCapturer } = require("electron");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");

const wallpaperMode = process.argv.includes("--wallpaper");
app.commandLine.appendSwitch("enable-transparent-visuals");
let win = null;
let tray = null;
let watch = null;
let hiddenForDesktop = false;
let seenAppFocus = false;
let clickThrough = false;
let lastClick = 0;
let audioProc = null;
let senseProc = null;
let lastMedia = "";

function rootDir() {
  return path.join(__dirname, "..");
}

function ensureNative() {
  const exe = path.join(rootDir(), "native", "DesktopWatch.exe");
  if (fs.existsSync(exe)) return exe;
  const script = path.join(rootDir(), "scripts", "build-native.ps1");
  const built = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], { encoding: "utf8" });
  if (built.status !== 0 || !fs.existsSync(exe)) {
    throw new Error(built.stderr || built.stdout || "DesktopWatch build failed");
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
}

function setOverlayVisible(visible) {
  if (!win || wallpaperMode) return;
  if (visible) {
    if (!win.isVisible()) win.showInactive();
  } else if (win.isVisible()) {
    win.hide();
  }
}

function startWatch() {
  if (wallpaperMode) return;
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
      const mode = parts[0];
      const phys = { x: Number(parts[1]), y: Number(parts[2]) };
      const down = parts[3] === "1";
      const dip = screen.screenToDipPoint(phys);
      const bounds = win.getContentBounds();
      const click = down && Date.now() - lastClick > 280;
      if (down) lastClick = Date.now();
      if (!clickThrough || true) {
        win.webContents.send("overlay-cursor", {
          x: dip.x - bounds.x,
          y: dip.y - bounds.y,
          click: click && down
        });
      }
      const desktop = mode === "desktop";
      if (!desktop) seenAppFocus = true;
      if (desktop && seenAppFocus && !hiddenForDesktop) {
        hiddenForDesktop = true;
        setOverlayVisible(false);
      } else if (!desktop && hiddenForDesktop) {
        hiddenForDesktop = false;
        setOverlayVisible(true);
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
  const script = path.join(rootDir(), "scripts", "system-sense.ps1");
  if (!fs.existsSync(script)) return;
  senseProc = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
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
  const icon = nativeImage.createFromDataURL("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
  tray = new Tray(icon);
  const menu = Menu.buildFromTemplate([
    { label: "Показать оверлей", click: function () { hiddenForDesktop = false; setOverlayVisible(true); } },
    { label: "Скрыть оверлей", click: function () { setOverlayVisible(false); } },
    {
      label: "Запускать с Windows",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: function (item) { applyAutostart(item.checked); }
    },
    { type: "separator" },
    { label: "Выход", click: function () { app.quit(); } }
  ]);
  tray.setToolTip("ASCII Eye");
  tray.setContextMenu(menu);
}

app.whenReady().then(function () {
  startAudio();
  createWindow();
  startWatch();
  startSense();
  buildTray();
  if (!wallpaperMode) applyAutostart(true);
});

ipcMain.on("overlay-opacity", function (_e, value) {
  if (win && !wallpaperMode) win.setOpacity(Math.max(0.35, Math.min(1, Number(value) || 1)));
});

ipcMain.on("overlay-click-through", function (_e, value) {
  clickThrough = !!value;
  if (win && !wallpaperMode) win.setIgnoreMouseEvents(clickThrough, { forward: true });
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

app.on("window-all-closed", function () {
  stopHelpers();
  app.quit();
});

app.on("before-quit", function () {
  stopHelpers();
});
