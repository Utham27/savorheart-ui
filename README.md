<div align="center">

<img src="./brand/logo.png" alt="SavorHeart API" width="76" height="76" />

# SavorHeart Flagship UI

**赏心 API 原创旗舰首页 UI · 实时 WebGL1 广义相对论黑洞引擎 · 10 套多主题 Design Tokens · 全终端自适应**

*Real-time General-Relativistic Schwarzschild Black Hole, Orbital Provider Galaxy, 10-Theme Design System & Multi-Device Adaptation — Zero Dependencies*

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-brightgreen.svg)](#architecture)
[![WebGL1 GLSL](https://img.shields.io/badge/Shader-WebGL1%20GLSL-orange.svg)](#webgl-black-hole-engine)
[![Live Reference](https://img.shields.io/badge/Live%20Site-savorheart.com-7b61ff.svg)](https://www.savorheart.com)

[在线官方参考站 (Live Site)](https://www.savorheart.com) · [GitHub Pages 在线演示 (Live Demo)](https://utham27.github.io/savorheart-ui/) · [版权与先在声明 (NOTICE)](./NOTICE) · [GNU AGPL-3.0 协议](./LICENSE)

</div>

---

## 原创声明与开源边界 / Authorship & Scope

本仓库是 **[赏心 API (SavorHeart API)](https://www.savorheart.com)** 官方原创旗舰首页前端设计、实时 WebGL1 写实黑洞渲染引擎与 6 套多主题设计系统的公开源码发布，用于技术交流与 **原创先在归属声明（Prior Art & Copyright Declaration）**。

- **开源范围（本仓库包含）**：旗舰首页 UI（`index.html`、`brand/home.css`、`brand/home-canvas.css`、`brand/home.js`）、零依赖 WebGL1 广义相对论黑洞引擎（`brand/blackhole.js`）、10 套完整多主题 Design Tokens 与轻量设备/计价单位/开屏引导控制器（`brand/tokens.css`、`brand/theme.js`）、AI 厂商矢量图标集（`logos/`），以及纯前端合成示例数据（`mock-data/`）。
- **闭源保留（不包含）**：线上业务控制台、模型广场计费引擎、网关路由与后台运维服务均不在本仓库范围内。
- **法律约束（GNU AGPL-3.0）**：本项目采用强传染网络开源协议 **GNU AGPL-3.0**。任何个人或商业网站若复制、修改或将本 UI / Shader / Design Tokens 部署至网络服务，**必须保留 SavorHeart / Utham27 署名与版权声明，且必须依据 AGPL-3.0 第 13 条向所有网络访问用户免费公开其衍生前端的完整对应源码**。

> **Copyright Notice**: Created by **SavorHeart / Utham27** for [savorheart.com](https://www.savorheart.com). Any public website or API gateway hosting unmodified or derivative portions of this UI must comply with **GNU AGPL-3.0 Section 13** (network copyleft & prominent source disclosure).

---

## 视觉预览 / Visual Showcase

### 1. 澄明 · 月曜冰蓝（Default Dark）
无边界 WebGL1 广义相对论黑洞与 14 家 AI 模型厂商环轨星群，支持拖拽调节观测倾角与惯性阻尼自转。

![SavorHeart Default Dark](./assets/hero-default.png)

### 2. 10 套多主题联动（5 色盘 × 日/夜）
新增 **翡翠森境（Emerald）** 与 **深海静谧（Ocean）**，共 5 套色盘 × 日/夜 **10 套完整主题**，黑洞吸积盘光谱、光子环、星海色调与全页 Design Tokens 毫秒级同步联动换色。

| Claude 橙 · 炽金琥珀 (`?palette=claude&mode=dark`) | Gemini 彩 · 星彩极光 (`?palette=gemini&mode=dark`) |
| :---: | :---: |
| ![Claude Gold-Amber](./assets/hero-claude.png) | ![Gemini Aurora](./assets/hero-gemini.png) |

### 3. 行星带卫星交互（Planet-with-Moons） & 超新星 190 粒子合批爆发（Supernova Opening）
点击任意公转厂商节点即可放大居中，该厂商热门模型化作环绕卫星轨道展开；点击右下角重播按钮（或访问 `?intro=1`）可触发 **黑暗虚空 → 吸积盘单边电弧点火 → 四面八方混沌引力吞噬 → 奇点塌缩 → 190 颗碎钻星尘超新星爆炸** 全流程动画。

| 点击厂商展开模型卫星 (Planet-with-Moons) | 超新星光粒子爆发帧 (`?intro=1`) |
| :---: | :---: |
| ![Planet with Moons](./assets/planet-moons.png) | ![Supernova Burst](./assets/supernova-blast.png) |

---

## 核心技术亮点 / Technical Highlights

### WebGL Black Hole Engine (`brand/blackhole.js`)
- **纯向量 56 步辛积分光线步进（Symplectic Schwarzschild Raymarching）**：在单一 WebGL1 Fragment Shader 中实时追踪强引力场光线弯曲，原生呈现吸积盘上下引力透镜拱弧、不对称多普勒集束（Relativistic Doppler Beaming）与锐利光子环（Photon Ring）。
- **零接缝对数极坐标拉丝 + 强开普勒差分速旋**：角速度满足 `ω ∝ r^-1.48`（内圈 ISCO 转速约外圈 6.5 倍），配合 `polarStreak` 零接缝 2π 周期噪声与暗磁隙（Dark Lanes），彻底告别刚体旋转感。
- **Silhouette by Fire 吸积盘点燃显形**：通过 `uIgniteArc`、`uDiskSpread`、`uDiskDensity`、`uDiskTemp`、`uExplode` 与单调积分相位 `uDiskPhase`，实现黑洞在绝对黑暗中隐形、被单边电弧撕裂点燃逆光雕出事件视界的电影级入场。
- **零网纹双层相位交叉淡入（`DISK_CYCLE = 18s` + 屏幕导数 `foot` 抗锯齿）**：彻底解决开普勒差分速旋在长时运行后产生的内圈像素缠绕网纹与马赛克问题，开着网页数小时依旧丝滑锐利。
- **总像素清晰度预算与帧间隔自适应升降档**：默认 `480,000 px` 高清封顶（弱算力 / `data-lite="1"` 设备自动降至 `200,000 px`），按真实帧间隔动态降档并支持流畅后自动升回；拖拽交互单帧至多绘制一次；首屏脚本即刻起绘黑洞（`earlyBh`）不等接口数据，厂商就绪后无缝吐出。
- **性能护航与 2D 自动降级**：`sampleDiskHit` 提取至光线循环外（`hits < 2`）降低寄存器压力；不支持 WebGL 的环境自动平滑降级至 Canvas 2D。

### High-FPS Supernova Explosion & UI Performance (`brand/home.js`, `brand/home.css`)
- **4 桶合批发光粒子渲染（85+ FPS on iGPU）**：190 颗离屏预渲染碎钻星尘、弯弧彗星流光、珠宝十字四芒星与近景散景按 4 档 `globalAlpha` 分桶批处理绘制，大幅削减 Canvas 状态切换。
- **零主线程尖峰**：首幕极暗期分帧预热粒子精灵与常驻黑洞 WebGL 管线；移动徽章全面移除 `backdrop-filter: blur()` 改用高光半透明渐变，消除合成层重栅格化卡顿。
- **全终端与 9 类极端设备零开销适配**：覆盖手机竖/横屏（`360px`/`390px`）、平板（`768px`/`1024px`），以及智能手表（`240×320`）、车机超宽条屏、墨水屏/单色屏（`data-lite="1"`）、TV 遥控器焦点环、高对比度模式（`forced-colors`）、打印 PDF、折叠双屏中缝、400% 缩放重排与低内存/省流设备自适应降载。
- **计价单位实时切换（`<sh-ccy>`）**：支持人民币（`¥ CNY`）与美元（`$ USD`）全页实时无刷新切换，同时原 `intro-boot.js` 已合并进 `theme.js` 消除首屏阻塞请求。

### 10-Theme Design Tokens (`brand/tokens.css`, `brand/theme.js`)
- **5 Palettes × 2 Modes**：`default`（澄明瓷白 / 月曜深黑）、`gemini`（星瓷冷光 / 星云极光）、`claude`（暖宣纸 / 暖曜炭黑）、`emerald`（翡翠森境）、`ocean`（深海静谧）。
- 支持 URL 参数直达预览：`?palette=claude&mode=dark`、`?palette=gemini&mode=light`、`?palette=emerald&mode=dark`、`?palette=ocean&mode=dark`、`?intro=1`。

---

## 本地运行 / Quick Start

本项目 **零构建、零 npm 依赖、零后端依赖**，任意静态文件服务器即可在 3 秒内本地运行：

```bash
git clone https://github.com/Utham27/savorheart-ui.git
cd savorheart-ui

# Python 3
python -m http.server 8080

# 或 Node.js
npx serve .
```

打开浏览器访问：
- 默认稳态首页：`http://localhost:8080/`
- 触发超新星开场动画：`http://localhost:8080/?intro=1`
- 切换 Claude 橙主题：`http://localhost:8080/?palette=claude&mode=dark`
- 切换 Gemini 彩主题：`http://localhost:8080/?palette=gemini&mode=dark`

---

## 目录结构 / Architecture

```text
savorheart-ui/
├── index.html              # 独立旗舰首页（无闭源依赖，兼容 GitHub Pages 子路径）
├── brand/
│   ├── blackhole.js        # 零依赖 WebGL1 广义相对论黑洞渲染引擎（双层零网纹 + 自适应升降档）
│   ├── tokens.css          # 10 套多主题 Design Tokens（5 色盘 × 日/夜）+ 极端设备样式
│   ├── theme.js            # 主题切换、data-lite 轻探测、计价单位与开屏引导统一控制器
│   ├── home.css            # 旗舰首页布局、无边界黑洞、行星卫星与全终端适配样式
│   ├── home-canvas.css     # 无限画布多模态节点交互展示样式
│   ├── home.js             # 首屏即刻黑洞、星系轨道物理、行星卫星展开、超新星爆发与演示数据装载
│   └── logo.png            # 赏心 API 品牌标徽
├── logos/                  # 公开 AI 厂商矢量图标与匹配索引（logos.json）
├── mock-data/              # 纯合成前端示例数据（catalog.json, overview.json）
├── assets/                 # 实机渲染预览截图
├── LICENSE                 # GNU Affero General Public License v3.0 完整协议文本
└── NOTICE                  # 原创版权、先在归属与第三方商标声明
```

---

## 许可证 / License

Copyright © 2026 **SavorHeart ([savorheart.com](https://www.savorheart.com)) / Utham27**.

Licensed under the **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)**.
