/*!
 * SavorHeart API Flagship UI (https://www.savorheart.com)
 * Copyright (C) 2026 SavorHeart / Utham27
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Original authorship & live reference: https://www.savorheart.com
 */
/* 赏心 API 首页广义相对论写实黑洞渲染器 v9（吸积盘点燃显形 + 强开普勒剪切高速流动 + 相对论激波 + 3 主题实时换色 + 性能护航）
 * 特性：
 *   1. Silhouette by Fire：黑洞本身在绝对黑暗中隐形，由吸积盘单边电弧撕裂点燃 -> 闭合铺展 -> 光子环逆光雕出事件视界
 *   2. 高速奔涌吸积盘：强开普勒差分速旋 (ω ∝ r^-1.48) + 无接缝对数极坐标拉丝 + 暗磁隙 + 离散炽热团块多普勒爆闪 + 向心坠落流
 *   3. 单调积分相位 uDiskPhase：速度变化时绝不倒转；uVignette 渐进羽化实现全屏开场到首屏右侧零跳变交棒
 */
(function () {
  'use strict';

  var VERT_SRC = [
    'attribute vec2 aPos;',
    'void main() {',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_SRC = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform vec2 uCenter;',      // 黑洞中心在画布中的归一化坐标（WebGL 原点左下，默认 0.5, 0.5）
    'uniform float uScale;',      // 画面尺寸缩放
    'uniform float uVignette;',   // 0.0 = 全屏无黑边裁切，1.0 = 常驻右侧柔顺羽化融入页面
    'uniform float uDiskPhase;',  // 单调递增积分相位（绝不倒转）
    'uniform float uYaw;',
    'uniform float uTilt;',
    'uniform float uPalette;',    // 0 = default 澄明冰蓝, 1 = gemini 星彩极光, 2 = claude 炽金琥珀
    'uniform float uDark;',       // 1 = dark, 0 = light
    'uniform float uPulse;',      // 0..1.5 吞噬/喷射瞬间的炽热耀斑脉动
    'uniform float uDiskSpread;', // 0..1 吸积盘由极细电弧环铺展至完整盘面
    'uniform float uDiskDensity;',// 0..1.4 吸积盘发射密度（0 时完全漆黑隐形）
    'uniform float uDiskTemp;',   // 0.15..1.35 色温档位（冷暗微烬 -> 白炽爆燃 -> 稳态 1.0）
    'uniform float uIgniteArc;',  // 0..1 非对称单边电弧点火并闭合为全圆盘
    'uniform float uShockWave;',  // 0..1 穿过引力透镜弯折的盘面等离子激波
    'uniform float uStarVis;',    // 0..1 深空星海曝光度
    'uniform float uExplode;',    // 0..1 奇点大爆炸超新星冲击波（0=正常，>0 爆裂轰开黑暗）

    'float hash21(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',

    'float noise2(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);',
    '  float a = hash21(i);',
    '  float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0));',
    '  float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',

    // 零接缝对数极坐标拉伸噪声：沿方位角 2π 完美周期，把等离子团块拉成锐利高速弧丝
    'float polarStreak(float ang, float logR, float freqAng, float freqRad) {',
    '  float u1 = fract(ang * 0.15915494);',
    '  float u2 = fract(u1 + 0.5);',
    '  float blend = abs(u1 * 2.0 - 1.0);',
    '  float nA = noise2(vec2(u1 * freqAng, logR * freqRad));',
    '  float nB = noise2(vec2(u2 * freqAng, logR * freqRad + 17.31));',
    '  return mix(nA, nB, blend);',
    '}',

    'vec3 spectrum(float temp, float shift, float azim) {',
    '  float t = clamp(temp * uDiskTemp + shift * 0.18 + uPulse * 0.16, 0.0, 1.38);',
    '  if (uPalette > 1.5) {',
    '    vec3 c0 = vec3(0.22, 0.055, 0.012);',
    '    vec3 c1 = vec3(0.84, 0.36, 0.085);',
    '    vec3 c2 = vec3(1.00, 0.75, 0.38);',
    '    vec3 c3 = vec3(1.00, 0.97, 0.90);',
    '    vec3 col = mix(c0, c1, smoothstep(0.0, 0.34, t));',
    '    col = mix(col, c2, smoothstep(0.28, 0.70, t));',
    '    return mix(col, c3, smoothstep(0.64, 1.08, t));',
    '  } else if (uPalette > 0.5) {',
    '    float wave = 0.5 + 0.5 * sin(azim * 2.0 + temp * 3.0 + uDiskPhase * 0.45);',
    '    vec3 c0 = vec3(0.14, 0.04, 0.26);',
    '    vec3 c1 = mix(vec3(0.84, 0.26, 0.68), vec3(0.44, 0.32, 0.98), wave);',
    '    vec3 c2 = mix(vec3(0.36, 0.72, 1.00), vec3(0.36, 0.92, 0.78), wave * 0.65);',
    '    vec3 c3 = vec3(0.97, 0.99, 1.00);',
    '    vec3 col = mix(c0, c1, smoothstep(0.0, 0.34, t));',
    '    col = mix(col, c2, smoothstep(0.30, 0.72, t));',
    '    return mix(col, c3, smoothstep(0.66, 1.10, t));',
    '  } else {',
    '    vec3 c0 = vec3(0.035, 0.09, 0.26);',
    '    vec3 c1 = vec3(0.18, 0.48, 0.98);',
    '    vec3 c2 = vec3(0.64, 0.88, 1.00);',
    '    vec3 c3 = vec3(0.98, 0.995, 1.00);',
    '    vec3 col = mix(c0, c1, smoothstep(0.0, 0.34, t));',
    '    col = mix(col, c2, smoothstep(0.30, 0.72, t));',
    '    return mix(col, c3, smoothstep(0.66, 1.08, t));',
    '  }',
    '}',

    'vec4 sampleDiskHit(vec3 hit, vec3 rayDir) {',
    '  if (uDiskDensity <= 0.002) return vec4(0.0);',
    '  float r = length(hit.xz);',
    '  float sp = clamp(uDiskSpread, 0.0, 1.0);',
    '  float rIn = mix(2.72, 2.24, sp);',
    '  float rOut = mix(3.85, 10.90, sp);',
    '  if (r < rIn || r > rOut) return vec4(0.0);',

    '  float u = (r - rIn) / max(rOut - rIn, 0.15);',
    '  float innerEdge = smoothstep(0.0, 0.085, u);',
    '  float outerEdge = pow(max(1.0 - u, 0.0001), mix(1.15, 1.92, sp));',
    '  float radialProfile = innerEdge * outerEdge;',

    // 外扩点火锋面：吸积盘正在向外狂飙展开时，前缘自带一道炽热激波锋面
    '  float frontDist = (u - 0.86) * 6.8;',
    '  float waveFront = exp(-frontDist * frontDist) * (1.0 - smoothstep(0.84, 1.0, sp)) * 1.15;',

    // 强开普勒差分速旋（内圈 ISCO 转速约为外圈 6.5 倍，彻底打破刚体唱片感）
    '  float ang = atan(hit.z, hit.x);',
    '  float rNorm = clamp(r / 2.12, 1.0, 5.5);',
    '  float kepOmega = 0.34 + 3.45 * pow(rNorm, -1.48);',
    '  float spin = uDiskPhase * kepOmega;',
    '  float logR = log(max(r, 1.0));',

    // 拖尾对数螺旋角（与 tangent = (z, 0, -x) 方向严格一致，内圈领先拉出锐利丝绸拖尾）
    '  float shearBroad = ang + spin - 4.6 * logR;',
    '  float shearFine  = ang + spin * 1.28 - 7.2 * logR;',

    // 掠射角自适应抗混叠滤波：引力透镜极度压缩的上下拱弧自动衰减高频噪点，保留电影级丝绸流光！
    '  float aaFine = smoothstep(0.04, 0.28, abs(rayDir.y)) * smoothstep(10.5, 3.0, r);',
    '  float nBroad = polarStreak(shearBroad, logR + uDiskPhase * 0.11, 4.0, 9.5);',
    '  float nFineRaw = polarStreak(shearFine + nBroad * 0.45, logR * 1.18 + uDiskPhase * 0.22, 8.0, 15.5);',
    '  float nFine = mix(0.52, nFineRaw, 0.28 + 0.72 * aaFine);',

    // 解析螺旋激波主臂 + 丝滑向心坠落波纹（无混叠颗粒）
    '  float armWave = 0.5 + 0.5 * sin((ang + uDiskPhase * (0.48 + 1.45 / rNorm) - 3.4 * logR) * 2.0 + nBroad * 3.0);',
    '  float shockArm = armWave * armWave;',
    '  float infallRaw = 0.5 + 0.5 * sin(logR * 13.5 + uDiskPhase * 4.0 + nBroad * 2.6);',
    '  float infallWave = mix(0.55, infallRaw, 0.35 + 0.65 * aaFine);',

    // 离散炽热等离子团块（Hotspots）与柔和暗磁隙（Dark Lanes）：既丝滑细腻又一眼看清高速飞掠！
    '  float knot = smoothstep(0.54, 0.92, nBroad * 0.56 + nFine * 0.44);',
    '  float hotspot = knot * knot * (0.55 + 0.45 * aaFine);',
    '  float filament = pow(max(nBroad * 0.52 + nFine * 0.48, 0.0001), 1.48);',
    '  float darkLanes = smoothstep(0.10, 0.88, 0.34 + 0.66 * infallWave * (0.42 + 0.58 * nBroad));',
    '  float plasma = (0.16 + 1.52 * filament * (0.62 + 0.72 * shockArm)) * darkLanes + hotspot * (1.05 + uPulse * 1.10);',

    // 相对论性内加速多普勒集束 + 炽热团块迎面爆闪（保持丰富色彩层次，不死白过曝）
    '  vec3 tangent = normalize(vec3(hit.z, 0.0, -hit.x));',
    '  float doppler = dot(tangent, -rayDir);',
    '  float beta = clamp(0.60 * inversesqrt(max(r * 0.54, 1.0)), 0.14, 0.52);',
    '  float beam = pow(clamp(1.0 + beta * doppler, 0.36, 1.96), 2.35);',
    '  float dopplerFlare = 1.0 + max(0.0, doppler) * hotspot * (0.78 + uPulse * 0.65);',

    // 开场非对称单边点火电弧：先从多普勒迎面侧撕裂划开，自带渐隐炽热彗尾，无生硬截断边
    '  float arcSpan = clamp(uIgniteArc, 0.0, 1.0);',
    '  float arcMask = 1.0;',
    '  float arcTip = 0.0;',
    '  if (arcSpan < 0.998) {',
    '    float arcHead = 3.1415926 - uDiskPhase * 2.4;',
    '    float rel = mod(ang - arcHead + 62.831853, 6.2831853) * 0.15915494;',
    '    float span = max(arcSpan, 0.01);',
    '    arcMask = smoothstep(span + 0.14, span * 0.38, rel) * smoothstep(0.0, 0.08, rel + 0.015);',
    '    float tipD = rel / max(span, 0.06);',
    '    arcTip = exp(-pow((tipD - 0.15) * 4.5, 2.0)) * (1.0 - arcSpan) * 1.25;',
    '  }',

    // 吞噬收官时沿盘面径向扫过、穿过黑洞引力透镜真实弯折的等离子激波
    '  float shockRing = 0.0;',
    '  if (uShockWave > 0.001 && uShockWave < 0.999) {',
    '    float shockR = mix(rIn, rOut * 1.08, uShockWave);',
    '    float sd = (r - shockR) * 2.1;',
    '    shockRing = exp(-sd * sd) * sin(uShockWave * 3.1415926) * 2.55;',
    '  }',

    '  float graze = smoothstep(0.016, 0.14, abs(rayDir.y));',
    '  float hotInner = exp(-max(0.0, r - rIn) * 1.50) * (0.86 + uPulse * 0.52 + (1.0 - sp) * 0.45);',
    '  float temp = pow(max(1.0 - u, 0.0001), 0.76) * (0.50 + 0.46 * nFine) + hotInner * 0.50 + hotspot * 0.24 + waveFront * 0.36 + arcTip * 0.38 + shockRing * 0.28;',
    '  float density = radialProfile * (0.22 + 1.08 * plasma + waveFront * 0.85 + shockRing * 0.68) * (0.55 + 0.45 * graze) * arcMask * uDiskDensity;',
    '  vec3 emit = spectrum(temp, doppler, ang) * density * beam * dopplerFlare * (1.28 + uPulse * 0.55);',
    '  float op = clamp(radialProfile * (0.28 + 0.82 * filament) * (0.64 + 0.36 * graze) * arcMask * min(uDiskDensity, 1.15), 0.0, 0.94);',
    '  return vec4(emit, op);',
    '}',

    'vec3 starfield(vec3 dir, float fieldFade) {',
    '  vec2 sp = vec2(atan(dir.z, dir.x) * 34.0, asin(clamp(dir.y, -1.0, 1.0)) * 34.0);',
    '  float h1 = hash21(floor(sp));',
    '  float s1 = smoothstep(0.24, 0.03, length(fract(sp) - 0.5)) * smoothstep(0.956, 1.0, h1);',
    '  vec2 sp2 = sp * 0.50 + 13.7;',
    '  float h2 = hash21(floor(sp2));',
    '  float s2 = smoothstep(0.20, 0.02, length(fract(sp2) - 0.5)) * smoothstep(0.974, 1.0, h2);',
    '  vec3 starCol = mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.90, 0.75), fract(h1 * 17.3)) * (s1 * 0.85 + s2 * 1.2);',
    '  float band = exp(-pow((dir.y * 0.78 + dir.x * 0.52 + 0.08) * 3.2, 2.0));',
    '  float dust = noise2(dir.xy * 5.2 + dir.z * 2.1);',
    '  vec3 mwTint = uPalette > 1.5 ? vec3(0.24, 0.16, 0.12) : (uPalette > 0.5 ? vec3(0.16, 0.14, 0.30) : vec3(0.10, 0.17, 0.30));',
    '  return (starCol + mwTint * band * dust * 0.56) * fieldFade;',
    '}',

    'vec3 aces(vec3 x) {',
    '  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);',
    '}',

    'void main() {',
    '  float baseSide = min(uRes.x, uRes.y);',
    '  vec2 rawUv = (gl_FragCoord.xy - uCenter * uRes) / max(baseSide, 1.0);',
    '  vec2 uv = rawUv / max(uScale, 0.15);',

    '  float camDist = 24.0;',
    '  float ct = cos(uTilt), st = sin(uTilt);',
    '  float cy = cos(uYaw), sy = sin(uYaw);',
    '  vec3 ro = vec3(camDist * ct * sy, camDist * st, camDist * ct * cy);',
    '  vec3 fwd = normalize(-ro);',
    '  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));',
    '  vec3 up = cross(right, fwd);',
    '  float roll = -0.185;',
    '  vec3 rRoll = right * cos(roll) + up * sin(roll);',
    '  vec3 uRoll = -right * sin(roll) + up * cos(roll);',

    '  vec3 rd = normalize(fwd * 1.54 + rRoll * uv.x + uRoll * uv.y);',

    '  vec3 pos = ro;',
    '  vec3 vel = rd;',
    '  vec3 angMom = cross(pos, vel);',
    '  float h2 = dot(angMom, angMom);',

    '  vec3 accumCol = vec3(0.0);',
    '  float transmit = 1.0;',
    '  float captured = 0.0;',
    '  float minR = 100.0;',
    '  float coronaGlow = 0.0;',

    '  int hits = 0;',
    '  vec3 hit1 = vec3(0.0), dir1 = vec3(0.0);',
    '  vec3 hit2 = vec3(0.0), dir2 = vec3(0.0);',
    // 56 步纯向量光线积分 + 循环外单次 sampleDiskHit 入口，清晰锐利且满帧
    '  if (uExplode < 0.22) {',
    '  for (int i = 0; i < 56; i++) {',
    '    float r2 = dot(pos, pos);',
    '    float invR = inversesqrt(max(r2, 0.0001));',
    '    float r = 1.0 / invR;',
    '    minR = min(minR, r);',
    '    if (r < 1.015) {',
    '      captured = 1.0;',
    '      break;',
    '    }',
    '    if (r > 30.0 && dot(pos, vel) > 0.0) break;',

    '    float dt = r > 11.5 ? clamp(r * 0.21, 0.90, 3.0) : (r < 4.5 ? clamp(r * 0.092, 0.062, 0.38) : clamp(r * 0.135, 0.12, 0.68));',
    '    if (r < 4.0 && abs(pos.y) < 0.30) dt = min(dt, clamp(abs(pos.y) * 0.48 + 0.065, 0.065, 0.20));',

    '    float invR5 = invR * invR * invR * invR * invR;',
    '    vec3 nextVel = normalize(vel - (1.5 * h2 * invR5 * dt) * pos);',
    '    vec3 nextPos = pos + (vel + nextVel) * (0.5 * dt);',

    '    if (pos.y * nextPos.y <= 0.0 && hits < 2) {',
    '      float frac = abs(pos.y) / (abs(pos.y) + abs(nextPos.y) + 1e-5);',
    '      vec3 hp = mix(pos, nextPos, frac);',
    '      float hr2 = dot(hp.xz, hp.xz);',
    '      if (hr2 > 4.0 && hr2 < 122.0) {',
    '        if (hits == 0) { hit1 = hp; dir1 = nextVel; }',
    '        else { hit2 = hp; dir2 = nextVel; }',
    '        hits++;',
    '      }',
    '    }',

    '    if (r > 2.0 && r < 9.8 && abs(pos.y) < 0.72) {',
    '      float vr = smoothstep(2.0, 2.8, r) * smoothstep(9.8, 2.6, r);',
    '      coronaGlow += exp(-abs(pos.y) * 5.2) * vr * dt * 0.044;',
    '    }',
    '    if (r < 2.6) {',
    '      coronaGlow += exp(-(r - 1.12) * 3.4) * dt * (0.034 + uPulse * 0.03);',
    '    }',

    '    pos = nextPos;',
    '    vel = nextVel;',
    '  }',
    '  }',

    '  if (hits > 0 && uDiskDensity > 0.002) {',
    '    for (int h = 0; h < 2; h++) {',
    '      if (h >= hits || transmit < 0.02) break;',
    '      vec4 ds = sampleDiskHit(h == 0 ? hit1 : hit2, h == 0 ? dir1 : dir2);',
    '      if (ds.a > 0.001) {',
    '        accumCol += transmit * ds.rgb;',
    '        transmit *= (1.0 - ds.a * 0.62);',
    '      }',
    '    }',
    '  }',

    // 兜底：若 84 步结束仍深陷光子球附近且未逃逸，归为被视界捕获，彻底杜绝底缘锯齿月牙伪影！
    '  if (captured < 0.5 && dot(pos, pos) < 9.0 && dot(pos, vel) <= 0.0) captured = 1.0;',

    // 光子环与内日冕严格耦合吸积盘点火度：按分辨率自适应抗锯齿宽度，刀锋丝滑不发虚！
    '  float ringPower = clamp(uDiskDensity * (0.28 + 0.72 * uIgniteArc), 0.0, 1.35);',
    '  if (captured < 0.5 && ringPower > 0.002) {',
    '    float ringAz = atan(rawUv.y, rawUv.x);',
    '    float caustic = 0.91 + 0.09 * sin(ringAz * 5.0 + uDiskPhase * 5.2) * sin(ringAz * 9.0 - uDiskPhase * 6.8);',
    '    float ringSharp = mix(12.5, 17.0, clamp((baseSide - 360.0) / 480.0, 0.0, 1.0));',
    '    float rdRing = (minR - 1.50) * ringSharp;',
    '    float pring = exp(-rdRing * rdRing) * (2.05 + uPulse * 1.15) * ringPower * caustic;',
    '    float phalo = exp(-max(0.0, minR - 1.48) * 3.0) * (0.28 + uPulse * 0.22) * ringPower;',
    '    accumCol += spectrum(1.06, 0.24, 0.0) * pring * transmit;',
    '    accumCol += spectrum(0.56, 0.0, 0.0) * phalo * transmit;',
    '  }',

    '  accumCol += spectrum(0.46, 0.0, 0.0) * coronaGlow * 0.84 * ringPower;',

    // 星空曝光度 uStarVis 与渐进羽化 uVignette（0=全屏满幅无黑边，1=右侧柔和羽化）
    '  float edgeDist = length(uv * vec2(0.84, 1.0));',
    '  float vig = clamp(uVignette, 0.0, 1.0);',
    '  float fieldFade = mix(1.0, smoothstep(0.60, 0.20, edgeDist), vig) * clamp(uStarVis, 0.0, 1.0);',
    '  if (captured < 0.5 && (uDark > 0.5 || vig < 0.99) && fieldFade > 0.01) {',
    '    accumCol += starfield(vel, fieldFade);',
    '  }',

    '  vec3 tone = pow(max(aces(accumCol), vec3(0.0)), vec3(0.90));',
    '  float lum = max(tone.r, max(tone.g, tone.b));',

    '  vec2 normEdge = abs((gl_FragCoord.xy / uRes) * 2.0 - 1.0);',
    '  float boxFade = smoothstep(1.0, 0.72, max(normEdge.x, normEdge.y));',
    '  float vignette = mix(1.0, smoothstep(0.66, 0.34, length(uv * vec2(0.72, 1.04))) * boxFade, vig);',

    '  float alpha;',
    '  vec3 outCol;',
    '  if (uExplode > 0.001) {',
    '    // 奇点超新星柔和闪爆核（克制短星芒，绝不拉通屏硬斜杠，把全部舞台留给漫天碎钻光粒子大爆炸！）',
    '    float ex = clamp(uExplode, 0.0, 1.0);',
    '    float rScr = length(rawUv);',
    '    float eAng = atan(rawUv.y, rawUv.x);',
    '    float flashEnv = exp(-ex * 7.8);',
    '    float glowEnv  = exp(-ex * 4.4);',
    '    float coreWhite = exp(-rScr * rScr * mix(56.0, 18.0, ex)) * flashEnv * 3.4;',
    '    float coreHalo  = exp(-rScr * rScr * mix(14.0, 4.6, ex)) * glowEnv * 1.15;',
    // 紧凑优雅的短十字微芒（仅在中心短距闪烁，迅速消隐）
    '    float cr = 0.9829, sr = 0.1839;',
    '    vec2 rotUv = vec2(rawUv.x * cr - rawUv.y * sr, rawUv.x * sr + rawUv.y * cr);',
    '    float flareH = exp(-abs(rotUv.y) * 86.0) * exp(-abs(rotUv.x) * 5.8) * flashEnv * 2.2;',
    '    float flareV = exp(-abs(rotUv.x) * 90.0) * exp(-abs(rotUv.y) * 7.2) * flashEnv * 1.2;',
    '    float bhFade = 1.0 - smoothstep(0.0, 0.15, ex);',
    '    vec3 cHot, cMid, cDeep;',
    '    if (uPalette > 1.5) {',
    '      cHot = vec3(1.00, 0.95, 0.84); cMid = vec3(1.00, 0.60, 0.18); cDeep = vec3(0.74, 0.25, 0.05);',
    '    } else if (uPalette > 0.5) {',
    '      float gw = 0.5 + 0.5 * sin(eAng * 3.0 + ex * 3.5);',
    '      cHot = vec3(0.96, 0.99, 1.00); cMid = mix(vec3(0.36, 0.78, 1.00), vec3(0.92, 0.36, 0.84), gw); cDeep = mix(vec3(0.28, 0.90, 0.76), vec3(0.45, 0.26, 0.94), gw);',
    '    } else {',
    '      cHot = vec3(0.94, 0.98, 1.00); cMid = vec3(0.30, 0.70, 1.00); cDeep = vec3(0.10, 0.28, 0.82);',
    '    }',
    '    vec3 blastCol = accumCol * bhFade',
    '      + cHot * (coreWhite + flareH * 0.90 + flareV * 0.80)',
    '      + cMid * (coreHalo + flareH * 0.35)',
    '      + cDeep * (coreHalo * 0.50);',
    '    vec3 bTone = pow(max(aces(blastCol), vec3(0.0)), vec3(0.92));',
    '    float bLum = max(bTone.r, max(bTone.g, bTone.b));',
    '    float hAlpha = captured * bhFade;',
    '    alpha = max(hAlpha, clamp(pow(max(bLum, 0.0001), 0.82) * 1.08, 0.0, 1.0)) * (1.0 - smoothstep(0.55, 0.85, ex));',
    '    outCol = bTone;',
    '  } else if (uDark > 0.5 || vig < 0.99) {',
    // 开场未点火阶段 captured 融入黑底不露出孤立黑圆，随 ringPower 显现深邃视界
    '    float horizonAlpha = captured * mix(clamp(ringPower * 1.4, 0.0, 0.99), 0.99, vig);',
    '    alpha = max(horizonAlpha, clamp(pow(max(lum, 0.0001), 0.62) * 1.24, 0.0, 1.0)) * vignette;',
    '    outCol = tone;',
    '  } else {',
    '    float diskMask = clamp(captured * 0.98 + pow(max(lum, 0.0001), 0.56) * 1.24, 0.0, 1.0);',
    '    float deepHalo = smoothstep(0.36, 0.14, edgeDist) * 0.88;',
    '    alpha = max(diskMask, deepHalo) * vignette;',
    '    vec3 deepSpace = uPalette > 1.5 ? vec3(0.08, 0.05, 0.04) : (uPalette > 0.5 ? vec3(0.05, 0.06, 0.14) : vec3(0.05, 0.07, 0.13));',
    '    outCol = mix(deepSpace, tone, clamp(lum * 1.38 + (1.0 - captured) * 0.22, 0.0, 1.0));',
    '    if (captured > 0.5) outCol = mix(vec3(0.01, 0.01, 0.015), tone, clamp(lum * 1.85, 0.0, 1.0));',
    '  }',

    '  gl_FragColor = vec4(outCol * alpha, alpha);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createBlackHoleRenderer(canvas, maxRes) {
    var baseCap = maxRes || 700;
    var activeCap = baseCap;
    var minCap = Math.min(baseCap, 460);
    var slowCount = 0, lastCssW = 0, lastCssH = 0;
    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' })
        || canvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: true });
    } catch (_) { gl = null; }

    if (gl) {
      var vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
      var fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (vs && fs) {
        var prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          var buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
          var aPos = gl.getAttribLocation(prog, 'aPos');
          var uRes = gl.getUniformLocation(prog, 'uRes');
          var uCenter = gl.getUniformLocation(prog, 'uCenter');
          var uScale = gl.getUniformLocation(prog, 'uScale');
          var uVignette = gl.getUniformLocation(prog, 'uVignette');
          var uDiskPhase = gl.getUniformLocation(prog, 'uDiskPhase');
          var uYaw = gl.getUniformLocation(prog, 'uYaw');
          var uTilt = gl.getUniformLocation(prog, 'uTilt');
          var uPalette = gl.getUniformLocation(prog, 'uPalette');
          var uDark = gl.getUniformLocation(prog, 'uDark');
          var uPulse = gl.getUniformLocation(prog, 'uPulse');
          var uDiskSpread = gl.getUniformLocation(prog, 'uDiskSpread');
          var uDiskDensity = gl.getUniformLocation(prog, 'uDiskDensity');
          var uDiskTemp = gl.getUniformLocation(prog, 'uDiskTemp');
          var uIgniteArc = gl.getUniformLocation(prog, 'uIgniteArc');
          var uShockWave = gl.getUniformLocation(prog, 'uShockWave');
          var uStarVis = gl.getUniformLocation(prog, 'uStarVis');
          var uExplode = gl.getUniformLocation(prog, 'uExplode');

          function applySize(cssW, cssH) {
            lastCssW = cssW; lastCssH = cssH;
            var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            var scale = Math.min(1, activeCap / Math.max(1, Math.max(cssW, cssH) * dpr));
            var rw = Math.max(2, Math.round(cssW * dpr * scale));
            var rh = Math.max(2, Math.round(cssH * dpr * scale));
            if (canvas.width !== rw || canvas.height !== rh) {
              canvas.width = rw;
              canvas.height = rh;
            }
          }

          return {
            mode: 'webgl',
            isLowPerf: function () { return activeCap < baseCap; },
            reportFrameMs: function (ms) {
              if (ms > 22 && activeCap > minCap) {
                slowCount++;
                if (slowCount >= 10) {
                  activeCap = Math.max(minCap, Math.round(activeCap * 0.85));
                  slowCount = 0;
                  if (lastCssW && lastCssH) applySize(lastCssW, lastCssH);
                }
              } else if (slowCount > 0) {
                slowCount--;
              }
            },
            resize: applySize,
            render: function (state) {
              gl.viewport(0, 0, canvas.width, canvas.height);
              gl.clearColor(0, 0, 0, 0);
              gl.clear(gl.COLOR_BUFFER_BIT);
              gl.useProgram(prog);
              gl.bindBuffer(gl.ARRAY_BUFFER, buf);
              gl.enableVertexAttribArray(aPos);
              gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
              gl.uniform2f(uRes, canvas.width, canvas.height);
              gl.uniform2f(uCenter, state.cx != null ? state.cx : 0.5, state.cy != null ? state.cy : 0.5);
              gl.uniform1f(uScale, state.scale != null ? state.scale : 1.0);
              var vig = state.vignette != null ? state.vignette : (state.fullScreen ? 0.0 : 1.0);
              gl.uniform1f(uVignette, vig);
              gl.uniform1f(uDiskPhase, state.diskPhase != null ? state.diskPhase : (state.time || 0.0));
              gl.uniform1f(uYaw, state.yaw || 0.0);
              gl.uniform1f(uTilt, state.tilt != null ? state.tilt : 0.225);
              var pNum = state.pal === 'claude' ? 2.0 : (state.pal === 'gemini' ? 1.0 : 0.0);
              gl.uniform1f(uPalette, pNum);
              gl.uniform1f(uDark, state.dark ? 1.0 : 0.0);
              gl.uniform1f(uPulse, state.pulse || 0.0);
              gl.uniform1f(uDiskSpread, state.diskSpread != null ? state.diskSpread : 1.0);
              gl.uniform1f(uDiskDensity, state.diskDensity != null ? state.diskDensity : 1.0);
              gl.uniform1f(uDiskTemp, state.diskTemp != null ? state.diskTemp : 1.0);
              gl.uniform1f(uIgniteArc, state.igniteArc != null ? state.igniteArc : 1.0);
              gl.uniform1f(uShockWave, state.shockWave || 0.0);
              gl.uniform1f(uStarVis, state.starVis != null ? state.starVis : 1.0);
              gl.uniform1f(uExplode, state.explode || 0.0);
              gl.drawArrays(gl.TRIANGLES, 0, 6);
            },
            dispose: function () {
              try {
                var ext = gl.getExtension('WEBGL_lose_context');
                if (ext) ext.loseContext();
              } catch (_) {}
            }
          };
        }
      }
    }

    var ctx = canvas.getContext('2d');
    return {
      mode: '2d',
      isLowPerf: function () { return false; },
      reportFrameMs: function () {},
      resize: function (cssW, cssH) {
        var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        var rw = Math.max(2, Math.round(cssW * dpr));
        var rh = Math.max(2, Math.round(cssH * dpr));
        if (canvas.width !== rw || canvas.height !== rh) {
          canvas.width = rw;
          canvas.height = rh;
        }
      },
      render: function (state) {
        if (!ctx) return;
        var w = canvas.width, h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        var dens = state.diskDensity != null ? state.diskDensity : 1.0;
        if (dens <= 0.01) return;
        var sp = state.diskSpread != null ? state.diskSpread : 1.0;
        var cx = w * (state.cx != null ? state.cx : 0.5);
        var cy = h * (state.cy != null ? (1 - state.cy) : 0.5);
        var R = Math.min(w, h) * 0.12 * (state.scale != null ? state.scale : 1.0);
        var diskR = R * (1.2 + 1.6 * sp);
        ctx.save();
        ctx.globalAlpha = Math.min(1, dens);
        var c1 = state.pal === 'claude' ? 'rgba(245,148,58,' : (state.pal === 'gemini' ? 'rgba(167,139,250,' : 'rgba(96,165,250,');
        var g = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, diskR);
        g.addColorStop(0, 'rgba(255,250,235,0.9)');
        g.addColorStop(0.25, c1 + '0.65)');
        g.addColorStop(0.65, c1 + '0.16)');
        g.addColorStop(1, 'transparent');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, diskR, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(0.185);
        ctx.scale(2.2 + 0.8 * sp, 0.56);
        var dg = ctx.createRadialGradient(0, 0, R * 0.72, 0, 0, R * (1.02 + 0.25 * sp));
        dg.addColorStop(0, 'rgba(255,248,230,0.95)');
        dg.addColorStop(0.45, c1 + '0.75)');
        dg.addColorStop(1, 'transparent');
        ctx.fillStyle = dg;
        ctx.beginPath(); ctx.arc(0, 0, R * (1.02 + 0.25 * sp), 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#030408';
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      },
      dispose: function () {}
    };
  }

  window.createBlackHoleRenderer = createBlackHoleRenderer;
})();
