<div align="center">

# Digital Canvas

**本地运行的数字 IC 原理图工作台与 RTL 浏览器**  
绘制门级电路图 · 浏览层级 Verilog / SystemVerilog · 离线整理 Verdi KDB 快照 · 导出 Verilog、SVG 与高清 PNG

**Local-first Digital IC Schematic Editor & RTL Viewer**  
Draw gate-level logic diagrams, inspect hierarchical Verilog/SystemVerilog designs, organize offline Verdi KDB snapshots, and export clean Verilog, SVG, or high-resolution PNG — all running locally in your browser.

[![Version](https://img.shields.io/badge/version-v0.5.4-2563eb?style=flat-square)](RELEASE.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-16a34a?style=flat-square)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.11%2B-3776ab?style=flat-square)](requirements.txt)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-475569?style=flat-square)](#3-分钟快速上手)

[核心特性](#核心特性) · [3 分钟快速上手](#3-分钟快速上手) · [5 分钟上手指南](#5-分钟上手指南) · [快捷键速查](#快捷键速查) · [Verdi KDB](#verdi-kdb-浏览与离线快照) · [AI Agent 与 MCP](#ai-agent-与-mcp-联动) · [更新日志](RELEASE.md)

<br>

![Digital Canvas v0.4.3 工作台界面预览（内置三位计数器示例）](docs/workbench-preview.png)

</div>

---

## 为什么选择 Digital Canvas？

- **纯本地运行，数据不出本机**：浏览器只作为交互界面，后端服务默认仅监听 `127.0.0.1`，无需云端账号、不上传任何设计文件。
- **原理图、代码与层级信号一体联动**：既可以用内置逻辑门/触发器手绘原理图并导出 Verilog，也可以导入 `.v` / `.sv` / `.lib` 自动生成分层原理图，支持「电路图 / 分屏 / Verilog」三模式切换。
- **为真实 IC 工作流优化的交互与性能**：支持 600–1,500 单元大模块的轻量预览与网络邻域聚焦、点选零重布线、自由手动拖线不扰邻线、可拖动悬浮工具栏，以及无 Verdi 环境下的离线 KDB 快照浏览与排版导出。

---

## 核心特性

### 1. 顶层模块互联与门级电路绘制
- **分层模块互联与下钻**：支持多子模块顶层总线互联（自动区分多 bit 总线粗细与 T 形扇出接点）、实例树逐层下钻、双击子模块直接进入，以及选中子模块一键「分屏看源码」。
- **完整内置通用器件库**：包含逻辑门（AND/OR/XOR/NAND/NOR/XNOR/NOT/BUF 及多输入变体）、多路选择器（MUX2/4/8/16）、比较器与多种 DFF 时序触发器功能模型。
- **自由手动拖线 & T 接点联动**：自动布局与自动布线避障并优先合并同网主干；手动拖动线段不再受通道净距限制且不牵动无关导线；支持在导线真实拐角和 T 接点吸附，拖动带 T 接点的主干时支线自动伸缩相邻段。
- **自建符号编辑器与组合拼接**：可为标准单元手绘直线、矩形、椭圆、折线轮廓，支持直接从符号库**整组插入或拆分拼接**，自由拖动或精调引脚位置。
- **对齐、吸附与自由标注**：Shift / Ctrl 多选或左键框选后支持 8 种对齐与等距分布；内置直线、矩形、椭圆、文本框标注，适合做架构讲解图与设计评审材料。

<div align="center">
  <img src="docs/preview-hierarchy.png" alt="Digital Canvas 浅色主题下的顶层多模块总线互联与层级视图" width="880">
  <br>
  <sub>浅色主题 · 顶层多模块互联视图（4 模块流水线总线互联、8-bit 总线标色、T 形接点扇出与左侧层级展开）</sub>
</div>

### 2. 现代化交互工作台
- **原工程保存与跨工程复用**：授权打开已有 Canvas 工程后可保存回原文件；同一服务的不同工程标签可复制实例及其内部连接、依赖模块和模型，不覆盖不兼容的同名定义。
- **安全导入上层 RTL**：默认合并现有子模块与新导入的上层，保留已绘制电路、布局、手动线、TAG 和标注；缺失子模块显示为明确占位接口，支持编辑引脚方向和边侧位置。
- **集线器与单元批量替换**：将多个离散网络组成总线，输出可绑定 TAG；同类型实例可批量替换及撤销。
- **复杂电路阅读降噪**：可按关键词淡化或隐藏时钟、复位网络，显示总线斜杠位宽标；仅改变展示，不修改电气连接。
- **多工程标签**：在同一页面切换多个工程，各自保留视图及撤销历史；关闭标签不删除工程。
- **单元管理**：本层实例按名称或类型排序，分屏同步查看模型；支持标准单元替换、手动映射引脚与撤销。
- **左侧「层级 + 信号」上下融合面板**：上半区展开实例树，下半区同步显示当前层端口与内部网络，切换模块时自动保留信号搜索关键词，支持一键隐藏/恢复单根信号。
- **可拖动悬浮工具栏（Dock）**：按住工具栏左侧六点抓手可拖放到画布任意位置并按工作区记住位置，拖回顶部自动磁吸，双击抓手一键复位。
- **网络标色延伸至终端引脚**：选中连线按 `9`（或点击悬浮胶囊色点）即可整网标色，所有相连引脚同步高亮；共享总线引脚支持多色并列显示。
- **高度可定制**：支持浅色 / 深色主题、自定义画布底色、网格样式（点阵 / 方格线 / 隐藏）、空白处左键平移开关、`Ctrl+K` 全局命令与符号搜索，以及浏览器本地自定义快捷键。

### 3. 出版级 SVG、高清 PNG 与工程交付
- **高清 PNG**：导出 → 图片，可下载 SVG、2×/3× PNG 或复制 PNG 到剪贴板（需要浏览器支持）。提供当前主题、白底彩色、黑白线稿及透明背景预设。
- **一键黑白线稿 + 四类独立线宽**：开启「黑白线稿」即可切换白底黑线无填色风格（工作台界面仍可保持深色），并可分别微调通用门、标准单元、子模块与连线粗细，导出 **SVG** 时自动去掉网格与编辑手柄，适合直接插入论文、PPT 或规格文档。
- **可控的工程导出**：**「保存」** 下载可继续编辑的 `.canvas.json`，默认**不附带**已保存的 Verilog 源码与仿真模型，需要时可手动勾选附带；**「导出」** 分开导出 Verilog、通用门级网表和 SVG，并使用当前实例名（Verilog 和网表不含外观标注）。

<div align="center">
  <img src="docs/preview-monochrome.png" alt="Digital Canvas 黑白线稿模式预览（深色界面 + 白底黑线画布）" width="880">
  <br>
  <sub>黑白线稿模式：画布白底黑线无填色，工作台界面仍可保持深色，点击「导出 → 图片 → SVG」即可导出下方出版级矢量图</sub>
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
| **Python 3.11+** | 必需 | 运行本地服务与后端引擎 |
| **Graphviz (`dot`)** | 推荐（自动布局必需） | 安装后在终端执行 `dot -V` 可见版本号即可 |
| **Yosys** | 自动内置备选 | `requirements.txt` 已包含 `yowasp-yosys` 开箱即用；若本机已有原生 Yosys 会自动优先使用 |

<details>
<summary>还没装 Graphviz？点此查看一行安装命令</summary>

- **Windows**：`winget install Graphviz.Graphviz`（安装后重开终端执行 `dot -V` 验证）
- **macOS**：`brew install graphviz`
- **Ubuntu / Debian / WSL**：`sudo apt update && sudo apt install -y graphviz`

</details>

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

看到 `Digital Canvas 0.5.4 · http://127.0.0.1:8765` 即启动成功。

### Step 2：打开浏览器，30 秒体验第一个电路

1. 浏览器访问 **[http://127.0.0.1:8765](http://127.0.0.1:8765)**。
2. 点击顶部工具栏 **「示例」**：加载内置三层设计 `logic_select_demo`（顶层含 `u_source` 与 `u_sample`，双击 `u_source` 可直接下钻到第三层 MUX 模块）。
3. 也可以点击 **「导入」**，在「打开 Canvas 工程 / Yosys JSON」中选择仓库自带的 [examples/counter3/counter3-gates.canvas.json](examples/counter3/counter3-gates.canvas.json)，体验标准逻辑门三位计数器。
4. 试试点击顶栏 **「分屏」** 同步浏览原理图与源码，或按 `Ctrl+K` 全局搜索实例与网络。

> [!TIP]
> 默认工程自动保存在 `projects/current.canvas.json`。「新建」「示例」和显式替换导入会替换当前打开的工程；RTL 默认安全合并，操作前建议先点顶栏 **「保存」** 留一份 `.canvas.json` 副本。

<details>
<summary>进阶启动参数、自定义工具路径与内网离线安装</summary>

#### 常用启动参数
```bash
# 指定端口和工程文件路径
python server.py --port 8766 --project projects/my-design.canvas.json

# 直接预载一份离线 KDB 快照 ZIP（在「Verdi 浏览」标签打开）
python server.py --port 8766 --offline-kdb /path/to/example.kdb.zip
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

**端口与连接工作台（0.5.3）**：打开底部「端口与连接」，按类型查看本层端口和单元引脚，定位网络、建立或断开连接，也可把引脚引出为模块端口。连接检查列出悬空输入等告警，并可定位到对应端点。新建子模块时可在表单定义端口方向、名称、类型与位宽。新增网络列内联编辑、批量引出端口、同名互联预览、连接检查快捷修复及 Driver → Loads 网络视图。详见[工作台说明](MANAGER.md)。

**分层导出**：从顶栏「导出」选 Verilog、通用门级网表或图片。Verilog 与网表分开，可自当前层级选择顶层、子模块及单元模型；SVG 只导出图形，不改变电气连接。详见[通用门级网表说明](docs/Generic-Gate-Export.md)。

| 你想做什么 | 怎么操作 |
| --- | --- |
| **手动画门级电路** | 在左侧切换 **「元件」**，点击或直接拖入逻辑门/MUX/DFF；在悬浮工具栏点 **「端口」** 添加输入/输出/双向端口；切换到 **「连线」**（`W`）模式点选引脚或已有导线拉线（支持从输入端反向拉线与自动 T 形分支）。 |
| **导入 Verilog / Liberty 转原理图** | 点击顶栏 **「导入」**，可分批跨目录添加 `.v` / `.sv` 及可选 `.lib` 标准单元库（或导入 Yosys JSON），指定顶层名即可自动布局布线。报错时直接定位原始文件名与行列号。 |
| **拖动走线、改接端点与 T 接点** | 在 **「选择」**（`V`）模式下单击导线：直接拖中间线段调整路径（不影响旁边导线）；拖圆形起点到同网主线或拐角可改挂 T 接点，拖到其他驱动会先提示确认；拖方形终点可改接到同位宽空闲输入。 |
| **管理大模块与网络高亮** | 超过 600 个单元的模块默认不强绘整图，可打开最多 1,500 单元的轻量预览，**双击单元**或在右侧输入网络名点击 **「打开邻域」** 聚焦局部细节。选中导线按 `9` / `0` 可持久标色/清色，引脚同步变色。 |
| **自定义标准单元符号** | 在左侧 **「元件」** 导入标准单元 Verilog 模型或点 **「新建单元」**，点击 **「编辑符号」** 进入符号编辑器：可画基本图元、套用模板，也可从符号库插入已有轮廓拆分拼接。 |
| **排版美化与导出交付** | 点右上角设置图标可调整 **黑白线稿**、**四类线宽**、**网格样式/步长**、**自定义画布底色** 和 **空白处拖动平移**。完成后从 **「导出」** 选择 SVG、Verilog 或门级网表，或用 **「保存」** 下载工程 JSON。 |

---

## 快捷键速查

所有主要快捷键均可在 **「设置 → 自定义快捷键」** 或悬浮工具栏右侧 **键盘图标** 中实时改绑、清除或一键恢复默认（设置保存在当前浏览器本地）。

| 快捷键 | 功能 | 快捷键 | 功能 |
| --- | --- | --- | --- |
| `V` / `H` / `W` | 选择 / 平移 / 连线 | `Ctrl+K` (`⌘+K`) | 全局搜索实例、网络与命令 |
| `L` / `R` / `O` / `T` | 直线 / 矩形 / 椭圆 / 文本标注 | `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做（也支持 `Ctrl+Shift+Z`） |
| `E` / `Ctrl+E` | 进入选中子模块 / 返回上一级 | `Ctrl+C` / `Ctrl+V` | 复制 / 粘贴实例或标注 |
| `9` / `0` | 选中网络标色 / 取消标色 | `Ctrl+S` (`⌘+S`) | 保存 Canvas 工程副本 |
| `F` / `方向键` | 适应画布 / 平移视野 | `F2` / `Delete` | 重命名选中实例 / 删除或断开连线 |
| `按住 Space` 或 `中键拖动` | 临时平移画布 | `Esc` | 取消当前操作或清空选择 |
| **拖 Dock 左侧抓手 / 双击** | 自由移动悬浮工具栏 / 一键复位居中 | **Shift / Ctrl + 点击** | 多选对象以对齐、等距分布或成组拖动 |

---

## Verdi KDB 浏览与离线快照

顶部支持 **「编辑工程」** 与 **「Verdi 浏览 · 只读」** 同窗口切换，两套工作区各自保留层级树、视角与选择状态，互不改写工程或 KDB。

- **离线 KDB 快照（无 Verdi / 无 SSH 可用）**：在已授权的 Verdi 环境中一键点击 **「导出离线快照」**（或运行 `offline_kdb.py`）生成分层 `.zip` 快照；拷贝到任意装有 Python 3.11+ 的本地机器后，直接在 **「Verdi 浏览」** 选择该 ZIP 即可逐层浏览。
- **离线「整理视图」与手绘图线**：离线快照支持开启悬浮工具栏的 **「整理视图」**，自由拖动模块/端口/线段/T 接点、使用 **画图线 / 图线样式 / 删图线 / 还原图线** 与图形文字标注整理讲解图，并导出带图例的 SVG；使用「保存图稿 / 载入图稿」可把排版、手绘图线、标注和书签保存为独立的 JSON，下次配合同一份离线快照恢复，不修改原始 ZIP、KDB 或电气连接。详见[离线图稿说明](docs/OFFLINE-DRAWING.md)。
- **详细部署与使用文档**：
  - [编辑工程与 Verdi 浏览操作说明](docs/Workspace-Tabs.md)
  - [KDB 离线快照导出与浏览指南](docs/KDB-Snapshot.md)
  - [内网远程 Verdi KDB 部署指南](docs/Remote-KDB-Deployment.md)
  - [Verdi 实时视图说明](docs/Verdi-Live-035A.md)

---

## AI Agent 与 MCP 联动

Digital Canvas 内置本地 MCP Server（`mcp_server.py`），支持接入 Codex 等兼容 MCP 的 AI 编程助手，实现查询模块层级、读取源码与网络、按 revision 提交电路编辑及导出 Verilog。

1. 先按上文启动本地 Digital Canvas 服务（默认端口 `8765`）。
2. 参考 [codex-config.example.toml](codex-config.example.toml)，将配置中的 Python 解释器（Windows 虚拟环境为 `.venv/Scripts/python.exe`）与 `mcp_server.py` 替换为本机绝对路径，并确认 `DIGITAL_CANVAS_PORT` 一致。
3. 如需让 Agent 更熟练地操作本工具，可搭配使用仓库内置的 [Digital Canvas Skill](skills/digital-canvas/SKILL.md)。让 Agent 批量改图前，建议先点「保存」留一份工程副本。

---

## 项目结构概览

```text
digital-canvas/
├── server.py             # 本地 HTTP 服务（仅监听 127.0.0.1）
├── engine.py             # 网表、层级、布局、导入导出核心引擎
├── offline_kdb.py        # Verdi KDB 离线快照导出与读取
├── mcp_server.py         # 本地 MCP Server（AI Agent 接口）
├── index.html / style.css / app.js / shortcuts.js / workspace-tabs.js
├── ui/                   # 前端模块化组件（布线、符号、小地图、拖拽 Dock、命令面板等）
├── verdi/                # 可选 Verdi NPI 桥接脚本
├── examples/             # 内置教学示例电路（counter3、demo.v / demo.lib 等）
├── docs/                 # 专项使用与部署文档
└── tests/                # Python 与 Chromium 自动化回归测试
```

---

## 版本动态

当前公开最新版为 **v0.5.4**。完整公开版本记录请见 **[RELEASE.md](RELEASE.md)**：

- **v0.5.4**：原文件保存、跨工程复制粘贴、安全合并 RTL、缺定义模块接口、总线集线器、同类型批量替换及 TAG 网络归属修复。
- **v0.5.3（含 0.5.1–0.5.2 改进）**：高清 PNG、时钟/复位降噪、总线位宽标、批量连接工作台、同页多工程、位选 TAG 和单元替换；前端模块化与 HDL 导出格式修正。
- **v0.5.0**：底部「端口与连接」工作台，支持引出端口、编辑连接和定位连接告警；可表单创建带端口的子模块，并分层导出 Verilog 或通用门级网表。
- **v0.4.6**：可同时打开独立工程窗口，支持模块重命名、逻辑常量与网络标签，并改进连线、多选复制和文字标注。
- **v0.4.5（含 0.4.4 改进）**：离线 Verdi 图稿可保存和恢复；支持连续标注、线网端点导航和视角书签。
- **v0.4.3**：同网真实拐角与已有 T 接点吸附更精准；自动布线优先让兼容输入分支共享主干引线。
- **v0.4.2**：离线 KDB 切换工具与返回层级不再重复重布线；拖动器件仅局部重算相连导线，不叠加残余折角。

---

## 依赖、能力边界与安全提示

- **运行依赖**：HDL 解析依赖 [Yosys](https://github.com/YosysHQ/yosys) / [YoWASP](https://github.com/YoWASP/yosys)；自动布局依赖 [Graphviz](https://graphviz.org/)；Agent 接口依赖 [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)。仓库不捆绑这些项目的二进制，也不包含任何商业 EDA 工具、PDK 或专有工程。
- **能力边界**：仅支持 Yosys 可解析的 HDL 子集，不直接导入加密 IP 或依赖外部 `` `include `` 的工程（复杂工程可先在 EDA 环境导出结构网表）。Liberty `.lib` 仅用于引脚识别，不替代功能仿真模型；本工具不做签核、形式验证、STA 或晶体管级分析。实时 Verdi KDB 读取需要兼容且已授权的 Verdi Python NPI 运行时，不解析 FSDB 波形。
- **分享前请先脱敏**：即使保存 `.canvas.json` 时不勾选附带源码，文件中仍包含模块名、信号名、参数与连线结构，**不等于脱敏**。请勿将真实专有设计或 PDK 作为 Issue 示例上传；仓库内所有示例均为公开教学电路。

---

## 反馈与许可证

- **问题反馈与建议**：欢迎在 GitHub 提交 Issue，或发送邮件至 [leemike0778@gmail.com](mailto:leemike0778@gmail.com)。反馈时建议附上版本号、操作系统、复现步骤与已脱敏的最小示例（请勿发送专有 RTL、PDK 或密钥）。
- **开源协议**：本项目源码基于 **[MIT License](LICENSE)** 开源。第三方工具与参考说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
