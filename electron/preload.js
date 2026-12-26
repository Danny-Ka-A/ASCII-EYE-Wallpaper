const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("overlayHost", {
  setOpacity: function (value) {
    ipcRenderer.send("overlay-opacity", value);
  },
  setClickThrough: function (value) {
    ipcRenderer.send("overlay-click-through", value);
  },
  setSettingsOpen: function (value) {
    ipcRenderer.send("overlay-settings-open", !!value);
  },
  onClickThrough: function (cb) {
    ipcRenderer.on("overlay-click-through-changed", function (_event, value) {
      cb(!!value);
    });
  },
  onOpenSettings: function (cb) {
    ipcRenderer.on("overlay-open-settings", function () {
      cb();
    });
  },
  minimize: function () {
    ipcRenderer.send("overlay-minimize");
  },
  close: function () {
    ipcRenderer.send("overlay-close");
  },
  onCursor: function (cb) {
    ipcRenderer.on("overlay-cursor", function (_event, payload) {
      cb(payload);
    });
  },
  onAudio: function (cb) {
    ipcRenderer.on("overlay-audio", function (_event, payload) {
      cb(payload);
    });
  },
  onSense: function (cb) {
    ipcRenderer.on("overlay-sense", function (_event, payload) {
      cb(payload);
    });
  }
});
