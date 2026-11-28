/**
 * 离线单测：只加载 lib/client.js 的工厂函数、只跑纯函数，不碰 DOM。
 * 运行：node test/client.test.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const bundlePath = fileURLToPath(new URL("../lib/client.js", import.meta.url));
const source = readFileSync(bundlePath, "utf8");

let entry = null;
const sandbox = {
  window: { __ModuleLoader__: { load(definition) { entry = definition; } } },
  console,
  Math, Object, Array, String, Number, JSON, Promise, Date, Set, Map,
  isFinite, parseFloat, parseInt, Error, RegExp, Boolean, Symbol,
};
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: "client.js" });

assert.ok(entry, "bundle 必须调用 window.__ModuleLoader__.load");
assert.equal(entry.id, "dsh-codex-effort-glitch");

const plugin = entry.factory(function fakeRequire(name) {
  assert.equal(name, "react");
  return {};
});
const I = plugin.__internals;

/* ── 1. 等级映射：最低档 → 最低级、最高档 → 最高级、中间连续线性（显式传区间，与硬编码值解耦） ── */
const FULL = { minLevel: 0, maxLevel: 3 };
const table = [
  [2, [0, 3]],
  [3, [0, 1.5, 3]],
  [4, [0, 1, 2, 3]],
  [5, [0, 0.75, 1.5, 2.25, 3]],
  [6, [0, 0.6, 1.2, 1.8, 2.4, 3]],
];
for (const [count, expected] of table) {
  const got = Array.from({ length: count }, (_, i) => I.levelForIndex(i, count, FULL));
  assert.equal(JSON.stringify(got), JSON.stringify(expected), "count=" + count + " 的等级序列");
}
assert.equal(I.levelForIndex(0, 1, FULL), 0, "单档：既是最低也是最高，按最低档处理");
assert.equal(I.levelForIndex(0, 0, FULL), 0, "空档位表不能产生 NaN");
assert.equal(I.levelForIndex(99, 4, FULL), 3, "越界下标要夹到最高档");
assert.equal(I.levelForIndex(-5, 4, FULL), 0, "负下标要夹到最低档");

/* ── 2. 颜色：与滑条插件同源（蓝 → 紫罗兰） ── */
assert.equal(JSON.stringify(I.COLOR_BLUE), JSON.stringify([77, 147, 248]));
assert.equal(JSON.stringify(I.COLOR_TEXT_VIOLET), JSON.stringify([139, 92, 246]));
assert.equal(I.valueColorFor(0), "rgb(77, 147, 248)", "第一档是纯蓝");
assert.equal(I.valueColorFor(1 / 3), "rgb(77, 147, 248)", "能量起点之前保持纯蓝");
assert.equal(I.valueColorFor(1), "rgb(139, 92, 246)", "最高档是紫罗兰");
assert.equal(I.valueColorFor(2 / 3), "rgb(108, 120, 247)", "1/3..1 之间线性渐入");

/* ── 3. Off 档：不参与着色 ── */
assert.equal(I.isOffLevel({ id: "off", name: "Off" }), true);
assert.equal(I.isOffLevel({ id: "none", name: "None" }), true);
assert.equal(I.isOffLevel({ id: "high", name: "High" }), false);
assert.equal(I.isOffLevel(null), false);

/* ── 4. 百分比：与滑条 pctFromIndex 一致（单档拉满） ── */
assert.equal(I.pctForIndex(0, 1), 1);
assert.equal(I.pctForIndex(0, 4), 0);
assert.equal(I.pctForIndex(3, 4), 1);
assert.equal(I.pctForIndex(2, 4), 2 / 3);

/* ── 5. 文字反查（拖动期间滑条改写文字，文字才是最新真相） ── */
const levels = [
  { id: "off", name: "Off" },
  { id: "low", name: "Low" },
  { id: "medium", name: "Medium" },
  { id: "high", name: "High" },
];
assert.equal(I.indexOfName(levels, "High"), 3);
assert.equal(I.indexOfName(levels, "  h i g h  "), 3, "忽略空白与大小写");
assert.equal(I.indexOfName(levels, "Medium"), 2);
assert.equal(I.indexOfName(levels, "unknown"), -1);

/* ── 6. 参数表：关键帧数值必须与 glitch-text 原版一致 ── */
const F = I.GLITCH_CFG;
assert.equal(F.length, 4);
assert.equal(F[0].mAx, 0);
assert.equal(F[1].mAx, 2.6);
assert.equal(F[2].mAx, 4.2);
assert.equal(F[3].mAx, 7.5);
assert.equal(F[1].jAx, 11);
assert.equal(F[3].jAx, 16);
assert.equal(F[2].ghost, 0.45);
assert.equal(F[3].ghost, 1);
assert.equal(F[2].part, 0.45);
assert.equal(F[3].part, 1);
assert.equal(JSON.stringify(Array.from(F[3].micro)), JSON.stringify([30, 85]));
assert.equal(JSON.stringify(Array.from(F[3].jump)), JSON.stringify([500, 1500]));

/* ── 7. 关键帧之间逐参数 lerp（"预设级数不够时取近似"靠的就是它） ── */
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg + " (got " + a + ", want " + b + ")");
const at1 = I.resolveCfg(1);
near(at1.mAx, 2.6, "一级幅度");
const at15 = I.resolveCfg(1.5);
near(at15.mAx, 3.4, "1.5 级 = 一级与二级的精确中点");
near(at15.ghost, 0.225, "残影同样线性插值");
const at25 = I.resolveCfg(2.5);
near(at25.ghost, 0.725, "2.5 级残影");
near(at25.mAx, 5.85, "2.5 级幅度");
const at3 = I.resolveCfg(3);
near(at3.mAx, 7.5, "三级幅度");
near(at3.ghost, 1, "三级残影");
const at0 = I.resolveCfg(0);
near(at0.mAx, 0, "零级幅度");
near(at0.part, 0, "零级粒子");

/* ── 8. 目录快照 → 档位列表 ── */
const snapshot = {
  current: { provider: "deepseek", model: "v4" },
  groups: [{
    id: "deepseek",
    models: [{
      id: "v4",
      reasoning: {
        defaultEffort: "medium",
        efforts: [{ id: "low", name: "Low" }, { id: "medium", name: "Medium" }, { id: "high", name: "High" }],
      },
    }],
  }],
};
const state = I.levelsOf(snapshot);
assert.equal(JSON.stringify(Array.from(state.levels, (l) => l.id)), JSON.stringify(["low", "medium", "high"]));
assert.equal(state.index, 1, "没显式设置时用 defaultEffort");
assert.equal(I.levelsOf({ current: null, groups: [] }).levels.length, 0, "目录没就绪时返回空列表，不抛错");

/* ── 9. 色散保持原来：红青残影默认值必须原样保留，且运行时绝不覆盖 ── */
assert.ok(source.includes(".gr{color:var(--glitch-ghost-r,#FE2C55)}"), "红残影默认色被改动了");
assert.ok(source.includes(".gc{color:var(--glitch-ghost-c,#25F4EE)}"), "青残影默认色被改动了");
assert.ok(source.includes(".ct{color:var(--glitch-trail-c,#9AA6B5)"), "拖影默认色被改动了");
assert.equal(source.includes('setProperty("--glitch-ghost-r"'), false, "不得在运行时覆盖红残影色");
assert.equal(source.includes('setProperty("--glitch-ghost-c"'), false, "不得在运行时覆盖青残影色");
assert.equal(source.includes('setProperty("--glitch-ghost-blend"'), false, "不得改动残影混合模式");

/* ── 10. 粒子色/文字色跟随插件：必须由 setPalette 写入这两个变量 ── */
assert.ok(source.includes('setProperty("--glitch-part-r", color)'), "粒子红/唯一色没有跟随插件色");
assert.ok(source.includes('setProperty("--glitch-part-c", color)'), "粒子青/唯一色没有跟随插件色");
assert.ok(source.includes("host.style.color = color"), "文字色没有跟随插件色");

/* ── 11. 非破坏性：原字必须用属性 + important 规则隐藏，而不是替换文本节点 ── */
assert.ok(source.includes("color:transparent !important"), "缺少隐藏原字的样式规则");
assert.ok(source.includes("setAttribute(HIDE_ATTR"), "没有给官方 span 打隐藏属性");
assert.ok(source.includes("removeAttribute(HIDE_ATTR)"), "卸载时没有移除隐藏属性");
assert.equal(/textContent\s*=\s*["']{2}/.test(source), false, "不得清空官方文本节点");

/* ── 12. 两个目标都在：席按钮文字 + 菜单「推理等级」行数值 ── */
assert.ok(source.includes('button[aria-haspopup="menu"]'), "找不到席按钮锚点");
assert.ok(source.includes('button[role="menuitem"]'), "找不到菜单行锚点");
assert.ok(source.includes("cellValue"), "找不到数值文字锚点");
assert.ok(source.includes('aria-expanded="true"'), "找不到展开态判定");

/* ── 13. 插槽与条目 ── */
assert.equal(I.SLOT_NAME, "conversation.input.right");
assert.equal(JSON.stringify(Array.from(plugin.inject)), JSON.stringify(["slots", "sessions", "modelDirectories", "remote", "remote.session"]));
assert.equal(typeof plugin.apply, "function");

/* ── 14. 自定义元素定义路径：不抛错、名字正确、幂等 ── */
const definedTags = [];
sandbox.customElements = {
  get(tag) { return definedTags.indexOf(tag) >= 0 ? { ok: true } : undefined; },
  define(tag, ctor) { assert.equal(typeof ctor, "function", "define 的第二个参数必须是构造函数"); definedTags.push(tag); },
};
sandbox.HTMLElement = class HTMLElementStub {};
assert.equal(I.installGlitchEngine(), true, "引擎必须能装上");
assert.equal(definedTags[0], I.GLITCH_TAG, "自定义元素名必须是 dsh-effort-glitch");
assert.notEqual(I.GLITCH_TAG, "glitch-text", "不能和页面上用户自己的 glitch-text 抢注册");
assert.equal(I.installGlitchEngine(), true, "重复安装必须幂等");
assert.equal(definedTags.length, 1, "只允许注册一次");

/* ── 15. 自定义映射区间（最低档/最高档两个端点） ── */
const R = (lo, hi) => ({ minLevel: lo, maxLevel: hi });
const seq = (n, f) => JSON.stringify(Array.from({ length: n }, (_, i) => f(i)));
assert.equal(seq(4, (i) => I.levelForIndex(i, 4, R(0.5, 2.5))), JSON.stringify([0.5, 1.1667, 1.8333, 2.5]), "0.5→2.5 的 4 档区间");
assert.equal(seq(6, (i) => I.levelForIndex(i, 6, R(0, 3))), JSON.stringify([0, 0.6, 1.2, 1.8, 2.4, 3]), "默认区间不受影响");
assert.equal(seq(2, (i) => I.levelForIndex(i, 2, R(0, 0))), JSON.stringify([0, 0]), "区间两端都是 0 → 全程完好");
assert.equal(I.levelForIndex(1, 4, R(2, 2)), 2, "区间收成一点时所有档位同等级");
assert.equal(I.levelForIndex(0, 1, R(1.5, 3)), 1.5, "单档取区间下端");
assert.equal(I.levelForIndex(99, 4, R(1, 2)), 2, "越界下标夹到最高档");

/* ── 16. 参数已硬编码（调试面板移除） ── */
assert.equal(I.MIN_LEVEL, 1.1, "最低档等级");
assert.equal(I.MAX_LEVEL, 2.2, "最高档等级");
assert.equal(I.FONT_WEIGHT, 850, "字重");
assert.equal(JSON.stringify(I.PARAMS), JSON.stringify({ minLevel: 1.1, maxLevel: 2.2, fontWeight: 850 }));
/* 默认（不传 settings）必须用硬编码值 */
assert.equal(I.levelForIndex(0, 4), 1.1, "4 档最低档 = 1.1");
assert.equal(I.levelForIndex(3, 4), 2.2, "4 档最高档 = 2.2");
assert.equal(I.levelForIndex(1, 4), 1.4667, "中间按档位等分");
assert.equal(I.levelForPct(0), 1.1);
assert.equal(I.levelForPct(1), 2.2);
assert.equal(I.levelForPct(0.5), 1.65, "两档正中间 = 1.65");
/* 调试窗口必须彻底不存在（查真实调用，不查注释） */
assert.equal(source.includes("localStorage.getItem"), false, "不应再读 localStorage");
assert.equal(source.includes("localStorage.setItem"), false, "不应再写 localStorage");
assert.equal(source.includes(".settings"), false, "设置键必须消失");
assert.equal(source.includes("dsh-eg-gear"), false, "齿轮必须消失");
assert.equal(source.includes("dsh-eg-set"), false, "设置面板必须消失");
assert.equal(source.includes("data-deg-key"), false, "面板里的滑条必须消失");
assert.equal(source.includes("openPanel"), false, "面板入口必须消失");

/* ── 17. 粒子右边缘竖线：清屏必须按后备存储尺寸 + 水平回收 + 画布不越出父元素 ── */
assert.ok(source.includes("this.canvas.width / d + 1"), "清屏必须覆盖到画布真实边界（修右缘竖线）");
assert.ok(source.includes("p.x < -8 || p.x > w + 8"), "粒子向右飘出画布也要回收");
assert.ok(source.includes("_measurePads"), "画布外扩量要按父元素实测裁剪");
assert.ok(source.includes("mask-image:linear-gradient"), "画布左右边缘要有渐隐遮罩");

/* ── 18. 注入样式：只剩"隐藏官方文字"这一条 ── */
assert.ok(I.PAGE_CSS.includes('[data-dsh-eg-hide="1"]{color:transparent !important}'), "缺少隐藏官方文字的规则");
assert.equal(I.PAGE_CSS.includes(".dsh-eg-gear"), false, "不应再注入齿轮样式");
assert.equal(I.PAGE_CSS.includes(".dsh-eg-set"), false, "不应再注入面板样式");

/* ── 19. 档位文字字重：写官方 span 的内联 font-weight（覆盖层 font:inherit 跟着一起粗，宽度才一致） ── */
assert.ok(source.includes("var FONT_WEIGHT = 850"), "缺少硬编码字重");
assert.ok(source.includes("function applyWeight"), "缺少字重应用函数");
assert.ok(source.includes("span.style.fontWeight = target"), "没有把字重写到官方 span 上");
assert.ok(source.includes("restoreAllWeights"), "卸载时没有还原字重");
assert.ok(source.includes("font:inherit"), "覆盖层必须 font:inherit 才能跟着官方 span 一起变粗");

/* ── 20. 拖动连续跟随：位置 → 小数等级 ── */
assert.equal(I.levelForPct(0, R(0, 3)), 0);
assert.equal(I.levelForPct(1, R(0, 3)), 3);
assert.equal(I.levelForPct(0.5, R(0, 3)), 1.5, "两档正中间 = 1.5 级");
assert.equal(I.levelForPct(0.37, R(0, 3)), 1.11, "刻度之间取小数，不吸附到整档");
assert.equal(I.levelForPct(0.5, R(0.5, 2.5)), 1.5, "自定义区间同样连续");
assert.equal(I.levelForPct(-1, R(0, 3)), 0, "越界要夹住");
assert.equal(I.levelForPct(9, R(0, 3)), 3, "越界要夹住");
/* 刻度点上两条路径必须完全一致（连续模式不能改变原有档位观感） */
for (const n of [2, 3, 4, 5, 6]) {
  for (let i = 0; i < n; i += 1) {
    assert.equal(I.levelForPct(I.pctForIndex(i, n), R(0, 3)), I.levelForIndex(i, n, R(0, 3)), "n=" + n + " i=" + i);
    /* 硬编码区间下也必须一致 */
    assert.equal(I.levelForPct(I.pctForIndex(i, n), I.PARAMS), I.levelForIndex(i, n, I.PARAMS), "params n=" + n + " i=" + i);
  }
}
assert.ok(source.includes("sliderPctOf"), "缺少从滑条旋钮量位置的方法");
assert.ok(source.includes(".ces-knob"), "没有用滑条旋钮作为连续位置的来源");
assert.ok(source.includes("setLevelLive"), "缺少平滑改等级的方法（每帧重置会让抖动停住）");
assert.ok(source.includes("function tick()"), "缺少拖动期间逐帧跟随的循环");
assert.ok(source.includes("pointerdown"), "没有监听指针按下/抬起");

/* ── 21. 几何：按布局尺寸量、按 scale 换算、竖直不夹（粒子要能掉出胶囊） ── */
assert.ok(source.includes("this.stack.offsetWidth || r.width"), "必须用 .stack 的布局尺寸而不是 rect（弹窗有缩放动画）");
assert.ok(source.includes("this._scale"), "缺少 scale 换算字段");
assert.ok(source.includes("/ sc + this.padL"), "字形采样坐标没有按 scale 换算回布局 px");
assert.ok(source.includes("var h = this.stack.getBoundingClientRect()"), "字形采样原点必须是 .stack（画布的定位父级），不能是 host");
assert.ok(source.includes("return [padL, padR, GLITCH_PAD, GLITCH_PAD]"), "竖直方向不能夹在胶囊里，否则粒子掉不出去");
assert.ok(source.includes("host.refresh"), "缺少弹窗动画结束后的二次测量");

/* ── 22. 胶囊装不下时按父插件的口径：什么都不显示 ── */
assert.ok(source.includes("function textFits"), "缺少 放不放得下 的判断");
assert.ok(source.includes("function naturalWidthOf"), "缺少文字自然宽度的测量");
assert.ok(source.includes("span.clientWidth"), "必须用官方 span 的可用宽度做判据");
assert.ok(source.includes("need <= avail + 1"), "必须留 1px 容差（亚像素舍入）");
assert.ok(source.includes('querySelectorAll("." + HOST_CLASS)'), "量自然宽度前必须把覆盖层从克隆里摘掉");
assert.ok(source.includes("if (!textFits(span, text))"), "sync 里没有应用这个判断");
assert.ok(source.includes('win.addEventListener("resize", onViewportChange)'), "窗口缩放后要重新判断");
assert.ok(source.includes("needEpoch"), "自然宽度缓存必须能在宽度变化后失效");
/* 判断必须发生在 mount 之前，否则会先闪一下再撤 */
assert.ok(
  source.indexOf("if (!textFits(span, text))") < source.indexOf("rec = mount(span);"),
  "textFits 必须在挂载之前判断"
);

console.log("✓ dsh-codex-effort-glitch：全部 " + 22 + " 组离线断言通过");
