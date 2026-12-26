(function (global) {
  "use strict";

  var RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smooth(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0 + 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function hash(x, y) {
    var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function noise(x, y) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var fx = x - ix;
    var fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy);
    var b = hash(ix + 1, iy);
    var c = hash(ix, iy + 1);
    var d = hash(ix + 1, iy + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }

  function fbm(x, y) {
    return noise(x, y) * 0.57 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.15;
  }

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || "shader");
    }
    return sh;
  }

  function createProgram(gl) {
    var vs = compile(gl, gl.VERTEX_SHADER, [
      "#version 300 es",
      "layout(location=0) in vec2 aCorner;",
      "layout(location=1) in vec2 aCell;",
      "layout(location=2) in float aGlyph;",
      "layout(location=3) in vec3 aColor;",
      "uniform vec2 uResolution;",
      "uniform vec2 uCell;",
      "uniform vec2 uOrigin;",
      "uniform float uGlyphCount;",
      "out vec2 vUv;",
      "out vec3 vColor;",
      "void main(){",
      "  vec2 px = uOrigin + aCell * uCell + aCorner * uCell;",
      "  vec2 clip = vec2(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0);",
      "  gl_Position = vec4(clip, 0.0, 1.0);",
      "  float col = aGlyph;",
      "  vUv = vec2((col + aCorner.x) / uGlyphCount, aCorner.y);",
      "  vColor = aColor;",
      "}"
    ].join("\n"));
    var fs = compile(gl, gl.FRAGMENT_SHADER, [
      "#version 300 es",
      "precision highp float;",
      "uniform sampler2D uAtlas;",
      "in vec2 vUv;",
      "in vec3 vColor;",
      "out vec4 outColor;",
      "void main(){",
      "  float a = texture(uAtlas, vUv).a;",
      "  if (a < 0.08) discard;",
      "  outColor = vec4(vColor, a);",
      "}"
    ].join("\n"));
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || "link");
    }
    return prog;
  }

  function buildAtlas(ramp) {
    var cellW = 36;
    var cellH = 52;
    var canvas = document.createElement("canvas");
    canvas.width = cellW * ramp.length;
    canvas.height = cellH;
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.font = "600 40px Consolas, 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < ramp.length; i++) {
      ctx.fillText(ramp[i], i * cellW + cellW * 0.5, cellH * 0.54);
    }
    return { canvas: canvas, cellW: cellW, cellH: cellH };
  }

  function createEye(canvas, opts) {
    opts = opts || {};
    var gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false
    });
    if (!gl) throw new Error("WebGL2 unavailable");

    var prog = createProgram(gl);
    var atlasInfo = buildAtlas(RAMP);
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasInfo.canvas);

    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      0, 0, 1, 0, 0, 1,
      0, 1, 1, 0, 1, 1
    ]), gl.STATIC_DRAW);

    var inst = gl.createBuffer();
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 8);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 24, 12);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    var uResolution = gl.getUniformLocation(prog, "uResolution");
    var uCell = gl.getUniformLocation(prog, "uCell");
    var uOrigin = gl.getUniformLocation(prog, "uOrigin");
    var uGlyphCount = gl.getUniformLocation(prog, "uGlyphCount");
    var uAtlas = gl.getUniformLocation(prog, "uAtlas");

    var state = {
      cols: opts.cols || 220,
      eyeScale: opts.eyeScale || 0.78,
      accent: opts.accent || [0.72, 0.12, 0.16],
      transparent: !!opts.transparent,
      yaw: 0,
      pitch: 0,
      vyaw: 0,
      vpitch: 0,
      pupil: 1,
      lid: 1,
      blink: -1,
      nextBlink: 3.2,
      pulse: 0,
      glitch: 0,
      lastMove: 0,
      idleSince: 0,
      cursorX: 0,
      cursorY: 0,
      cursorSeen: false,
      audio: 0,
      bass: 0,
      time: 0
    };

    var instances = new Float32Array(0);
    var cols = 0;
    var rows = 0;
    var cellW = 8;
    var cellH = 12;
    var originX = 0;
    var originY = 0;
    var eyeCx = 0;
    var eyeCy = 0;
    var eyeR = 100;
    var eyeShiftX = 0;
    var eyeShiftY = 0;

    function resize() {
      var dpr = Math.min(global.devicePixelRatio || 1, 2);
      var w = Math.max(2, Math.floor(canvas.clientWidth * dpr));
      var h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      cols = state.cols;
      cellW = canvas.width / cols;
      cellH = cellW * 1.45;
      rows = Math.max(8, Math.ceil(canvas.height / cellH));
      originX = 0;
      originY = (canvas.height - rows * cellH) * 0.5;
      eyeCx = canvas.width * 0.5 + eyeShiftX;
      eyeCy = canvas.height * 0.54 + eyeShiftY;
      eyeR = Math.min(canvas.width, canvas.height) * 0.46 * state.eyeScale;
      instances = new Float32Array(cols * rows * 6);
    }

    function setCursor(x, y) {
      var dpr = canvas.width / Math.max(1, canvas.clientWidth);
      state.cursorX = x * dpr;
      state.cursorY = y * dpr;
      state.cursorSeen = true;
      state.lastMove = state.time;
      state.idleSince = state.time;
    }

    function blinkNow() {
      if (state.blink < 0) state.blink = 0;
    }

    function pulse() {
      state.pulse = 1;
      state.glitch = Math.max(state.glitch, 0.55);
      blinkNow();
    }

    function setAudio(level, bass) {
      state.audio = clamp(level, 0, 1.4);
      var jump = bass - state.bass;
      state.bass = bass;
      if (jump > 0.18) state.glitch = Math.min(1, state.glitch + jump);
    }

    function lidCurves(ax, open, gazePitch) {
      var corner = -gazePitch * 0.10;
      var arch = Math.pow(Math.max(0, 1 - ax * ax / 1.55), 0.72);
      var upper = corner - open * 0.78 * arch - 0.02;
      var lower = corner + open * 0.64 * arch + 0.01;
      return { upper: upper, lower: lower, arch: arch };
    }

    function shade(ax, ay, t) {
      var lids = lidCurves(ax, state.lid, state.pitch);
      var inside = Math.abs(ax) < 1.28 && ay > lids.upper && ay < lids.lower;
      var r = 0;
      var g = 0;
      var b = 0;
      var lum = 0;

      if (!inside) {
        var distEye = Math.hypot(ax, ay);
        var skin = fbm(ax * 2.4 + 3.1, ay * 2.6 - 1.7);
        var near = 1 - smooth(0.95, 1.7, distEye);
        var lidEdge = 0;
        if (Math.abs(ax) < 1.34) {
          lidEdge = Math.max(
            1 - smooth(0.0, 0.07, Math.abs(ay - lids.upper)),
            1 - smooth(0.0, 0.055, Math.abs(ay - lids.lower))
          );
        }
        var lash = 0;
        if (ay < lids.upper && ay > lids.upper - 0.28 && Math.abs(ax) < 1.2) {
          var strand = Math.abs(Math.sin(ax * 26.0 + noise(ax * 8.0, 2.2) * 2.0));
          lash = smooth(0.55, 0.92, strand) * (1 - smooth(0.0, 0.28, lids.upper - ay));
        }
        var brow = ay < lids.upper ? smooth(lids.upper - 0.55, lids.upper - 0.08, ay) : 0;
        var under = ay > lids.lower ? 1 - smooth(lids.lower, lids.lower + 0.28, ay) : 0;
        lum = skin * 0.18 * near;
        lum *= 1 - brow * 0.55;
        lum *= 1 - under * 0.35;
        if (lidEdge > 0.35 || lash > 0.45) {
          lum = 0.06;
          r = state.accent[0] * 0.22;
          g = state.accent[1] * 0.22;
          b = state.accent[2] * 0.22;
        } else if (lum > 0.04) {
          r = state.accent[0] * (0.42 + skin * 0.28);
          g = state.accent[1] * (0.42 + skin * 0.28);
          b = state.accent[2] * (0.42 + skin * 0.28);
        }
        if (!state.transparent) {
          var field = fbm(ax * 1.3 + t * 0.015, ay * 1.3);
          var far = smooth(1.35, 2.4, distEye);
          var dust = field * 0.035 * far * smooth(0.55, 1.0, field);
          if (dust > lum) {
            lum = dust;
            r = state.accent[0] * 0.55;
            g = state.accent[1] * 0.55;
            b = state.accent[2] * 0.55;
          }
        }
        return { lum: lum, r: r, g: g, b: b };
      }

      var rr = ax * ax + ay * ay;
      var nz = rr < 1.05 ? Math.sqrt(Math.max(0, 1.05 - rr)) : 0;
      var nx = ax;
      var ny = ay;
      var cy = Math.cos(state.yaw);
      var sy = Math.sin(state.yaw);
      var cp = Math.cos(state.pitch);
      var sp = Math.sin(state.pitch);
      var x1 = nx * cy + nz * sy;
      var z1 = -nx * sy + nz * cy;
      var y1 = ny * cp - z1 * sp;
      var z2 = ny * sp + z1 * cp;
      var u = x1 / Math.max(0.35, z2 + 0.85);
      var v = y1 / Math.max(0.35, z2 + 0.85);
      var rad = Math.hypot(u, v);
      var ang = Math.atan2(v, u);
        var pupilR = 0.145 * state.pupil;
      var irisR = 0.46;

      var pupilEdge = smooth(pupilR - 0.01, pupilR + 0.02, rad);
      if (rad < pupilR - 0.01) {
        lum = 0.012;
        r = state.accent[0] * 0.06;
        g = state.accent[1] * 0.06;
        b = state.accent[2] * 0.06;
      } else if (rad < irisR) {
        var wobble = fbm(Math.cos(ang) * 2.4 + 1.7, Math.sin(ang) * 2.4 + rad * 3.0);
        var fiber = 0.5 + 0.5 * Math.sin(ang * 38.0 + wobble * 5.5 + rad * 6.0);
        fiber = Math.pow(fiber, 1.35);
        var fineFiber = 0.5 + 0.5 * Math.sin(ang * 74.0 - wobble * 3.0 + rad * 11.0);
        var crypt = smooth(0.58, 0.86, fbm(Math.cos(ang) * 7.0, Math.sin(ang) * 7.0 + rad * 5.0));
        var depth = smooth(pupilR, irisR, rad);
        var collarette = Math.exp(-Math.pow((rad - pupilR - 0.045) * 16.0, 2.0));
        var body = 0.30 + fiber * 0.30 + fineFiber * 0.08 + depth * 0.10;
        body -= crypt * 0.12;
        body += collarette * 0.07;
        body *= 0.78 + 0.22 * wobble;
        var limbus = smooth(irisR - 0.09, irisR - 0.01, rad);
        body *= 1 - limbus * 0.62;
        body += state.pulse * 0.08;
        lum = clamp(body, 0.10, 0.86);
        var warm = 0.55 + fiber * 0.25 + collarette * 0.08;
        r = Math.min(1, state.accent[0] * (0.72 + lum * 0.85) * warm + 0.04);
        g = Math.min(1, state.accent[1] * (0.55 + lum * 0.55) + 0.015);
        b = Math.min(1, state.accent[2] * (0.52 + lum * 0.45) + 0.012);
        if (pupilEdge < 1) {
          lum = lerp(0.02, lum, pupilEdge);
          r = lerp(state.accent[0] * 0.06, r, pupilEdge);
          g = lerp(state.accent[1] * 0.06, g, pupilEdge);
          b = lerp(state.accent[2] * 0.06, b, pupilEdge);
        }
      } else {
        var shadeS = 0.92 - rad * 0.18 - (1 - nz) * 0.12;
        var vein = Math.pow(Math.abs(Math.sin(ang * 8.0 + Math.sin(rad * 13.0) * 1.3)), 34.0);
        var fineVein = Math.pow(Math.abs(Math.sin(ang * 19.0 - Math.cos(rad * 17.0) * 1.1)), 42.0);
        vein = Math.max(vein, fineVein * 0.72) * smooth(irisR + 0.01, irisR + 0.16, rad);
        lum = clamp(shadeS, 0.22, 0.86);
        var limb = smooth(irisR, irisR + 0.08, rad);
        lum *= 0.78 + 0.22 * limb;
        if (vein > 0.42) {
          lum = 0.40 + vein * 0.12;
          r = Math.min(1, state.accent[0] * 0.78 + 0.04);
          g = Math.min(1, state.accent[1] * 0.78 + 0.04);
          b = Math.min(1, state.accent[2] * 0.78 + 0.04);
        } else {
          r = Math.min(1, 0.74 + state.accent[0] * 0.22);
          g = Math.min(1, 0.74 + state.accent[1] * 0.22);
          b = Math.min(1, 0.74 + state.accent[2] * 0.22);
        }
      }

      var gx1 = ax + 0.16 - state.yaw * 0.25;
      var gy1 = ay - 0.14 - state.pitch * 0.22;
      var gx2 = ax - 0.22 - state.yaw * 0.18;
      var gy2 = ay + 0.10 - state.pitch * 0.16;
      var glint = Math.exp(-(gx1 * gx1 + gy1 * gy1) / 0.006) + 0.55 * Math.exp(-(gx2 * gx2 + gy2 * gy2) / 0.0022);
      if (glint > 0.35) {
        lum = Math.max(lum, Math.min(1, glint));
        r = Math.min(1, 0.82 + state.accent[0] * 0.18);
        g = Math.min(1, 0.82 + state.accent[1] * 0.18);
        b = Math.min(1, 0.82 + state.accent[2] * 0.18);
      }

      return shadeFinish(lum, r, g, b, lids, ax, ay);
    }

    function shadeFinish(lum, r, g, b, lids, ax, ay) {
      var lidShade = smooth(lids.upper, lids.upper + 0.16, ay) * smooth(lids.lower, lids.lower - 0.10, ay);
      var cornerShade = smooth(1.22, 0.72, Math.abs(ax));
      lum *= 0.28 + 0.72 * lidShade;
      lum *= 0.82 + 0.18 * cornerShade;
      return { lum: lum, r: r, g: g, b: b };
    }

    function step(dt, now) {
      state.time = now;
      var idle = state.cursorSeen ? now - state.lastMove : 0;
      var tx;
      var ty;
      if (!state.cursorSeen) {
        tx = eyeCx;
        ty = eyeCy;
      } else if (idle > 5.5) {
        tx = eyeCx + Math.sin(now * 0.37) * eyeR * 1.8 + Math.cos(now * 0.81) * eyeR * 0.4;
        ty = eyeCy + Math.cos(now * 0.29) * eyeR * 1.1;
      } else {
        tx = state.cursorX;
        ty = state.cursorY;
      }

      var dx = (tx - eyeCx) / Math.max(40, eyeR);
      var dy = (ty - eyeCy) / Math.max(40, eyeR);
      var sacc = idle > 5.5 ? 0 : 0.012 * Math.sin(now * 2.3);
      var desYaw = clamp(dx * 0.42 + sacc, -0.72, 0.72);
      var desPitch = clamp(-dy * 0.34, -0.5, 0.5);
      var stiff = 64;
      var damp = 14;
      state.vyaw += ((desYaw - state.yaw) * stiff - state.vyaw * damp) * dt;
      state.vpitch += ((desPitch - state.pitch) * stiff - state.vpitch * damp) * dt;
      state.yaw += state.vyaw * dt;
      state.pitch += state.vpitch * dt;

      var prox = clamp(1 - Math.hypot(tx - eyeCx, ty - eyeCy) / (eyeR * 3.2), 0, 1);
      var desPupil = 1.08 - prox * 0.38 + state.audio * 0.16 - state.pulse * 0.12;
      state.pupil += (desPupil - state.pupil) * Math.min(1, dt * 8);

      if (state.blink < 0 && now > state.nextBlink) {
        state.blink = 0;
        state.nextBlink = now + 4.5 + hash(now, 2.2) * 4.5;
      }
      var blinkAmt = 0;
      if (state.blink >= 0) {
        state.blink += dt;
        var u = state.blink / 0.28;
        if (u < 0.38) blinkAmt = Math.sin((u / 0.38) * Math.PI * 0.5);
        else if (u < 0.5) blinkAmt = 1;
        else if (u < 1) blinkAmt = Math.sin((1 - (u - 0.5) / 0.5) * Math.PI * 0.5);
        else state.blink = -1;
      }
      var sleepy = idle > 18 ? smooth(18, 26, idle) * 0.42 : 0;
      var focus = prox * 0.10 + state.pulse * 0.06;
      var desLid = (1 - blinkAmt) * (1 - sleepy) * (1 - focus);
      state.lid += (desLid - state.lid) * Math.min(1, dt * 14);
      state.pulse = Math.max(0, state.pulse - dt * 2.4);
      state.glitch = Math.max(0, state.glitch - dt * 2.8);
    }

    function draw() {
      var count = 0;
      var t = state.time;
      for (var row = 0; row < rows; row++) {
        var shift = 0;
        if (state.glitch > 0.08 && ((row * 17 + ((t * 30) | 0)) % 11) < state.glitch * 4) {
          shift = (((row * 13 + ((t * 40) | 0)) % 7) - 3);
        }
        for (var col = 0; col < cols; col++) {
          var srcCol = col - shift;
          if (srcCol < 0) srcCol += cols;
          if (srcCol >= cols) srcCol -= cols;
          var px = originX + (srcCol + 0.5) * cellW;
          var py = originY + (row + 0.5) * cellH;
          var ax = (px - eyeCx) / eyeR;
          var ay = (py - eyeCy) / eyeR;
          var s = shade(ax, ay, t);
          var grain = (hash(col * 0.37, row * 0.51) - 0.5) * 0.02;
          var lum = clamp(s.lum + grain + state.glitch * 0.05, 0, 1);
          if (lum < 0.08) continue;
          var glyph = Math.max(1, Math.min(RAMP.length - 1, (lum * (RAMP.length - 1)) | 0));
          var i = count * 6;
          instances[i] = col;
          instances[i + 1] = row;
          instances[i + 2] = glyph;
          instances[i + 3] = s.r;
          instances[i + 4] = s.g;
          instances[i + 5] = s.b;
          count++;
        }
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      if (state.transparent) gl.clearColor(0, 0, 0, 0);
      else gl.clearColor(0.015, 0.012, 0.014, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(0, count * 6), gl.DYNAMIC_DRAW);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform2f(uCell, cellW, cellH);
      gl.uniform2f(uOrigin, originX, originY);
      gl.uniform1f(uGlyphCount, RAMP.length);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uAtlas, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
      gl.bindVertexArray(null);
    }

    resize();

    return {
      resize: resize,
      setCursor: setCursor,
      blink: blinkNow,
      pulse: pulse,
      setAudio: setAudio,
      setCols: function (n) {
        state.cols = clamp(n | 0, 120, 480);
        resize();
      },
      setEyeScale: function (n) {
        state.eyeScale = clamp(n, 0.45, 1.2);
        resize();
      },
      setAccent: function (rgb) {
        state.accent = rgb;
      },
      setEyeShift: function (x, y) {
        var dpr = canvas.width / Math.max(1, canvas.clientWidth);
        eyeShiftX = x * dpr;
        eyeShiftY = y * dpr;
        resize();
      },
      frame: function (dt, now) {
        step(dt, now);
        draw();
      },
      eyeCenter: function () {
        var dpr = canvas.width / Math.max(1, canvas.clientWidth);
        return { x: eyeCx / dpr, y: eyeCy / dpr, r: eyeR / dpr };
      }
    };
  }

  global.AsciiEye = { create: createEye };
})(window);
