(function (global) {
  "use strict";

  var defaults = {
    accent: "#b81f2a",
    cols: 480,
    eyeScale: 0.95,
    opacity: 0.92,
    clock: true,
    date: true,
    fps: 165,
    settingsVersion: 8,
    audio: true,
    audioGain: 1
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
      base.cols = 360;
      base.eyeScale = 0.9;
      base.fps = 165;
    }
    var out = {};
    Object.keys(base).forEach(function (k) {
      out[k] = saved[k] === undefined ? base[k] : saved[k];
    });
    if (saved.settingsVersion !== 8) {
      out.fps = base.fps;
      out.cols = base.cols;
      out.audioGain = base.audioGain;
      out.settingsVersion = 8;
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
      transparent: mode === "overlay",
      copies: mode !== "overlay"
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
    var audioStream = null;
    var audioCtx = null;
    var analyser = null;
    var freqData = null;
    var waveData = null;
    var audioStarting = false;
    var engineAudio = false;
    var debugAudioUntil = 0;
    var uiOpen = false;

    function applySettings() {
      eye.setCols(Number(settings.cols));
      eye.setEyeScale(Number(settings.eyeScale));
      eye.setAccent(hexToRgb(settings.accent));
      eye.setAudioGain(settings.audioGain);
      if (settings.audio) startAudioCapture();
      else stopAudioCapture();
      if (clockEl) clockEl.hidden = true;
      if (dateEl) dateEl.hidden = !settings.date;
      document.documentElement.style.setProperty("--accent", settings.accent);
      if (global.overlayHost) {
        global.overlayHost.setOpacity(Number(settings.opacity));
      }
      saveSettings(mode, settings);
      syncForm();
      tickClock();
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
      if (form.audioGain) form.audioGain.value = settings.audioGain;
      var gainVal = document.getElementById("gain-val");
      if (gainVal) gainVal.textContent = Number(settings.audioGain).toFixed(2);
      document.getElementById("cols-val").textContent = String(settings.cols);
      document.getElementById("scale-val").textContent = Number(settings.eyeScale).toFixed(2);
      var opacityVal = document.getElementById("opacity-val");
      if (opacityVal) opacityVal.textContent = Number(settings.opacity).toFixed(2);
    }

    function layoutClock() {
      if (!settings.clock) {
        eye.setClock("", "", false);
        eye.setEyeShift(0, 0);
        return;
      }
      var box = eye.clockBox();
      var center = eye.eyeCenter();
      var eyeTop = center.y - center.r * 1.15;
      var overlaps = box.left < center.x + center.r * 1.2 && box.bottom + 8 > eyeTop;
      var shift = overlaps ? Math.max(0, box.bottom + 10 - eyeTop) : 0;
      var maxShift = Math.max(0, window.innerHeight - (center.y + center.r * 1.2) - 8);
      eye.setEyeShift(0, Math.min(shift, maxShift));
    }

    function tickClock() {
      var now = new Date();
      var days = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
      var time = pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
      var date = settings.date ? days[now.getDay()] + " " + pad(now.getDate()) + "." + pad(now.getMonth() + 1) : "";
      if (timeEl) timeEl.textContent = time;
      if (dateEl) dateEl.textContent = date;
      eye.setClock(time, date, !!settings.clock);
      layoutClock();
    }

    function setUiOpen(open) {
      uiOpen = !!open;
      if (panel) panel.hidden = !uiOpen;
      if (uiOpen && eye.releaseCursor) eye.releaseCursor();
      if (uiOpen && eye.setTyping) eye.setTyping(false);
      if (global.overlayHost && global.overlayHost.setSettingsOpen) {
        global.overlayHost.setSettingsOpen(uiOpen);
      }
    }

    function pointer(x, y) {
      if (uiOpen) return;
      eye.setCursor(x, y);
    }

    window.addEventListener("pointermove", function (e) {
      if (mode === "overlay" && global.overlayHost) return;
      pointer(e.clientX, e.clientY);
    });
    window.addEventListener("pointerdown", function (e) {
      if (uiOpen) return;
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
        if (uiOpen) return;
        pointer(p.x, p.y);
        if (p.click) eye.pulse();
      });
      if (global.overlayHost.onOpenSettings) {
        global.overlayHost.onOpenSettings(function () {
          setUiOpen(true);
        });
      }
      global.overlayHost.onAudio(function (a) {
        audioLevel = a.level;
        audioBass = a.bass;
      });
      if (global.overlayHost.onSense) {
        global.overlayHost.onSense(function (ev) {
          if (!ev || !ev.type) return;
          if (ev.type === "type-on" || ev.type === "type-off") {
            if (uiOpen) return;
            eye.setTyping(ev.type === "type-on");
            return;
          }
          if (ev.type === "lock" || ev.type === "unlock") {
            eye.setLocked(ev.type === "lock");
            return;
          }
          eye.react(ev.type);
        });
      }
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
        if (props.audiogain) settings.audioGain = Number(props.audiogain.value);
        applySettings();
      },
      setPaused: function (isPaused) {
        paused = !!isPaused;
      }
    };

    function stopAudioCapture() {
      if (audioStream) {
        audioStream.getTracks().forEach(function (track) { track.stop(); });
        audioStream = null;
      }
      if (audioCtx) {
        audioCtx.close();
        audioCtx = null;
      }
      analyser = null;
      audioLevel = 0;
      audioBass = 0;
    }

    function sampleAudio() {
      if (!analyser || !settings.audio || engineAudio) return;
      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(waveData);
      var bass = 0;
      var bins = Math.min(14, freqData.length);
      for (var i = 1; i < bins; i++) bass += freqData[i];
      bass = bass / Math.max(1, (bins - 1) * 255);
      var sum = 0;
      for (var j = 0; j < waveData.length; j++) {
        var v = (waveData[j] - 128) / 128;
        sum += v * v;
      }
      var rms = Math.sqrt(sum / waveData.length);
      audioBass = Math.min(1.4, bass * 2.6);
      audioLevel = Math.min(1.4, rms * 5.8);
    }

    function startAudioCapture() {
      if (engineAudio || !settings.audio || audioStream || audioStarting) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;
      audioStarting = true;
      navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: true }).then(function (stream) {
        if (!settings.audio) {
          stream.getTracks().forEach(function (track) { track.stop(); });
          return;
        }
        audioStream = stream;
        stream.getVideoTracks().forEach(function (track) { track.enabled = false; });
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var ready = audioCtx.state === "suspended" ? audioCtx.resume() : Promise.resolve();
        return ready.then(function () {
          var source = audioCtx.createMediaStreamSource(stream);
          analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          analyser.smoothingTimeConstant = 0.7;
          source.connect(analyser);
          freqData = new Uint8Array(analyser.frequencyBinCount);
          waveData = new Uint8Array(analyser.fftSize);
        });
      }).catch(function () {
        stopAudioCapture();
      }).then(function () {
        audioStarting = false;
      });
    }

    window.addEventListener("ascii-test", function (e) {
      var detail = e.detail || {};
      if (detail.level !== undefined || detail.bass !== undefined) {
        audioLevel = Number(detail.level) || 0;
        audioBass = Number(detail.bass) || 0;
      }
      if (detail.event) eye.playEvent(detail.event);
      if (detail.react) eye.react(detail.react);
    });

    if (window.wallpaperRegisterAudioListener) {
      engineAudio = true;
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
    form.addEventListener("click", function (e) {
      var button = e.target.closest && e.target.closest("button[data-event]");
      if (!button) return;
      var name = button.getAttribute("data-event");
      if (name === "audio") debugAudioUntil = performance.now() + 2200;
      else eye.debugEvent(name);
    });
    form.addEventListener("input", function () {
      settings.accent = form.accent.value;
      settings.cols = Number(form.cols.value);
      settings.eyeScale = Number(form.eyeScale.value);
      settings.opacity = Number(form.opacity.value);
      settings.fps = Number(form.fps.value);
      settings.clock = form.clock.checked;
      settings.date = form.date.checked;
      settings.audio = form.audio.checked;
      if (form.audioGain) settings.audioGain = Number(form.audioGain.value);
      applySettings();
    });

    var gear = document.getElementById("gear");
    if (gear) {
      gear.addEventListener("click", function () {
        setUiOpen(!uiOpen);
      });
    }
    setUiOpen(false);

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
      eye.setAudioGain(settings.audioGain);
      if (performance.now() < debugAudioUntil) eye.setAudio(1.15, 1.25);
      else if (settings.audio) {
        sampleAudio();
        eye.setAudio(audioLevel, audioBass);
      } else eye.setAudio(0, 0);
      eye.frame(dt, now / 1000);
    }
    requestAnimationFrame(frame);

    return { eye: eye, settings: settings };
  }

  global.AsciiRuntime = { boot: boot, loadSettings: loadSettings };
})(window);
