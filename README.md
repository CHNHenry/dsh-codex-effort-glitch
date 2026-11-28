# dsh-codex-effort-glitch

[![npm version](https://img.shields.io/npm/v/dsh-codex-effort-glitch?color=8b5cf6&label=npm)](https://www.npmjs.com/package/dsh-codex-effort-glitch)
[![GitHub](https://img.shields.io/badge/GitHub-CHNHenry%2Fdsh--codex--effort--glitch-181717?logo=github)](https://github.com/CHNHenry/dsh-codex-effort-glitch)
[![license](https://img.shields.io/badge/license-MIT-4d93f8)](LICENSE)

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的推理等级文字加一层 **glitch-text 故障化渲染**。

它是 [`dsh-codex-effort-slider`](https://www.npmjs.com/package/dsh-codex-effort-slider) 的配套插件：滑条负责拖动和配色，本插件负责把档位文字「弄坏」。装好后，模型席按钮上的 `High` / `Max` 会逐字抖动、错位、散出像素粒子；打开模型菜单后，「推理等级」行右侧的数值也一样。

> **English** — A glitch-text effect for the reasoning-effort label in DeepSeek Harness. It is the companion plugin to `dsh-codex-effort-slider`; install it from DSH's plugin panel and fully restart DSH Desktop. MIT licensed.

## 特性

- **两处同时生效**：收起的模型席按钮、打开菜单后的「推理等级」行。
- **档位越高，坏得越厉害**：最低档到最高档连续线性映射，不取整。
- **拖动时连续跟随**：按滑条旋钮的位置实时变化，刻度之间也有小数级过渡。
- **配色跟随滑条**：文字与粒子从蓝 `#4D93F8` 渐变到紫罗兰 `#8B5CF6`；红青 RGB 色散保持 glitch-text 原样。
- **非破坏性叠加**：不替换官方文字节点，只在上面叠一层自带 shadow DOM 的覆盖层。
- **只改外观**：不改变实际推理等级、模型选择或请求参数，也不读写对话内容。
- **零配置**：装好即用，没有设置面板；效果参数在源码里。

## 效果位置

| 位置 | 元素 | 生效时机 |
|---|---|---|
| 收起的模型席按钮 | `模型名  High  ⌄` 中只显示档位名的那一小段 | 一直生效 |
| 打开菜单后的「推理等级」行 | 行右侧的数值文字（`High` / `Max`） | 菜单打开时 |

滑条本身（轨道、旋钮、能量层）不在本插件范围内，由 `dsh-codex-effort-slider` 提供。

## 安装

### 环境要求

- 带有 Web 界面的 DeepSeek Harness（DSH Desktop，或使用 `web` 客户端的 profile）
- 建议同时安装 `dsh-codex-effort-slider`；不装也能工作，只是没有滑条可拖

### DSH Desktop（推荐）

1. 打开 **设置 → 插件 → 添加插件**。
2. 填入 `github:CHNHenry/dsh-codex-effort-glitch`、本插件所在目录的绝对路径，或（发布到 npm 后）包名 `dsh-codex-effort-glitch`。
3. 点击安装。
4. **完全退出并重开 DSH Desktop**（只关窗口不够）。

> `desktop` 是 Electron 独占管理的保留 profile，命令行 `dsh plugin --profile desktop ...` 会被直接拒绝。

### 命令行（非 desktop profile）

```powershell
dsh plugin --profile <你的 profile> add github:CHNHenry/dsh-codex-effort-glitch
# 发布到 npm 后也可以用包名：
dsh plugin --profile <你的 profile> add dsh-codex-effort-glitch
```

### 本地安装脚本

当 DSH Desktop 的设置里没有「插件」面板时，可以用脚本装进 desktop profile：

```powershell
install.cmd                    # 装进 desktop
install.cmd -Profile tui       # 装进其他 profile
install.cmd -Uninstall         # 卸载
```

等价于：

```powershell
pwsh -File install-profile.ps1
pwsh -File install-profile.ps1 -Profile tui
pwsh -File install-profile.ps1 -Uninstall
```

### 卸载

- 通过插件面板卸载。
- 或用 `install.cmd -Uninstall`。
- 手工建过 junction 的，用 `cmd /c rmdir <junction>`；**不要**用 `Remove-Item -Recurse`，它可能顺着链接把插件目录里的文件删掉。

## 使用

安装并重启后自动生效，没有开关，也没有设置界面。

打开模型菜单，拖动「推理等级」滑条即可；收起菜单后，模型席按钮上的档位文字会保持对应效果。

## 参数与档位映射

当前版本的参数硬编码在 [`lib/client.js`](lib/client.js) 顶部：

| 常量 | 默认值 | 含义 |
|---|---:|---|
| `MIN_LEVEL` | **1.1** | 最低那一档对应的错误化等级 |
| `MAX_LEVEL` | **2.2** | 最高那一档对应的错误化等级 |
| `FONT_WEIGHT` | **850** | 档位文字的字重（官方基础是 400） |

要调整就改这三个常量，然后完全退出并重开 DSH Desktop。等级范围是 `0`（完好）到 `3`（最强）。

档位映射为：

```
level = MIN_LEVEL + (MAX_LEVEL − MIN_LEVEL) × index / (count − 1)
```

当前 `1.1 → 2.2` 区间下：

| 档位数 | 各档等级 |
|---:|---|
| 2 | 1.1 · 2.2 |
| 3 | 1.1 · 1.65 · 2.2 |
| 4 | 1.1 · 1.4667 · 1.8333 · 2.2 |
| 5 | 1.1 · 1.375 · 1.65 · 1.925 · 2.2 |
| 6 | 1.1 · 1.32 · 1.54 · 1.76 · 1.98 · 2.2 |

- `0` 级 = 完好：不挂载覆盖层，官方文字原样显示。
- 只有 1 档时取区间下端（唯一一档没有「位置」可编码）。
- `off` 档永远按 0 级处理（不闪、不改色）。
- 把两个常量改成 `0 / 3`，就回到「最低档完好、最高档最强」的原始刻度。

拖动时按旋钮的连续位置取值：

```
level = MIN_LEVEL + (MAX_LEVEL − MIN_LEVEL) × pct    // pct = 0..1
```

所以指针停在两档正中间时是 1.65 级；刻度点上与上表的整档映射完全一致。

## 颜色与字重

| 部分 | 取值 |
|---|---|
| 文字（主字层） | 跟随滑条插件：`#4D93F8` → `#8B5CF6`（能量起点 1/3） |
| 粒子（像素解离） | 同一颜色，写入 `--glitch-part-r` / `--glitch-part-c` |
| 色散（RGB 残影） | 保持 glitch-text 原样：`#FE2C55` / `#25F4EE`，不修改 |
| 拖影 | 保持原样：`#9AA6B5` |

档位文字字重从官方的 400 固定为 850（`FONT_WEIGHT`）。改的是官方 span 自己的内联 `font-weight`，覆盖层 `font: inherit`，两层一起变粗，宽度不会错位；0 级时也保持，卸载或换会话时还原。

## 兼容与边界

- 依赖 `dsh-codex-effort-slider` 的档位目录与配色口径；没装滑条时也能工作（颜色按同一算式计算），只是没有滑条可拖。
- 模型的推理档位为空（不支持推理）时，什么都不做。
- 目标元素只通过官方语义属性定位（`aria-haspopup` / `aria-expanded` / `aria-controls` / `role="menuitem"`）和文字匹配，不依赖哈希 class。
- 官方 DOM 语义变化会 **fail-open**：认不出来时静默不生效，官方界面保持原样。
- 档位文字被官方 CSS 裁切（空间不足）时，本插件整块撤掉，官方原样显示。
- `prefers-reduced-motion: reduce` 下 glitch 引擎自动静止（引擎原逻辑）。
- 纯客户端插件，无第三方运行时依赖；`react` 由 DSH 宿主提供。

## 工作方式

| 半边 | 职责 |
|---|---|
| [`lib/index.js`](lib/index.js) | 宿主半边：零逻辑，只静态核对客户端产物。存在的唯一理由是让本包成为 cordis 树上的一行，否则 `dsh.client` 的 bundle 不会被扫进启动图。 |
| [`lib/client.js`](lib/client.js) | 客户端半边：glitch 引擎 + DOM 桥 + 插槽条目。 |

关键实现：

1. **非破坏性叠加**：给官方 span 加 `data-dsh-eg-hide="1"`，用 `color: transparent !important` 让原字不可见；再 append 一个自带 shadow DOM 的 `<dsh-effort-glitch>` 覆盖层。官方文本节点原封不动，React、滑条插件、屏幕阅读器都不受影响。
2. **拖动零帧空档**：滑条会命令式写 `span.textContent`，这会把覆盖层一起删掉；MutationObserver 在微任务里发现后立刻同步重建，赶在下一帧绘制前完成。
3. **粒子画布**：按 `canvas.width / dpr + 1` 清整块后备存储，避免最右一列粒子擦不掉；画布水平方向按父元素余量夹住，竖直留 28px 让粒子掉出胶囊。
4. **弹窗几何**：粒子采样一律以 `.stack` 为准，并用 `rect / offsetWidth` 的 scale 把坐标换算回布局 px，菜单缩放淡入时也不会错位。

## 常见问题

**装完没看到效果？**

- 确认插件已启用，并且 `dsh.profile.bundles` 里有 `dsh-codex-effort-glitch`；
- 确认安装后**完全退出并重开**了 DSH Desktop；
- 确认当前模型支持推理（档位列表不为空）；
- 窗口很窄、档位文字被官方裁切时，本插件会主动撤掉（与官方显示口径一致）。

**滑条不见了？**

本插件不提供滑条，请安装 `dsh-codex-effort-slider`。

**想完全关掉效果？**

把 `MIN_LEVEL` 和 `MAX_LEVEL` 都设为 `0`，或卸载插件。

**改了参数没反应？**

改的是 `lib/client.js` 后必须完全退出并重开 DSH Desktop；客户端 bundle 在启动时注入。

## 开发

无构建步骤：`lib/client.js` 就是发布产物，手写、可读，`require("react")` 走宿主模块表。

```powershell
npm test
```

测试是离线的，只加载 bundle 工厂并跑纯函数，不依赖 DOM。当前 22 组断言全部通过。

## 许可

MIT。见 [`LICENSE`](LICENSE)。

`lib/client.js` 内联了 [`<glitch-text>`](https://github.com/CHNHenry/CHNHenry.github.io) 引擎实现，同样以 MIT 许可使用，版权归原作者所有。
