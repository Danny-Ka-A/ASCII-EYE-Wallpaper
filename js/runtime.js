(function (global) {
  "use strict";

  var defaults = {
    accent: "#b81f2a",
    cols: 340,
    eyeScale: 0.95,
    opacity: 0.92,
    clock: true,
    date: true,
    fps: 165,
    settingsVersion: 2,
    audio: true,
    clickThrough: false
  };

  function storageKey(mode) {
    return mode === "overlay" ? "ascii-eye-overlay" : "ascii-eye-wallpaper";
  }

  function loadSettings(mode) {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(storageKey(mode)) || "{}"); } catch (e) { saved = {}; }
    var base = {};
    Object.keys(defaults).forEach(function (k) { base[k] = defaults[k]; });
    if (mode === "overlay") {
      base.cols = 220;
      base.eyeScale = 0.9;
      base.fps = 165;
    }
    var out = {};
    Object.keys(base).forEach(function (k) {
      out[k] = saved[k] === undefined ? base[k] : saved[k];
    });
    if (saved.settingsVersion !== 2) {
      out.fps = base.fps;
      out.cols = Math.max(Number(out.cols) || base.cols, base.cols);
      out.settingsVersion = 2;
    }
    return out;
  }

  function saveSettings(mode, s) {
    localStorage.setItem(storageKey(mode), JSON.stringify(s));
  }

  function hexToRgb(hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length !== 6) return [0.72, 0.12, 0.16];
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255
    ];
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function boot(options) {
    var mode = options.mode;
    var canvas = document.getElementById("stage");
    var settings = loadSettings(mode);
    var eye = global.AsciiEye.create(canvas, {
      cols: settings.cols,
      eyeScale: settings.eyeScale,
      accent: hexToRgb(settings.accent),
      transparent: mode === "overlay"
    });

    var clockEl = document.getElementById("clock");
    var timeEl = document.getElementById("clock-time");
    var secEl = document.getElementById("clock-sec");
    var dateEl = document.getElementById("clock-date");
    var panel = document.getElementById("settings-form");
    var last = performance.now();
    var lastDraw = 0;
    var paused = false;
    var pointerDown = false;
    var audioLevel = 0;
    var audioBass = 0;

    function applySettings() {
      eye.setCols(Number(settings.cols));
      eye.setEyeScale(Number(settings.eyeScale));
      eye.setAccent(hexToRgb(settings.accent));
      clockEl.hidden = !settings.clock;
      dateEl.hidden = !settings.date;
      document.documentElement.style.setProperty("--accent", settings.accent);
      if (global.overlayHost) {
        global.overlayHost.setOpacity(Number(settings.opacity));
        global.overlayHost.setClickThrough(!!settings.clickThrough);
      }
      saveSettings(mode, settings);
      syncForm();
      layoutClock();
    }

    function syncForm() {
      var form = document.getElementById("settings-form");
      if (!form) return;
      form.accent.value = settings.accent;
      form.cols.value = settings.cols;
      form.eyeScale.value = settings.eyeScale;
      form.opacity.value = settings.opacity;
      form.fps.value = String(settings.fps);
      form.clock.checked = !!settings.clock;
      form.date.checked = !!settings.date;
      form.audio.checked = !!settings.audio;
      if (form.clickThrough) form.clickThrough.checked = !!settings.clickThrough;
      document.getElementById("cols-val").textContent = String(settings.cols);
      document.getElementById("scale-val").textContent = Number(settings.eyeScale).toFixed(2);
      var opacityVal = document.getElementById("opacity-val");
      if (opacityVal) opacityVal.textContent = Number(settings.opacity).toFixed(2);
    }

    function layoutClock() {
      if (!settings.clock) {
        eye.setEyeShift(0, 0);
        return;
      }
      var minSide = Math.min(window.innerWidth, window.innerHeight);
      var scale = Math.max(0.52, Math.min(1, minSide / 680));
      clockEl.style.transform = "scale(" + scale.toFixed(3) + ")";
      clockEl.style.transformOrigin = "top right";
      var box = clockEl.getBoundingClientRect();
      var center = eye.eyeCenter();
      var eyeTop = center.y - center.r * 1.15;
      var overlaps = box.left < center.x + center.r * 1.2 && box.bottom + 8 > eyeTop;
      var shift = overlaps ? Math.max(0, box.bottom + 10 - eyeTop) : 0;
      var maxShift = Math.max(0, window.innerHeight - (center.y + center.r * 1.2) - 8);
      eye.setEyeShift(0, Math.min(shift, maxShift));
    }

    function tickClock() {
      var now = new Date();
      timeEl.textContent = pad(now.getHours()) + ":" + pad(now.getMinutes());
      timeEl.id = "clock-time";
      secEl.textContent = pad(now.getSeconds());
      secEl.classList.remove("pulse");
      void secEl.offsetWidth;
      secEl.classList.add("pulse");
      var days = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
      dateEl.textContent = days[now.getDay()] + "  " + pad(now.getDate()) + "." + pad(now.getMonth() + 1);
    }

    function pointer(x, y) {
      eye.setCursor(x, y);
    }

    window.addEventListener("pointermove", function (e) {
      if (mode === "overlay" && global.overlayHost) return;
      pointer(e.clientX, e.clientY);
    });
    window.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest("#settings-form, #gear, #chrome, #winbtns")) return;
      pointerDown = true;
      eye.pulse();
    });
    window.addEventListener("pointerup", function () { pointerDown = false; });
    window.addEventListener("resize", function () {
      eye.resize();
      layoutClock();
    });

    if (global.overlayHost) {
      global.overlayHost.onCursor(function (p) {
        pointer(p.x, p.y);
        if (p.click) eye.pulse();
      });
      global.overlayHost.onAudio(function (a) {
        audioLevel = a.level;
        audioBass = a.bass;
      });
    }

    window.wallpaperPropertyListener = {
      applyUserProperties: function (props) {
        if (props.accent && props.accent.value) {
          var parts = props.accent.value.split(" ").map(Number);
          settings.accent = "#" + parts.map(function (v) {
            var n = Math.round(v * 255).toString(16);
            return n.length < 2 ? "0" + n : n;
          }).join("");
        }
        if (props.cols) settings.cols = Number(props.cols.value);
        if (props.eyescale) settings.eyeScale = Number(props.eyescale.value);
        if (props.clock) settings.clock = !!props.clock.value;
        if (props.showdate) settings.date = !!props.showdate.value;
        if (props.fps) settings.fps = Number(props.fps.value);
        if (props.audioreactive) settings.audio = !!props.audioreactive.value;
        applySettings();
      },
      setPaused: function (isPaused) {
        paused = !!isPaused;
      }
    };

    if (window.wallpaperRegisterAudioListener) {
      window.wallpaperRegisterAudioListener(function (arr) {
        if (!settings.audio || !arr) return;
        var bass = 0;
        var mid = 0;
        for (var i = 0; i < 8; i++) bass += arr[i] + (arr[i + 64] || 0);
        for (var j = 8; j < 32; j++) mid += arr[j] + (arr[j + 64] || 0);
        audioBass = Math.min(1.4, bass / 10);
        audioLevel = Math.min(1.4, (bass + mid) / 28);
      });
    }

    var form = document.getElementById("settings-form");
    form.addEventListener("input", function () {
      settings.accent = form.accent.value;
      settings.cols = Number(form.cols.value);
      settings.eyeScale = Number(form.eyeScale.value);
      settings.opacity = Number(form.opacity.value);
      settings.fps = Number(form.fps.value);
      settings.clock = form.clock.checked;
      settings.date = form.date.checked;
      settings.audio = form.audio.checked;
      if (form.clickThrough) settings.clickThrough = form.clickThrough.checked;
      applySettings();
    });

    applySettings();
    tickClock();
    setInterval(tickClock, 1000);
    eye.resize();

    function frame(now) {
      requestAnimationFrame(frame);
      if (paused || document.hidden) return;
      var targetFps = Math.max(30, Number(settings.fps) || 165);
      if (targetFps < 150) {
        var minDelta = 1000 / targetFps;
        if (now - lastDraw < minDelta - 0.5) return;
      }
      var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      lastDraw = now;
      if (settings.audio) eye.setAudio(audioLevel, audioBass);
      else eye.setAudio(0, 0);
      eye.frame(dt, now / 1000);
    }
    requestAnimationFrame(frame);

    return { eye: eye, settings: settings };
  }

  global.AsciiRuntime = { boot: boot, loadSettings: loadSettings };
})(window);
