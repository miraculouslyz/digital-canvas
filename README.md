<div align="center">

# Digital Canvas

**本地运行的数字 IC 原理图工作台与 RTL 浏览器**  
绘制门级与分层电路图 · 批量管理端口与连接 · 浏览离线 Verdi KDB 快照 · 导出 Verilog、门级网表、SVG 与高清 PNG

**Local-first Digital IC Schematic Editor & RTL Viewer**  
Draw gate-level & hierarchical logic diagrams, manage module ports and wiring in bulk, organize offline Verdi KDB snapshots, and export clean Verilog, generic gate netlists, SVG, or high-resolution PNG — all running locally in your browser.

[![Version](https://img.shields.io/badge/version-v0.5.8-2563eb?style=flat-square)](RELEASE.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-16a34a?style=flat-square)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.11%2B-3776ab?style=flat-square)](requirements.txt)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-475569?style=flat-square)](#3-分钟快速上手)

[核心特性](#核心特性) · [3 分钟快速上手](#3-分钟快速上手) · [5 分钟上手指南](#5-分钟上手指南) · [快捷键速查](#快捷键速查) · [Verdi KDB](#verdi-kdb-浏览与离线快照) · [AI Agent 与 MCP](#ai-agent-与-mcp-联动) · [更新日志](RELEASE.md)

<br>

![Digital Canvas v0.5.4 工作台界面预览（深色主题 · 三位计数器示例）](docs/workbench-preview.png)

</div>

---

## 为什么选择 Digital Canvas？

- **纯本地运行，设计不出本机**：浏览器只作为交互界面，后端服务默认仅监听 `127.0.0.1`，无需云端账号、不上传任何设计文件，支持原文件直接保存与内网离线部署。
- **原理图、代码与端口表三向联动**：既可以手绘门级/分层原理图并导出 Verilog 与通用门级网表，也可以导入 `.v` / `.sv` / `.lib` 自动生成分层原理图；支持 **「电路图 / 分屏 / Verilog」** 视图切换与底部 **「端口与连接（Manager）」** 表格双向定位。
- **贴合真实 IC 工程习惯**：提供时钟/复位全局网淡化与隐藏、总线位宽斜杠标、同页多工程与跨工程复用、安全合并上层 RTL、600–1,500 单元大模块轻量预览与邻域聚焦，以及无 Verdi 环境下的离线 KDB 快照浏览与图稿整理。

---

## 核心特性

### 1. 顶层模块互联、总线路由与门级绘制
- **分层互联与读图降噪**：支持多子模块顶层总线互联、自动绘制总线斜杠位宽标（如 `/8`、`/2`）与 T 形扇出接点；顶栏一键切换 **「全局网：全部显示 / 淡化 / 隐藏」**，可按通配符规则淡化或隐藏 `clk*` / `rst*` 等全局网络，让核心数据通路一目了然（仅改显示，不动连接）。
- **总线集线器（Bus Hub）、位选与 TAG 标签**：使用 **「集线器」** 将多根离散线网或同一总线不重叠的位段按选择顺序从高位到低位打包成总线，支持单项移除、清空与紧凑汇聚符号；支持总线单 bit / 连续位段 / 离散位选连线，并可配合 **TAG 网络标签** 与 **逻辑常量 `0/1`** 避免复杂跨页长走线。
- **完整内置器件库与自建符号**：内置逻辑门（AND/OR/XOR/NAND/NOR/XNOR/NOT/BUF 及多输入变体）、MUX2/4/8/16、比较器与多种 DFF 触发器模型；支持导入标准单元 `.v` / `.lib` 并通过符号编辑器绘制、组合或拆分拼接自定义符号。
- **自由手动拖线与 T 接点联动**：自动布局布线避障并优先合并兼容主干；手动拖动线段不受通道净距限制且不牵动邻线，支持拐角与 T 接点吸附、端点改接与主干联动。
- **对齐、分布与自由标注**：框选或 Shift / Ctrl 多选后支持 8 种对齐与等距分布，支持旋转元件与标注；内置直线、矩形、椭圆与无框可调字号文本标注，文本框按实际字体尺寸自适应。

<div align="center">
  <img src="docs/preview-hierarchy.png" alt="Digital Canvas v0.5.4 浅色主题下的顶层多模块总线互联、全局网淡化与总线位宽标" width="900">
  <br>
  <sub>浅色主题 · 顶层 4 模块流水线总线互联（开启「全局网：淡化」弱化 clk/rst_n、自动显示 <code>/8</code> <code>/2</code> 总线位宽标、数据通路标色与左侧层级展开）</sub>
</div>

---

### 2. 端口与连接工作台（Manager）与单元管理
- **表格化批量连线与内联改网**：点击顶栏 **「Manager」** 或画布底部折叠栏展开可调高工作台，按类型/方向筛选当前层所有端口与实例引脚；直接在 **网络** 列输入或选择同宽网络回车提交，清空回车即可断开，支持单步撤销。
- **批量引出与同名自动互联**：勾选多个实例引脚一键 **「批量引出为端口」**（支持统一前缀）；**「按同名自动互联」** 自动扫描同名、同宽、驱动明确的候选端点，先预览再确认，不覆盖已有连接。
- **连接检查与 `Driver → Loads` 视图**：**「连接检查」** 列出悬空输入等告警，并提供一键接低/接高、引出端口或连接同名网等快捷修复；**「按网络」** 展开查看驱动端与负载端，点击任意行即可在画布精准圈出对应引脚。详见 [端口与连接工作台说明](MANAGER.md)。
- **本层单元管理与批量替换**：右侧检视区 **「本层单元」** 支持按名称或类型排序与快速定位；支持将单个或**同类型全部标准单元**批量替换为另一模型并手动映射引脚，完整支持撤销。

<div align="center">
  <img src="docs/preview-manager.png" alt="Digital Canvas v0.5.4 深色主题下的底部端口与连接工作台（Manager）与画布引脚双向定位" width="900">
  <br>
  <sub>深色主题 · 底部「端口与连接 · Manager」工作台（内联编辑网络列、勾选引脚批量引出/同名互联，并实时在上方画布橙圈高亮定位目标引脚）</sub>
</div>

---

### 3. 为真实 IC 工作流打造的交互与工程管理
- **Wrapper 工作台**：批量例化模块、手动布线、显式同名互联预览及批量引出端口，保留顶层和真实位序。详见 [Wrapper 操作说明](WRAPPER-PREVIEW.md)。
- **Canvas 模块合并**：从另一份工程导入指定模块及其依赖，保留原顶层及布局、TAG、手动走线与标注；同名冲突拒绝或另名导入。详见 [模块合并说明](CANVAS-MODULE-IMPORT.md)。
- **兼容与性能**：可选 Slang（支持时启用，单一顶层自动选择、多候选下拉）、内置快速分层布局（默认仍是 Graphviz）、小地图及后端扫描优化，还有设置/命令行离线依赖体检。
- **快捷放置与逻辑锥追踪**：按 A 键或右键快速搜索门、标准单元和子模块；支持层级树拖放实例、选择模式引脚直接拖线、悬停同网高亮和右键上游/下游逻辑锥（仅依据明确的驱动方向）。
- **批量端口声明**：支持粘贴 Verilog 端口声明、CSV/TSV，保留升序、偏移及确定位宽；非法或不支持的声明明确拒绝。
- **同页多工程与跨工程复用**：顶部工程标签栏可一键开启多个独立工程，各自维护视角与撤销历史；同一服务下可直接跨工程复制粘贴实例（连同内部连接、依赖子模块与单元模型）或单个标注，冲突自动拒绝并支持撤销。
- **安全合并上层 RTL 与缺失子模块占位**：导入新的上层 RTL 时默认采用**安全合并**，完整保留已有子模块的电路、手动走线、TAG 与标注；独立模块默认不改变原顶层，新增上层且例化原顶层时自动提升，也可显式选择保留或提升。遇到未定义子模块时自动生成明确占位接口，支持直接编辑引脚方向、名称、位宽与边侧位置。
- **原文件保存与灵活导航**：支持授权打开本机 `.canvas.json` 后直接 **「保存」** 回原文件（带文件冲突保护，保留源码附带策略），并兼容旧浏览器的本机路径打开方式。
- **左侧「层级 + 信号」融合面板 & 可拖动 Dock**：上半区浏览实例树，支持新建、删除、改模块名、刷新和 Set as Top，未例化定义单独列出，下半区按 **全部 / 端口 / 网络 / 标记** 分类检索信号（切层保留关键词）；悬浮工具栏拖住左侧抓手可自由摆放，双击抓手一键复位。
- **本层端点导航与整网标色**：选中任意连线后，右侧检视器提供 **「上一个 / 下一个」** 端点循环定位（详见 [本层网络端点定位](docs/Net-Endpoint-Navigator.md)）；按 `9` / `0` 或点击悬浮胶囊色点可整网标色并同步高亮所有终端引脚。

---

### 4. 出版级 SVG、高清 PNG 与分层网表交付
- **一键导出高清 PNG 与矢量 SVG**：顶栏 **「导出 → 图片」** 支持下载 **SVG**、**2× / 3× 高清 PNG** 或直接复制 PNG 到剪贴板，提供 **当前主题 / 白底彩色 / 黑白线稿 / 透明背景** 四种预设。
- **黑白线稿模式 + 四类独立线宽**：点击顶栏黑白线稿开关即可切换纯白底黑线画布（工作台界面仍可保持深色），并可在设置中分别微调通用门、标准单元、子模块与连线粗细，导出时自动剔除网格与编辑手柄，适合论文、PPT 与设计规格文档。
- **分层导出 Verilog 与通用门级网表**：顶栏 **「导出」** 区分 **Verilog**（当前画布结构网表，不映射逻辑门）与 **通用门级网表**（自包含 `.gates.v` 或分文件 ZIP，详见 [通用门级网表说明](docs/Generic-Gate-Export.md)），均可按当前层级或全工程选择顶层、子模块与单元模型；**「保存」** 工程 `.canvas.json` 默认不附带原始 Verilog 源码与仿真模型，按需勾选。

<div align="center">
  <img src="docs/preview-monochrome.png" alt="Digital Canvas v0.5.4 黑白线稿模式预览（深色界面 + 白底黑线画布）" width="900">
  <br>
  <sub>黑白线稿模式：画布白底黑线无填色，工作台界面仍可保持深色；点击顶栏「导出 → 图片」即可导出 SVG 或 2×/3× 高清 PNG</sub>
</div>

<br>

<div align="center">
  <img src="examples/counter3/counter3-symbols.svg" alt="黑白线稿导出的标准门符号三位计数器 SVG" width="760">
  <br>
  <sub>导出的纯黑白矢量图示例（<a href="examples/counter3/counter3-gates.canvas.json">内置三位计数器工程</a>）</sub>
</div>

---

## 3 分钟快速上手

### 环境准备

| 依赖 | 必需程度 | 说明 |
| --- | --- | --- |
| **Python 3.11+** | 必需 | 运行本地 HTTP 服务与后端引擎 |
| **Graphviz (`dot`)** | 推荐（默认布局使用） | 安装后在终端执行 `dot -V` 验证；也可选择内置快速分层布局 |
| **Yosys** | 自动内置备选 | `requirements.txt` 已包含 `yowasp-yosys` 开箱即用；若本机已有原生 Yosys 会自动优先使用 |

<details>
<summary>还没装 Graphviz？点此查看一行安装命令</summary>

- **Windows**：`winget install Graphviz.Graphviz`（安装后重开终端执行 `dot -V` 验证）
- **macOS**：`brew install graphviz`
- **Ubuntu / Debian / WSL**：`sudo apt update && sudo apt install -y graphviz`

</details>

仅浏览、编辑现有 Canvas 工程或离线 KDB 快照时，不需要 Yosys 或商业 Verdi。RTL 导入需要 Yosys；实时 Verdi 浏览需要兼容的 NPI 与有效许可证。

### Step 1：拉取代码、安装依赖并启动

**Windows (PowerShell)**

```powershell
git clone https://github.com/miraculouslyz/digital-canvas.git
cd digital-canvas
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:Path = "$PWD\.venv\Scripts;$env:Path"
.\.venv\Scripts\python.exe server.py
```

**Linux / macOS / WSL**

```bash
git clone https://github.com/miraculouslyz/digital-canvas.git
cd digital-canvas
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
PATH="$PWD/.venv/bin:$PATH" .venv/bin/python server.py
```

看到 `Digital Canvas 0.5.8 · http://127.0.0.1:8765` 即启动成功（Linux / macOS 也可直接运行 `./start.sh`）。

可在同一 Python 和 PATH 环境中运行 `python canvas_doctor.py --verify --json` 检查 Yosys 与 Graphviz；任一工具缺失时体检可能返回非零状态，并不代表现有工程或离线快照无法打开。

### Step 2：打开浏览器，30 秒体验核心功能

1. 浏览器访问 **[http://127.0.0.1:8765](http://127.0.0.1:8765)**。
2. 点击顶部 **「示例」** 加载内置三层设计 `logic_select_demo`（双击子模块直接下钻）；或点击 **「导入」** 打开仓库自带的 [examples/counter3/counter3-gates.canvas.json](examples/counter3/counter3-gates.canvas.json) 或 [examples/manager_demo.canvas.json](examples/manager_demo.canvas.json)。
3. 试试点击顶栏 **「Manager」** 体验底部端口与连接工作台、点击 **「全局网：全部显示」** 切换时钟/复位淡化、点击 **「分屏」** 同步浏览原理图与源码，或按 `Ctrl+K` 全局搜索。

> [!TIP]
> 默认工程自动保存在 `projects/current.canvas.json`。「新建」「示例」或显式替换导入会替换当前打开的工程；导入 RTL 时默认采用安全合并。大幅修改前建议先点 **「另存为」** 留一份 `.canvas.json` 副本。

<details>
<summary>进阶启动参数、自定义工具路径与内网离线安装</summary>

#### 常用启动参数
```bash
# 指定端口和工程文件路径
python server.py --port 8766 --project projects/my-design.canvas.json

# 直接预载一份离线 KDB 快照 ZIP（在「Verdi 浏览」标签打开）
python server.py --port 8766 --offline-kdb /path/to/example.kdb.zip

# 桌面会话模式（最后一个 GUI 关闭后自动退出服务；默认模式为常驻服务）
python server.py --desktop-session
```

#### 自定义 Yosys / Graphviz 路径
当 `yosys` 或 `dot` 不在系统 `PATH` 中时，可通过环境变量直接指定可执行文件：
- `DIGITAL_CANVAS_YOSYS`：指向 `yosys` 或 `yowasp-yosys` 可执行文件
- `DIGITAL_CANVAS_DOT`：指向 Graphviz `dot` 可执行文件

#### 内网 / 离线环境安装
1. 在操作系统、CPU 架构和 Python 版本一致的联网机器上下载离线包：
   ```bash
   python -m pip download -r requirements.txt -d wheels
   ```
2. 按内网流程传入仓库源码、`wheels/` 目录和 Graphviz 安装包，在离线机器执行：
   ```bash
   python -m pip install --no-index --find-links wheels -r requirements.txt
   ```
3. 若本机已有兼容的 Python 3.11+、原生 Yosys 与 Graphviz，仅使用网页编辑器时可不安装 MCP SDK 与 YoWASP。

</details>

---

## 5 分钟上手指南

| 你想做什么 | 怎么操作 |
| --- | --- |
| **手动画门级 / 分层电路** | 在左侧切到 **「元件」** 点击或拖入逻辑门/MUX/DFF，也可点 **「新建空壳」** 先画子模块接口再下钻绘制或 RTL 填充；在悬浮工具栏用 **「端口」**（`P`）、**「连线」**（`W`）、**「TAG」** 与 **「集线器」** 完成搭接。 |
| **批量管理端口与连接** | 点击顶栏 **「Manager」** 打开底部工作台：在网络列直接回车改网或清空断开、勾选多个引脚 **「批量引出为端口」**、用 **「按同名自动互联」** 预览连线、在 **「连接检查」** 一键修复悬空输入，或在 **「按网络」** 查看 Driver → Loads 并反向定位画布。 |
| **导入或安全合并 Verilog / Liberty** | 点击顶栏 **「导入」** 可跨目录添加 `.v` / `.sv` 及可选 `.lib`（或 Yosys JSON）；导入上层 RTL 默认安全合并以保留已有布局、走线与标注，缺失子模块可当场编辑接口方向与引脚位置，语法报错直达原始文件名与行列号。 |
| **拖动走线、改接端点与 T 接点** | 在 **「选择」**（`V`）模式下单击导线：直接拖中间线段调整路径（不扰邻线）；拖圆形起点到同网主线/拐角可改挂 T 接点，拖方形终点可改接到同位宽空闲输入；右侧检视器可按 **「上一个 / 下一个」** 跳转该线网全部本层端点。 |
| **复杂电路降噪与大模块聚焦** | 点击顶栏 **「全局网」** 一键淡化或隐藏时钟/复位网，在设置中可自定义匹配规则与总线位宽标；超过 600 单元的模块默认轻量预览（最高 1,500 单元），**双击单元**或在右侧输入网络名点 **「打开邻域」** 聚焦局部，按 `9` / `0` 持久标色或清色。 |
| **自定义符号与批量替换单元** | 在左侧 **「元件」** 导入标准单元模型或新建单元后点 **「编辑符号」** 手绘/拼接轮廓；在右侧 **「本层单元」** 或选中实例后可执行单个或同类型批量替换并映射引脚，支持一键撤销。 |
| **多工程协作与导出交付** | 点顶部 **「＋ 新工程窗口」** 同页切换多工程并跨标签复制粘贴实例；右上角点设置或黑白线稿图标调整风格，完成后从 **「导出」** 下载 **Verilog**、**通用门级网表**、**SVG** 或 **2×/3× 高清 PNG**，用 **「保存 / 另存为」** 保存 `.canvas.json`。 |

---

## 快捷键速查

所有主要快捷键均可在 **「设置 → 自定义快捷键」** 或悬浮工具栏右侧 **键盘图标** 中实时改绑、清除或一键恢复默认（保存在当前浏览器本地）。

| 快捷键 | 功能 | 快捷键 | 功能 |
| --- | --- | --- | --- |
| `V` / `H` / `W` | 选择 / 平移 / 连线 | `Ctrl+K` (`⌘+K`) | 全局搜索实例、网络与命令 |
| `L` / `R` / `O` / `T` | 直线 / 矩形 / 椭圆 / 文本标注 | `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做（也支持 `Ctrl+Shift+Z`） |
| `P` / `M` | 添加模块端口 / 显示或隐藏小地图 | `Ctrl+C` / `Ctrl+V` | 复制 / 粘贴实例或标注（支持跨工程） |
| `E` / `Ctrl+E` | 进入选中子模块 / 返回上一级 | `Ctrl+S` / `Ctrl+Shift+S` | 保存回原工程 / 另存为工程副本 |
| `9` / `0` | 选中网络标色 / 取消标色 | `F2` / `Delete` | 重命名选中实例 / 删除或断开连线 |
| `F` / `方向键` | 适应画布 / 平移视野 | `Alt+1` / `Alt+2` | 切换左侧「层级与信号」/「元件库」 |
| `按住 Space` 或 `中键拖动` | 临时平移画布 | `Esc` | 取消当前操作或清空选择 |
| **拖 Dock 左侧抓手 / 双击** | 自由移动悬浮工具栏 / 一键复位居中 | **Shift / Ctrl + 点击** | 多选对象以对齐、等距分布或成组拖动 |

---

## Verdi KDB 浏览与离线快照

顶部支持 **「编辑工程」** 与 **「Verdi 浏览 · 只读」** 同窗口切换，两套工作区各自保留层级树、视角与选择状态，互不改写工程或 KDB。

- **离线 KDB 快照（无 Verdi / 无 SSH 可用）**：在已授权的 Verdi 环境中一键点击 **「导出离线快照」**（或运行 `offline_kdb.py`）生成分层 `.zip` 快照；拷贝到任意装有 Python 3.11+ 的本地机器后，直接在 **「Verdi 浏览」** 打开即可逐层浏览。
- **离线「整理视图」、独立图稿与视角书签**：开启 **「整理视图」** 可自由摆放模块/端口/线段与 T 接点、绘制或隐藏手绘图线并添加连续标注；使用 **「保存图稿 / 载入图稿」** 可将排版、图线、标注与 **「视角书签」** 存为独立 JSON 以便下次配对恢复，不修改原始 ZIP、KDB 或电气连接。
- **专项文档**：
  - [编辑工程与 Verdi 浏览操作说明](docs/Workspace-Tabs.md)
  - [KDB 离线快照导出与浏览指南](docs/KDB-Snapshot.md)
  - [离线 KDB 图稿保存与恢复说明](docs/OFFLINE-DRAWING.md)
  - [离线快照视角书签说明](docs/OFFLINE-VIEW-BOOKMARKS.md)
  - [内网远程 Verdi KDB 部署指南](docs/Remote-KDB-Deployment.md)
  - [Verdi 实时视图说明](docs/Verdi-Live-035A.md)

---

## AI Agent 与 MCP 联动

Digital Canvas 内置本地 MCP Server（`mcp_server.py`），支持接入 Codex 等兼容 MCP 的 AI 编程助手，实现查询模块层级、读取源码与网络、按 revision 提交电路编辑及导出 Verilog / 门级网表。

1. 先按上文启动本地 Digital Canvas 服务（默认端口 `8765`）。
2. 参考 [codex-config.example.toml](codex-config.example.toml)，将配置中的 Python 解释器（Windows 虚拟环境为 `.venv/Scripts/python.exe`）与 `mcp_server.py` 替换为本机绝对路径，并确认 `DIGITAL_CANVAS_PORT` 一致。
3. 如需让 Agent 更熟练地操作本工具，可搭配使用仓库内置的 [Digital Canvas Skill](skills/digital-canvas/SKILL.md)。让 Agent 批量改图前，建议先点「另存为」留一份工程副本。

---

## 项目结构概览

```text
digital-canvas/
├── server.py                  # 本地 HTTP 服务（仅监听 127.0.0.1）
├── engine.py                  # 网表、层级、布局、导入导出核心引擎
├── manager_*.py               # 端口与连接工作台后端（连线、引出、检查、重命名）
├── structural_export.py       # 分层 Verilog 与通用门级网表导出
├── bus_hub.py / bus_slice_wire.py / net_markers.py  # 集线器、总线位选与 TAG 标签
├── rtl_merge.py / module_interface.py / cell_replacement.py  # RTL 合并、接口与单元替换
├── offline_kdb.py             # Verdi KDB 离线快照导出与读取
├── mcp_server.py              # 本地 MCP Server（AI Agent 接口）
├── index.html / style.css / app.js / shortcuts.js / workspace-tabs.js
├── ui/                        # 前端模块化组件（Manager、读图降噪、图片导出、布线、符号等）
├── verdi/                     # 可选 Verdi NPI 桥接脚本
├── examples/                  # 内置教学示例电路（counter3、manager_demo、demo.v / demo.lib 等）
├── docs/                      # 专项使用文档与界面预览图
└── tests/                     # Python 与 Chromium 自动化回归测试
```

---

## 版本动态

当前公开最新版为 **v0.5.8**。完整公开版本记录请见 **[RELEASE.md](RELEASE.md)**：

- **v0.5.8**：导入窗口、设置、批量端口和 Wrapper 操作界面优化；宽屏双栏、窄屏单栏，保持原工程与电气连接语义。
- **v0.5.7**：Wrapper 工作台、Canvas 模块合并、可选 Slang 和快速布局、离线环境体检、渲染及后端性能优化。
- **v0.5.6**：交互界面、快速放置、直接拖线、逻辑锥、批量端口声明及位序校验。
- **v0.5.5**：新增层级管理与 Set as Top，独立 RTL 模块合并不改变原顶层；集线器支持多段位选、单项移除与紧凑符号；文本框按实际文字尺寸自适应。
- **v0.5.4**：支持原文件保存、同服务跨工程复制粘贴、默认安全合并上层 RTL、缺失子模块占位接口编辑、总线集线器、同类型标准单元批量替换与 TAG 网络归属修复。
- **v0.5.3（含 0.5.1–0.5.2 改进）**：新增 2×/3× 高清 PNG 导出与剪贴板复制、时钟/复位全局网淡化与隐藏、总线位宽斜杠标、批量连接工作台、同页多工程标签、位选 TAG 与单元替换，并优化 HDL 导出格式。
- **v0.5.0**：新增底部「端口与连接」工作台、表单创建带端口子模块，以及统一的分层 Verilog / 通用门级网表 / 图片导出。
- **v0.4.6**：多工程窗口、模块重命名、逻辑常量 `0/1` 与同名网络标签、多选复制粘贴及旋转。
- **v0.4.5（含 0.4.4 改进）**：离线 Verdi 图稿保存与恢复、连续标注、本层线网端点导航与视角书签。
- **v0.4.3 / v0.4.2**：同网拐角与 T 接点吸附优化、局部拖拽布线优化与新版交互工作台。

---

## 依赖、能力边界与安全提示

- **运行依赖**：HDL 解析依赖 [Yosys](https://github.com/YosysHQ/yosys) / [YoWASP](https://github.com/YoWASP/yosys)；自动布局默认使用 [Graphviz](https://graphviz.org/)，也可选择内置快速分层布局；Agent 接口依赖 [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)。仓库不捆绑这些项目的二进制，也不包含任何商业 EDA 工具、PDK 或专有工程。
- **能力边界**：仅支持所选 Yosys 前端可解析的 HDL 子集（可用时可选 Slang），不直接导入加密 IP 或依赖外部 `` `include `` 的工程（复杂工程可先在 EDA 环境导出结构网表）。Liberty `.lib` 仅用于引脚识别，不替代功能仿真模型；通用门级导出用于功能仿真而非工艺签核，本工具不做 STA、形式验证或晶体管级分析。实时 Verdi KDB 读取需要兼容且已授权的 Verdi Python NPI 运行时，不解析 FSDB 波形。
- **分享前请先脱敏**：即使保存 `.canvas.json` 时不勾选附带源码，文件中仍包含模块名、信号名、参数与连线结构，**不等于脱敏**。导出通用门级网表时如勾选外部单元模型也会一并写入模型文件。请勿将真实专有设计或 PDK 作为 Issue 示例上传；仓库内所有示例均为公开教学电路。

---

## 反馈与许可证

- **问题反馈与建议**：欢迎通过 [GitHub Issues](https://github.com/miraculouslyz/digital-canvas/issues) 提交问题与建议。反馈时建议附上版本号、操作系统、复现步骤与已脱敏的最小示例（请勿发送专有 RTL、PDK 或密钥）。
- **开源协议**：本项目源码基于 **[MIT License](LICENSE)** 开源。第三方工具与许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
