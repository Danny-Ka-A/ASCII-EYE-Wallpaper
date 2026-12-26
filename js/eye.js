(function (global) {
  "use strict";

  var RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
  var CLOCK = " 0123456789:.воскресеньепндликчтабяу";

  // How far the drawn eye extends from its center, in eyeR units: outer lash tips, brow, lower lid on a full downward gaze.
  var EYE_REACH = { side: 1.53, top: 1.00, bottom: 0.80 };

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
    "uniform float uVessel;",
    "uniform float uGlitch;",
    "uniform float uVhs;",
    "uniform float uTime;",
    "uniform float uGlyphCount;",
    "uniform vec3 uAccent;",
    "uniform float uTransparent;",
    "uniform float uRows;",
    "uniform float uCopyCount;",
    "uniform float uCopyR;",
    "uniform float uCopyPupil;",
    "uniform vec2 uCopyPos[4];",
    "uniform float uCopyOn[4];",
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
    "void lidCurves(float ax, float open, out float upper, out float lower, out float taper){",
    "  float t = sat((ax + 1.34) / 2.70);",
    "  float arch = pow(max(0.0, sin(t * 3.14159265)), 1.85);",
    "  float peak = exp(-pow((ax - 0.16) / 0.54, 2.0));",
    "  float outer = sm(0.68, 1.30, ax);",
    "  float inner = sm(-0.92, -1.32, ax);",
    "  float lookDown = sat(uPitch / 0.10);",
    "  float lookUp = sat(-uPitch / 0.15);",
    "  upper = -open * (0.048 + 0.418 * arch + 0.012 * peak) - 0.006;",
    "  lower = open * (0.032 + 0.322 * arch + 0.006 * peak) + 0.008;",
    "  upper -= outer * 0.008 * open;",
    "  lower += outer * 0.010 * open;",
    "  upper += inner * 0.004 * open;",
    "  lower -= inner * 0.002 * open;",
    "  upper += lookDown * 0.062 * open;",
    "  lower += lookDown * 0.250 * open;",
    "  upper -= lookUp * 0.040 * open;",
    "  lower -= lookUp * 0.014 * open;",
    "  taper = (1.0 - pow(sat((-0.62 - ax) / 0.82), 2.2)) * (1.0 - pow(sat((ax - 0.70) / 0.68), 2.3));",
    "  float hinge = -0.016 * ax;",
    "  upper = mix(hinge - 0.003, upper, taper);",
    "  lower = mix(hinge + 0.003, lower, taper);",
    "}",
    "float lashStroke(float ax, float h, float reach, float lean, float spacing, float seed, vec2 cell, out float t, out float halo){",
    "  t = sat(h / reach);",
    "  float fan = lean * t * (1.7 - 0.7 * t);",
    "  float root = (ax - 0.15 * fan) / (1.0 + fan);",
    "  float slot = root / spacing;",
    "  float id = floor(slot);",
    "  float bend = (hash(vec2(id, seed)) - 0.5) * (0.22 + 0.34 * t);",
    "  float f = abs(fract(slot) - 0.5 - bend) * spacing * (1.0 + fan);",
    "  float width = cell.x * mix(1.02, 0.50, t);",
    "  float len = reach * (0.62 + 0.38 * hash(vec2(id, seed + 1.3)));",
    "  float along = (1.0 - sm(len - cell.y * 1.5, len, h)) * sm(-1.22, -1.04, root) * (1.0 - sm(1.06, 1.18, root));",
    "  halo = (1.0 - sm(width, width + cell.x * 1.5, f)) * along;",
    "  return (1.0 - sm(width, width + cell.x * 0.34, f)) * along;",
    "}",
    "vec4 shadeEye(vec2 eye, float eyeR, float pupil){",
    "  float col = floor(gl_FragCoord.x);",
    "  float row = uRows - 1.0 - floor(gl_FragCoord.y);",
    "  float cx = uOrigin.x + (col + 0.5) * uCell.x;",
    "  float cy = uOrigin.y + (row + 0.5) * uCell.y;",
    "  float ax = (cx - eye.x) / eyeR;",
    "  float ay = (cy - eye.y) / eyeR;",
    "  float upper; float lower; float taper;",
    "  lidCurves(ax, clamp(uLid, 0.0, 1.08), upper, lower, taper);",
    "  float restUpper; float restLower; float restTaper;",
    "  lidCurves(ax, 1.0, restUpper, restLower, restTaper);",
    "  float cellAx = max(uCell.x / max(eyeR, 1.0), 0.004);",
    "  float cellAy = max(uCell.y / max(eyeR, 1.0), 0.012);",
    "  float midLid = (upper + lower) * 0.5;",
    "  bool inside = ax < 1.38 && ax > -1.44 && ay > upper && ay < lower;",
    "  float lum = 0.0;",
    "  vec3 colr = vec3(0.0);",
    "  vec3 tint = uAccent / max(max(uAccent.r, uAccent.g), max(uAccent.b, 0.004));",
    "  vec3 flesh = mix(tint, vec3(1.0), 0.34);",
    "  vec2 carP = vec2((ax + 1.334) / 0.054, (ay - midLid) / 0.040);",
    "  float caruncle = (1.0 - sm(0.50, 1.0, length(carP))) * step(0.30, uLid);",
    "  float carCore = (1.0 - sm(0.0, 0.80, length(carP + vec2(0.18, 0.26)))) * caruncle;",
    "  float plicaX = -1.258 + 7.0 * (ay - midLid) * (ay - midLid);",
    "  float plica = (1.0 - sm(cellAx * 0.4, cellAx * 1.7, abs(ax - plicaX))) * step(0.30, uLid);",
    "  float lashSpacing = max(0.058, cellAx * 6.4);",
    "  float lashT; float lashHalo;",
    "  if (!inside) {",
    "    float skin = fbm(vec2(ax * 2.4 + 1.7, ay * 2.8 - 0.8));",
    "    float lidW = max(0.018, cellAy * 1.15);",
    "    float creaseW = max(0.014, cellAy * 1.05);",
    "    float lowW = max(0.012, cellAy * 0.90);",
    "    float fit = mix(ax < 0.0 ? 0.40 : 0.62, 1.0, taper);",
    "    float creaseBow = (ax - 0.10) / 0.58;",
    "    float creaseY = restUpper - (0.187 + 0.012 * exp(-creaseBow * creaseBow)) * fit + (upper - restUpper) * 0.14;",
    "    float plateH = max(0.02, upper - creaseY);",
    "    float lidH = plateH + 0.105 * fit;",
    "    float lidTop = upper - lidH;",
    "    float browBot = creaseY - 0.10;",
    "    float browTop = creaseY - 0.30;",
    "    float light = clamp(0.78 - ax * 0.14 - ay * 0.22 + skin * 0.08, 0.32, 1.0);",
    "    vec2 orb = vec2((ax - 0.02) / 1.60, (ay + 0.10) / 0.90);",
    "    float orbR = length(orb);",
    "    float socket = 1.0 - sm(0.52, 1.00, orbR);",
    "    float rimD = (orbR - 1.06) / 0.17;",
    "    float rim = exp(-rimD * rimD) * clamp(0.62 - orb.x * 0.26 - orb.y * 0.24, 0.20, 1.0);",
    "    float far = sm(1.00, 1.45, orbR);",
    "    float field = fbm(vec2(ax * 1.05 + uTime * 0.025, ay * 1.05 - uTime * 0.018));",
    "    float mist = fbm(vec2(ax * 0.90 + field * 1.1 - uTime * 0.020, ay * 1.70 + field * 0.8 + uTime * 0.012));",
    "    float grit = hash(vec2(col * 0.73 + 5.0, row * 1.31 + 9.0));",
    "    float veil = sm(0.38, 0.72, mist) * (1.0 - sm(0.95, 1.95, orbR)) * light;",
    "    float haze = (veil * 0.62 + rim * (0.22 + 0.50 * mist)) * (1.0 - socket * 0.86);",
    "    if (uTransparent > 0.5) haze *= 0.80;",
    "    if (grit > 0.54) lum = (0.34 + 0.50 * fract(grit * 37.0)) * sm(0.010, 0.050, haze);",
    "    colr = (uAccent * 0.34 + tint * 0.03) * haze;",
    "    float contour = (1.0 - sm(0.0, 0.026, abs(field - 0.50))) * step(0.46, grit) * 0.080 * far;",
    "    vec2 drift = vec2(col + floor(uTime * 0.9), row - floor(uTime * 0.6));",
    "    vec2 block = floor(drift / vec2(18.0, 12.0));",
    "    vec2 home = floor(vec2(hash(block + 3.1), hash(block + 7.7)) * vec2(16.0, 10.0)) + 1.0;",
    "    vec2 off = abs(drift - block * vec2(18.0, 12.0) - home);",
    "    float wink = sm(0.10, 0.90, sin(uTime * (0.30 + 0.35 * hash(block + 5.3)) + 6.2832 * hash(block + 2.2)));",
    "    float speck = step(off.x + off.y, 0.5) * step(0.52, hash(block + 1.9)) * wink * sm(0.96, 1.20, orbR) * (0.20 + 0.24 * field);",
    "    float air = max(contour, speck);",
    "    if (air > lum) {",
    "      lum = air;",
    "      colr = uAccent * (0.20 + 1.6 * air) + tint * 0.03;",
    "    }",
    "    if (ay < browBot && ay > browTop && abs(ax) < 1.22) {",
    "      float browArch = browBot - 0.070 * pow(max(0.0, 1.0 - pow((ax - 0.04) / 1.18, 2.0)), 0.72);",
    "      float browMask = sm(browTop, browTop + 0.05, ay) * (1.0 - sm(browArch - 0.010, browArch + 0.036, ay));",
    "      browMask *= 1.0 - sm(0.62, 1.18, abs(ax - 0.10));",
    "      float hair = abs(sin(ax * 40.0 + ay * 46.0 + skin * 3.0));",
    "      hair = hair * hair * browMask * light;",
    "      lum = max(lum, hair * 0.66);",
    "      colr = max(colr, (uAccent * 0.24 + tint * 0.03) * hair);",
    "    }",
    "    float lidEnds = sm(-1.66, -1.36, ax) * (1.0 - sm(1.30, 1.60, ax));",
    "    float globe = sqrt(max(0.0, 1.0 - ax * ax * 0.34));",
    "    vec3 lidDeep = uAccent * 0.16 + tint * 0.030;",
    "    vec3 lidShadeC = uAccent * 0.34 + tint * 0.08;",
    "    vec3 lidMid = uAccent * 0.52 + tint * 0.14;",
    "    if (ay < upper && ay > lidTop - 0.08 && lidEnds > 0.0) {",
    "      float h = upper - ay;",
    "      float lidT = sat(h / lidH);",
    "      float roll = sin(sat(h / plateH) * 3.14159265);",
    "      float over = max(0.0, h - plateH);",
    "      float fold = 0.5 + 0.5 * sin(ax * 11.0 + lidT * 5.0);",
    "      float lidShade = h < plateH ? 0.13 + 0.27 * pow(max(0.0, roll), 0.8) : 0.86 * sm(0.0, 0.040, over) * exp(-over / 0.066);",
    "      lidShade *= (0.34 + 0.66 * globe) * (0.66 + 0.34 * light) * (0.84 + 0.28 * skin);",
    "      lidShade -= fold * lidT * 0.03;",
    "      lidShade *= lidEnds;",
    "      if (lidShade > lum) {",
    "        float tone = sat((lidShade - 0.06) / 0.32);",
    "        lum = lidShade + (grit - 0.5) * 0.08 * tone;",
    "        colr = mix(lidDeep, lidShadeC, sat(tone * 1.7));",
    "        colr = mix(colr, lidMid, sat(tone * 1.7 - 0.9));",
    "      }",
    "      float creaseEnds = lidEnds * sm(0.10, 0.62, taper);",
    "      float creaseBand = (1.0 - sm(0.0, creaseW * 3.2, abs(ay - creaseY))) * creaseEnds;",
    "      float creaseLine = (1.0 - sm(0.0, creaseW * 1.60, abs(ay - creaseY))) * creaseEnds;",
    "      lum = mix(lum, 0.12, creaseBand * 0.80);",
    "      lum = mix(lum, 0.05, creaseLine);",
    "      colr = mix(colr, uAccent * 0.08 + tint * 0.02, creaseBand * 0.85);",
    "    }",
    "    float lowH = 0.145 + max(0.0, restLower - lower) * 0.80;",
    "    if (ay > lower && ay < lower + lowH + 0.13 && lidEnds > 0.0) {",
    "      float d = ay - lower;",
    "      float lowT = sat(d / lowH);",
    "      float lowShade = 0.10 + 0.19 * sin(pow(lowT, 0.75) * 3.14159265);",
    "      lowShade *= 1.0 - sm(0.70, 1.0, lowT) * 0.40;",
    "      lowShade *= (0.34 + 0.66 * globe) * (0.76 + 0.24 * light) * (0.84 + 0.28 * skin) * lidEnds;",
    "      lowShade *= 1.0 - sm(lowH * 0.80, lowH + 0.13, d);",
    "      if (lowShade > lum) {",
    "        float tone = sat((lowShade - 0.05) / 0.24);",
    "        lum = lowShade + (grit - 0.5) * 0.07 * tone;",
    "        colr = mix(lidDeep, lidShadeC, sat(tone * 1.2));",
    "      }",
    "    }",
    "    float lineEnds = sm(-1.50, -1.40, ax) * (1.0 - sm(1.36, 1.44, ax));",
    "    float upperGap = upper - ay;",
    "    float lowerGap = ay - lower;",
    "    float lineW = lidW * mix(0.85, 1.55, taper);",
    "    float upperLine = upperGap >= 0.0 ? (1.0 - sm(lineW * 0.75, lineW * 1.15, upperGap)) * lineEnds : 0.0;",
    "    float lidEdge = (1.0 - sm(cellAy * 0.5, cellAy * 1.5, abs(upperGap - lineW - cellAy * 1.1))) * lineEnds * taper * globe;",
    "    float wetW = lowW * 1.7;",
    "    float wetLine = lowerGap >= 0.0 ? (1.0 - sm(wetW * 0.80, wetW * 1.15, lowerGap)) * lineEnds : 0.0;",
    "    float lowerLine = (1.0 - sm(cellAy * 0.4, cellAy * 1.2, abs(lowerGap - wetW - cellAy * 0.7))) * lineEnds;",
    "    lum = mix(lum, 0.46, lidEdge * 0.80);",
    "    colr = mix(colr, lidMid * 1.08, lidEdge * 0.80);",
    "    lum = mix(lum, 0.04, upperLine);",
    "    colr = mix(colr, uAccent * 0.06 + tint * 0.01, upperLine);",
    "    lum = mix(lum, 0.06, lowerLine * 0.88);",
    "    colr = mix(colr, uAccent * 0.08 + tint * 0.01, lowerLine * 0.88);",
    "    lum = mix(lum, 0.70 + 0.16 * globe + 0.06 * skin, wetLine);",
    "    colr = mix(colr, flesh * 0.50 + uAccent * 0.16, wetLine);",
    "    float lowerLash = 0.0;",
    "    if (lowerGap > 0.0 && lowerGap < 0.20) {",
    "      float reach = (0.100 + 0.055 * sm(-0.40, 0.90, ax)) * mix(0.70, 1.0, taper);",
    "      lowerLash = lashStroke(ax, lowerGap - wetW * 0.6, reach, 0.10, lashSpacing * 1.28, 6.4, vec2(cellAx * 0.86, cellAy), lashT, lashHalo);",
    "      lum *= 1.0 - lashHalo * 0.45;",
    "      lum = mix(lum, 0.76, lowerLash);",
    "      colr = mix(colr, uAccent * 0.54 + tint * 0.07, lowerLash);",
    "    }",
    "    float upperLash = 0.0;",
    "    if (upperGap > 0.0 && upperGap < 0.56) {",
    "      float reach = 0.22 + 0.13 * sm(-1.15, -0.15, ax) + 0.11 * sm(0.0, 0.95, ax) - 0.07 * sm(1.05, 1.40, ax);",
    "      upperLash = lashStroke(ax, upperGap, reach, 0.22, lashSpacing, 2.4, vec2(cellAx, cellAy), lashT, lashHalo);",
    "      float grown = sm(lineW * 0.55, lineW * 1.05, upperGap);",
    "      upperLash *= grown;",
    "      lum *= 1.0 - lashHalo * grown * 0.62;",
    "      lum = mix(lum, 0.88 - 0.10 * lashT, upperLash);",
    "      colr = mix(colr, mix(uAccent * 0.52 + tint * 0.06, uAccent * 0.80 + tint * 0.12, lashT), upperLash);",
    "    }",
    "    float farMask = step(0.78, abs(ay)) + step(1.58, abs(ax));",
    "    farMask = sat(farMask) * (1.0 - sm(1.90, 2.35, length(vec2(ax * 0.62, ay))));",
    "    if (abs(ax) < 1.46 && ay > browTop - 0.02 && ay < lower + 0.34) farMask = 0.0;",
    "    float screenY = gl_FragCoord.y / max(uRows, 1.0);",
    "    farMask *= sm(0.02, 0.08, screenY) * (1.0 - sm(0.92, 0.98, screenY));",
    "    float beat = floor((uTime + 0.4) / 7.6);",
    "    float phase = fract((uTime + 0.4) / 7.6);",
    "    float appear = sm(0.02, 0.08, phase) * (1.0 - sm(0.38, 0.56, phase));",
    "    float side = hash(vec2(beat, 2.3)) > 0.5 ? 1.0 : -1.0;",
    "    vec2 spot = vec2((hash(vec2(beat, 5.1)) - 0.5) * 0.80, side * (0.94 + 0.06 * hash(vec2(beat, 3.4))) - 0.10);",
    "    float mote = 0.0;",
    "    for (int i = 0; i < 5; i++) {",
    "      float fi = float(i);",
    "      vec2 mp = spot + vec2((hash(vec2(beat, fi + 1.2)) - 0.5) * 0.34, (hash(vec2(beat, fi + 4.4)) - 0.5) * 0.12);",
    "      mp += vec2(phase * 0.07 * side, -phase * 0.04);",
    "      float md = length((vec2(ax, ay) - mp) * vec2(1.0, 1.30));",
    "      float tw = 0.82 + 0.18 * sin(uTime * 2.6 + fi * 1.7);",
    "      mote = max(mote, (1.0 - sm(0.012, 0.110, md)) * tw);",
    "    }",
    "    mote *= appear * farMask;",
    "    float arcBeat = floor((uTime + 2.1) / 11.8);",
    "    float arcPhase = fract((uTime + 2.1) / 11.8);",
    "    float arcOn = sm(0.03, 0.10, arcPhase) * (1.0 - sm(0.32, 0.50, arcPhase));",
    "    float arcSide = hash(vec2(arcBeat, 8.4)) > 0.5 ? 1.0 : -1.0;",
    "    float arcCx = (hash(vec2(arcBeat, 1.7)) - 0.5) * 0.55;",
    "    float arcY = arcSide * (0.96 + 0.03 * sin((ax - arcCx) * 2.6 + arcBeat)) - 0.10;",
    "    float arc = (1.0 - sm(0.0, 0.034, abs(ay - arcY))) * (1.0 - sm(0.10, 0.30, abs(ax - arcCx))) * arcOn * farMask;",
    "    float glow = max(mote * 0.26, arc * 0.24) * (0.55 + 0.75 * grit);",
    "    if (uTransparent > 0.5) glow *= 0.90;",
    "    if (glow > lum) {",
    "      lum = glow;",
    "      colr = uAccent * (0.26 + 1.5 * glow) + tint * 0.05;",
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
    "    float pupilR = 0.145 * pupil;",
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
    "      float veinGate = mix(0.46, 0.20, clamp(uVessel, 0.0, 1.0));",
    "      if (vein > veinGate) {",
    "        lum = mix(lum, 0.36 + vein * 0.10, 0.58);",
    "        colr = min(vec3(1.0), uAccent * 0.55 + vec3(0.18, 0.07, 0.06));",
    "        if (uVessel > 0.02) {",
    "          lum = mix(lum, 0.96, uVessel);",
    "          colr = mix(colr, vec3(1.0, 0.34, 0.28), uVessel);",
    "        }",
    "      } else {",
    "        vec3 scleraDeep = vec3(0.24, 0.18, 0.18) + uAccent * 0.05;",
    "        vec3 scleraShade = vec3(0.40, 0.34, 0.32) + uAccent * 0.05;",
    "        vec3 scleraMid = vec3(0.58, 0.52, 0.48) + uAccent * 0.04;",
    "        vec3 scleraLit = vec3(0.76, 0.72, 0.68) + uAccent * 0.03;",
    "        vec3 scleraHi = vec3(0.90, 0.86, 0.82) + uAccent * 0.02;",
    "        vec3 scleraPeak = vec3(0.98, 0.95, 0.91) + uAccent * 0.015;",
    "        vec3 scleraWarm = mix(tint, vec3(1.0), 0.46) * 0.76;",
    "        vec3 scleraCool = vec3(0.58, 0.56, 0.58);",
    "        colr = mix(scleraDeep, scleraShade, sat((lum - 0.28) / 0.14));",
    "        colr = mix(colr, scleraMid, sat((lum - 0.42) / 0.14));",
    "        colr = mix(colr, scleraLit, sat((lum - 0.56) / 0.16));",
    "        colr = mix(colr, scleraHi, sat((lum - 0.70) / 0.12));",
    "        colr = mix(colr, scleraPeak, sat((lum - 0.84) / 0.12));",
    "        colr = mix(colr, scleraCool, sm(0.55, 1.05, abs(ax)) * 0.18);",
    "        float warmHue = sat((tint.r - max(tint.g, tint.b)) * 1.5);",
    "        colr = mix(dot(colr, vec3(0.3333)) * mix(vec3(1.0), tint, 0.14), colr, warmHue);",
    "        colr = mix(colr, scleraWarm, sm(-0.96, -1.26, ax) * 0.38);",
    "        if (uVessel > 0.02) {",
    "          float flush = uVessel * sm(irisR + 0.02, irisR + 0.16, rad) * (1.0 - sm(1.02, 1.30, rad));",
    "          lum = mix(lum, 0.78, flush * 0.35);",
    "          colr = mix(colr, vec3(0.92, 0.28, 0.24), flush * 0.72);",
    "        }",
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
    "    colr = mix(colr, tint * 0.080 + 0.006, lidCast * 0.62);",
    "    lum *= 1.0 - lowerShadow * 0.55;",
    "    colr *= 1.0 - lowerShadow * 0.28;",
    "    lum *= 0.84 + 0.16 * sideShade;",
    "    float lashShade = 0.0;",
    "    if (ay < upper + shadowDepth * 0.85 && ay > upper) {",
    "      float ht = sat((ay - upper) / (shadowDepth * 0.85));",
    "      lashShade = (1.0 - ht) * 0.22;",
    "    }",
    "    lum *= 1.0 - lashShade;",
    "    float canthus = sm(-1.20, -1.34, ax);",
    "    lum = mix(lum, max(lum, 0.26), canthus * 0.70);",
    "    colr = mix(colr, flesh * 0.62, canthus * 0.72);",
    "    float pupilRim = 0.0;",
    "    if (rad > pupilR - 0.01 && rad < pupilR + 0.03) pupilRim = 1.0;",
    "    float limbal = 1.0 - sm(0.0, 0.03, abs(rad - irisR));",
    "    if (pupilRim > 0.5 || limbal > 0.45) {",
    "      lum = max(lum * 0.68, limbal * 0.18 + pupilRim * 0.12);",
    "    }",
    "  }",
    "  float grain = (hash(vec2(col * 0.37, row * 0.51)) - 0.5) * 0.018;",
    "  if (inside && ax < -1.16) {",
    "    lum = mix(lum, 0.46, plica * 0.70);",
    "    colr = mix(colr, flesh * 0.74, plica * 0.70);",
    "    float carGap = (1.0 - sm(0.0, 0.22, abs(length(carP) - 1.12))) * step(0.30, uLid);",
    "    lum = mix(lum, 0.12, carGap * 0.60);",
    "    lum = mix(lum, 0.56 + carCore * 0.22, caruncle);",
    "    colr = mix(colr, mix(flesh * 0.70, flesh * 0.98, carCore), caruncle);",
    "    float carGlint = 1.0 - sm(0.4, 1.3, length(vec2((ax + 1.342) / cellAx, (ay - midLid + 0.010) / cellAy)));",
    "    lum = mix(lum, 0.96, carGlint * caruncle);",
    "    colr = mix(colr, vec3(0.90) + tint * 0.10, carGlint * caruncle);",
    "  }",
    "  if (inside && ay < upper + 0.060) {",
    "    float hang = max(0.038, cellAy * 3.0) * mix(0.55, 1.0, taper);",
    "    float hh = ay - upper;",
    "    float strandH = lashStroke(ax, 0.0, 0.10, 0.0, lashSpacing, 2.4, vec2(cellAx * 0.80, cellAy), lashT, lashHalo);",
    "    strandH *= 1.0 - sm(hang * 0.45, hang, hh);",
    "    lum = mix(lum, 0.70, strandH);",
    "    colr = mix(colr, uAccent * 0.42 + tint * 0.05, strandH);",
    "  }",
    "  lum = sat(lum + grain + uGlitch * 0.05);",
    "  lum = pow(lum, 0.92);",
    "  if (lum < 0.030) lum = 0.0;",
    "  return vec4(colr, lum);",
    "}",
    "void main(){",
    "  float col = floor(gl_FragCoord.x);",
    "  float row = uRows - 1.0 - floor(gl_FragCoord.y);",
    "  float cx = uOrigin.x + (col + 0.5) * uCell.x;",
    "  float cy = uOrigin.y + (row + 0.5) * uCell.y;",
    "  vec4 shaded = shadeEye(uEye, uEyeR, uPupil);",
    "  vec2 mainD = vec2((cx - uEye.x) / max(uEyeR, 1.0), (cy - uEye.y) / max(uEyeR, 1.0));",
    "  bool onMain = length(mainD) < 1.28 && shaded.a > 0.05;",
    "  for (int i = 0; i < 4; i++) {",
    "    if (float(i) >= uCopyCount || uCopyOn[i] < 0.02 || onMain) continue;",
    "    vec2 d = vec2((cx - uCopyPos[i].x) / max(uCopyR, 1.0), (cy - uCopyPos[i].y) / max(uCopyR, 1.0));",
    "    if (abs(d.x) > 1.68 || abs(d.y) > 1.22) continue;",
    "    vec4 copy = shadeEye(uCopyPos[i], uCopyR, uCopyPupil);",
    "    float fade = uCopyOn[i];",
    "    if (copy.a > 0.028) {",
    "      shaded.rgb = mix(shaded.rgb, copy.rgb, fade);",
    "      shaded.a = max(shaded.a, copy.a * fade);",
    "    }",
    "  }",
    "  outColor = shaded;",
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
    "uniform vec2 uEye;",
    "uniform float uEyeR;",
    "uniform vec3 uAccent;",
    "uniform sampler2D uCells;",
    "uniform sampler2D uAtlas;",
    "out vec4 outColor;",
    "float vhsHash(vec2 p){",
    "  float n = sin(p.x * 127.1 + p.y * 311.7) * 43758.5453;",
    "  return fract(n);",
    "}",
    "vec3 paper(vec2 p){",
    "  vec2 g = (p - uEye) / uEyeR;",
    "  float ring = length(vec2(g.x * 0.62, g.y + 0.08));",
    "  float glow = smoothstep(0.42, 1.02, ring) * (1.0 - smoothstep(0.96, 2.10, ring));",
    "  glow *= clamp(0.72 - g.x * 0.16 - g.y * 0.18, 0.30, 1.0);",
    "  float dither = (vhsHash(floor(p)) - 0.5) / 255.0;",
    "  return vec3(0.015, 0.012, 0.014) + uAccent * (0.008 + 0.034 * glow) + dither;",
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
    "    outColor = vec4(paper(vec2(px, py)), 1.0);",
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
    "    outColor = vec4(paper(vec2(px, py)), 1.0);",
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
    "    outColor = vec4(paper(vec2(px, py)), 1.0);",
    "    return;",
    "  }",
    "  if (uTransparent < 0.5) colr = max(colr, paper(vec2(px, py)));",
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
      vessel: gl.getUniformLocation(eyeProg, "uVessel"),
      glitch: gl.getUniformLocation(eyeProg, "uGlitch"),
      vhs: gl.getUniformLocation(eyeProg, "uVhs"),
      time: gl.getUniformLocation(eyeProg, "uTime"),
      glyphCount: gl.getUniformLocation(eyeProg, "uGlyphCount"),
      accent: gl.getUniformLocation(eyeProg, "uAccent"),
      transparent: gl.getUniformLocation(eyeProg, "uTransparent"),
      rows: gl.getUniformLocation(eyeProg, "uRows"),
      copyCount: gl.getUniformLocation(eyeProg, "uCopyCount"),
      copyR: gl.getUniformLocation(eyeProg, "uCopyR"),
      copyPupil: gl.getUniformLocation(eyeProg, "uCopyPupil"),
      copyPos: gl.getUniformLocation(eyeProg, "uCopyPos[0]"),
      copyOn: gl.getUniformLocation(eyeProg, "uCopyOn[0]")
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
      eye: gl.getUniformLocation(asciiProg, "uEye"),
      eyeR: gl.getUniformLocation(asciiProg, "uEyeR"),
      accent: gl.getUniformLocation(asciiProg, "uAccent"),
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
      copiesEnabled: !!opts.copies,
      copyAge: -1,
      copyLeaving: false,
      copyLeaveAt: 0,
      copyStarted: 0,
      copyCount: 0,
      copyR: 40,
      copyPos: new Float32Array(8),
      copyOn: new Float32Array(4),
      nextCopies: 0,
      nightPreviewUntil: 0,
      yaw: 0,
      pitch: 0,
      vyaw: 0,
      vpitch: 0,
      pupil: 1,
      lid: 1,
      blink: -1,
      blinkKind: "normal",
      blinkDur: 0.28,
      doubleLeft: 0,
      blinkGapUntil: 0,
      nextBlink: 3.2,
      nextEvent: 0,
      glanceUntil: 0,
      holdLidUntil: 0,
      liftLidUntil: 0,
      vessel: 0,
      vesselHoldUntil: 0,
      audioGain: 1,
      pulse: 0,
      glitch: 0,
      vhs: 0,
      vhsAge: -1,
      vhsStrong: false,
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
      clockOn: false,
      typing: false,
      typePreviewUntil: 0,
      noticeUntil: 0,
      noticeX: 0,
      noticeY: 0,
      nextNotice: 0,
      morningPreviewUntil: 0,
      eveningPreviewUntil: 0,
      locked: false,
      lockPreviewUntil: 0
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
      var frameMin = Math.min(canvas.width, canvas.height);
      var margin = Math.max(8, frameMin * 0.02);
      eyeR = Math.min(
        frameMin * 0.46 * state.eyeScale,
        (canvas.width * 0.5 - margin) / EYE_REACH.side,
        (canvas.height * 0.54 - margin) / EYE_REACH.top,
        (canvas.height * 0.46 - margin) / EYE_REACH.bottom
      );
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

    // Keeps the accent's hue and adds only as much white as a readable luminance needs, so dark blues lift more than reds.
    function clockTone(accent, luma, gain) {
      var peak = Math.max(accent[0], accent[1], accent[2], 0.004);
      var hue = [accent[0] / peak, accent[1] / peak, accent[2] / peak];
      var own = hue[0] * 0.30 + hue[1] * 0.59 + hue[2] * 0.11;
      var lift = clamp((luma - own) / Math.max(0.001, 1 - own), 0.08, 0.62);
      return hue.map(function (v) { return (v + (1 - v) * lift) * gain; });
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
      var bright = clockTone(state.accent, 0.66, 1.0);
      var dim = clockTone(state.accent, 0.52, 0.80);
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
      state.glanceUntil = 0;
    }

    function releaseCursor() {
      state.cursorSeen = false;
    }

    function startBlink(kind) {
      if (state.blink >= 0 || state.blinkGapUntil > state.time) return;
      state.blink = 0;
      state.blinkKind = kind || "normal";
      state.blinkDur = state.blinkKind === "slow" ? 0.78 : 0.28;
      state.doubleLeft = state.blinkKind === "double" ? 1 : 0;
    }

    function blinkNow() {
      startBlink("normal");
    }

    function pulse() {
      state.pulse = 1;
      state.glitch = Math.max(state.glitch, 0.55);
      blinkNow();
    }

    function nightWeight() {
      var d = new Date();
      if (state.nightPreviewUntil > state.time) return 1;
      var h = d.getHours() + d.getMinutes() / 60;
      if (h >= 23) return Math.min(1, (h - 23) / 2);
      if (h < 5) return 1;
      if (h < 7) return 1 - (h - 5) / 2;
      return 0;
    }

    function dayMood() {
      if (state.morningPreviewUntil > state.time) return { morning: 1, evening: 0 };
      if (state.eveningPreviewUntil > state.time) return { morning: 0, evening: 1 };
      var d = new Date();
      var h = d.getHours() + d.getMinutes() / 60;
      var morning = 0;
      var evening = 0;
      if (h >= 7 && h < 11) morning = 1 - (h - 7) / 4;
      if (h >= 18 && h < 23) evening = Math.min(1, (h - 18) / 4);
      return { morning: morning, evening: evening };
    }

    function setTyping(on) {
      state.typing = !!on;
    }

    function setLocked(on) {
      on = !!on;
      if (on) {
        state.locked = true;
        state.blink = -1;
        state.blinkGapUntil = 0;
        state.doubleLeft = 0;
        return;
      }
      if (!state.locked) return;
      state.locked = false;
      state.lid = Math.min(state.lid, 0.06);
      state.blink = -1;
      state.blinkGapUntil = 0;
      state.doubleLeft = 0;
      startBlink("normal");
    }

    function playEvent(name) {
      var now = state.time;
      if (name === "double") startBlink("double");
      else if (name === "slow") startBlink("slow");
      else if (name === "glance" && state.clockOn && clockCount) state.glanceUntil = now + 1.35;
      else if (name === "vessels") {
        state.vessel = 1;
        state.vesselHoldUntil = now + 1.6;
      }
      else if (name === "vhs") {
        state.vhsAge = 0;
        state.vhsStrong = true;
        state.nextVhs = now + 5;
      } else if (name === "copies" && state.copiesEnabled) {
        state.copyAge = 0;
        state.copyLeaving = false;
        state.copyLeaveAt = 0;
        state.copyStarted = now;
        state.copyCount = 1;
        state.copyOn[0] = 1;
        state.copyOn[1] = state.copyOn[2] = state.copyOn[3] = 0;
        state.nextCopies = now + 90 + Math.random() * 70;
      } else if (name === "night") {
        state.nightPreviewUntil = now + 6;
        state.morningPreviewUntil = 0;
        state.eveningPreviewUntil = 0;
        state.lid = Math.min(state.lid, 0.58);
      } else if (name === "type") {
        state.typePreviewUntil = now + 2.4;
      } else if (name === "notice") {
        var side = Math.random() < 0.5 ? -1 : 1;
        state.noticeUntil = now + 0.48;
        state.noticeX = eyeCx + side * eyeR * 2.6;
        state.noticeY = eyeCy + (Math.random() * 0.7 - 0.2) * eyeR;
      } else if (name === "morning") {
        state.morningPreviewUntil = now + 6;
        state.eveningPreviewUntil = 0;
        state.nightPreviewUntil = 0;
      } else if (name === "evening") {
        state.eveningPreviewUntil = now + 6;
        state.morningPreviewUntil = 0;
        state.nightPreviewUntil = 0;
      } else if (name === "lock") {
        setLocked(true);
        state.lockPreviewUntil = now + 2.2;
      }
    }

    function debugEvent(name) {
      if (name === "double" || name === "slow" || name === "mute" || name === "pause" || name === "track") {
        state.blink = -1;
        state.blinkGapUntil = 0;
        state.doubleLeft = 0;
      }
      if (name === "mute" || name === "pause" || name === "resume" || name === "track") react(name);
      else playEvent(name);
    }

    function react(kind) {
      var now = state.time;
      if (kind === "mute") startBlink("normal");
      else if (kind === "pause") {
        startBlink("slow");
        state.holdLidUntil = now + 1.5;
      } else if (kind === "resume") {
        state.liftLidUntil = now + 0.9;
        state.pulse = Math.max(state.pulse, 0.45);
      } else if (kind === "track") {
        startBlink("normal");
        state.vessel = 1;
        state.vesselHoldUntil = now + 1.6;
      }
    }

    function setAudio(level, bass) {
      var gain = state.audioGain;
      state.audio = clamp(level * gain, 0, 1.6);
      var nextBass = clamp(bass * gain, 0, 1.6);
      var jump = nextBass - state.bass;
      state.bass = nextBass;
      if (jump > 0.14) {
        state.vessel = 1;
        state.vesselHoldUntil = Math.max(state.vesselHoldUntil, state.time + 0.7);
      }
      if (state.audio > 0.34) state.glitch = Math.max(state.glitch, Math.min(0.9, (state.audio - 0.22) * 0.85));
    }

    function step(dt, now) {
      state.time = now;
      if (state.lockPreviewUntil > 0 && now >= state.lockPreviewUntil) {
        state.lockPreviewUntil = 0;
        setLocked(false);
      }
      if (state.nextNotice <= 0) state.nextNotice = now + 28;
      if (!state.locked && state.copyAge < 0 && now >= state.nextNotice) {
        playEvent("notice");
        state.nextNotice = now + 36 + Math.random() * 40;
      }
      if (state.nextEvent <= 0) state.nextEvent = now + 9;
      if (now >= state.nextEvent) {
        var roll = Math.random();
        if (roll < 0.24) playEvent("double");
        else if (roll < 0.44) playEvent("slow");
        else if (roll < 0.64) playEvent("glance");
        else if (roll < 0.82) playEvent("vessels");
        else playEvent("vhs");
        state.nextEvent = now + 11 + Math.random() * 10;
      }

      var idle = state.cursorSeen ? now - state.lastMove : 0;
      var tx;
      var ty;
      var glancing = state.glanceUntil > now && state.clockOn && clockCount;
      var typing = !state.locked && (state.typing || state.typePreviewUntil > now);
      var noticing = !state.locked && !typing && state.noticeUntil > now;
      if (state.locked) {
        tx = eyeCx;
        ty = eyeCy;
      } else if (typing) {
        tx = eyeCx;
        ty = eyeCy + eyeR * 1.15;
      } else if (noticing) {
        tx = state.noticeX;
        ty = state.noticeY;
      } else if (glancing) {
        var dpr = canvas.width / Math.max(1, canvas.clientWidth);
        tx = ((clockBox.left + clockBox.right) * 0.5) * dpr;
        ty = ((clockBox.top + clockBox.bottom) * 0.5) * dpr;
      } else if (!state.cursorSeen) {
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
      var sacc = idle > 5.5 || glancing ? 0 : 0.012 * Math.sin(now * 2.3);
      var desYaw = clamp(-dx * 0.34 + sacc, -0.38, 0.38);
      var pitchMin = glancing || noticing ? -0.24 : -0.15;
      var pitchMax = typing ? 0.18 : 0.10;
      var desPitch = clamp(dy * 0.26, pitchMin, pitchMax);
      var stiff = noticing ? 120 : 64;
      var damp = 14;
      state.vyaw += ((desYaw - state.yaw) * stiff - state.vyaw * damp) * dt;
      state.vpitch += ((desPitch - state.pitch) * stiff - state.vpitch * damp) * dt;
      state.yaw += state.vyaw * dt;
      state.pitch += state.vpitch * dt;

      var prox = clamp(1 - Math.hypot(tx - eyeCx, ty - eyeCy) / (eyeR * 3.2), 0, 1);
      var breath = 0.03 * Math.sin(now * 1.05) + (idle > 4 ? 0.018 * Math.sin(now * 0.47) : 0);
      var desPupil = 1.08 - prox * 0.38 + state.bass * 0.22 + breath - state.pulse * 0.12;
      if (state.copyAge >= 0) desPupil *= 0.62;
      if (typing) desPupil *= 0.68;
      state.pupil += (desPupil - state.pupil) * Math.min(1, dt * 8);

      if (state.blink < 0 && state.blinkGapUntil > 0 && now >= state.blinkGapUntil) {
        state.blinkGapUntil = 0;
        state.blink = 0;
        state.blinkDur = 0.26;
      }
      if (state.blink < 0 && state.blinkGapUntil <= 0 && now > state.nextBlink) {
        startBlink("normal");
        state.nextBlink = now + 4.5 + Math.random() * 4.5;
      }
      var blinkAmt = 0;
      if (state.blink >= 0) {
        state.blink += dt;
        var u = state.blink / state.blinkDur;
        var closeEnd = state.blinkKind === "slow" ? 0.42 : 0.38;
        var holdEnd = state.blinkKind === "slow" ? 0.58 : 0.5;
        if (u < closeEnd) blinkAmt = Math.sin((u / closeEnd) * Math.PI * 0.5);
        else if (u < holdEnd) blinkAmt = 1;
        else if (u < 1) blinkAmt = Math.sin((1 - (u - holdEnd) / (1 - holdEnd)) * Math.PI * 0.5);
        else if (state.doubleLeft > 0) {
          state.doubleLeft -= 1;
          state.blink = -1;
          state.blinkGapUntil = now + 0.12;
        } else {
          state.blink = -1;
          state.blinkKind = "normal";
          state.blinkDur = 0.28;
        }
      }
      var sleepy = idle > 18 ? clamp((idle - 18) / 8, 0, 1) * 0.42 : 0;
      var focus = prox * 0.10 + state.pulse * 0.06;
      var night = nightWeight();
      if (state.nightPreviewUntil > now) night = 1;
      var mood = dayMood();
      var evening = mood.evening * (1 - night);
      var morning = mood.morning * (1 - night);
      var desLid = (1 - blinkAmt) * (1 - sleepy) * (1 - focus) * (1 - night * 0.42) * (1 - evening * 0.18);
      desLid += morning * 0.08;
      if (state.holdLidUntil > now) desLid = Math.min(desLid, 0.74);
      if (!state.locked) {
        desLid += state.audio * 0.08;
        if (state.liftLidUntil > now) desLid += 0.06;
      } else {
        desLid = 0;
      }
      desLid = clamp(desLid, 0, 1.08);
      state.lid += (desLid - state.lid) * Math.min(1, dt * 14);
      state.pulse = Math.max(0, state.pulse - dt * 2.4);
      if (state.vesselHoldUntil > now) state.vessel = 1;
      else state.vessel = Math.max(0, state.vessel - dt * 0.8);
      state.glitch = Math.max(0, state.glitch - dt * 2.8);
      if (state.nextVhs <= 0) state.nextVhs = now + 5;
      if (state.vhsAge < 0 && now >= state.nextVhs) {
        state.vhsAge = 0;
        state.vhsStrong = false;
        state.nextVhs = now + 5;
      }
      if (state.vhsAge >= 0) {
        state.vhsAge += dt;
        var vhsDur = state.vhsStrong ? 0.86 : 0.48;
        var vu = state.vhsAge / vhsDur;
        var peak = state.vhsStrong ? 1.65 : 1;
        if (vu >= 1) {
          state.vhs = 0;
          state.vhsAge = -1;
          state.vhsStrong = false;
        } else if (vu < 0.12) state.vhs = peak * (vu / 0.12);
        else if (vu > 0.72) state.vhs = peak * ((1 - vu) / 0.28);
        else state.vhs = peak;
      }
      if (state.copiesEnabled) {
        if (state.nextCopies <= 0) state.nextCopies = now + 55;
        if (state.copyAge < 0 && now >= state.nextCopies) playEvent("copies");
        if (state.copyAge >= 0) {
          state.copyAge = now - state.copyStarted;
          if (state.copyAge >= 5) {
            if (!state.copyLeaving) {
              state.copyLeaving = true;
              state.copyLeaveAt = now + 0.28;
              state.vhsAge = 0;
              state.vhsStrong = true;
              state.vhs = Math.max(state.vhs, 0.55);
              state.glitch = Math.max(state.glitch, 1);
              state.nextVhs = now + 5;
            }
            if (state.vhs >= 1.15 || now >= state.copyLeaveAt) {
              state.copyAge = -1;
              state.copyLeaving = false;
              state.copyLeaveAt = 0;
              state.copyCount = 0;
              state.copyOn[0] = state.copyOn[1] = state.copyOn[2] = state.copyOn[3] = 0;
            } else {
              state.copyCount = 4;
              state.copyOn[0] = state.copyOn[1] = state.copyOn[2] = state.copyOn[3] = 1;
            }
          } else {
            state.copyCount = Math.min(4, Math.floor(state.copyAge / 0.3) + 1);
            for (var ci = 0; ci < 4; ci++) {
              var born = state.copyAge - ci * 0.3;
              state.copyOn[ci] = ci < state.copyCount ? clamp(born / 0.12, 0, 1) : 0;
            }
          }
        }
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
      gl.uniform1f(eu.vessel, state.vessel);
      gl.uniform1f(eu.glitch, state.glitch);
      gl.uniform1f(eu.vhs, state.vhs);
      gl.uniform1f(eu.time, state.time);
      gl.uniform1f(eu.glyphCount, RAMP.length);
      gl.uniform3f(eu.accent, state.accent[0], state.accent[1], state.accent[2]);
      gl.uniform1f(eu.transparent, state.transparent ? 1 : 0);
      gl.uniform1f(eu.rows, rows);
      var copyR = clamp(Math.min(eyeR * 0.30, canvas.height * 0.15), 42, eyeR * 0.32);
      var inset = copyR * 1.78 + 8;
      var topY = Math.max(copyR * 1.28, canvas.height * 0.22);
      var botY = Math.min(canvas.height - copyR * 1.18, canvas.height * 0.78);
      state.copyR = copyR;
      state.copyPos[0] = inset;
      state.copyPos[1] = topY;
      state.copyPos[2] = canvas.width - inset;
      state.copyPos[3] = topY;
      state.copyPos[4] = inset;
      state.copyPos[5] = botY;
      state.copyPos[6] = canvas.width - inset;
      state.copyPos[7] = botY;
      gl.uniform1f(eu.copyCount, state.copiesEnabled ? state.copyCount : 0);
      gl.uniform1f(eu.copyR, state.copyR);
      gl.uniform1f(eu.copyPupil, state.pupil);
      gl.uniform2fv(eu.copyPos, state.copyPos);
      gl.uniform1fv(eu.copyOn, state.copyOn);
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
      gl.uniform2f(au.eye, eyeCx, eyeCy);
      gl.uniform1f(au.eyeR, eyeR);
      gl.uniform3f(au.accent, state.accent[0], state.accent[1], state.accent[2]);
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
      releaseCursor: releaseCursor,
      blink: blinkNow,
      pulse: pulse,
      setAudio: setAudio,
      setAudioGain: function (n) {
        state.audioGain = clamp(Number(n) || 0, 0, 1.6);
      },
      playEvent: playEvent,
      react: react,
      debugEvent: debugEvent,
      setTyping: setTyping,
      setLocked: setLocked,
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
      // Excludes the clock shift: the runtime derives that shift from this value, so including it makes the eye hop every tick.
      eyeCenter: function () {
        var dpr = canvas.width / Math.max(1, canvas.clientWidth);
        return { x: (eyeCx - eyeShiftX) / dpr, y: (eyeCy - eyeShiftY) / dpr, r: eyeR / dpr };
      }
    };
  }

  global.AsciiEye = { create: createEye };
})(window);
