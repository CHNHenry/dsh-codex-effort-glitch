/**
 * dsh-codex-effort-glitch — 客户端半边
 *
 * `dsh-codex-effort-slider` 的**附属插件**：把"模型名右侧的推理等级文字"
 * （收起态席按钮上的那一段，以及打开菜单后「推理等级」那一行右侧的数值）换成
 * `glitch-text` 的错误化渲染。
 *
 * ── 等级映射（本插件的核心规则）──────────────────────────────────────────
 *   最低档位 = 0 级，最高档位 = 3 级，**连续线性映射**（不取整）：
 *       level = 3 × index / (count − 1)
 *   于是 2 档 → 0 / 3；3 档 → 0 / 1.5 / 3；4 档 → 0 / 1 / 2 / 3；
 *   5 档 → 0 / 0.75 / 1.5 / 2.25 / 3；6 档 → 0 / 0.6 / 1.2 / 1.8 / 2.4 / 3。
 *   `glitch-text` 的参数表本身就是"相邻关键帧逐参数线性插值"，
 *   所以"预设级数不够时取近似"由小数等级天然完成，不需要取整。
 *   只有 1 档时返回 0（唯一那一档既是最低也是最高，没有"位置"可编码）。
 *   0 级 = 完好：**不挂载任何东西**，官方文字原样显示（颜色仍由滑条插件给）。
 *
 * ── 颜色（用户口径）──────────────────────────────────────────────────────
 *   · 文字颜色跟随插件：与 `dsh-codex-effort-slider` 的 valueColorFor() 同一套算式
 *     （蓝 #4D93F8 → 紫罗兰 #8B5CF6，能量起点 ENERGY_START = 1/3），逐档取色。
 *   · 粒子颜色跟随插件：同样取该颜色，写进 --glitch-part-r / --glitch-part-c。
 *   · **色散保持原来**：完全不碰 --glitch-ghost-r / --glitch-ghost-c / --glitch-trail-c，
 *     红青残影（#FE2C55 / #25F4EE）与拖影色保持 glitch-text 的默认值。
 *
 * ── 为什么不"替换"官方文字（关键实现决定）────────────────────────────────
 *   官方那两处文字是 React 管的文本节点，而且滑条插件会在拖动时**命令式**写
 *   span.textContent 与 span.style.color。任何"把文字搬走 / 把子节点换掉"的做法都会
 *   跟这两方打架（React 的 nodeValue 更新、滑条的颜色写入会把效果冲掉，或让文字消失）。
 *   本插件采用**非破坏性叠加**：
 *     1. 给官方 span 加一个属性 data-dsh-eg-hide="1"，用一条 `color:transparent !important`
 *        的样式规则让原字不可见 —— important 的样式声明稳压滑条写的**非 important** 内联
 *        color，谁后写都不影响；React 也不会去动它不认识的属性；
 *     2. 在同一个 span 里 append 一个绝对定位的 <dsh-effort-glitch> 覆盖层（inset:0），
 *        它自带 shadow DOM，与官方 DOM / React / 滑条三方都不共享节点；
 *     3. 官方文本节点**原封不动**留在原地 —— 屏幕阅读器、命中测试、宽度测量都还是官方的。
 *   于是滑条可以继续随便写 textContent / color，React 可以继续随便重渲染，
 *   我们只负责"看得见的那一层"。
 */

window.__ModuleLoader__.load({
  id: "dsh-codex-effort-glitch",
  factory: function (require) {
    "use strict";
    var module = { exports: {} };
    var exports = module.exports;

    var React = require("react");

    var PACKAGE_ID = "dsh-codex-effort-glitch";
    /** 仍然注册一个（不可见的）插槽条目：它是每会话拿到 sessionId 与 ctx 的立足点。 */
    var SLOT_NAME = "conversation.input.right";
    var ENTRY_ID = "codex-effort-glitch";
    /** 排在滑条（40）之后：同插槽内两个条目互不相干，顺序固定便于排查。 */
    var ENTRY_ORDER = 41;

    /** 最高档位对应的错误化等级。 */
    var MAX_GLITCH_LEVEL = 3;
    /* ── 与 dsh-codex-effort-slider 完全同源的配色 ── */
    var COLOR_BLUE = [77, 147, 248];
    var COLOR_TEXT_VIOLET = [139, 92, 246];
    var ENERGY_START = 1 / 3;

    /** 官方「推理等级」那一行的文案（与滑条插件同一张表，认不出就保持原样）。 */
    var EFFORT_ROW_LABELS = ["推理等级", "Effort", "強度", "推論の強さ", "Esfuerzo", "Effort de raisonnement", "Aufwand", "Усилие", "Интенсивность рассуждений", "Esforço"];

    /** 目录解析失败时的退避重试序列（毫秒，与滑条插件一致）。 */
    var RETRY_DELAYS = [60, 240, 540, 960, 1500, 3000, 3000];

    var STYLE_ID = PACKAGE_ID + "-style";
    var HIDE_ATTR = "data-dsh-eg-hide";
    var HOST_CLASS = "dsh-eg-host";
    var ANCHOR_ATTR = "data-dsh-effort-glitch";

    /* ════════════════════════ 参数（已按调好的值硬编码）════════════════════════
     * 这些值来自调试面板里最终调定的那一组（minLevel 1.1 / maxLevel 2.2 / 字重 850）。
     * 调试窗口已移除：不再读写 localStorage，也不再提供任何界面入口。
     * 要改就改这三个常量 —— 它们就是唯一真源。
     *
     *   MIN_LEVEL    最低那一档对应的错误化等级（0 = 完好，3 = 最强）
     *   MAX_LEVEL    最高那一档对应的错误化等级
     *   FONT_WEIGHT  档位文字的目标字重（官方基础字重是 400）
     */
    var MIN_LEVEL = 1.1;
    var MAX_LEVEL = 2.2;
    var FONT_WEIGHT = 850;

    /** 代码里其余地方只需要一个只读的"当前参数"对象。 */
    var PARAMS = { minLevel: MIN_LEVEL, maxLevel: MAX_LEVEL, fontWeight: FONT_WEIGHT };

    /* ════════════════════════════ 纯函数 ════════════════════════════ */

    function clamp01(value) {
      if (!(value > 0)) return 0; // 同时挡住 NaN
      return value > 1 ? 1 : value;
    }

    function mixColor(from, to, t) {
      var k = clamp01(t);
      return [
        Math.round(from[0] + (to[0] - from[0]) * k),
        Math.round(from[1] + (to[1] - from[1]) * k),
        Math.round(from[2] + (to[2] - from[2]) * k)
      ];
    }

    function rgbOf(color) {
      return "rgb(" + color[0] + ", " + color[1] + ", " + color[2] + ")";
    }

    /** 位置 → 能量强度 0..1：第二档（pct = 1/3）以前纯蓝，之后线性渐入紫罗兰。 */
    function energyFor(pct) {
      return clamp01((clamp01(pct) - ENERGY_START) / (1 - ENERGY_START));
    }

    /** 文字/粒子颜色：与滑条插件 valueColorFor() 同一算式。 */
    function valueColorFor(pct) {
      return rgbOf(mixColor(COLOR_BLUE, COLOR_TEXT_VIOLET, energyFor(pct)));
    }

    /** 是不是"关闭推理"那一档（与滑条插件同款判定）。 */
    function isOffLevel(level) {
      if (!level) return false;
      var candidates = [level.id, level.name];
      for (var i = 0; i < candidates.length; i += 1) {
        if (typeof candidates[i] !== "string") continue;
        var flat = candidates[i].replace(/\s+/g, "").toLowerCase();
        if (flat === "off" || flat === "none" || flat === "关闭" || flat === "无") return true;
      }
      return false;
    }

    /** 档位下标 → 轨道百分比（与滑条 pctFromIndex 一致：单档拉满）。 */
    function pctForIndex(index, count) {
      if (count <= 0) return 0;
      if (count === 1) return 1;
      var safe = Math.max(0, Math.min(count - 1, index));
      return safe / (count - 1);
    }

    /**
     * 档位下标 → 错误化等级（**连续**，不取整）。
     * 默认最低档 = 0、最高档 = 3；设置里可把这两个端点改成 0~3 的任意值（minLevel / maxLevel），
     * 中间仍按 (count − 1) 等分：level = min + (max − min) × index / (count − 1)。
     */
    function levelForIndex(index, count, settings) {
      var s = settings && typeof settings === "object" ? settings : PARAMS;
      var lo = typeof s.minLevel === "number" ? s.minLevel : PARAMS.minLevel;
      var hi = typeof s.maxLevel === "number" ? s.maxLevel : PARAMS.maxLevel;
      if (!(count > 1)) return lo; // 单档：唯一那一档既是最低也是最高 → 取区间下端
      var safe = Math.max(0, Math.min(count - 1, index));
      /* 保留 4 位小数：只为抹掉浮点噪声，等级本身仍是连续的 */
      return Math.round((lo + (hi - lo) * (safe / (count - 1))) * 1e4) / 1e4;
    }

    /**
     * **连续位置**（0..1，来自滑条旋钮）→ 错误化等级。
     * 与 levelForIndex 是同一条直线的两种输入：index/(count−1) === pct，
     * 所以刻度点上两者结果完全一致，刻度之间则是小数（拖动时可以取到 1.37 这种中间值）。
     */
    function levelForPct(pct, settings) {
      var s = settings && typeof settings === "object" ? settings : PARAMS;
      var lo = typeof s.minLevel === "number" ? s.minLevel : PARAMS.minLevel;
      var hi = typeof s.maxLevel === "number" ? s.maxLevel : PARAMS.maxLevel;
      var t = clamp01(pct);
      /* 与 levelForIndex 用同一精度（4 位），否则刻度点上两条路径会差 0.0003 */
      return Math.round((lo + (hi - lo) * t) * 1e4) / 1e4;
    }

    function indexOfLevel(levels, id) {
      if (typeof id !== "string") return -1;
      for (var i = 0; i < levels.length; i += 1) if (levels[i].id === id) return i;
      return -1;
    }

    function normalizeKey(value) {
      return typeof value === "string" ? value.replace(/\s+/g, "").toLowerCase() : "";
    }

    /** 用文字反查下标 —— 拖动期间滑条命令式改写文字，文字才是最新真相。 */
    function indexOfName(levels, text) {
      var key = normalizeKey(text);
      if (!key) return -1;
      for (var i = 0; i < levels.length; i += 1) {
        if (normalizeKey(levels[i].name) === key || normalizeKey(levels[i].id) === key) return i;
      }
      return -1;
    }

    var EMPTY_SNAPSHOT = Object.freeze({
      current: null,
      groups: [],
      failures: [],
      status: "idle",
      pending: null,
      error: null,
      retainedEffort: undefined
    });

    function modelOf(state) {
      var current = state && state.current;
      if (!current || typeof current.provider !== "string" || typeof current.model !== "string") return null;
      var groups = state && Array.isArray(state.groups) ? state.groups : [];
      for (var i = 0; i < groups.length; i += 1) {
        var group = groups[i];
        if (!group || group.id !== current.provider) continue;
        var models = Array.isArray(group.models) ? group.models : [];
        for (var j = 0; j < models.length; j += 1) {
          if (models[j] && models[j].id === current.model) return models[j];
        }
      }
      return null;
    }

    function effectiveEffortId(state) {
      var current = state && state.current;
      if (current && typeof current.reasoningEffort === "string" && current.reasoningEffort.length > 0) {
        return current.reasoningEffort;
      }
      var model = modelOf(state);
      var fallback = model && model.reasoning && model.reasoning.defaultEffort;
      return typeof fallback === "string" && fallback.length > 0 ? fallback : null;
    }

    /** 目录快照 → { levels: [{id,name}], index }。 */
    function levelsOf(state) {
      var model = modelOf(state);
      var efforts = model && model.reasoning && Array.isArray(model.reasoning.efforts) ? model.reasoning.efforts : [];
      var levels = [];
      for (var i = 0; i < efforts.length; i += 1) {
        var effort = efforts[i];
        if (!effort || typeof effort.id !== "string" || effort.id.length === 0) continue;
        levels.push({
          id: effort.id,
          name: typeof effort.name === "string" && effort.name.length > 0 ? effort.name : effort.id
        });
      }
      return { levels: levels, index: indexOfLevel(levels, effectiveEffortId(state)) };
    }

    /* ═══════════════════ glitch-text 引擎（内联，来源 CHNHenry.github.io/glitch-text）═══════════════════
     *
     * 为了让客户端 bundle 自足（bundle 不能 import 外部脚本），这里内联一份。相对原文件的改动只有：
     *   1. 自定义元素名 glitch-text → dsh-effort-glitch（避免和页面上用户自己的 glitch-text 抢注册）；
     *   2. <template> 惰性创建（模块加载期不碰 document，离线测试可直接 require）；
     *   3. 新增 setPalette(color)：文字色 + 粒子色一起换；
     *   4. ResizeObserver / IntersectionObserver / matchMedia 加了存在性判断。
     * 其余逐行保持原样 —— 尤其 GLITCH_CFG 关键帧参数表，它是"等级 → 强度"的唯一真源。
     */

    /** 等级关键帧参数表（索引 0~3；运行等级可为 0~3 的任意小数，逐参数线性插值）。 */
    var GLITCH_CFG = [
      { /* 0：完好 */
        micro: [650, 1500], jump: [6000, 14000],
        mAx: 0, mRot: 0, mPer: 0, jAx: 0,
        ghost: 0, trail: 0, tear: 0, scramble: 0, part: 0, wob: 0, frame: 0,
        blockW: 0, block: [2600, 6200]
      },
      { /* 1：单字低频小幅抽动 + 极低频中距跳变 */
        micro: [650, 1500], jump: [6000, 14000],
        mAx: 2.6, mRot: 1.0, mPer: 2.4, jAx: 11,
        ghost: 0, trail: 0, tear: 0, scramble: 0, part: 0, wob: 0, frame: 0,
        blockW: 0, block: [2600, 6200]
      },
      { /* 2：单字持续中幅抽动 + 残影 + 像素开始解离 */
        micro: [75, 220], jump: [1500, 3600],
        mAx: 4.2, mRot: 1.7, mPer: 3.6, jAx: 8,
        ghost: 0.45, trail: 0.28, tear: 0.25, scramble: 0.16, part: 0.45, wob: 0.9, frame: 0.3,
        blockW: 1, block: [2600, 6200]
      },
      { /* 3：单字极度抽动 + 夸张残影 + 大幅解离 + 色相漂移 */
        micro: [30, 85], jump: [500, 1500],
        mAx: 7.5, mRot: 4.2, mPer: 6.5, jAx: 16,
        ghost: 1, trail: 0.6, tear: 0.6, scramble: 0.5, part: 1, wob: 1.6, frame: 0.9,
        blockW: 1, block: [700, 1700]
      }
    ];

    var GLITCH_PAD = 28;           // 粒子画布四周外扩，允许解离像素飘出文字框
    var GLITCH_SCRAMBLE = "▓▒░█#%&$@!?";
    var GLITCH_TAG = "dsh-effort-glitch";

    function clampLv(v) { return Math.max(0, Math.min(3, v)); }
    function lerp(a, b, t) { return a + (b - a) * t; }

    /** 按运行等级解析参数：定位所在关键帧区间并逐项线性插值。 */
    function resolveCfg(lv) {
      var i = Math.min(GLITCH_CFG.length - 2, Math.floor(lv));
      var t = lv - i;
      var A = GLITCH_CFG[i];
      var B = GLITCH_CFG[i + 1];
      var out = {};
      for (var k in A) {
        var a = A[k];
        var b = B[k];
        out[k] = a.length ? [lerp(a[0], b[0], t), lerp(a[1], b[1], t)] : lerp(a, b, t);
      }
      return out;
    }

    function mulberry32(a) {
      return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }
    function rr(rand, ab) { return ab[0] + rand() * (ab[1] - ab[0]); }
    function fmt(n) { return n.toFixed(2); }

    /* ===== 单字符错误化单元：事件包络 / 调度抖动 / 相位 / 拖影历史 / 撕裂 / 乱码 ===== */
    function Char(fx, ch, i) {
      this.fx = fx; this.ch = ch; this.i = i;
      var r = fx.rand;
      this.gapJit = 0.6 + r() * 0.8;
      this.ampJit = 0.7 + r() * 0.6;
      this.ph = r() * 6.28;
      this.ev = []; this.hist = [];
      this.pts = null;
      this.scrambleUntil = 0; this.tear = null;
      this.kickUntil = 0; this.kdx = 0; this.kdy = 0;
      this.nextMicro = Infinity; this.nextJump = Infinity;
      this._t = { x: 0, y: 0, r: 0, rx: 0, ry: 0 };
      this._cmS = this._grS = this._gcS = this._ctS = this._ctC = "";

      this.el = document.createElement("span");
      this.el.className = "ch";
      this.el.style.setProperty("--i", i);
      this.el.setAttribute("part", "char");
      this.gr = this._lyr("chg gr", "ghost");
      this.gc = this._lyr("chg gc", "ghost");
      this.cm = this._lyr("cm", "text");
      this.ct = this._lyr("chg ct", "trail");
      this.el.append(this.gr, this.gc, this.cm, this.ct);
      this.setChar(ch);
    }
    Char.prototype._lyr = function (cls, part) {
      var s = document.createElement("span");
      s.className = "lyr " + cls;
      s.setAttribute("part", part);
      s.setAttribute("aria-hidden", part !== "text" ? "true" : "false");
      return s;
    };
    Char.prototype.setChar = function (s) {
      this.gr.textContent = this.gc.textContent = this.cm.textContent = this.ct.textContent = s;
    };
    Char.prototype.reset = function () {
      this.ev.length = 0; this.hist.length = 0; this.tear = null;
      this.scrambleUntil = 0; this.kickUntil = 0;
      this.setChar(this.ch);
      this.cm.style.transform = this.cm.style.filter = "";
      var ls = [this.gr, this.gc, this.ct];
      for (var i = 0; i < ls.length; i += 1) { ls[i].style.transform = ""; ls[i].style.clipPath = ""; }
      this._cmS = this._grS = this._gcS = this._ctS = this._ctC = "";
    };
    Char.prototype.schedule = function (now, c) {
      if (!c) { this.nextMicro = this.nextJump = Infinity; return; }
      this.nextMicro = now + rr(this.fx.rand, c.micro) * this.gapJit;
      this.nextJump = now + rr(this.fx.rand, c.jump) * this.gapJit;
    };
    /* 单字微抽动：位移 + 角度 + 透视；二三级可能附带撕裂/乱码 */
    Char.prototype.micro = function (now, c) {
      var r = this.fx.rand, a = this.ampJit;
      this.ev.push({
        t0: now, dur: 90 + r() * 130, k: 2 + r() * 2.5, ph: r() * 6.28, hold: false,
        ax: (r() < 0.5 ? -1 : 1) * c.mAx * a * (0.5 + r()),
        ay: c.mAx * a * 0.6 * (r() - 0.5) * 2,
        ar: (r() < 0.5 ? -1 : 1) * c.mRot * a * (0.5 + r() * 0.8),
        arx: (r() - 0.5) * 2 * c.mPer * a,
        ary: (r() - 0.5) * 2 * c.mPer * a
      });
      if (r() < c.tear) this.tear = { t0: now, dur: 60 + r() * 90, x: (r() < 0.5 ? -1 : 1) * (3 + r() * 9) };
      if (r() < c.scramble) this.scramble(now);
    };
    /* 单字中/远距跳变：快进-保持-回弹 */
    Char.prototype.jump = function (now, c) {
      var r = this.fx.rand, a = this.ampJit;
      this.ev.push({
        t0: now, dur: 240 + r() * 260, hold: true,
        ax: (r() < 0.5 ? -1 : 1) * c.jAx * a * (0.6 + r() * 0.8),
        ay: (r() - 0.5) * c.jAx * a * 0.6,
        ar: (r() - 0.5) * 3
      });
      if (c.part > 0 && r() < Math.min(1, c.part * 2)) this.fx.shatter(4 + Math.floor(r() * 8));
    };
    Char.prototype.scramble = function (now) {
      var r = this.fx.rand;
      this.setChar(GLITCH_SCRAMBLE[(r() * GLITCH_SCRAMBLE.length) | 0]);
      this.scrambleUntil = now + 60 + r() * 140;
    };
    /* 汇总单字当前帧位移：自身包络 + 相位独立的摆动/逐帧抖动 + 块错位踢动 */
    Char.prototype.tf = function (now, c, o) {
      var x = 0, y = 0, r = 0, rx = 0, ry = 0;
      for (var i = this.ev.length - 1; i >= 0; i--) {
        var e = this.ev[i], p = (now - e.t0) / e.dur;
        if (p >= 1) { this.ev.splice(i, 1); continue; }
        if (e.hold) {
          var q = p < 0.14 ? p / 0.14 : (p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1);
          x += e.ax * q; y += e.ay * q; r += e.ar * q;
          if (p > 0.8) { var s = (p - 0.8) / 0.2; x += e.ax * 0.18 * Math.sin(s * Math.PI * 3); }
        } else {
          var w = Math.sin(p * Math.PI);
          x += e.ax * w * Math.sin(p * Math.PI * e.k + e.ph);
          y += e.ay * w * Math.cos(p * Math.PI * e.k * 1.31 + e.ph);
          r += e.ar * w * Math.sin(p * Math.PI * e.k * 0.77 + e.ph);
          rx += e.arx * w; ry += e.ary * w;
        }
      }
      if (c && c.wob) {
        var t = now / 1000, ph = this.ph;
        x += c.wob * 1.4 * Math.sin(t * 2.3 + ph) * Math.sin(t * 0.57 + ph * 0.3);
        y += c.wob * 1.0 * Math.sin(t * 3.1 + ph * 1.7) * Math.sin(t * 0.73 + ph);
        r += c.wob * 0.9 * Math.sin(t * 1.9 + ph * 2.1);
        rx += c.wob * 1.2 * Math.sin(t * 1.3 + ph * 0.5);
      }
      if (c && c.frame) {
        x += (this.fx.rand() - 0.5) * 2 * c.frame * 2.6;
        y += (this.fx.rand() - 0.5) * 2 * c.frame * 1.9;
        r += (this.fx.rand() - 0.5) * 2 * c.frame * 0.9;
      }
      if (now < this.kickUntil) { x += this.kdx; y += this.kdy; }
      o.x = x; o.y = y; o.r = r; o.rx = rx; o.ry = ry;
      return o;
    };
    Char.prototype.apply = function (now, delay) {
      var c = this.fx.cfg;
      var g = c.ghost;
      var t = this.tf(now, c, this._t);
      var s = "translate(" + fmt(t.x) + "px," + fmt(t.y) + "px) rotate(" + fmt(t.r) + "deg) perspective(340px) rotateX(" + fmt(t.rx) + "deg) rotateY(" + fmt(t.ry) + "deg)";
      if (s !== this._cmS) { this.cm.style.transform = s; this._cmS = s; }

      if (g < 0.01) { /* 无残影的等级：不写残影层，也不记录拖影历史 */
        if (this.hist.length) this.hist.length = 0;
        return;
      }
      var st = now / 1000, p = this.ph;
      var dx = g * (2.2 + 1.6 * Math.sin(st * 3.9 + p));
      var dy = g * 1.3 * Math.sin(st * 2.6 + p + 1);
      var sgr = "translate(" + fmt(t.x + dx) + "px," + fmt(t.y - dy) + "px) rotate(" + fmt(t.r) + "deg)";
      var sgc = "translate(" + fmt(t.x - dx) + "px," + fmt(t.y + dy) + "px) rotate(" + fmt(t.r) + "deg)";
      if (sgr !== this._grS) { this.gr.style.transform = sgr; this._grS = sgr; }
      if (sgc !== this._gcS) { this.gc.style.transform = sgc; this._gcS = sgc; }
      /* 拖影 = 单字延迟历史帧；撕裂 = 拖影叠加自身水平条带并错位 */
      var old = null;
      for (var hi = 0; hi < this.hist.length; hi += 1) {
        if (now - this.hist[hi].t >= delay) { old = this.hist[hi]; break; }
      }
      if (!old && this.hist.length) old = this.hist[0];
      if (old) {
        var te = this.tear && now - this.tear.t0 < this.tear.dur ? this.tear : null;
        var sct, clip;
        if (te) {
          var a = 12 + this.fx.rand() * 30, b = a + 8 + this.fx.rand() * 22;
          sct = "translate(" + fmt(old.x + te.x) + "px," + fmt(old.y) + "px) rotate(" + fmt(old.r) + "deg)";
          clip = "inset(" + a.toFixed(1) + "% -20% " + (100 - b).toFixed(1) + "% -20%)";
        } else {
          sct = "translate(" + fmt(old.x) + "px," + fmt(old.y) + "px) rotate(" + fmt(old.r) + "deg)";
          clip = "none";
        }
        if (sct !== this._ctS) { this.ct.style.transform = sct; this._ctS = sct; }
        if (clip !== this._ctC) { this.ct.style.clipPath = clip; this._ctC = clip; }
      }
      this.hist.push({ t: now, x: t.x, y: t.y, r: t.r });
      while (this.hist.length && now - this.hist[0].t > delay + 200) this.hist.shift();
    };

    /* ===== 实例：逐字采样 / 单一 rAF 调度 / 粒子层 ===== */
    function GlitchFX(host) {
      this.host = host;
      this.root = host.shadowRoot;
      this.stack = this.root.querySelector(".stack");
      this.canvas = this.root.querySelector(".fx");
      this.ctx = this.canvas.getContext("2d");

      this.rand = mulberry32((Math.random() * 2 ** 32) | 0);
      this.level = 0;
      this.cfg = null;
      this.text = "";
      this.chars = []; this.parts = []; this._pool = [];
      this.blockUntil = 0; this.nextBlock = Infinity;
      this.W = 0; this.H = 0;
      this.padL = GLITCH_PAD; this.padR = GLITCH_PAD; this.padT = GLITCH_PAD; this.padB = GLITCH_PAD;
      this._scale = 1;
      this._partDirty = false;
      this._reduced = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)").matches : false;

      var self = this;
      this._ro = typeof ResizeObserver === "function"
        ? new ResizeObserver(function () { self.resize(); })
        : null;
      if (this._ro) this._ro.observe(host);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () {
          self.chars.forEach(function (c) { c.el.style.width = ""; }); // 字体就绪后按真实字形重新锁宽
          self.resize(true);
        });
      }

      /* 离开视口就停掉 rAF：长页面上多实例滚动时省下绝大部分逐帧开销 */
      this.visible = true;
      this._io = typeof IntersectionObserver === "function"
        ? new IntersectionObserver(function (list) {
            self.visible = list[0].isIntersecting;
            if (self.visible) { if (self.cfg) self._start(); }
            else self._stop();
          }, { rootMargin: "120px" })
        : null;
      if (this._io) this._io.observe(host);

      this._loop = this.loop.bind(this);
      this.raf = 0;
      this.last = performance.now();
    }

    /* 只在需要时启动 rAF（等级 > 0 且可见），避免空闲实例空转 */
    GlitchFX.prototype._start = function () {
      if (this.raf || this._reduced) return;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this._loop);
    };
    GlitchFX.prototype._stop = function () {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    };

    GlitchFX.prototype.setText = function (t) {
      this.text = String(t);
      this._buildChars();
      this.resize(true);
      this._applyLevel(this.level); // 重建后按当前等级重新调度
    };
    GlitchFX.prototype._buildChars = function () {
      this.chars.forEach(function (c) { c.reset(); });
      this.chars.forEach(function (c) { c.el.remove(); });
      this.chars = []; this._pool = [];
      var chars = Array.from(this.text);
      for (var i = 0; i < chars.length; i += 1) {
        var ch = chars[i];
        if (ch === " ") { this.stack.insertBefore(document.createTextNode(" "), this.canvas); continue; }
        var c = new Char(this, ch, i);
        this.chars.push(c);
        this.stack.insertBefore(c.el, this.canvas);
      }
    };

    /**
     * 量出画布四周可以外扩多少。
     *
     * **水平**要夹在父元素（席按钮 / 菜单行）内：档位文字右边紧贴胶囊边界，
     * 画布右半边会被裁掉一条直边，粒子在裁切线上堆积 → 就是之前那条右缘竖线。
     *
     * **竖直**不夹：粒子"掉出"模型名胶囊是效果的一部分（用户明确要求），
     * 夹住就变成只在胶囊里打转。
     */
    GlitchFX.prototype._measurePads = function (rect, scale) {
      var padL = GLITCH_PAD, padR = GLITCH_PAD;
      try {
        /* host 自己是紧贴在官方 span 里的（inset:0），所以真正的"容器"要往上再看一层 ——
           席按钮那条链是 host → span.triggerEffort → button，菜单行是 host → span.cellValue → button。
           用 span 自己的 rect 当容器会永远算出 0 余量。 */
        var span = this.host.parentElement;
        var box = span ? span.parentElement : null;
        var pr = box ? box.getBoundingClientRect() : null;
        var s = scale > 0 ? scale : 1;
        if (pr && pr.width > 0 && pr.height > 0) {
          padL = Math.max(0, Math.min(GLITCH_PAD, (rect.left - pr.left) / s));
          padR = Math.max(0, Math.min(GLITCH_PAD, (pr.right - rect.right) / s));
        }
      } catch (error) { /* 量不到就用默认值 */ }
      return [padL, padR, GLITCH_PAD, GLITCH_PAD];
    };

    GlitchFX.prototype.resize = function (force) {
      /* ⚠️ 一切几何都以 **.stack（真正排版文字的那一层）** 为准，不是 host：
         画布 .fx 是 position:absolute 挂在 .stack 上的，.stack 又在 host 里
         按 text-align 对齐 —— 用 host 的坐标会在"文字没占满容器"时多算一段偏移，
         正是**弹窗里（右对齐/定宽的档位数值）粒子错位**的根因。
         另外只用**布局尺寸**（offsetWidth/Height）：弹窗打开时外层有 scale 动画，
         rect 是变换后的视觉尺寸，拿它当布局尺寸会把画布和采样坐标全算错。 */
      var r = this.stack.getBoundingClientRect();
      var W = this.stack.offsetWidth || r.width;
      var H = this.stack.offsetHeight || r.height;
      if (!W || !H || !this.chars.length) return;
      var rawW = this.stack.offsetWidth;
      var scale = rawW > 0 && r.width > 0 ? r.width / rawW : 1;
      this._scale = scale > 0 ? scale : 1;
      var pads = this._measurePads(r, this._scale);
      this.padL = pads[0]; this.padR = pads[1]; this.padT = pads[2]; this.padB = pads[3];
      var d = Math.min(window.devicePixelRatio || 1, 2);
      var cssW = W + this.padL + this.padR;
      var cssH = H + this.padT + this.padB;
      var cw = Math.ceil(cssW * d), chh = Math.ceil(cssH * d);
      /* 画布 width/height 赋值会清空整块画布（粒子全体消失）—— 尺寸没变时绝不重置，只重采样 */
      if (cw !== this.canvas.width || chh !== this.canvas.height) {
        this.canvas.width = cw; this.canvas.height = chh;
        this.canvas.style.width = cssW + "px";
        this.canvas.style.height = cssH + "px";
        this._d = -1; // width 赋值会重置 ctx 变换 → 必须重新设置，否则清除不全、旧粒子永久残留
      }
      /* 画布原点跟着左右/上下余量走（百分比值不同，必须每次对齐） */
      var leftPx = (-this.padL) + "px", topPx = (-this.padT) + "px";
      if (this.canvas.style.left !== leftPx) this.canvas.style.left = leftPx;
      if (this.canvas.style.top !== topPx) this.canvas.style.top = topPx;
      if (this._d !== d) { this.ctx.setTransform(d, 0, 0, d, 0, 0); this._d = d; }
      var same = W === this.W && H === this.H;
      this.W = W; this.H = H;
      /* 尺寸没变且非强制：跳过昂贵的逐字重采样（ResizeObserver 抖动时省一次全量采样） */
      if (!same || force) this.sample();
    };

    /**
     * 清整块画布。⚠️ 必须按**后备存储尺寸**清：canvas.width 是 ceil(cssW × d)，
     * 而绘制坐标是 CSS px（ctx 被 scale 过）。用 cssW 去 clearRect 会漏掉右侧/下侧
     * 那不足 1 个设备像素的最后一列 —— 粒子在那里越积越多，就是"右边缘一条竖线"的根因。
     */
    GlitchFX.prototype._clearCanvas = function () {
      var d = this._d && this._d > 0 ? this._d : 1;
      this.ctx.clearRect(0, 0, this.canvas.width / d + 1, this.canvas.height / d + 1);
      this._partDirty = false;
    };

    /* 逐字离屏采样：把每个字符渲染到同一块离屏画布，收集字形不透明像素（画布坐标） */
    GlitchFX.prototype.sample = function () {
      if (!this.chars.length) return;
      /* 原点必须是 .stack（画布的定位父级），不是 host —— 见 resize() 里的说明 */
      var h = this.stack.getBoundingClientRect();
      /* 弹窗动画期间 rect 是"缩放后"的，除以 scale 换算回布局 px，才能和画布坐标系对上 */
      var sc = this._scale > 0 ? this._scale : 1;
      var cs = getComputedStyle(this.chars[0].cm);
      var font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      /* 测量期间暂时清零位移：getBoundingClientRect 返回变换后的视觉框，
         若在跳变/踢动中采样，会把瞬时位移当成字形基准（粒子成链、锁宽错误）。
         整段同步执行，浏览器不会在中途绘制，无视觉闪动。 */
      var layers = ["cm", "gr", "gc", "ct"];
      var chars = this.chars;
      var saved = chars.map(function (c) { return layers.map(function (k) { return c[k].style.transform; }); });
      chars.forEach(function (c) { layers.forEach(function (k) { c[k].style.transform = ""; }); });
      var rects = chars.map(function (c) { return c.cm.getBoundingClientRect(); });
      var mw = 1, mh = 1;
      for (var mi = 0; mi < rects.length; mi += 1) {
        mw = Math.max(mw, Math.ceil(rects[mi].width / sc + 8));
        mh = Math.max(mh, Math.ceil(rects[mi].height / sc + 8));
      }
      /* 复用一块离屏画布：整段采样只创建一次，不再逐字新建 */
      var off = this._off || (this._off = document.createElement("canvas"));
      off.width = mw; off.height = mh;
      var ctx = off.getContext("2d");
      ctx.font = font;
      ctx.fillStyle = "#fff";
      try {
        for (var idx = 0; idx < chars.length; idx += 1) {
          var c = chars[idx];
          var m = rects[idx];
          if (!m.width) { c.pts = null; continue; }
          /* 锁定字宽：乱码替换成不同宽度的字形时不再引起回流，
             否则 ResizeObserver 连环触发 → 画布重置 → 粒子整体闪烁 */
          if (!c.el.style.width) c.el.style.width = (m.width / sc) + "px";
          var w = Math.ceil(m.width / sc + 8), hgt = Math.ceil(m.height / sc + 8);
          ctx.clearRect(0, 0, w, hgt);
          var met = ctx.measureText(c.ch);
          var base = 4 + (met.actualBoundingBoxAscent || (m.height / sc) * 0.76);
          ctx.fillText(c.ch, 4, base);
          var img = ctx.getImageData(0, 0, w, hgt).data;
          var pts = [];
          var ox = (m.left - h.left) / sc + this.padL - 4, oy = (m.top - h.top) / sc + this.padT - 4;
          for (var y = 0; y < hgt; y += 3) {
            for (var x = 0; x < w; x += 3) {
              if (img[(y * w + x) * 4 + 3] > 128) pts.push([x + ox, y + oy]);
            }
          }
          c.pts = pts;
        }
      } finally {
        chars.forEach(function (c, i) { layers.forEach(function (k, j) { c[k].style.transform = saved[i][j]; }); });
      }
      this._pool = chars.filter(function (c) { return c.pts && c.pts.length; });
    };

    GlitchFX.prototype.setLevel = function (lv) {
      lv = Math.round(clampLv(+lv || 0) * 100) / 100;
      if (lv === this.level) return;
      this._applyLevel(lv);
    };

    /**
     * **连续等级**（拖动中每帧都可能变）：与 setLevel 的区别是**不重建字符状态**。
     * setLevel 会 ch.reset() + ch.schedule()，每帧调一次的话抖动事件永远走不完，
     * 看起来就是"定住了"。这里只换参数表与几个 CSS 变量；字符的下一批 micro/jump
     * 会自然用上新参数。0 ↔ 非 0 的边界仍走完整重建（要从"无调度"进入"有调度"）。
     */
    GlitchFX.prototype.setLevelLive = function (lv) {
      lv = Math.round(clampLv(+lv || 0) * 1000) / 1000;
      if (lv === this.level) return;
      var wasOn = this.level > 0;
      var nowOn = lv > 0;
      if (wasOn !== nowOn) { this._applyLevel(lv); return; }
      this.level = lv;
      var c = this.cfg = resolveCfg(lv);
      /* 粒子色由 setPalette 直接维护在 colR/colC 上，这里不用再读 computed style */
      this.stack.classList.toggle("lv3", lv > 2);
      this.stack.classList.toggle("anim", true);
      this.stack.classList.toggle("ghosty", c.ghost > 0.02);
      this.stack.style.setProperty("--glitch-ghost", c.ghost);
      this.stack.style.setProperty("--glitch-trail", c.trail);
      this.stack.style.setProperty("--hue-amp", lv > 2 ? Math.min(1, lv - 2) : 0);
    };

    /* 等级变化：解析线性插值参数、重置字符状态，并按需启停 rAF */
    GlitchFX.prototype._applyLevel = function (lv) {
      this.level = lv;
      var c = this.cfg = lv > 0 ? resolveCfg(lv) : null;
      /* 粒子色走 CSS 变量（由 setPalette 写在 host 上）；
         **不碰 --glitch-ghost-r/-c**，色散保持 glitch-text 原本的红青。 */
      var cs = getComputedStyle(this.host);
      this.colR = cs.getPropertyValue("--glitch-part-r").trim() || "#FE2C55";
      this.colC = cs.getPropertyValue("--glitch-part-c").trim() || "#25F4EE";
      var now = performance.now();
      this.parts.length = 0;
      this.blockUntil = 0;
      /* 块错位权重 < 1 时间隔按比例放大：从无到有是稀疏度渐变，而不是突然出现 */
      this.nextBlock = c && c.blockW > 0.05 ? now + rr(this.rand, c.block) / c.blockW : Infinity;
      this.chars.forEach(function (ch) { ch.reset(); ch.schedule(now, c); });
      this.stack.classList.toggle("lv3", lv > 2);
      this.stack.classList.toggle("anim", !!c);
      this.stack.classList.toggle("ghosty", !!c && c.ghost > 0.02);
      this.stack.style.setProperty("--glitch-ghost", c ? c.ghost : 0);
      this.stack.style.setProperty("--glitch-trail", c ? c.trail : 0);
      this.stack.style.setProperty("--hue-amp", lv > 2 ? Math.min(1, lv - 2) : 0);
      if (c) this._start();
      else {
        this._stop();
        if (this.W) this._clearCanvas();
      }
    };

    /* 换色：文字色 + 粒子色一起走；色散（ghost）保持原样 */
    GlitchFX.prototype.setPalette = function (color) {
      var host = this.host;
      host.style.color = color;
      host.style.setProperty("--glitch-part-r", color);
      host.style.setProperty("--glitch-part-c", color);
      this.colR = color;
      this.colC = color;
    };

    /* 字符块错位：连续 2~4 个字符作为一块整体错帧 */
    GlitchFX.prototype.blockKick = function (now) {
      var r = this.rand;
      var n = this.chars.length;
      if (!n) return;
      var len = 2 + (r() * 3 | 0);
      var start = (r() * n) | 0;
      var dx = (r() < 0.5 ? -1 : 1) * (5 + r() * 11);
      var dy = (r() - 0.5) * 7;
      var until = now + 60 + r() * 140;
      for (var i = start; i < Math.min(start + len, n); i++) {
        this.chars[i].kdx = dx; this.chars[i].kdy = dy;
        this.chars[i].kickUntil = until;
      }
    };

    /* 像素解离：随机挑一个字符，从其字形采样点生成脱离粒子 */
    GlitchFX.prototype.shatter = function (n) {
      var pool = this._pool;
      if (!pool || !pool.length) return;
      for (var i = 0; i < n && this.parts.length < 240; i++) {
        var c = pool[(this.rand() * pool.length) | 0];
        var p = c.pts[(this.rand() * c.pts.length) | 0];
        var a = this.rand() * 6.283, sp = 0.25 + this.rand() * 1.1;
        this.parts.push({
          /* 从字形静止基准点生成：若跟随字符瞬时位移，跳变/踢动期间
             逐帧生成的粒子会沿运动路径连成"轨迹链" */
          x: p[0], y: p[1],
          vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp,
          life: 1, dec: 0.6 + this.rand() * 0.9,
          sz: 1 + this.rand() * 1.8,
          col: this.rand() < 0.5 ? this.colC : this.colR
        });
      }
    };

    GlitchFX.prototype.drawParts = function (dt) {
      var ctx = this.ctx;
      if (!this.parts.length) {
        /* 只在上一帧还有粒子时补一次清除，空闲帧不动画布 */
        if (this._partDirty) this._clearCanvas();
        return;
      }
      var w = this.W + this.padL + this.padR, h = this.H + this.padT + this.padB;
      this._clearCanvas();
      this._partDirty = true;
      var k = dt * 60;
      for (var i = this.parts.length - 1; i >= 0; i--) {
        var p = this.parts[i];
        p.x += p.vx * k; p.y += p.vy * k;
        p.vy += 0.02 * k;
        p.life -= p.dec * dt;
        /* 水平方向也要回收：原来只判断"掉出下边界"，向右飘出画布的粒子永远留不下来但会
           一直在边界上重复绘制，正是右边缘糊成一条竖线的帮凶。 */
        if (p.life <= 0 || p.y > h + 8 || p.x < -8 || p.x > w + 8) { this.parts.splice(i, 1); continue; }
        ctx.globalAlpha = Math.min(1, p.life) * 0.92;
        ctx.fillStyle = p.col;
        ctx.fillRect(p.x, p.y, p.sz, p.sz);
      }
      ctx.globalAlpha = 1;
    };

    GlitchFX.prototype.loop = function (now) {
      this.raf = 0;
      if (!this.visible) return; // 重新进入视口时由 IntersectionObserver 重启
      var c = this.cfg;
      if (!c) return;
      var dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      var delay = 90 + Math.max(0, this.level - 2) * 60; // 三级起拖影延迟线性加长
      var chars = this.chars;
      for (var i = 0; i < chars.length; i += 1) {
        var ch = chars[i];
        if (now >= ch.nextMicro) { ch.micro(now, c); ch.nextMicro = now + rr(this.rand, c.micro) * ch.gapJit; }
        if (now >= ch.nextJump) { ch.jump(now, c); ch.nextJump = now + rr(this.rand, c.jump) * ch.gapJit; }
        if (ch.scrambleUntil && now >= ch.scrambleUntil) { ch.setChar(ch.ch); ch.scrambleUntil = 0; }
        ch.apply(now, delay);
      }
      if (c.blockW > 0.05 && now >= this.nextBlock) {
        this.blockKick(now);
        this.nextBlock = now + rr(this.rand, c.block) / c.blockW;
      }
      if (this.rand() < c.part * 0.5) this.shatter(1 + Math.floor(this.rand() * 6));
      this.drawParts(dt);
      this.raf = requestAnimationFrame(this._loop);
    };

    GlitchFX.prototype.destroy = function () {
      this._stop();
      if (this._ro) this._ro.disconnect();
      if (this._io) this._io.disconnect();
    };

    /* ===== 自定义元素 ===== */
    function defineGlitchElement() {
      /* 必须是 class extends HTMLElement：HTMLElement 不能被 Reflect.construct 直接构造
         （浏览器里会抛 "Illegal constructor"），class 语法由浏览器自己处理升级。 */
      class GlitchText extends HTMLElement {
        static get observedAttributes() { return ["level"]; }
        constructor() {
          super();
          this.attachShadow({ mode: "open" });
          this.shadowRoot.appendChild(getGlitchTemplate().content.cloneNode(true));
        }
        connectedCallback() {
          this._fx = new GlitchFX(this);
          this._fx.setText(this.textContent);
          this._sync();
        }
        disconnectedCallback() {
          if (this._fx) { this._fx.destroy(); this._fx = null; }
        }
        attributeChangedCallback() {
          if (this._fx) this._sync();
        }
        get level() {
          var v = parseFloat(this.getAttribute("level"));
          return isFinite(v) ? clampLv(v) : 0;
        }
        set level(v) { this.setAttribute("level", v); }
        setText(str) { if (this._fx) this._fx.setText(str); }
        setPalette(color) { if (this._fx) this._fx.setPalette(color); }
        setLevelLive(v) { if (this._fx) this._fx.setLevelLive(v); }
        refresh() { if (this._fx) this._fx.resize(true); }
        _sync() { this._fx.setLevel(this.level); }
      }

      var template = null;
      function getGlitchTemplate() {
        if (template !== null) return template;
        template = document.createElement("template");
        template.innerHTML = GLITCH_CSS;
        return template;
      }
      return GlitchText;
    }

    var GLITCH_CSS =
      "<style>" +
      ":host{display:inline-block}" +
      ":host([hidden]){display:none}" +
      ".stack{position:relative;display:inline-block;isolation:isolate;font:inherit;color:inherit;letter-spacing:inherit;white-space:pre}" +
      ".ch{position:relative;display:inline-block;white-space:pre}" +
      ".lyr{display:inline-block;white-space:pre}" +
      ".anim .cm{will-change:transform}" +
      ".ghosty .chg{will-change:transform}" +
      ".chg{position:absolute;left:0;top:0;pointer-events:none}" +
      ".gr,.gc{opacity:var(--glitch-ghost,0);mix-blend-mode:var(--glitch-ghost-blend,normal)}" +
      ".gr{color:var(--glitch-ghost-r,#FE2C55)}" +
      ".gc{color:var(--glitch-ghost-c,#25F4EE)}" +
      ".ct{color:var(--glitch-trail-c,#9AA6B5);opacity:var(--glitch-trail,0)}" +
      ".fx{position:absolute;left:" + (-GLITCH_PAD) + "px;top:" + (-GLITCH_PAD) + "px;pointer-events:none;" +
      "-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 10px,#000 calc(100% - 10px),transparent 100%);" +
      "mask-image:linear-gradient(90deg,transparent 0,#000 10px,#000 calc(100% - 10px),transparent 100%)}" +
      "@media (prefers-reduced-motion: no-preference){.lv3 .ch{animation:gt-hue 1.2s linear infinite;animation-delay:calc(var(--i) * -0.13s)}}" +
      "@keyframes gt-hue{" +
      "0%{filter:hue-rotate(0deg) saturate(calc(1 + .3 * var(--hue-amp,1)))}" +
      "50%{filter:hue-rotate(calc(var(--hue-amp,1) * 55deg)) saturate(calc(1 + .6 * var(--hue-amp,1)))}" +
      "100%{filter:hue-rotate(0deg) saturate(calc(1 + .3 * var(--hue-amp,1)))}}" +
      "</style>" +
      '<span class="stack" part="stack"><canvas class="fx" part="fx" aria-hidden="true"></canvas></span>';

    /** 定义自定义元素（只做一次）。任何一步失败都只返回 false，绝不抛给宿主。 */
    function installGlitchEngine() {
      try {
        if (typeof customElements === "undefined" || typeof HTMLElement === "undefined") return false;
        if (customElements.get(GLITCH_TAG)) return true;
        customElements.define(GLITCH_TAG, defineGlitchElement());
        return true;
      } catch (error) {
        return false;
      }
    }

    /* ════════════════════════ 目录访问（与滑条插件同款退避重试）════════════════════════ */

    function createDirectoryAccess(ctx, sessionId, win) {
      var listeners = [];
      var directory = null;
      var unsubscribe = null;
      var last = EMPTY_SNAPSHOT;
      var retryIndex = 0;
      var retryTimer = null;
      var closed = false;
      var lastLoadAt = 0;

      function notify() {
        var current = listeners.slice();
        for (var i = 0; i < current.length; i += 1) {
          try { current[i](); } catch (error) { /* 单个订阅者抛错不影响其它订阅者 */ }
        }
      }

      function scheduleRetry() {
        if (closed || retryTimer !== null || retryIndex >= RETRY_DELAYS.length) return;
        var delay = RETRY_DELAYS[retryIndex];
        retryIndex += 1;
        retryTimer = win.setTimeout(function () {
          retryTimer = null;
          if (resolve() !== null) { notify(); return; }
          /* 还没就绪就继续退避 —— 少了这一句，第一次重试失败后自愈链就永久断掉 */
          scheduleRetry();
        }, delay);
      }

      /** 重新解析一次目录；实例变化时重挂订阅。返回当前目录（可能为 null）。 */
      function resolve() {
        if (closed) return null;
        var fresh = null;
        try { fresh = ctx.modelDirectories.directoryFor(sessionId); } catch (error) { fresh = null; }
        if (!fresh || !fresh.store || typeof fresh.store.getSnapshot !== "function") fresh = null;
        if (fresh === directory) return directory;
        if (unsubscribe !== null) {
          try { unsubscribe(); } catch (error) { /* 退订失败不影响新订阅 */ }
          unsubscribe = null;
        }
        directory = fresh;
        if (directory !== null) {
          retryIndex = 0;
          try {
            unsubscribe = typeof directory.store.subscribe === "function" ? directory.store.subscribe(notify) : null;
          } catch (error) { unsubscribe = null; }
          kickLoad();
        }
        return directory;
      }

      /** 主动拉一次目录（不 load 的话 store 停在 idle，档位列表是空的）。 */
      function kickLoad() {
        if (closed || directory === null || typeof directory.load !== "function") return;
        var now = Date.now();
        if (now - lastLoadAt < 400) return;
        lastLoadAt = now;
        try { Promise.resolve(directory.load()).catch(function () { /* 失败原因由 store 的 error 字段呈现 */ }); } catch (error) { /* 同步抛同样交给 store 状态 */ }
      }

      return {
        getSnapshot: function () {
          if (closed) return EMPTY_SNAPSHOT;
          if (directory === null) {
            resolve();
            if (directory === null) { scheduleRetry(); return last; }
          }
          if (directory !== null) {
            try {
              var value = directory.store.getSnapshot();
              if (value && typeof value === "object") last = value;
            } catch (error) { /* 保留上一次快照，绝不把渲染打崩 */ }
          }
          return last;
        },
        subscribe: function (listener) {
          if (closed) return function () {};
          listeners.push(listener);
          return function () {
            var i = listeners.indexOf(listener);
            if (i >= 0) listeners.splice(i, 1);
          };
        },
        dispose: function () {
          closed = true;
          listeners.length = 0;
          if (retryTimer !== null) { try { win.clearTimeout(retryTimer); } catch (error) { /* 忽略 */ } retryTimer = null; }
          if (unsubscribe !== null) { try { unsubscribe(); } catch (error) { /* 忽略 */ } unsubscribe = null; }
          directory = null;
        }
      };
    }

    /* ════════════════ 注入页面的样式 ════════════════
     * 只剩一条：让官方那段文字不可见（覆盖层负责画）。
     * important 的样式声明稳压滑条写的**非 important** 内联 color，谁后写都不影响。
     */
    var PAGE_CSS = "[" + HIDE_ATTR + '="1"]{color:transparent !important}';

    /* ════════════════════════ DOM 桥：找目标、挂覆盖层 ════════════════════════ */

    function createGlitchBridge(options) {
      var doc = options.doc;
      var win = options.win;
      var anchor = options.anchor;
      var readState = options.readState;
      if (!doc || typeof doc.createElement !== "function") return null;

      var records = [];
      var observer = null;
      var frame = 0;
      var disposed = false;

      function ensureStyles() {
        try {
          var existing = doc.getElementById(STYLE_ID);
          if (existing) {
            /* 插件可能被重复加载：样式变了就地换掉，别拿着上一版的样式表跑新 DOM */
            if (existing.textContent !== PAGE_CSS) existing.textContent = PAGE_CSS;
            return;
          }
          var style = doc.createElement("style");
          style.id = STYLE_ID;
          style.textContent = PAGE_CSS;
          (doc.head || doc.documentElement).appendChild(style);
        } catch (error) { /* 样式注入失败：退化为"两层文字重影"，不影响官方功能 */ }
      }

      /** 本会话的 composer 容器：从锚点往上找官方给 composer 卡片打的标记。 */
      function composerOf() {
        var node = anchor();
        if (!node) return null;
        var el = node;
        while (el && el.nodeType === 1) {
          if (typeof el.getAttribute === "function" && el.getAttribute("data-composer-card") !== null) return el;
          el = el.parentNode;
        }
        return null;
      }

      function textOf(el) {
        return el && typeof el.textContent === "string" ? el.textContent.replace(/\s+/g, "") : "";
      }

      function firstSpanText(row) {
        if (!row || typeof row.querySelectorAll !== "function") return "";
        var spans = row.querySelectorAll("span");
        for (var i = 0; i < spans.length; i += 1) {
          var t = spans[i].textContent;
          if (typeof t === "string" && t.replace(/\s+/g, "").length > 0) return t;
        }
        return "";
      }

      /**
       * 收起的席按钮里只显示档位名的那一小段文字。按**文字**认（官方 class 是哈希，
       * 前缀随构建变；档位名来自目录，和我们读到的是同一份数据）。
       */
      function findSeatSpan(composer, levels) {
        if (!levels.length) return null;
        var wanted = [];
        for (var n = 0; n < levels.length; n += 1) {
          var name = normalizeKey(levels[n].name);
          if (name.length > 0 && wanted.indexOf(name) < 0) wanted.push(name);
          var idKey = normalizeKey(levels[n].id);
          if (idKey.length > 0 && wanted.indexOf(idKey) < 0) wanted.push(idKey);
        }
        if (wanted.length === 0) return null;
        try {
          var seats = doc.querySelectorAll('button[aria-haspopup="menu"]');
          for (var i = 0; i < seats.length; i += 1) {
            if (!composer.contains(seats[i])) continue;
            var spans = seats[i].querySelectorAll("span");
            for (var j = 0; j < spans.length; j += 1) {
              var text = normalizeKey(spans[j].textContent);
              if (text.length > 0 && wanted.indexOf(text) >= 0) return spans[j];
            }
          }
        } catch (error) { return null; }
        return null;
      }

      /** 打开的那颗席 → 它的菜单 → 「推理等级」那一行。 */
      function findEffortRow(composer) {
        try {
          var seats = doc.querySelectorAll('button[aria-haspopup="menu"][aria-expanded="true"]');
          var seat = null;
          for (var i = 0; i < seats.length; i += 1) {
            if (composer.contains(seats[i])) { seat = seats[i]; break; }
          }
          if (seat === null) return null;
          var menuId = typeof seat.getAttribute === "function" ? seat.getAttribute("aria-controls") : null;
          var menu = menuId && typeof doc.getElementById === "function" ? doc.getElementById(menuId) : null;
          if (!menu) return null;
          var items = menu.querySelectorAll('button[role="menuitem"]');
          for (var j = 0; j < items.length; j += 1) {
            var label = firstSpanText(items[j]).trim();
            for (var k = 0; k < EFFORT_ROW_LABELS.length; k += 1) {
              if (label === EFFORT_ROW_LABELS[k]) return items[j];
            }
          }
        } catch (error) { return null; }
        return null;
      }

      /** 那一行右侧的数值文字（.cellValue；找不到 class 就退到结构：最后一个非空 span）。 */
      function findValueSpan(row) {
        if (!row || typeof row.querySelectorAll !== "function") return null;
        try {
          var byClass = row.querySelectorAll("span[class*='cellValue']");
          if (byClass.length > 0) return byClass[byClass.length - 1];
          var spans = row.querySelectorAll("span");
          var found = null;
          for (var i = 0; i < spans.length; i += 1) {
            var text = spans[i].textContent;
            if (typeof text === "string" && text.replace(/\s+/g, "").length > 0) found = spans[i];
          }
          return found;
        } catch (error) { return null; }
      }


      function recordFor(span) {
        for (var i = 0; i < records.length; i += 1) if (records[i].span === span) return records[i];
        return null;
      }

      /* ── 字重：官方档位文字是常规字重（400），这里统一改成设置里的 fontWeight（默认 700）。
       *    要点：改的是**官方 span 自己**的内联 font-weight —— 覆盖层 .stack 是 font:inherit，
       *    所以两层同时变粗，宽度也还一致（若只改覆盖层，隐藏的官方文字宽度不变，会出现错位）。
       *    0 级（不挂覆盖层）时也保持，免得切档时字重跟着跳。
       */
      var weightRecords = [];

      function weightRecordFor(span) {
        for (var i = 0; i < weightRecords.length; i += 1) if (weightRecords[i].span === span) return weightRecords[i];
        return null;
      }

      function applyWeight(span) {
        if (!span || !span.style) return;
        var target = String(FONT_WEIGHT);
        var rec = weightRecordFor(span);
        if (rec === null) {
          var previous = typeof span.style.fontWeight === "string" ? span.style.fontWeight : "";
          rec = { span: span, previous: previous, applied: null };
          weightRecords.push(rec);
        }
        if (rec.applied === target) return;
        try { span.style.fontWeight = target; rec.applied = target; } catch (error) { /* 忽略 */ }
      }

      function restoreWeight(rec) {
        try { if (rec.span && rec.span.style) rec.span.style.fontWeight = rec.previous; } catch (error) { /* 忽略 */ }
      }

      function restoreAllWeights() {
        for (var i = weightRecords.length - 1; i >= 0; i -= 1) {
          restoreWeight(weightRecords[i]);
          weightRecords.splice(i, 1);
        }
      }

      function mount(span) {
        if (!installGlitchEngine()) return null;
        if (typeof customElements === "undefined" || !customElements.get(GLITCH_TAG)) return null;
        var host = null;
        var previous = null;
        try {
          host = doc.createElement(GLITCH_TAG);
          if (!host || typeof host.setText !== "function") return null;
          previous = {
            position: span.style.position,
            overflow: span.style.overflow
          };
          host.className = HOST_CLASS;
          host.setAttribute("aria-hidden", "true");
          host.style.position = "absolute";
          host.style.left = "0";
          host.style.top = "0";
          host.style.right = "0";
          host.style.bottom = "0";
          host.style.pointerEvents = "none";
          /* 官方 span 的 overflow 通常是 hidden（为省略号），会把粒子裁掉；
             覆盖层绝对定位、不参与布局，放开它不影响任何排版。 */
          span.style.position = "relative";
          span.style.overflow = "visible";
          span.appendChild(host);
          /* 顺序很重要：先让覆盖层就位，再让原字消失 —— 任何一步失败都不会出现"文字没了" */
          span.setAttribute(HIDE_ATTR, "1");
          /* 弹窗是"缩放淡入"的：挂载瞬间量到的是动画中的尺寸。虽然 resize/sample 已经按
             scale 换算回布局 px，这里再补两次刷新兜底（动画结束后按最终几何重新采样）。 */
          if (typeof host.refresh === "function") {
            try {
              win.setTimeout(function () { try { host.refresh(); } catch (error) { /* 忽略 */ } }, 90);
              win.setTimeout(function () { try { host.refresh(); } catch (error) { /* 忽略 */ } }, 320);
            } catch (error) { /* 忽略 */ }
          }
        } catch (error) {
          try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (e2) { /* 忽略 */ }
          return null;
        }
        return { span: span, host: host, previous: previous, text: null, level: -1, color: "" };
      }

      function unmount(rec) {
        try { if (rec.host && rec.host.parentNode) rec.host.parentNode.removeChild(rec.host); } catch (error) { /* 官方可能已卸载 */ }
        try {
          rec.span.removeAttribute(HIDE_ATTR);
          rec.span.style.position = rec.previous.position;
          rec.span.style.overflow = rec.previous.overflow;
        } catch (error) { /* 还原失败不影响官方 DOM */ }
      }

      function applyRecord(rec, text, level, color) {
        if (rec.color !== color) {
          rec.color = color;
          if (typeof rec.host.setPalette === "function") rec.host.setPalette(color);
        }
        if (rec.text !== text) {
          rec.text = text;
          if (typeof rec.host.setText === "function") rec.host.setText(text);
        }
        if (rec.level !== level) {
          rec.level = level;
          /* 用 setLevelLive：档位之间平滑换参、不做"清空重排"（0↔非0 的边界它内部仍走完整重建） */
          if (typeof rec.host.setLevelLive === "function") rec.host.setLevelLive(level);
          else rec.host.level = level;
        }
      }

      /* ───────── 拖动期间连续跟随（细分到小数点）─────────
       * 滑条拖动时每帧把旋钮 left 写成 calc(半径 + pct × (100% − 2·半径))，
       * 但 DOM 里**文字**只在跨档时才改。所以我们不看文字，直接量旋钮圆心：
       *   pct = (旋钮中心 − 轨道左 − 半径) / (轨道宽 − 2·半径)
       * 于是指针停在两档之间时，等级就是 1.37 这种小数，颜色也跟着连续变。
       */
      var ticker = 0;
      var pointerDown = false;
      var tickUntil = 0;
      var lastTickPct = -1;

      function rAF(fn) {
        return typeof win.requestAnimationFrame === "function" ? win.requestAnimationFrame(fn) : win.setTimeout(fn, 16);
      }
      function cAF(handle) {
        try {
          if (typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(handle);
          else win.clearTimeout(handle);
        } catch (error) { /* 忽略 */ }
      }

      function sliderPctOf(row) {
        try {
          if (!row || typeof row.querySelector !== "function") return null;
          var track = row.querySelector(".ces-track") || row.querySelector('[role="slider"]');
          var knob = row.querySelector(".ces-knob") || row.querySelector('[data-ces-part="knob"]');
          if (!track || !knob) return null;
          var tr = track.getBoundingClientRect();
          var kr = knob.getBoundingClientRect();
          var radius = kr.width / 2;
          var usable = tr.width - radius * 2;
          if (!(usable > 0) || !(radius > 0)) return null;
          /* 旋钮 left 已含 margin-left:-半径，所以它的 left 边就是"圆心 − 半径"：
             pct = (kr.left − tr.left) / (轨道宽 − 2·半径) */
          var pct = (kr.left - tr.left) / usable;
          return Math.max(0, Math.min(1, pct));
        } catch (error) { return null; }
      }

      /* 只记"当前那一行"：拖动跟随需要它来量滑条旋钮的位置（调试面板已移除，只剩这一个字段） */
      var ui = { row: null };

      function applyContinuous(pct) {
        var state = readState() || { levels: [], index: -1 };
        var levels = Array.isArray(state.levels) ? state.levels : [];
        if (levels.length === 0) return;
        var level = levelForPct(pct, PARAMS);
        var color = valueColorFor(pct);
        for (var i = 0; i < records.length; i += 1) {
          var rec = records[i];
          if (!rec || !rec.host || rec.host.parentNode !== rec.span) continue;
          if (rec.color !== color) {
            rec.color = color;
            try { rec.host.setPalette(color); } catch (error) { /* 忽略 */ }
          }
          rec.level = level;
          try { rec.host.setLevelLive(level); } catch (error) { /* 忽略 */ }
        }
      }

      function tick() {
        ticker = 0;
        if (disposed) return;
        var row = ui.row;
        if (!row || row.isConnected === false) return;
        /* 按住的时候一直跟；松手后再跟 500ms（滑条还有一段吸附动画），之后停 */
        if (!pointerDown && Date.now() >= tickUntil) return;
        var pct = sliderPctOf(row);
        if (pct !== null && Math.abs(pct - lastTickPct) > 0.0005) {
          lastTickPct = pct;
          try { applyContinuous(pct); } catch (error) { /* 忽略 */ }
        }
        ticker = rAF(tick);
      }

      function ensureTicker() {
        if (ticker || disposed) return;
        var row = ui.row;
        if (!row || row.isConnected === false) return;
        if (!pointerDown && Date.now() >= tickUntil) return;
        ticker = rAF(tick);
      }

      function stopTicker() {
        if (ticker) { cAF(ticker); ticker = 0; }
        lastTickPct = -1;
      }

      function onDocPointerDown(event) {
        /* 只有按在「推理等级」那一行里才开跟随（滑条就在那行），
           别让页面上任何一次点击都拉起一个 0.5s 的 rAF 循环。 */
        var row = ui.row;
        var target = event ? event.target : null;
        if (!row || !target || typeof row.contains !== "function" || !row.contains(target)) return;
        pointerDown = true;
        tickUntil = 0;
        lastTickPct = -1;
        ensureTicker();
      }
      function onDocPointerUp() {
        pointerDown = false;
        tickUntil = Date.now() + 500;
      }

      /** "自然宽度"缓存的世代号：视口/字体变化时 +1，让所有缓存失效 */
      var needEpoch = 0;

      /** 视口变了：所有"自然宽度"缓存作废，重新判断能不能放下 */
      function onViewportChange() {
        needEpoch += 1;
        schedule();
      }

      function unmountAll() {
        for (var i = records.length - 1; i >= 0; i -= 1) {
          unmount(records[i]);
          records.splice(i, 1);
        }
        restoreAllWeights();
      }

      /**
       * 官方那段文字**放不放得下**。
       *
       * 父插件（dsh-codex-effort-slider）只往官方 span 里写文字，空间不够时由官方 CSS
       * 自己裁掉（.triggerEffort 是 flex-shrink:1000 + overflow:hidden + text-overflow:ellipsis）——
       * 也就是说"胶囊装不下"时，父插件那边**什么都看不见**（只剩省略号）。
       * 我们的覆盖层为了粒子把 overflow 放开了，所以必须自己按同一口径判断：
       * 装不下就整块撤掉，让官方原样显示（同样被裁），而不是把字糊到胶囊外面。
       *
       * ⚠️ 不能用覆盖层自己的宽度来量：覆盖层是 inset:0，宽度等于"可用宽度"，
       *    里面 .stack 又会被 shrink-to-fit 压到可用宽度 —— 越挤越"放得下"，永远是 true。
       *    所以用一个离屏克隆量**文字自然宽度**（克隆里先摘掉我们的覆盖层，
       *    否则克隆出来的自定义元素会在插入时真的跑起动画）。
       */
      function naturalWidthOf(span, text) {
        var cached = span.__degNeed;
        if (cached && cached.text === text && cached.epoch === needEpoch && cached.w > 0) return cached.w;
        var w = 0;
        try {
          var probe = span.cloneNode(true);
          probe.removeAttribute(HIDE_ATTR);
          var own = probe.querySelectorAll("." + HOST_CLASS);
          for (var i = own.length - 1; i >= 0; i -= 1) {
            if (own[i].parentNode) own[i].parentNode.removeChild(own[i]);
          }
          probe.style.cssText =
            "position:absolute;left:-99999px;top:0;width:auto;max-width:none;min-width:0;" +
            "overflow:visible;text-overflow:clip;white-space:nowrap;visibility:hidden;" +
            "pointer-events:none;flex:none";
          var parent = span.parentNode;
          if (!parent) return 0;
          parent.appendChild(probe);
          w = probe.offsetWidth;
          parent.removeChild(probe);
        } catch (error) { w = 0; }
        if (w > 0) span.__degNeed = { text: text, w: w, epoch: needEpoch };
        return w;
      }

      function textFits(span, text) {
        try {
          var avail = span.clientWidth;
          if (!(avail > 0)) return false;          // 被压成 0 宽：官方什么都不显示
          var need = naturalWidthOf(span, text);
          if (!(need > 0)) return true;            // 量不到就别拦着
          /* 留 1px 容差：亚像素舍入会让"刚好放下"被误判成放不下 */
          return need <= avail + 1;
        } catch (error) { return true; }
      }

      function sync() {
        if (disposed) return;
        var composer = composerOf();
        if (!composer) { unmountAll(); stopTicker(); return; }
        /* 菜单关了 → 那一行没了 → 停止逐帧跟随 */
        if (ui.row && ui.row.isConnected === false) stopTicker();
        var state = readState() || { levels: [], index: -1 };
        var levels = Array.isArray(state.levels) ? state.levels : [];
        var settings = PARAMS;
        var wanted = [];
        if (levels.length > 0) {
          try {
            var seat = findSeatSpan(composer, levels);
            if (seat) wanted.push(seat);
            var row = findEffortRow(composer);
            var value = row ? findValueSpan(row) : null;
            if (row) { ui.row = row; ensureTicker(); }
            if (value && wanted.indexOf(value) < 0) wanted.push(value);
          } catch (error) { wanted.length = 0; }
        }

        /* 字重：不管当前是几级（含 0 级），只要认出了这两个档位文字就统一提一档；
           认不出的（换会话、菜单关了）还原回官方字重。 */
        for (var w = 0; w < wanted.length; w += 1) {
          if (wanted[w] && wanted[w].isConnected !== false) applyWeight(wanted[w]);
        }
        for (var wr = weightRecords.length - 1; wr >= 0; wr -= 1) {
          if (wanted.indexOf(weightRecords[wr].span) < 0) {
            restoreWeight(weightRecords[wr]);
            weightRecords.splice(wr, 1);
          }
        }

        var next = [];
        for (var i = 0; i < wanted.length; i += 1) {
          var span = wanted[i];
          if (!span || span.isConnected === false) continue;
          var text = (span.textContent || "").trim();
          if (!text) continue;
          var index = indexOfName(levels, text);
          if (index < 0) index = typeof state.index === "number" ? state.index : -1;
          if (index < 0) continue;
          var level = levelForIndex(index, levels.length, settings);
          if (isOffLevel(levels[index])) level = 0;
          if (!(level > 0)) continue; // 0 级 = 完好：不挂载任何东西
          /* 胶囊装不下 → 跟父插件一样什么都不显示（官方那段本来就被裁掉了） */
          if (!textFits(span, text)) {
            var cramped = recordFor(span);
            if (cramped !== null) {
              unmount(cramped);
              var ci = records.indexOf(cramped);
              if (ci >= 0) records.splice(ci, 1);
            }
            continue;
          }
          /* 颜色"跟随插件"：滑条会把自己算好的颜色写成官方 span 的内联 color —— 直接用它最忠实
             （含它自己的插值细节）；没装滑条时按同一算式自己算，结果一致。 */
          var inlineColor = span.style && typeof span.style.color === "string" ? span.style.color.trim() : "";
          var color = inlineColor || valueColorFor(pctForIndex(index, levels.length));
          var rec = recordFor(span);
          /* 滑条/官方会用 `span.textContent = "High"` 来改文字 —— 那次赋值会把我们的覆盖层
             连同其它子节点一起删掉。发现覆盖层已经不在 span 里就重建（同一帧内完成，不会闪）。 */
          if (rec !== null && rec.host.parentNode !== span) {
            unmount(rec); // 还原内联样式与隐藏属性（host 已脱离文档，只会做无副作用的清理）
            var stale = records.indexOf(rec);
            if (stale >= 0) records.splice(stale, 1);
            rec = null;
          }
          if (rec === null) {
            rec = mount(span);
            if (rec === null) continue;
            records.push(rec);
          }
          applyRecord(rec, text, level, color);
          next.push(rec);
        }

        /* 卸掉不再需要的（菜单关了、档位回到 0、元素被 React 换掉…） */
        for (var j = records.length - 1; j >= 0; j -= 1) {
          if (next.indexOf(records[j]) < 0) {
            unmount(records[j]);
            records.splice(j, 1);
          }
        }
      }

      function schedule(mutations) {
        if (disposed) return;
        /* ⚠️ 滑条/React 改文字用的是 span.textContent = "Max" —— 一次赋值会把我们的覆盖层
           连同其它子节点一起删掉。MutationObserver 回调是**微任务**，在这里同步补回去，
           就赶在下一帧绘制之前，看不到"文字空一下"。这也是拖动滑条时文字能实时跟着变的关键。 */
        if (mutations && mutations.length) {
          for (var m = 0; m < mutations.length; m += 1) {
            var target = mutations[m].target;
            if (!target || target.nodeType !== 1) continue;
            var hit = recordFor(target);
            if (hit && hit.host.parentNode !== target) {
              try { sync(); } catch (error) { /* 观察者回调里绝不能抛 */ }
              return;
            }
          }
        }
        if (frame) return;
        var raf = typeof win.requestAnimationFrame === "function"
          ? win.requestAnimationFrame.bind(win)
          : function (fn) { return win.setTimeout(fn, 16); };
        frame = raf(function () { frame = 0; sync(); });
      }

      return {
        start: function () {
          ensureStyles();
          try {
            var MO = win.MutationObserver || win.WebKitMutationObserver;
            if (MO) {
              observer = new MO(schedule);
              observer.observe(doc.body || doc.documentElement, {
                childList: true,
                subtree: true,
                characterData: true
              });
            }
          } catch (error) { observer = null; }
          /* 拖动期间连续跟随：按住时每帧量一次滑条旋钮的位置（见 ticker 那一段） */
          try {
            doc.addEventListener("pointerdown", onDocPointerDown, true);
            doc.addEventListener("pointerup", onDocPointerUp, true);
            doc.addEventListener("pointercancel", onDocPointerUp, true);
          } catch (error) { /* 忽略 */ }
          /* 胶囊宽度会随窗口/模型名/字号变化 → 必须重新判断"放不放得下"。
             窗口缩放没有 DOM 变更，MutationObserver 抓不到，所以单独听一次 resize。 */
          try { win.addEventListener("resize", onViewportChange); } catch (error) { /* 忽略 */ }
          /* 字体就绪后自然宽度会变（首帧可能用的是回退字体） */
          try {
            if (doc.fonts && doc.fonts.ready && typeof doc.fonts.ready.then === "function") {
              doc.fonts.ready.then(function () { needEpoch += 1; schedule(); });
            }
          } catch (error) { /* 忽略 */ }
          sync();
        },
        refresh: schedule,
        dispose: function () {
          disposed = true;
          if (observer) { try { observer.disconnect(); } catch (error) { /* 忽略 */ } observer = null; }
          if (frame) {
            try {
              if (typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(frame);
              else win.clearTimeout(frame);
            } catch (error) { /* 忽略 */ }
            frame = 0;
          }
          try {
            doc.removeEventListener("pointerdown", onDocPointerDown, true);
            doc.removeEventListener("pointerup", onDocPointerUp, true);
            doc.removeEventListener("pointercancel", onDocPointerUp, true);
          } catch (error) { /* 忽略 */ }
          try { win.removeEventListener("resize", onViewportChange); } catch (error) { /* 忽略 */ }
          stopTicker();
          unmountAll();
        }
      };
    }

    /* ════════════════════════ React 组件（插槽条目本身不可见）════════════════════════ */

    function CodexEffortGlitch(props) {
      var anchorRef = React.useRef(null);
      var ctx = props.__ctx;
      var sessionId = props.sessionId;

      React.useEffect(function () {
        var node = anchorRef.current;
        var doc = node && node.ownerDocument;
        var win = doc && doc.defaultView;
        if (!doc || !win || !ctx || !sessionId) return undefined;

        var access = createDirectoryAccess(ctx, sessionId, win);
        var bridge = createGlitchBridge({
          doc: doc,
          win: win,
          anchor: function () { return anchorRef.current; },
          readState: function () { return levelsOf(access.getSnapshot()); }
        });
        if (!bridge) { access.dispose(); return undefined; }

        bridge.start();
        var unsubscribe = access.subscribe(function () { bridge.refresh(); });
        /* 目录可能晚于首帧就绪（load 是异步的）：补两次延迟刷新，不依赖 MutationObserver 恰好撞上。 */
        var kickA = win.setTimeout(function () { bridge.refresh(); }, 120);
        var kickB = win.setTimeout(function () { bridge.refresh(); }, 600);

        return function () {
          try { win.clearTimeout(kickA); } catch (error) { /* 忽略 */ }
          try { win.clearTimeout(kickB); } catch (error) { /* 忽略 */ }
          try { unsubscribe(); } catch (error) { /* 忽略 */ }
          try { bridge.dispose(); } catch (error) { /* 忽略 */ }
          access.dispose();
        };
      }, [ctx, sessionId]);

      /* 不可见锚点：它是每会话拿到 sessionId/ctx、以及定位"本会话的 composer"的立足点。 */
      var anchorProps = { ref: anchorRef, hidden: true, "aria-hidden": "true" };
      anchorProps[ANCHOR_ATTR] = "";
      return React.createElement("span", anchorProps);
    }

    /* ════════════════════════ 插件入口 ════════════════════════ */

    /**
     * 与滑条插件声明同一组服务：少了 remote / remote.session，目录解析会在
     * "会话作用域/绑定尚未就绪"时长期失败 → modelDirectories.directoryFor(sessionId)
     * 拿不到目录 → 档位列表为空 → 本插件无从知道下标。
     */
    var inject = ["slots", "sessions", "modelDirectories", "remote", "remote.session"];

    function apply(ctx) {
      installGlitchEngine();
      try {
        ctx.slots.inject(SLOT_NAME, function () {
          return ctx.slots.register(
            {
              name: SLOT_NAME,
              id: ENTRY_ID,
              order: ENTRY_ORDER,
              label: function () { return "Reasoning effort glitch"; },
              inject: function (sessionId) { return { sessionId: sessionId }; }
            },
            function SlotComponent(props) {
              return React.createElement(CodexEffortGlitch, Object.assign({}, props, { __ctx: ctx }));
            }
          );
        });
      } catch (error) {
        /* 注册失败只意味着这块效果不出现，绝不能连累宿主输入区。 */
        try { console.error("[codex-effort-glitch] 插槽注册失败，效果不会出现：", error); } catch (e) { /* 忽略 */ }
      }
    }

    exports.apply = apply;
    exports.inject = inject;
    /* 离线测试用的接缝（纯函数）。运行时无副作用。 */
    exports.__internals = {
      SLOT_NAME: SLOT_NAME,
      ENTRY_ID: ENTRY_ID,
      MAX_GLITCH_LEVEL: MAX_GLITCH_LEVEL,
      COLOR_BLUE: COLOR_BLUE,
      COLOR_TEXT_VIOLET: COLOR_TEXT_VIOLET,
      ENERGY_START: ENERGY_START,
      GLITCH_CFG: GLITCH_CFG,
      GLITCH_TAG: GLITCH_TAG,
      HIDE_ATTR: HIDE_ATTR,
      EFFORT_ROW_LABELS: EFFORT_ROW_LABELS,
      clamp01: clamp01,
      mixColor: mixColor,
      rgbOf: rgbOf,
      energyFor: energyFor,
      valueColorFor: valueColorFor,
      isOffLevel: isOffLevel,
      pctForIndex: pctForIndex,
      levelForIndex: levelForIndex,
      levelForPct: levelForPct,
      indexOfName: indexOfName,
      indexOfLevel: indexOfLevel,
      resolveCfg: resolveCfg,
      levelsOf: levelsOf,
      modelOf: modelOf,
      effectiveEffortId: effectiveEffortId,
      createGlitchBridge: createGlitchBridge,
      installGlitchEngine: installGlitchEngine,
      MIN_LEVEL: MIN_LEVEL,
      MAX_LEVEL: MAX_LEVEL,
      FONT_WEIGHT: FONT_WEIGHT,
      PARAMS: PARAMS,
      PAGE_CSS: PAGE_CSS,
      CodexEffortGlitch: CodexEffortGlitch
    };

    return module.exports;
  }
});
