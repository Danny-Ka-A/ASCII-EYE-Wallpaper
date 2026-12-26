(function (global) {
  "use strict";

  var RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
  var CLOCK = " 0123456789:.воскресеньепндликчтабяу";

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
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

  function link(gl, vsSrc, fsSrc) {
    var vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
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
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.font = "700 42px Consolas, 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < ramp.length; i++) {
      ctx.fillText(ramp[i], i * cellW + cellW * 0.5, cellH * 0.54);
    }
    var pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (var p = 0; p < pixels.data.length; p += 4) {
      var on = pixels.data[p + 3] > 96 ? 255 : 0;
      pixels.data[p] = 255;
      pixels.data[p + 1] = 255;
      pixels.data[p + 2] = 255;
      pixels.data[p + 3] = on;
    }
    ctx.putImageData(pixels, 0, 0);
    return { canvas: canvas, cellW: cellW, cellH: cellH };
  }

  function uploadAtlas(gl, canvas) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    return tex;
  }

  var EYE_VS = [
    "#version 300 es",
    "layout(location=0) in vec2 aPos;",
    "void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }"
  ].join("\n");

  var EYE_FS = [
    "#version 300 es",
    "precision highp float;",
    "uniform vec2 uResolution;",
    "uniform vec2 uCell;",
    "uniform vec2 uOrigin;",
    "uniform vec2 uEye;",
    "uniform float uEyeR;",
    "uniform float uYaw;",
    "uniform float uPitch;",
    "uniform float uLid;",
    "uniform float uPupil;",
    "uniform float uPulse;",
    "uniform float uGlitch;",
    "uniform float uVhs;",
    "uniform float uTime;",
    "uniform float uGlyphCount;",
    "uniform vec3 uAccent;",
    "uniform float uTransparent;",
    "uniform float uRows;",
    "out vec4 outColor;",
    "float sat(float v){ return clamp(v, 0.0, 1.0); }",
    "float sm(float e0, float e1, float x){",
    "  float t = sat((x - e0) / (e1 - e0 + 1e-6));",
    "  return t * t * (3.0 - 2.0 * t);",
    "}",
    "float hash(vec2 p){",
    "  float n = sin(p.x * 127.1 + p.y * 311.7) * 43758.5453;",
    "  return fract(n);",
    "}",
    "float noise(vec2 p){",
    "  vec2 i = floor(p);",
    "  vec2 f = fract(p);",
    "  vec2 u = f * f * (3.0 - 2.0 * f);",
    "  float a = hash(i);",
    "  float b = hash(i + vec2(1.0, 0.0));",
    "  float c = hash(i + vec2(0.0, 1.0));",
    "  float d = hash(i + vec2(1.0, 1.0));",
    "  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);",
    "}",
    "float fbm(vec2 p){",
    "  return noise(p) * 0.57 + noise(p * 2.1) * 0.28 + noise(p * 4.3) * 0.15;",
    "}",
    "void lidCurves(float ax, out float upper, out float lower){",
    "  float open = clamp(uLid, 0.0, 1.0);",
    "  float t = sat((ax + 1.34) / 2.70);",
    "  float arch = pow(max(0.0, sin(t * 3.14159265)), 0.68);",
    "  float peak = exp(-pow((ax - 0.16) / 0.54, 2.0));",
    "  float outer = sm(0.68, 1.30, ax);",
    "  float inner = sm(-0.92, -1.32, ax);",
    "  float lookDown = sat(uPitch / 0.10);",
    "  float lookUp = sat(-uPitch / 0.15);",
    "  upper = -open * (0.148 + 0.292 * arch + 0.016 * peak) - 0.006;",
    "  lower = open * (0.104 + 0.228 * arch + 0.010 * peak) + 0.008;",
    "  upper -= outer * 0.008 * open;",
    "  lower += outer * 0.010 * open;",
    "  upper += inner * 0.004 * open;",
    "  lower -= inner * 0.002 * open;",
    "  upper += lookDown * 0.062 * open;",
    "  lower += lookDown * 0.250 * open;",
    "  upper -= lookUp * 0.040 * open;",
    "  lower -= lookUp * 0.014 * open;",
    "}",
    "void main(){",
    "  float col = floor(gl_FragCoord.x);",
    "  float row = uRows - 1.0 - floor(gl_FragCoord.y);",
    "  float cx = uOrigin.x + (col + 0.5) * uCell.x;",
    "  float cy = uOrigin.y + (row + 0.5) * uCell.y;",
    "  float ax = (cx - uEye.x) / uEyeR;",
    "  float ay = (cy - uEye.y) / uEyeR;",
    "  float upper; float lower;",
    "  lidCurves(ax, upper, lower);",
    "  float cellAy = max(uCell.y / max(uEyeR, 1.0), 0.012);",
    "  float midLid = (upper + lower) * 0.5;",
    "  float tip = length(vec2((ax + 1.286) / 0.058, (ay - midLid) / 0.056));",
    "  bool inside = ax < 1.33 && ax > -1.352 && ay > upper && ay < lower && (ax > -1.286 || tip < 1.0);",
    "  bool medial = ax > -1.50 && ax < -1.27 && ay > upper - 0.006 && ay < lower + 0.006;",
    "  float lum = 0.0;",
    "  vec3 colr = vec3(0.0);",
    "  vec2 carP = vec2((ax + 1.298) / 0.074, (ay - midLid + 0.002) / 0.044);",
    "  float caruncle = (1.0 - sm(0.22, 1.0, length(carP))) * step(0.30, uLid);",
    "  float carCore = (1.0 - sm(0.0, 0.46, length(carP))) * caruncle;",
    "  float plica = (1.0 - sm(0.0, 0.014, abs(ax + 1.274))) * (1.0 - sm(0.0, 0.028, abs(ay - midLid))) * step(0.30, uLid);",
    "  if (!inside) {",
    "    float skin = fbm(vec2(ax * 2.4 + 1.7, ay * 2.8 - 0.8));",
    "    float lidW = max(0.018, cellAy * 1.15);",
    "    float creaseW = max(0.014, cellAy * 1.05);",
    "    float lowW = max(0.012, cellAy * 0.90);",
    "    float lidH = 0.292 * max(uLid, 0.18);",
    "    float lidTop = upper - lidH;",
    "    float creaseY = upper - lidH * 0.64 - 0.012 * exp(-pow((ax - 0.10) / 0.58, 2.0));",
    "    float browBot = creaseY - 0.10;",
    "    float browTop = creaseY - 0.30;",
    "    float light = clamp(0.78 - ax * 0.14 - ay * 0.22 + skin * 0.08, 0.32, 1.0);",
    "    float socket = (1.0 - sm(0.16, 0.62, abs(ay))) * (1.0 - sm(1.15, 1.72, abs(ax)));",
    "    lum = 0.0;",
    "    if (ay < browBot && ay > browTop && abs(ax) < 1.22) {",
    "      float browArch = browBot - 0.070 * pow(max(0.0, 1.0 - pow((ax - 0.04) / 1.18, 2.0)), 0.72);",
    "      float browMask = sm(browTop, browTop + 0.05, ay) * (1.0 - sm(browArch - 0.010, browArch + 0.036, ay));",
    "      float hair = 0.28 + 0.72 * abs(sin(ax * 62.0 + ay * 14.0 + skin * 2.0));",
    "      float browTone = browMask * (0.08 + 0.16 * hair) * light;",
    "      lum = max(lum, browTone);",
    "      colr = mix(vec3(0.08, 0.022, 0.020), vec3(0.16, 0.045, 0.036) + uAccent * 0.10, hair);",
    "    }",
    "    if (ay < upper && ay > lidTop && ax > -1.36 && ax < 1.36) {",
    "      float lidT = sat((upper - ay) / max(0.05, lidH));",
    "      float fold = 0.5 + 0.5 * sin(ax * 11.0 + lidT * 5.0);",
    "      float lidShade = mix(0.88, 0.46, pow(lidT, 0.78));",
    "      lidShade *= 0.78 + 0.22 * light;",
    "      lidShade *= 0.90 + 0.12 * skin;",
    "      lidShade += (1.0 - lidT) * 0.04;",
    "      lidShade -= fold * lidT * 0.04;",
    "      lidShade -= sm(0.28, 0.46, lidT) * (1.0 - sm(0.46, 0.66, lidT)) * 0.16;",
    "      lidShade += (1.0 - sm(0.0, 0.18, lidT)) * 0.05;",
    "      lidShade *= 1.0 - sm(-0.96, -1.34, ax) * 0.16;",
    "      if (ax < -1.16) lidShade *= 0.90;",
    "      lidShade *= 1.0 - sm(1.02, 1.34, ax) * 0.12;",
    "      lum = max(lum, lidShade);",
    "      vec3 lidDeep = uAccent * 0.16 + vec3(0.030, 0.010, 0.010);",
    "      vec3 lidShadeC = uAccent * 0.34 + vec3(0.08, 0.024, 0.020);",
    "      vec3 lidMid = uAccent * 0.52 + vec3(0.14, 0.042, 0.032);",
    "      vec3 lidLit = uAccent * 0.78 + vec3(0.28, 0.09, 0.07);",
    "      vec3 lidWarm = uAccent * 0.62 + vec3(0.22, 0.08, 0.055);",
    "      colr = mix(lidLit, lidMid, sm(0.0, 0.38, lidT));",
    "      colr = mix(colr, lidShadeC, sm(0.32, 0.70, lidT));",
    "      colr = mix(colr, lidDeep, sm(0.62, 1.0, lidT));",
    "      colr = mix(colr, lidWarm, (1.0 - lidT) * 0.22);",
    "      colr = mix(colr, lidLit, (1.0 - lidT) * light * 0.28);",
    "      if (lidT < 0.16 && ax > -1.18) {",
    "        lum = max(lum, 0.46 + (1.0 - lidT) * 0.08);",
    "        colr = mix(colr, lidLit, 0.28);",
    "      }",
    "    }",
    "    if (ay < upper && ay > lidTop && ax > -1.22 && ax < 1.24) {",
    "      float lidTone = sat((lum - 0.18) / 0.70);",
    "      lum = mix(lum, 0.30 + lidTone * 0.46, 0.18);",
    "    }",
    "    if (ay > lower && ay < lower + 0.145 && ax > -1.36 && ax < 1.34) {",
    "      float lowT = sat((ay - lower) / 0.145);",
    "      float lowShade = mix(0.48, 0.16, lowT) * (0.84 + 0.16 * light);",
    "      lowShade *= 0.92 + 0.10 * skin;",
    "      lum = max(lum, lowShade);",
    "      vec3 lowDeep = uAccent * 0.14 + vec3(0.036, 0.012, 0.012);",
    "      vec3 lowMid = uAccent * 0.36 + vec3(0.10, 0.032, 0.026);",
    "      vec3 lowLit = uAccent * 0.56 + vec3(0.20, 0.07, 0.05);",
    "      vec3 lowWet = uAccent * 0.42 + vec3(0.28, 0.12, 0.10);",
    "      colr = mix(lowWet, lowLit, sm(0.0, 0.22, lowT));",
    "      colr = mix(colr, lowMid, sm(0.18, 0.55, lowT));",
    "      colr = mix(colr, lowDeep, sm(0.48, 1.0, lowT));",
    "    }",
    "    if (ay > lower + 0.12 && ay < lower + 0.26 && ax > -1.28 && ax < 1.24) {",
    "      float under = 1.0 - sm(0.12, 0.26, ay - lower);",
    "      lum = mix(lum, 0.11, under * 0.78);",
    "      colr = mix(colr, vec3(0.04, 0.012, 0.012), under * 0.70);",
    "    }",
    "    float cellAx = max(uCell.x / max(uEyeR, 1.0), 0.004);",
    "    float upperLash = 0.0;",
    "    if (ay < upper + lidW * 0.25 && ay > upper - 1.15 && ax > -1.28 && ax < 1.36) {",
    "      float h = max(0.0, upper - ay);",
    "      float reachBase = 0.58 + 0.22 * sm(-0.10, 1.05, ax);",
    "      float t = sat(h / max(0.06, reachBase));",
    "      float sweep = ax >= 0.02 ? 1.0 : -0.62;",
    "      float lx = ax + sweep * (0.055 * t + 0.280 * t * t);",
    "      float spacing = cellAx * 2.35;",
    "      float id = lx / spacing + hash(vec2(floor(lx / spacing), 2.4)) * 0.06;",
    "      float f = abs(fract(id) - 0.5) * spacing;",
    "      float width = mix(cellAx * 0.92, cellAx * 0.52, pow(t, 0.85));",
    "      float strand = 1.0 - sm(width, width + cellAx * 0.28, f);",
    "      float reach = reachBase * (0.78 + 0.22 * hash(vec2(floor(id), 3.7)));",
    "      strand *= 1.0 - sm(reach - cellAy * 1.4, reach, h);",
    "      strand *= sm(-cellAy * 0.20, cellAy * 0.35, h + cellAy);",
    "      strand *= 1.0 - sm(1.20, 1.36, ax);",
    "      strand *= sm(-1.28, -1.06, ax);",
    "      upperLash = strand * step(0.12, uLid);",
    "    }",
    "    float lowerLash = 0.0;",
    "    if (ay > lower - lidW && ay < lower + 0.34 && ax > -1.08 && ax < 1.28) {",
    "      float h = max(0.0, ay - lower);",
    "      float t = sat(h / 0.26);",
    "      float sweep = ax >= 0.05 ? 0.90 : -0.25;",
    "      float lx = ax + sweep * 0.055 * t;",
    "      float spacing = cellAx * 2.70;",
    "      float id = lx / spacing + 1.7;",
    "      float f = abs(fract(id) - 0.5) * spacing;",
    "      float width = mix(cellAx * 0.78, cellAx * 0.46, t);",
    "      float strand = 1.0 - sm(width, width + cellAx * 0.22, f);",
    "      float reach = 0.22 + 0.08 * hash(vec2(floor(id), 6.4));",
    "      lowerLash = strand * (1.0 - sm(reach - cellAy, reach, h)) * step(0.12, uLid);",
    "    }",
    "    float upperLine = (ax > -1.34 && ax < 1.34) ? 1.0 - sm(0.0, max(lidW, cellAy * 1.05), abs(ay - upper)) : 0.0;",
    "    float lowerLine = (ax > -1.32 && ax < 1.32) ? 1.0 - sm(0.0, max(lowW, cellAy * 0.90), abs(ay - lower)) : 0.0;",
    "    float lashRoot = (ax > -1.24 && ax < 1.28) ? 1.0 - sm(0.0, max(0.010, cellAy * 1.15), abs(ay - (upper - 0.001))) : 0.0;",
    "    float midMask = 1.0 - sm(0.18, 0.92, abs(ax - 0.08));",
    "    if (upperLine > 0.10) {",
    "      lum = mix(0.22, 0.14, midMask);",
    "      colr = mix(vec3(0.16, 0.038, 0.030), vec3(0.028, 0.007, 0.007), midMask);",
    "    } else if (lowerLine > 0.14) {",
    "      lum = 0.13;",
    "      colr = vec3(0.18, 0.042, 0.034);",
    "    }",
    "    if (lashRoot > 0.16) {",
    "      lum = mix(lum, 0.26, lashRoot * 0.92);",
    "      colr = mix(colr, vec3(0.035, 0.008, 0.008), lashRoot * 0.90);",
    "    }",
    "    if (upperLash > 0.08) {",
    "      float tip = sat((upper - ay) / 0.70);",
    "      lum = mix(0.76, 0.58, tip);",
    "      colr = mix(vec3(0.30, 0.048, 0.042), vec3(0.13, 0.022, 0.020), 0.35 + tip * 0.55);",
    "    }",
    "    if (lowerLash > 0.10) {",
    "      lum = mix(0.64, 0.50, lowerLash);",
    "      colr = mix(vec3(0.20, 0.032, 0.028), vec3(0.09, 0.016, 0.015), lowerLash);",
    "    }",
    "    if (ay < upper - 0.010 && ay > lidTop && ax > -1.28 && ax < 1.26) {",
    "      float creaseBand = 1.0 - sm(0.0, creaseW * 3.8, abs(ay - creaseY));",
    "      float creaseLine = 1.0 - sm(0.0, creaseW * 1.70, abs(ay - creaseY));",
    "      float ridge = 1.0 - sm(0.0, creaseW * 2.4, abs(ay - (creaseY - creaseW * 2.6)));",
    "      lum = mix(lum, 0.14, creaseBand * 0.92);",
    "      lum = mix(lum, 0.06, creaseLine);",
    "      lum = max(lum, mix(lum, 0.64, ridge * 0.55));",
    "      colr = mix(colr, vec3(0.07, 0.014, 0.012), creaseBand * 0.90);",
    "      colr = mix(colr, vec3(0.025, 0.005, 0.005), creaseLine);",
    "      colr = mix(colr, vec3(0.52, 0.16, 0.11), ridge * 0.42);",
    "    }",
    "    if (upperLash > 0.08) {",
    "      float tip = sat((upper - ay) / 0.70);",
    "      lum = mix(0.76, 0.58, tip);",
    "      colr = mix(vec3(0.30, 0.048, 0.042), vec3(0.13, 0.022, 0.020), 0.35 + tip * 0.55);",
    "    }",
    "    if (lowerLash > 0.10) {",
    "      lum = mix(0.64, 0.50, lowerLash);",
    "      colr = mix(vec3(0.20, 0.032, 0.028), vec3(0.09, 0.016, 0.015), lowerLash);",
    "    }",
    "    float farMask = step(0.78, abs(ay)) + step(1.58, abs(ax));",
    "    farMask = sat(farMask) * (1.0 - sm(1.90, 2.35, length(vec2(ax * 0.62, ay))));",
    "    if (abs(ax) < 1.46 && ay > upper - 0.86 && ay < lower + 0.34) farMask = 0.0;",
    "    float screenY = gl_FragCoord.y / max(uResolution.y, 1.0);",
    "    farMask *= sm(0.10, 0.18, screenY) * (1.0 - sm(0.90, 0.98, screenY));",
    "    float beat = floor((uTime + 0.4) / 7.6);",
    "    float phase = fract((uTime + 0.4) / 7.6);",
    "    float appear = sm(0.02, 0.08, phase) * (1.0 - sm(0.38, 0.56, phase));",
    "    float side = hash(vec2(beat, 2.3)) > 0.5 ? 1.0 : -1.0;",
    "    vec2 spot = vec2((hash(vec2(beat, 5.1)) - 0.5) * 0.80, side * (0.78 + 0.04 * hash(vec2(beat, 3.4))));",
    "    float mote = 0.0;",
    "    for (int i = 0; i < 5; i++) {",
    "      float fi = float(i);",
    "      vec2 mp = spot + vec2((hash(vec2(beat, fi + 1.2)) - 0.5) * 0.34, (hash(vec2(beat, fi + 4.4)) - 0.5) * 0.12);",
    "      mp += vec2(phase * 0.07 * side, -phase * 0.04);",
    "      float md = length((vec2(ax, ay) - mp) * vec2(1.0, 1.30));",
    "      float tw = 0.82 + 0.18 * sin(uTime * 2.6 + fi * 1.7);",
    "      mote = max(mote, (1.0 - sm(0.042, 0.110, md)) * tw);",
    "    }",
    "    mote *= appear * farMask;",
    "    float arcBeat = floor((uTime + 2.1) / 11.8);",
    "    float arcPhase = fract((uTime + 2.1) / 11.8);",
    "    float arcOn = sm(0.03, 0.10, arcPhase) * (1.0 - sm(0.32, 0.50, arcPhase));",
    "    float arcSide = hash(vec2(arcBeat, 8.4)) > 0.5 ? 1.0 : -1.0;",
    "    float arcCx = (hash(vec2(arcBeat, 1.7)) - 0.5) * 0.55;",
    "    float arcY = arcSide * (0.80 + 0.03 * sin((ax - arcCx) * 2.6 + arcBeat));",
    "    float arc = (1.0 - sm(0.0, 0.034, abs(ay - arcY))) * (1.0 - sm(0.10, 0.30, abs(ax - arcCx))) * arcOn * farMask;",
    "    float air = max(mote * 0.96, arc * 0.86);",
    "    if (uTransparent > 0.5) air *= 0.90;",
    "    if (air > 0.12 && air > lum && upperLash < 0.12 && lowerLash < 0.14 && upperLine < 0.16 && lashRoot < 0.18 && !medial) {",
    "      lum = max(air, 0.40);",
    "      colr = mix(uAccent * 0.92, vec3(0.86, 0.42, 0.34), 0.32);",
    "    }",
    "  } else {",
    "    float rr = ax * ax * 0.78 + ay * ay * 1.05;",
    "    float nz = rr < 1.08 ? sqrt(max(0.0, 1.08 - rr)) : 0.0;",
    "    float cyaw = cos(uYaw);",
    "    float syaw = sin(uYaw);",
    "    float cp = cos(uPitch);",
    "    float sp = sin(uPitch);",
    "    float x1 = ax * cyaw + nz * syaw;",
    "    float z1 = -ax * syaw + nz * cyaw;",
    "    float y1 = ay * cp - z1 * sp;",
    "    float z2 = ay * sp + z1 * cp;",
    "    float u = x1 / max(0.35, z2 + 0.85);",
    "    float v = y1 / max(0.35, z2 + 0.85);",
    "    float rad = length(vec2(u, v));",
    "    float ang = atan(v, u);",
    "    float pupilR = 0.145 * uPupil;",
    "    float irisR = 0.46;",
    "    float pupilEdge = sm(pupilR - 0.004, pupilR + 0.008, rad);",
    "    if (rad < pupilR) {",
    "      lum = 0.03;",
    "      colr = vec3(0.02, 0.01, 0.012);",
    "    } else if (rad < irisR) {",
    "      float wobble = noise(vec2(cos(ang) * 2.2 + 1.4, sin(ang) * 2.2 + rad * 2.6));",
    "      float fiber = 0.5 + 0.5 * sin(ang * 42.0 + wobble * 3.4 + rad * 7.0);",
    "      float fine = 0.5 + 0.5 * sin(ang * 84.0 - wobble * 2.2 + rad * 13.0);",
    "      float micro = 0.5 + 0.5 * sin(ang * 126.0 + rad * 21.0 + wobble);",
    "      fiber = pow(fiber, 1.28);",
    "      float crypt = sm(0.42, 0.78, fbm(vec2(cos(ang) * 7.0, sin(ang) * 7.0 + rad * 5.0)));",
    "      float pit = sm(0.62, 0.90, noise(vec2(cos(ang) * 11.0, sin(ang) * 11.0 + rad * 8.0)));",
    "      float depth = sm(pupilR, irisR, rad);",
    "      float collarette = exp(-pow((rad - pupilR - 0.048) * 16.0, 2.0));",
    "      float ring = 0.5 + 0.5 * sin(rad * 54.0 + wobble * 1.6);",
    "      float spokes = 0.5 + 0.5 * sin(ang * 18.0 + wobble * 1.2);",
    "      float body = 0.10 + fiber * 0.42 + fine * 0.18 + micro * 0.10 + ring * 0.12 + spokes * 0.08;",
    "      body += depth * 0.05;",
    "      body -= crypt * 0.32;",
    "      body -= pit * 0.14;",
    "      body += collarette * 0.38;",
    "      body += sm(0.24, 0.31, rad) * (1.0 - sm(0.31, 0.42, rad)) * 0.14;",
    "      body *= 0.62 + 0.38 * wobble;",
    "      float limbus = sm(irisR - 0.12, irisR - 0.004, rad);",
    "      body *= 1.0 - limbus * 0.74;",
    "      body += uPulse * 0.05;",
    "      body *= 0.68 + 0.32 * nz;",
    "      lum = clamp(body, 0.05, 0.99);",
    "      float warm = 0.58 + fiber * 0.28 + collarette * 0.18 + fine * 0.10;",
    "      vec3 deep = uAccent * 0.10 + vec3(0.010, 0.002, 0.003);",
    "      vec3 shade = uAccent * 0.36 + vec3(0.04, 0.010, 0.008);",
    "      vec3 mid = uAccent * (0.70 + lum * 0.70) + vec3(0.06, 0.014, 0.012);",
    "      vec3 bright = min(vec3(1.0), uAccent * 1.12 + vec3(0.40, 0.13, 0.07));",
    "      vec3 cryptCol = uAccent * 0.08 + vec3(0.016, 0.003, 0.003);",
    "      vec3 fiberCol = uAccent * 0.94 + vec3(0.20, 0.05, 0.035);",
    "      vec3 limbusCol = uAccent * 0.18 + vec3(0.03, 0.008, 0.008);",
    "      colr = mix(deep, shade, sat(lum * 1.6));",
    "      colr = mix(colr, mid, sat((lum - 0.28) / 0.34));",
    "      colr = mix(colr, cryptCol, crypt * 0.66 + pit * 0.30);",
    "      colr = mix(colr, fiberCol, fiber * 0.28);",
    "      colr = mix(colr, bright, collarette * 0.64 + fine * 0.12);",
    "      colr = mix(colr, limbusCol, limbus * 0.72);",
    "      colr = min(vec3(1.0), colr * warm);",
    "      if (pupilEdge < 1.0) {",
    "        lum = mix(0.03, lum, pupilEdge);",
    "        colr = mix(vec3(0.02, 0.01, 0.012), colr, pupilEdge);",
    "      }",
    "    } else {",
    "      float shadeS = 0.84 - rad * 0.028 - (1.0 - nz) * 0.16 - sm(-0.02, 0.42, ay) * 0.07 + sm(0.10, -0.34, ay) * 0.05;",
    "      shadeS *= 0.78 + 0.22 * clamp(0.66 - ax * 0.14 - ay * 0.20, 0.0, 1.0);",
    "      shadeS -= sm(0.62, 1.22, abs(ax)) * 0.18;",
    "      shadeS -= sm(0.08, 0.28, ay - upper) * 0.08;",
    "      shadeS -= sm(-1.08, -1.32, ax) * 0.06;",
    "      float grainS = (fbm(vec2(ax * 11.0, ay * 11.0)) - 0.5) * 0.08;",
    "      float vein = pow(abs(sin(ang * 6.0 + sin(rad * 9.0) * 0.8)), 72.0);",
    "      float fineVein = pow(abs(sin(ang * 15.0 - cos(rad * 12.0))), 86.0);",
    "      vein = max(vein, fineVein * 0.36) * sm(irisR + 0.05, irisR + 0.18, rad) * (1.0 - sm(0.96, 1.28, rad));",
    "      lum = clamp(shadeS + grainS, 0.28, 0.96);",
    "      float limb = sm(irisR, irisR + 0.042, rad);",
    "      lum *= 0.38 + 0.62 * limb;",
    "      float wet = sm(0.25, 0.92, nz) * 0.05;",
    "      lum = clamp(lum + wet, 0.0, 1.0);",
    "      if (vein > 0.46) {",
    "        lum = mix(lum, 0.36 + vein * 0.10, 0.58);",
    "        colr = min(vec3(1.0), uAccent * 0.55 + vec3(0.18, 0.07, 0.06));",
    "      } else {",
    "        vec3 scleraDeep = vec3(0.24, 0.18, 0.18) + uAccent * 0.05;",
    "        vec3 scleraShade = vec3(0.40, 0.34, 0.32) + uAccent * 0.05;",
    "        vec3 scleraMid = vec3(0.58, 0.52, 0.48) + uAccent * 0.04;",
    "        vec3 scleraLit = vec3(0.76, 0.72, 0.68) + uAccent * 0.03;",
    "        vec3 scleraHi = vec3(0.90, 0.86, 0.82) + uAccent * 0.02;",
    "        vec3 scleraPeak = vec3(0.98, 0.95, 0.91) + uAccent * 0.015;",
    "        vec3 scleraWarm = vec3(0.78, 0.52, 0.48);",
    "        vec3 scleraCool = vec3(0.58, 0.56, 0.58);",
    "        colr = mix(scleraDeep, scleraShade, sat((lum - 0.28) / 0.14));",
    "        colr = mix(colr, scleraMid, sat((lum - 0.42) / 0.14));",
    "        colr = mix(colr, scleraLit, sat((lum - 0.56) / 0.16));",
    "        colr = mix(colr, scleraHi, sat((lum - 0.70) / 0.12));",
    "        colr = mix(colr, scleraPeak, sat((lum - 0.84) / 0.12));",
    "        colr = mix(colr, scleraCool, sm(0.55, 1.05, abs(ax)) * 0.18);",
    "        colr = mix(colr, scleraWarm, sm(-0.96, -1.26, ax) * 0.38);",
    "      }",
    "    }",
    "    float gx1 = ax + 0.16 - uYaw * 0.25;",
    "    float gy1 = ay - 0.14 - uPitch * 0.22;",
    "    float gx2 = ax - 0.22 - uYaw * 0.18;",
    "    float gy2 = ay + 0.10 - uPitch * 0.16;",
    "    float glint = 0.78 * exp(-(gx1 * gx1 + gy1 * gy1) / 0.0024) + 0.42 * exp(-(gx2 * gx2 + gy2 * gy2) / 0.0014);",
    "    if (glint > 0.35) {",
    "      lum = max(lum, min(1.0, glint));",
    "      colr = min(vec3(1.0), vec3(0.92) + uAccent * 0.16);",
    "    }",
    "    float shadowDepth = max(0.068, cellAy * 2.8);",
    "    float upperShadow = 1.0 - sm(0.0, shadowDepth, ay - upper);",
    "    float lowerShadow = 1.0 - sm(0.0, max(0.040, cellAy * 2.8), lower - ay);",
    "    float sideShade = sm(1.28, 0.70, abs(ax));",
    "    float lightDir = clamp(0.62 - ax * 0.22 - ay * 0.38 + nz * 0.35, 0.18, 1.0);",
    "    float sphere = 0.62 + 0.38 * nz;",
    "    lum *= sphere * (0.76 + 0.24 * lightDir);",
    "    float lidCast = upperShadow * upperShadow;",
    "    lum = mix(lum, lum * 0.42 + 0.03, lidCast * 0.76);",
    "    colr = mix(colr, vec3(0.08, 0.025, 0.022), lidCast * 0.62);",
    "    lum *= 1.0 - lowerShadow * 0.55;",
    "    colr *= 1.0 - lowerShadow * 0.28;",
    "    lum *= 0.84 + 0.16 * sideShade;",
    "    float lashShade = 0.0;",
    "    if (ay < upper + shadowDepth * 0.85 && ay > upper) {",
    "      float ht = sat((ay - upper) / (shadowDepth * 0.85));",
    "      lashShade = (1.0 - ht) * 0.22;",
    "    }",
    "    lum *= 1.0 - lashShade;",
    "    if (plica > 0.18 && ax < -1.26) {",
    "      lum = mix(lum, 0.50, plica * 0.38);",
    "      colr = mix(colr, vec3(0.72, 0.38, 0.34), plica * 0.36);",
    "    }",
    "    if (ax < -1.24) {",
    "      float canthus = sm(-1.24, -1.35, ax);",
    "      lum = mix(lum, lum * 0.86 + 0.05, canthus * 0.18);",
    "      colr = mix(colr, vec3(0.66, 0.38, 0.34), canthus * 0.14);",
    "    }",
    "    if (ax < -1.28 && ay < midLid + 0.01) {",
    "      float rise = sm(-1.28, -1.36, ax) * (1.0 - sm(midLid - 0.06, midLid + 0.01, ay));",
    "      lum *= 1.0 - rise * 0.04;",
    "      colr *= 1.0 - rise * 0.05;",
    "    }",
    "    float pupilRim = 0.0;",
    "    if (rad > pupilR - 0.01 && rad < pupilR + 0.03) pupilRim = 1.0;",
    "    float limbal = 1.0 - sm(0.0, 0.03, abs(rad - irisR));",
    "    if (pupilRim > 0.5 || limbal > 0.45) {",
    "      lum = max(lum * 0.68, limbal * 0.18 + pupilRim * 0.12);",
    "    }",
    "  }",
    "  float grain = (hash(vec2(col * 0.37, row * 0.51)) - 0.5) * 0.018;",
    "  if (caruncle > 0.06 && ax < -1.16 && ay > upper - 0.008 && ay < lower + 0.008) {",
    "    float flesh = clamp(caruncle, 0.0, 1.0);",
    "    lum = mix(lum, 0.70 + carCore * 0.10, flesh);",
    "    colr = mix(colr, mix(vec3(0.84, 0.40, 0.34), vec3(0.96, 0.56, 0.46), carCore), flesh);",
    "    lum *= 1.0 - sm(0.62, 1.0, length(carP)) * 0.08;",
    "  } else if (plica > 0.14 && ax < -1.22 && ax > -1.34) {",
    "    lum = mix(lum, 0.54, plica * 0.48);",
    "    colr = mix(colr, vec3(0.78, 0.38, 0.32), plica * 0.46);",
    "  }",
    "  if (inside && ax > -1.18 && ax < 1.30) {",
    "    float hang = max(0.026, cellAy * 2.0);",
    "    if (ay > upper - 0.002 && ay < upper + hang) {",
    "      float hh = max(0.0, ay - upper);",
    "      float ht = sat(hh / hang);",
    "      float sweepH = ax >= 0.04 ? 1.0 : -0.40;",
    "      float lxH = ax + sweepH * 0.014 * ht;",
    "      float cellAxH = max(uCell.x / max(uEyeR, 1.0), 0.004);",
    "      float spacingH = cellAxH * 2.05;",
    "      float idH = lxH / spacingH;",
    "      float fH = abs(fract(idH) - 0.5) * spacingH;",
    "      float widthH = cellAxH * 0.95;",
    "      float strandH = 1.0 - sm(widthH, widthH + cellAxH * 0.18, fH);",
    "      strandH *= 1.0 - sm(0.0, hang, hh);",
    "      strandH *= sm(-1.18, -1.00, ax) * (1.0 - sm(1.16, 1.30, ax));",
    "      strandH *= step(0.12, uLid);",
    "      if (strandH > 0.10) {",
    "        lum = mix(lum, 0.16, strandH * 0.82);",
    "        colr = mix(colr, vec3(0.08, 0.012, 0.012), strandH * 0.88);",
    "      }",
    "    }",
    "  }",
    "  lum = sat(lum + grain + uGlitch * 0.05);",
    "  lum = pow(lum, 0.92);",
    "  if (lum < 0.030) lum = 0.0;",
    "  outColor = vec4(colr, lum);",
    "}"
  ].join("\n");

  var ASCII_FS = [
    "#version 300 es",
    "precision highp float;",
    "uniform vec2 uResolution;",
    "uniform vec2 uCell;",
    "uniform vec2 uOrigin;",
    "uniform float uGlyphCount;",
    "uniform float uGlitch;",
    "uniform float uVhs;",
    "uniform float uTime;",
    "uniform float uTransparent;",
    "uniform float uCols;",
    "uniform float uRows;",
    "uniform sampler2D uCells;",
    "uniform sampler2D uAtlas;",
    "out vec4 outColor;",
    "float vhsHash(vec2 p){",
    "  float n = sin(p.x * 127.1 + p.y * 311.7) * 43758.5453;",
    "  return fract(n);",
    "}",
    "float wrapCol(float c, float cols){",
    "  if (c < 0.0) c += cols;",
    "  if (c >= cols) c -= cols;",
    "  return c;",
    "}",
    "void main(){",
    "  float px = gl_FragCoord.x;",
    "  float py = uResolution.y - gl_FragCoord.y;",
    "  float col = floor((px - uOrigin.x) / uCell.x);",
    "  float row = floor((py - uOrigin.y) / uCell.y);",
    "  if (col < 0.0 || row < 0.0 || col >= uCols || row >= uRows) {",
    "    if (uTransparent > 0.5) discard;",
    "    outColor = vec4(0.02, 0.014, 0.016, 1.0);",
    "    return;",
    "  }",
    "  float shift = 0.0;",
    "  if (uGlitch > 0.08 && mod(row * 17.0 + floor(uTime * 30.0), 11.0) < uGlitch * 4.0) {",
    "    shift = mod(row * 13.0 + floor(uTime * 40.0), 7.0) - 3.0;",
    "  }",
    "  float srcRow = row;",
    "  float chroma = 0.0;",
    "  float snow = 0.0;",
    "  if (uVhs > 0.02) {",
    "    float band = floor(row / 3.0);",
    "    float tear = vhsHash(vec2(band, floor(uTime * 36.0)));",
    "    if (tear > 0.42) shift += (tear - 0.42) * 22.0 * uVhs * (tear > 0.78 ? -1.0 : 1.0);",
    "    float trackY = fract(uTime * 1.35);",
    "    float track = 1.0 - smoothstep(0.0, 0.055, abs(row / max(uRows, 1.0) - trackY));",
    "    shift += track * (7.0 + 11.0 * vhsHash(vec2(row, floor(uTime * 20.0)))) * uVhs;",
    "    if (track > 0.35) srcRow = row + floor((vhsHash(vec2(band, uTime)) - 0.5) * 4.0 * uVhs);",
    "    chroma = (1.6 + 3.4 * uVhs) * (0.55 + 0.45 * track);",
    "    snow = step(0.988, vhsHash(vec2(col + floor(uTime * 50.0), row * 1.7))) * uVhs;",
    "  }",
    "  srcRow = clamp(srcRow, 0.0, uRows - 1.0);",
    "  float srcCol = wrapCol(col - shift, uCols);",
    "  vec4 cell = texelFetch(uCells, ivec2(int(srcCol), int(uRows - 1.0 - srcRow)), 0);",
    "  float lum = cell.a;",
    "  vec3 colr = cell.rgb;",
    "  if (uVhs > 0.02) {",
    "    float colR = wrapCol(srcCol - chroma, uCols);",
    "    float colB = wrapCol(srcCol + chroma, uCols);",
    "    vec4 left = texelFetch(uCells, ivec2(int(colR), int(uRows - 1.0 - srcRow)), 0);",
    "    vec4 right = texelFetch(uCells, ivec2(int(colB), int(uRows - 1.0 - srcRow)), 0);",
    "    colr = vec3(mix(colr.r, left.r, 0.72), colr.g, mix(colr.b, right.b, 0.72));",
    "    lum = mix(lum, max(lum, max(left.a, right.a) * 0.85), 0.35 * uVhs);",
    "    float scan = mod(row, 2.0) < 1.0 ? 1.0 : 0.78;",
    "    lum *= mix(1.0, scan, 0.85 * uVhs);",
    "    lum *= 0.92 + 0.16 * vhsHash(vec2(row, floor(uTime * 24.0)));",
    "    if (snow > 0.5) {",
    "      lum = max(lum, 0.42 + 0.4 * vhsHash(vec2(col, row)));",
    "      colr = mix(colr, vec3(0.86, 0.78, 0.74), 0.7);",
    "    }",
    "  }",
    "  if (lum < 0.038) {",
    "    if (uTransparent > 0.5) discard;",
    "    outColor = vec4(0.02, 0.014, 0.016, 1.0);",
    "    return;",
    "  }",
    "  float bands = uGlyphCount - 1.0;",
    "  float glyph = clamp(floor(lum * bands), 1.0, bands);",
    "  float contrast = 0.55 + 0.45 * (glyph / bands);",
    "  colr = min(vec3(1.0), colr * (0.78 + contrast * 0.55));",
    "  float lx = (px - uOrigin.x - col * uCell.x) / uCell.x;",
    "  float ly = (py - uOrigin.y - row * uCell.y) / uCell.y;",
    "  vec2 uv = vec2((glyph + lx) / uGlyphCount, ly);",
    "  float a = texture(uAtlas, uv).a;",
    "  if (a < 0.5) {",
    "    if (uTransparent > 0.5) discard;",
    "    outColor = vec4(0.02, 0.014, 0.016, 1.0);",
    "    return;",
    "  }",
    "  outColor = vec4(colr, 1.0);",
    "}"
  ].join("\n");

  var CLOCK_VS = [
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
    "  vUv = vec2((aGlyph + aCorner.x) / uGlyphCount, aCorner.y);",
    "  vColor = aColor;",
    "}"
  ].join("\n");

  var CLOCK_FS = [
    "#version 300 es",
    "precision highp float;",
    "uniform sampler2D uAtlas;",
    "in vec2 vUv;",
    "in vec3 vColor;",
    "out vec4 outColor;",
    "void main(){",
    "  float a = texture(uAtlas, vUv).a;",
    "  if (a < 0.5) discard;",
    "  outColor = vec4(vColor, 1.0);",
    "}"
  ].join("\n");

  function createEye(canvas, opts) {
    opts = opts || {};
    var gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false
    });
    if (!gl) throw new Error("WebGL2 unavailable");

    var eyeProg = link(gl, EYE_VS, EYE_FS);
    var asciiProg = link(gl, EYE_VS, ASCII_FS);
    var clockProg = link(gl, CLOCK_VS, CLOCK_FS);
    var eyeAtlas = uploadAtlas(gl, buildAtlas(RAMP).canvas);
    var clockAtlas = uploadAtlas(gl, buildAtlas(CLOCK).canvas);

    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var eyeVao = gl.createVertexArray();
    gl.bindVertexArray(eyeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    var corner = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    var inst = gl.createBuffer();
    var clockVao = gl.createVertexArray();
    gl.bindVertexArray(clockVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, corner);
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

    var eu = {
      resolution: gl.getUniformLocation(eyeProg, "uResolution"),
      cell: gl.getUniformLocation(eyeProg, "uCell"),
      origin: gl.getUniformLocation(eyeProg, "uOrigin"),
      eye: gl.getUniformLocation(eyeProg, "uEye"),
      eyeR: gl.getUniformLocation(eyeProg, "uEyeR"),
      yaw: gl.getUniformLocation(eyeProg, "uYaw"),
      pitch: gl.getUniformLocation(eyeProg, "uPitch"),
      lid: gl.getUniformLocation(eyeProg, "uLid"),
      pupil: gl.getUniformLocation(eyeProg, "uPupil"),
      pulse: gl.getUniformLocation(eyeProg, "uPulse"),
      glitch: gl.getUniformLocation(eyeProg, "uGlitch"),
      vhs: gl.getUniformLocation(eyeProg, "uVhs"),
      time: gl.getUniformLocation(eyeProg, "uTime"),
      glyphCount: gl.getUniformLocation(eyeProg, "uGlyphCount"),
      accent: gl.getUniformLocation(eyeProg, "uAccent"),
      transparent: gl.getUniformLocation(eyeProg, "uTransparent"),
      rows: gl.getUniformLocation(eyeProg, "uRows")
    };
    var au = {
      resolution: gl.getUniformLocation(asciiProg, "uResolution"),
      cell: gl.getUniformLocation(asciiProg, "uCell"),
      origin: gl.getUniformLocation(asciiProg, "uOrigin"),
      glyphCount: gl.getUniformLocation(asciiProg, "uGlyphCount"),
      glitch: gl.getUniformLocation(asciiProg, "uGlitch"),
      vhs: gl.getUniformLocation(asciiProg, "uVhs"),
      time: gl.getUniformLocation(asciiProg, "uTime"),
      transparent: gl.getUniformLocation(asciiProg, "uTransparent"),
      cols: gl.getUniformLocation(asciiProg, "uCols"),
      rows: gl.getUniformLocation(asciiProg, "uRows"),
      cells: gl.getUniformLocation(asciiProg, "uCells"),
      atlas: gl.getUniformLocation(asciiProg, "uAtlas")
    };
    var cu = {
      resolution: gl.getUniformLocation(clockProg, "uResolution"),
      cell: gl.getUniformLocation(clockProg, "uCell"),
      origin: gl.getUniformLocation(clockProg, "uOrigin"),
      glyphCount: gl.getUniformLocation(clockProg, "uGlyphCount"),
      atlas: gl.getUniformLocation(clockProg, "uAtlas")
    };

    var state = {
      cols: opts.cols || 480,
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
      vhs: 0,
      vhsAge: -1,
      nextVhs: 0,
      lastMove: 0,
      idleSince: 0,
      cursorX: 0,
      cursorY: 0,
      cursorSeen: false,
      audio: 0,
      bass: 0,
      time: 0,
      clockText: "",
      clockDate: "",
      clockOn: false
    };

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
    var clockInstances = new Float32Array(0);
    var clockCount = 0;
    var clockBox = { left: 0, top: 0, right: 0, bottom: 0 };
    var cellTex = gl.createTexture();
    var cellFbo = gl.createFramebuffer();
    var targetCols = 0;
    var targetRows = 0;
    var clockGlyph = {};
    for (var gi = 0; gi < CLOCK.length; gi++) clockGlyph[CLOCK[gi]] = gi;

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
      if (targetCols !== cols || targetRows !== rows) {
        targetCols = cols;
        targetRows = rows;
        gl.bindTexture(gl.TEXTURE_2D, cellTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, cellFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      layoutClock();
    }

    function glyphOf(ch) {
      if (clockGlyph[ch] !== undefined) return clockGlyph[ch];
      return clockGlyph[" "] || 0;
    }

    function layoutClock() {
      clockCount = 0;
      if (!state.clockOn || !state.clockText) {
        clockBox = { left: 0, top: 0, right: 0, bottom: 0 };
        return;
      }
      var dpr0 = canvas.width / Math.max(1, canvas.clientWidth);
      var ch = Math.max(18, Math.min(30, canvas.clientHeight * 0.038)) * dpr0;
      var cw = ch / 1.45;
      var lines = [state.clockText];
      if (state.clockDate) lines.push(state.clockDate);
      var maxLen = 0;
      for (var li = 0; li < lines.length; li++) maxLen = Math.max(maxLen, lines[li].length);
      var pad = Math.max(12, canvas.width * 0.016);
      var top = state.transparent ? ch * 2.1 : pad;
      var right = canvas.width - pad;
      var left = right - maxLen * cw;
      var need = maxLen * lines.length + 4;
      if (clockInstances.length < need * 6) clockInstances = new Float32Array(need * 6);
      var bright = [
        Math.min(1, state.accent[0] * 0.28 + 0.78),
        Math.min(1, state.accent[1] * 0.28 + 0.74),
        Math.min(1, state.accent[2] * 0.28 + 0.74)
      ];
      var dim = [
        Math.min(1, state.accent[0] * 0.62 + 0.32),
        Math.min(1, state.accent[1] * 0.50 + 0.26),
        Math.min(1, state.accent[2] * 0.50 + 0.26)
      ];
      for (var row = 0; row < lines.length; row++) {
        var text = lines[row];
        var rowLeft = right - text.length * cw;
        var color = row === 0 ? bright : dim;
        for (var i = 0; i < text.length; i++) {
          var g = glyphOf(text[i]);
          if (g === 0) continue;
          var o = clockCount * 6;
          clockInstances[o] = (rowLeft + i * cw) / cw;
          clockInstances[o + 1] = (top + row * ch * 1.25) / ch;
          clockInstances[o + 2] = g;
          clockInstances[o + 3] = color[0];
          clockInstances[o + 4] = color[1];
          clockInstances[o + 5] = color[2];
          clockCount++;
        }
      }
      var dpr = canvas.width / Math.max(1, canvas.clientWidth);
      clockBox = {
        left: left / dpr,
        top: top / dpr,
        right: right / dpr,
        bottom: (top + lines.length * ch * 1.2) / dpr
      };
      state.clockCell = [cw, ch];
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
      var desYaw = clamp(-dx * 0.34 + sacc, -0.38, 0.38);
      var desPitch = clamp(dy * 0.26, -0.15, 0.10);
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
        state.nextBlink = now + 4.5 + Math.random() * 4.5;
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
      var sleepy = idle > 18 ? clamp((idle - 18) / 8, 0, 1) * 0.42 : 0;
      var focus = prox * 0.10 + state.pulse * 0.06;
      var desLid = (1 - blinkAmt) * (1 - sleepy) * (1 - focus);
      state.lid += (desLid - state.lid) * Math.min(1, dt * 14);
      state.pulse = Math.max(0, state.pulse - dt * 2.4);
      state.glitch = Math.max(0, state.glitch - dt * 2.8);
      if (state.nextVhs <= 0) state.nextVhs = now + 3;
      if (state.vhsAge < 0 && now >= state.nextVhs) {
        state.vhsAge = 0;
        state.nextVhs = now + 3;
      }
      if (state.vhsAge >= 0) {
        state.vhsAge += dt;
        var vu = state.vhsAge / 0.48;
        if (vu >= 1) {
          state.vhs = 0;
          state.vhsAge = -1;
        } else if (vu < 0.12) state.vhs = vu / 0.12;
        else if (vu > 0.72) state.vhs = (1 - vu) / 0.28;
        else state.vhs = 1;
      }
    }

    function drawClock() {
      if (!clockCount) return;
      var cell = state.clockCell || [cellW, cellH];
      gl.useProgram(clockProg);
      gl.bindVertexArray(clockVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, clockInstances.subarray(0, clockCount * 6), gl.DYNAMIC_DRAW);
      gl.uniform2f(cu.resolution, canvas.width, canvas.height);
      gl.uniform2f(cu.cell, cell[0], cell[1]);
      var clockJitter = state.vhs > 0.05 ? (Math.sin(state.time * 70) * 7 * state.vhs) : 0;
      gl.uniform2f(cu.origin, clockJitter, 0);
      gl.uniform1f(cu.glyphCount, CLOCK.length);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, clockAtlas);
      gl.uniform1i(cu.atlas, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, clockCount);
      gl.bindVertexArray(null);
    }

    function draw() {
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, cellFbo);
      gl.viewport(0, 0, cols, rows);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(eyeProg);
      gl.bindVertexArray(eyeVao);
      gl.uniform2f(eu.resolution, canvas.width, canvas.height);
      gl.uniform2f(eu.cell, cellW, cellH);
      gl.uniform2f(eu.origin, originX, originY);
      gl.uniform2f(eu.eye, eyeCx, eyeCy);
      gl.uniform1f(eu.eyeR, eyeR);
      gl.uniform1f(eu.yaw, state.yaw);
      gl.uniform1f(eu.pitch, state.pitch);
      gl.uniform1f(eu.lid, state.lid);
      gl.uniform1f(eu.pupil, state.pupil);
      gl.uniform1f(eu.pulse, state.pulse);
      gl.uniform1f(eu.glitch, state.glitch);
      gl.uniform1f(eu.vhs, state.vhs);
      gl.uniform1f(eu.time, state.time);
      gl.uniform1f(eu.glyphCount, RAMP.length);
      gl.uniform3f(eu.accent, state.accent[0], state.accent[1], state.accent[2]);
      gl.uniform1f(eu.transparent, state.transparent ? 1 : 0);
      gl.uniform1f(eu.rows, rows);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (state.transparent) gl.clearColor(0, 0, 0, 0);
      else gl.clearColor(0.02, 0.014, 0.016, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(asciiProg);
      gl.uniform2f(au.resolution, canvas.width, canvas.height);
      gl.uniform2f(au.cell, cellW, cellH);
      gl.uniform2f(au.origin, originX, originY);
      gl.uniform1f(au.glyphCount, RAMP.length);
      gl.uniform1f(au.glitch, state.glitch);
      gl.uniform1f(au.vhs, state.vhs);
      gl.uniform1f(au.time, state.time);
      gl.uniform1f(au.transparent, state.transparent ? 1 : 0);
      gl.uniform1f(au.cols, cols);
      gl.uniform1f(au.rows, rows);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cellTex);
      gl.uniform1i(au.cells, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, eyeAtlas);
      gl.uniform1i(au.atlas, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawClock();
    }

    resize();

    return {
      resize: resize,
      setCursor: setCursor,
      blink: blinkNow,
      pulse: pulse,
      setAudio: setAudio,
      setClock: function (text, date, on) {
        state.clockText = text || "";
        state.clockDate = date || "";
        state.clockOn = !!on;
        layoutClock();
      },
      clockBox: function () {
        return clockBox;
      },
      setCols: function (n) {
        state.cols = clamp(n | 0, 80, 640);
        resize();
      },
      setEyeScale: function (n) {
        state.eyeScale = clamp(n, 0.45, 1.2);
        resize();
      },
      setAccent: function (rgb) {
        state.accent = rgb;
        layoutClock();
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
