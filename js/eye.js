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
    "  float corner = uPitch * 0.10;",
    "  float arch = pow(max(0.0, 1.0 - ax * ax / 1.55), 0.72);",
    "  float inner = sm(-0.15, -1.15, ax);",
    "  upper = corner - uLid * 0.78 * arch - 0.02 + inner * 0.03;",
    "  lower = corner + uLid * 0.64 * arch + 0.01 + inner * 0.04;",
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
    "  bool inside = abs(ax) < 1.30 && ay > upper && ay < lower;",
    "  float lum = 0.0;",
    "  vec3 colr = vec3(0.0);",
    "  float corner = uPitch * 0.10;",
    "  vec2 carP = vec2((ax + 1.12) / 0.24, (ay - corner + 0.01) / 0.16);",
    "  float caruncle = 1.0 - sm(0.38, 1.00, length(carP));",
    "  float carRim = sm(0.58, 0.92, length(carP)) * (1.0 - sm(0.96, 1.10, length(carP)));",
    "  if (!inside) {",
    "    float distEye = length(vec2(ax * 0.92, ay));",
    "    float skin = fbm(vec2(ax * 2.4 + 3.1, ay * 2.6 - 1.7));",
    "    float near = 1.0 - sm(1.05, 1.95, distEye);",
    "    float creaseY = upper - max(0.12, cellAy * 6.0);",
    "    float lidW = max(0.024, cellAy * 1.45);",
    "    float creaseW = max(0.022, cellAy * 1.35);",
    "    float lowW = max(0.020, cellAy * 1.25);",
    "    float upperLine = 0.0;",
    "    float creaseLine = 0.0;",
    "    float lowerLine = 0.0;",
    "    if (abs(ax) < 1.28) {",
    "      upperLine = 1.0 - sm(0.0, lidW, abs(ay - upper));",
    "      creaseLine = 1.0 - sm(0.0, creaseW, abs(ay - creaseY));",
    "      lowerLine = 1.0 - sm(0.0, lowW, abs(ay - lower));",
    "    }",
    "    float lash = 0.0;",
    "    if (ay < upper && ay > upper - 0.22 && abs(ax) < 1.16) {",
    "      float strand = abs(sin(ax * 26.0 + noise(vec2(ax * 8.0, 2.2)) * 1.4));",
    "      lash = sm(0.70, 0.96, strand) * (1.0 - sm(0.0, 0.22, upper - ay));",
    "    }",
    "    float brow = ay < upper ? sm(upper - 0.62, upper - 0.16, ay) : 0.0;",
    "    float under = ay > lower ? 1.0 - sm(lower, lower + 0.28, ay) : 0.0;",
    "    float foldGap = 0.0;",
    "    if (ay < upper - lidW && ay > creaseY + creaseW) {",
    "      foldGap = 1.0;",
    "    }",
    "    lum = (0.05 + skin * 0.16) * near;",
    "    lum *= 1.0 - brow * 0.35;",
    "    lum *= 1.0 - under * 0.30;",
    "    if (foldGap > 0.5) lum = max(0.07, lum * 0.55);",
    "    if (lum > 0.035) colr = mix(uAccent * 0.55, uAccent * 0.85 + vec3(0.08, 0.03, 0.03), skin);",
    "    if (creaseLine > 0.35 && abs(ax) < 1.18) {",
    "      lum = max(lum, 0.52 + creaseLine * 0.18);",
    "      colr = min(vec3(1.0), uAccent * 0.35 + vec3(0.42, 0.22, 0.18));",
    "    }",
    "    if (upperLine > 0.32 || lash > 0.62) {",
    "      lum = max(lum, 0.74 + upperLine * 0.16);",
    "      colr = min(vec3(1.0), uAccent * 0.22 + vec3(0.62, 0.38, 0.30));",
    "    } else if (lowerLine > 0.32) {",
    "      lum = max(lum, 0.76);",
    "      colr = min(vec3(1.0), uAccent * 0.22 + vec3(0.58, 0.36, 0.28));",
    "    }",
    "    if (caruncle > 0.16 && ax < -0.86) {",
    "      lum = max(lum, 0.58 + caruncle * 0.30);",
    "      colr = mix(colr, min(vec3(1.0), vec3(1.0, 0.46, 0.40) + uAccent * 0.05), clamp(caruncle, 0.0, 1.0));",
    "      if (carRim > 0.22) {",
    "        lum = 0.20;",
    "        colr = vec3(0.38, 0.12, 0.11);",
    "      }",
    "    }",
    "    float field = fbm(vec2(ax * 1.05 + uTime * 0.025, ay * 1.05 - uTime * 0.018));",
    "    float ridge = abs(field - 0.50);",
    "    float far = sm(1.35, 2.8, distEye);",
    "    float contour = (1.0 - sm(0.0, 0.034, ridge)) * 0.16 * far;",
    "    float drift = hash(vec2(floor(col + floor(uTime * 1.6)), floor(row - floor(uTime * 1.1))));",
    "    float speck = step(0.972, drift) * (0.16 + 0.12 * field);",
    "    float mist = sm(0.58, 0.86, field) * 0.09 * (0.40 + far);",
    "    float air = max(contour, max(speck, mist));",
    "    if (uTransparent > 0.5) air *= 0.55;",
    "    if (air > lum && caruncle < 0.18 && upperLine < 0.32 && creaseLine < 0.35 && lowerLine < 0.32) {",
    "      lum = air;",
    "      colr = mix(uAccent * 0.38, vec3(0.34, 0.26, 0.26), 0.40 + field * 0.25);",
    "    }",
    "  } else {",
    "    float rr = ax * ax + ay * ay;",
    "    float nz = rr < 1.05 ? sqrt(max(0.0, 1.05 - rr)) : 0.0;",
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
    "      float fiber = 0.5 + 0.5 * sin(ang * 28.0 + wobble * 3.2 + rad * 5.0);",
    "      float fine = 0.5 + 0.5 * sin(ang * 56.0 - wobble * 2.0 + rad * 9.0);",
    "      fiber = pow(fiber, 1.25);",
    "      float crypt = sm(0.55, 0.84, fbm(vec2(cos(ang) * 6.0, sin(ang) * 6.0 + rad * 4.5)));",
    "      float depth = sm(pupilR, irisR, rad);",
    "      float collarette = exp(-pow((rad - pupilR - 0.048) * 20.0, 2.0));",
    "      float ring = 0.5 + 0.5 * sin(rad * 42.0 + wobble * 1.5);",
    "      float body = 0.28 + fiber * 0.38 + fine * 0.12 + ring * 0.06 + depth * 0.08;",
    "      body -= crypt * 0.20;",
    "      body += collarette * 0.18;",
    "      body *= 0.78 + 0.22 * wobble;",
    "      float limbus = sm(irisR - 0.07, irisR - 0.01, rad);",
    "      body *= 1.0 - limbus * 0.58;",
    "      body += uPulse * 0.08;",
    "      lum = clamp(body, 0.14, 0.99);",
    "      float warm = 0.80 + fiber * 0.24 + collarette * 0.10;",
    "      colr = min(vec3(1.0), uAccent * (1.18 + lum * 1.08) * warm + vec3(0.15, 0.035, 0.03));",
    "      if (pupilEdge < 1.0) {",
    "        lum = mix(0.03, lum, pupilEdge);",
    "        colr = mix(vec3(0.02, 0.01, 0.012), colr, pupilEdge);",
    "      }",
    "    } else {",
    "      float shadeS = 0.90 - rad * 0.06 - (1.0 - nz) * 0.16 - sm(0.2, 0.9, ay) * 0.04;",
    "      float grainS = (fbm(vec2(ax * 7.0, ay * 7.0)) - 0.5) * 0.08;",
    "      float vein = pow(abs(sin(ang * 8.0 + sin(rad * 11.0) * 1.1)), 40.0);",
    "      float fineVein = pow(abs(sin(ang * 17.0 - cos(rad * 15.0))), 52.0);",
    "      vein = max(vein, fineVein * 0.65) * sm(irisR + 0.015, irisR + 0.14, rad) * (1.0 - sm(1.08, 1.30, rad));",
    "      lum = clamp(shadeS + grainS, 0.52, 0.98);",
    "      float limb = sm(irisR, irisR + 0.05, rad);",
    "      lum *= 0.42 + 0.58 * limb;",
    "      float wet = sm(0.2, 0.9, nz) * 0.05;",
    "      lum = clamp(lum + wet, 0.0, 1.0);",
    "      if (vein > 0.48) {",
    "        lum = 0.50 + vein * 0.16;",
    "        colr = min(vec3(1.0), uAccent * 0.92 + vec3(0.08));",
    "      } else {",
    "        float tone = 0.78 + lum * 0.18;",
    "        colr = min(vec3(1.0), vec3(tone) + uAccent * 0.08);",
    "      }",
    "    }",
    "    float gx1 = ax + 0.16 - uYaw * 0.25;",
    "    float gy1 = ay - 0.14 - uPitch * 0.22;",
    "    float gx2 = ax - 0.22 - uYaw * 0.18;",
    "    float gy2 = ay + 0.10 - uPitch * 0.16;",
    "    float glint = exp(-(gx1 * gx1 + gy1 * gy1) / 0.006) + 0.55 * exp(-(gx2 * gx2 + gy2 * gy2) / 0.0022);",
    "    if (glint > 0.35) {",
    "      lum = max(lum, min(1.0, glint));",
    "      colr = min(vec3(1.0), vec3(0.92) + uAccent * 0.16);",
    "    }",
    "    float shadowDepth = max(0.20, cellAy * 8.0);",
    "    float upperShadow = 1.0 - sm(0.0, shadowDepth, ay - upper);",
    "    float lowerShadow = 1.0 - sm(cellAy * 0.4, max(0.06, cellAy * 2.6), lower - ay);",
    "    float cornerShade = sm(1.28, 0.82, abs(ax));",
    "    lum = mix(lum, 0.13, upperShadow * 0.94);",
    "    colr = mix(colr, vec3(0.30, 0.10, 0.10), upperShadow * 0.82);",
    "    lum *= 1.0 - lowerShadow * 0.42;",
    "    colr *= 1.0 - lowerShadow * 0.25;",
    "    lum *= 0.84 + 0.16 * cornerShade;",
    "    float pupilRim = 0.0;",
    "    if (rad > pupilR - 0.01 && rad < pupilR + 0.03) pupilRim = 1.0;",
    "    float limbal = 1.0 - sm(0.0, 0.03, abs(rad - irisR));",
    "    if (pupilRim > 0.5 || limbal > 0.45) {",
    "      lum = max(lum * 0.72, limbal * 0.22 + pupilRim * 0.16);",
    "    }",
    "    if (caruncle > 0.14 && ax < -0.86) {",
    "      float flesh = clamp(caruncle, 0.0, 1.0);",
    "      lum = mix(lum, 0.62 + flesh * 0.26, flesh);",
    "      colr = mix(colr, min(vec3(1.0), vec3(1.0, 0.44, 0.38) + uAccent * 0.04), flesh);",
    "      if (carRim > 0.18) {",
    "        lum = mix(lum, 0.22, carRim);",
    "        colr = mix(colr, vec3(0.36, 0.12, 0.11), carRim);",
    "      }",
    "    }",
    "  }",
    "  float grain = (hash(vec2(col * 0.37, row * 0.51)) - 0.5) * 0.02;",
    "  lum = sat(lum + grain + uGlitch * 0.05);",
    "  lum = pow(lum, 0.88);",
    "  if (lum < 0.038) lum = 0.0;",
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
    "uniform float uTime;",
    "uniform float uTransparent;",
    "uniform float uCols;",
    "uniform float uRows;",
    "uniform sampler2D uCells;",
    "uniform sampler2D uAtlas;",
    "out vec4 outColor;",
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
    "  float srcCol = col - shift;",
    "  if (srcCol < 0.0) srcCol += uCols;",
    "  if (srcCol >= uCols) srcCol -= uCols;",
    "  vec4 cell = texelFetch(uCells, ivec2(int(srcCol), int(uRows - 1.0 - row)), 0);",
    "  float lum = cell.a;",
    "  vec3 colr = cell.rgb;",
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
      var desYaw = clamp(-dx * 0.42 + sacc, -0.72, 0.72);
      var desPitch = clamp(dy * 0.34, -0.5, 0.5);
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
      gl.uniform2f(cu.origin, 0, 0);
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
        state.cols = clamp(n | 0, 80, 480);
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
