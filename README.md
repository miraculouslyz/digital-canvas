# Digital Canvas

**v0.3.7：KDB 离线快照。** 在有 Verdi 的机器打开 KDB 后，可以从当前实例一键导出分层 JSON ZIP。不装 Verdi 的机器也能在 Canvas 的 Verdi 工作区直接选择本地 ZIP、离线逐层浏览。 编辑工程与 Verdi 浏览同窗口切换，分别保存视图状态。Verdi/KDB 浏览只读，支持当前层自动布局、重新布线及大层网络端点查询，且需要已配置的 Verdi/NPI 环境。

编辑器对 600 个以上的单元默认不画整层，可手动打开最多 1,500 个单元的只读轻量预览。双击单元或输入当前层网络名，可打开包含详细引脚及走线的邻域。详见 [工作区操作](docs/Workspace-Tabs.md) 和 [内网部署](docs/Remote-KDB-Deployment.md)。

**本地数字电路原理图工作台。** 用标准逻辑门绘图，按实例层级查看 HDL 的连接关系，把整理后的电路导出成 Verilog 或 SVG。浏览器只是界面，工程由本机服务处理，不需要云端账号。

**当前版本：[v0.3.7](https://github.com/miraculouslyz/digital-canvas-open-source-candidate/tree/v0.3.7)** · [快速开始](#快速开始) · [常用操作](#常用操作) · [版本演进](#版本演进) · [联系](#联系)

![内置三位计数器，使用标准门符号](examples/counter3/counter3-symbols.svg)

### v0.3.7

- **导出**：从当前实例自动读取可访问的子层，导出包含层级索引和逐层视图的单个 ZIP，不含原 KDB。超过导出上限的分支和超大层摘要会分别标明。
- **离线打开**：在「Verdi 浏览」选择本地快照 ZIP，不需要填写根实例，也不用安装 VCS/Verdi 或保持 SSH。可下钻和调整画布布局；不能修改电气连接，不能查询未导出的实时网络。
- **兼容性**：支持将 KDB 导出为可离线打开的快照。实时读取和导出需要兼容的 Verdi NPI 运行时；快照打开不需要 Verdi。部署前请按 [KDB 离线快照](docs/KDB-Snapshot.md) 核对目标环境。

### v0.3.6

- 在同一窗口切换编辑器和只读 Verdi 浏览，分别保留层级和视角。支持 KDB 按实例下钻、当前层布局、保持位置的重新布线。
- 大层不强绘整图。编辑器默认上限 600 个单元，手动可打开最多 1,500 个单元的轻量预览，双击单元可查看详细邻域。KDB 大层可查询单一已声明网络的已确认端点，不保证列出所有负载。
- 实时 KDB 读取依赖匹配的 Verdi NPI；通用 RTL 符号不代表工艺库映射结果。

### v0.3.5

- **分支接点**：选中支线后可接到同一网络的现有导线上，真实 T 接点显示圆点。重叠时优先定位可用同网主线，必要时绕障；移动接点不改变电气连接，可撤销。
- **边栏**：拖动左右边栏改变宽度；栏内分隔线可上下拖动，刷新后记住尺寸，不改工程。双击分隔线可恢复默认。
- **文字与操作**：长实例名和引脚名留在模块框内，优先保留总线范围，悬停可看全名；右侧走线面板把信号名、快捷键和断开操作分开。

### v0.3.4

- **画布与导航**：方向键平移视角；`E` 进入选中子模块，`Ctrl+E` 返回上一级。部分浏览器若优先响应地址栏搜索，可使用画布上的父层按钮。
- **RTL 可视化**：新导入子层默认按数据流排列；语义匹配的 DFF、MUX 和逻辑门复用内置符号，通用库增加比较器。这里显示的是 RTL 运算，不是工艺库映射结果。
- **端口与走线**：优先按相连引脚对齐，分开不同网络的共线段，缩短不必要的绕行；Verilog 范围保留方向和偏移（例如 `[31:0]`、`[0:7]`、`[15:8]`），旧数据不猜下标。
- **信号显示**：可在右侧隐藏、恢复单根信号；选线用 `9` 给该网络标色、`0` 取消，悬停显示网络/端口；选择器和视图标记不改变网表。
- **编辑与导入**：画布选中线按 `Delete` 断开选中的支路，可用 `Ctrl+Z` 撤销；导入失败显示原始文件名和行号，保留已选文件供重试。

### v0.3.3

- 端口符号等宽、名称外置，自动布局优先对齐到 pin；修复细小折角和布局后拖线。
- 可从输入 pin 反向拉线、点已有导线加入同一个网络并自动布置 T 形分支。
- 在「信号」中建内部网络并选择位宽，创建后在网络列表和引脚下拉框中可见。
- Ctrl / ⌘ + Z 或「撤销」可回退工程编辑。历史保留在运行中的服务里，打开/导入其他工程或重启服务后重置。

## 功能一览

### 主题、黑白线稿和导出

| 功能 | 怎么用 |
| --- | --- |
| **浅色 / 深色主题** | 点右上角的主题按钮切换。主题只改变显示，不改工程内容。 |
| **黑白线稿** | 打开「设置 → 黑白线稿」。画布用白底黑线，器件内部不填色；界面仍可保持深色。再点顶栏 **「SVG」**，就能导出当前层的黑白矢量图，适合放进文档或打印。 |
| **分类线宽** | 「设置 → 线条粗细」可分别调整通用门与触发器、标准单元、子模块、连线，也可恢复默认。总线保留自己的粗细区分，SVG 跟随当前线宽。 |
| **整图或局部交付** | **「保存工程」** 下载可继续编辑的 `.canvas.json`；**「SVG」** 导出当前画布，保留标注，不带网格、参考线或拖拽手柄；**「Verilog」** 导出整个工程的电气连接，不含标注和外观。 |

### 画图、布线和模块管理

| 功能 | 怎么用 |
| --- | --- |
| **对齐和等距分布** | 在画布上按住 Shift 或 Ctrl 多选器件、端口、标注，再点工具栏「对齐」。支持边缘对齐、居中和横纵等距。 |
| **拖动参考线与网格** | 「对齐参考线」在拖到其他对象的边缘或中心附近时提示并轻微吸附；「拖动吸附网格」按设定步长对齐。这两个开关可独立使用。 |
| **正交连线** | 在选择模式拖中间线段，邻边跟着伸缩，端点保持连接。「自动布局」按器件尺寸排布并给自动走线避障；手动线默认保留，可单条恢复自动，也可在设置里选择布局时一起重排。 |
| **自建器件符号** | 进入标准单元的「编辑符号」，用线、矩形、椭圆或折线画轮廓，也可套用 2:1 MUX 模板。引脚可拖动，也可输入精确位置；支持改顶点和撤销重做。 |
| **层级和代码** | 从左侧实例树逐层查看，切换「电路图 / Verilog」查看结构或绑定源码。实例改名会反映在导出的网表里，不改模块定义名。 |
| **端口和常用门** | 工具栏「端口」添加输入、输出或双向端口，可设位宽；已接到上层实例的端口受删除保护。通用库包括逻辑门、MUX、DFF 等功能模型，工艺库可另外导入。 |

## 0.3.2 主要变化

- **布线与布局**：拖动正交线段只调整相邻线段，连线不进入端口圈。自动布局按实际器件尺寸、引脚位置安排器件和端口，自动线优先走更短、少折的通道并绕开器件；默认保留拖过的手动线。
- **对齐与外观**：Shift / Ctrl 多选后可对齐或等距分布。拖动参考线、黑白线稿和四类线宽都可独立设置；SVG 采用当前线稿和线宽设置。
- **编辑与单元库**：自建符号编辑器可绘图元、拖顶点和精调引脚。工具栏可添加端口，选中端口可删除。新增七种通用 DFF 变体；拉伸器件时字号和线宽不随长宽比变形。

## 快速开始

需要 **Python 3.11+**。导入和导出 HDL 需要 **Yosys**；自动布局需要 **Graphviz 的 `dot`**。已有本机 Yosys 可直接使用，下面的依赖文件也提供 YoWASP Yosys 作为备选。请先安装 Graphviz 并确认新终端能执行 `dot -V`。

从仓库下载源码或检出所需版本，在源码目录运行：

**Windows PowerShell**

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:Path = "$PWD\.venv\Scripts;$env:Path"
.\.venv\Scripts\python.exe server.py
```

**Linux / WSL**

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
PATH="$PWD/.venv/bin:$PATH" .venv/bin/python server.py
```

打开 [127.0.0.1:8765](http://127.0.0.1:8765)，点击 **「打开示例」**。顶层有同级实例 `u_source` 和 `u_sample`，展开 `u_source` 可以继续进入第三层的 MUX 模块。也可以导入 [三位计数器工程](examples/counter3/counter3-gates.canvas.json)，体验门级原理图。

- **指定工程或端口**：启动时可加 `--project projects/my-design.canvas.json --port 8766`。默认工程是 `projects/current.canvas.json`，编辑会自动保存；新建、导入和打开示例会替换当前工程，先用 **「保存工程」** 留一份副本。
- **自定义工具路径**：Yosys 或 Graphviz 不在 `PATH` 时，可用 `DIGITAL_CANVAS_YOSYS` 或 `DIGITAL_CANVAS_DOT` 指定可执行文件。服务只监听回环地址，不面向公网或多用户部署。
- **离线安装**：在操作系统、架构和 Python 版本匹配的联网机器上执行 `python -m pip download -r requirements.txt -d wheels`，按内网规定传入源码、wheel 和 Graphviz 安装材料，再执行 `python -m pip install --no-index --find-links wheels -r requirements.txt`。已有兼容的 Python、Yosys 和 Graphviz 时，只跑编辑器可以不装 MCP SDK 和 YoWASP。部署前请在目标系统确认 Python 和可选工具能够运行。

## 常用操作

| 要做什么 | 怎么操作 |
| --- | --- |
| 手动画电路 | 工具栏「端口」可加输入、输出和双向端口。选中端口后用 Delete 或右侧按钮删除；上层仍接线的端口受保护。从元件库放置逻辑门、MUX、触发器或子模块，然后在「连线」模式接源端和目标端。 |
| Verilog 转图 | 「导入」可分多批选择 `.v` / `.sv`，指定顶层后导入；也可导入 Yosys JSON。左侧实例树可折叠、逐层查看；大模块可用「打开邻域」只看相关区域。 |
| 管理标准单元 | Liberty `.lib` 用来识别库单元和引脚；标准单元的 Verilog 仿真模型用「导入模型」单独加入。库分组可重命名。自建单元可画直线、矩形、椭圆、折线，或套用 2:1 MUX 模板；轮廓和引脚可单独移动、精调或撤销；仍被引用的定义不能删除。 |
| 编辑布局和标注 | 选择模式下拖动器件、端口和走线；拖线不会改网络。拖实例右下角缩放，右侧可锁比例、改实例名。直线、矩形、椭圆和文本框支持移动、拉伸、设置线型和线宽。Shift / Ctrl 多选后点「对齐」。自动布局默认保留手动走线；可在设置中开启重排，执行前会提示确认。 |
| 查看源码与导出 | 「Verilog」视图查看导入或另外绑定的源码；顶栏「Verilog」按钮则导出**当前工程的连接关系**和新实例名，不覆盖原始 HDL。布局和标注不进入 `.v`。SVG 导出当前电路图，包含标注。 |

| 快捷键 | 操作 |
| --- | --- |
| `V` / `W` | 选择 / 连线 |
| `L` / `R` / `O` / `T` | 直线 / 矩形 / 椭圆 / 文本框 |
| `F` / `F2` | 适应画布 / 重命名选中的实例 |
| `Delete` / `Esc` | 删除选中的实例、端口或标注 / 取消操作 |
| `Ctrl+C` / `Ctrl+V`（macOS 用 `⌘`） | 复制、粘贴实例或标注；实例副本的引脚不会自动接线 |
| `Ctrl+S` / `⌘+S` | 保存工程副本 |

## Verdi KDB 与 Agent

- **查看 Verdi 连接快照**：在 Windows 可走「导入 → 导入 Verdi · KDB / TSV」，打开预先导出的 `.npi.tsv`。有已授权的 VCS/Verdi 环境时，也可在 Linux 或 WSL 为 Canvas 配置 `VERDI_HOME` 和受限的 `DIGITAL_CANVAS_KDB_ROOT`，按根实例和网络导入 KDB 邻域。快照的电气连接只读，不能反向导出 Verilog。不读取波形。
- **Agent / MCP**：先启动本地 Canvas，再按 [MCP 配置示例](codex-config.example.toml) 把 Python 和 `mcp_server.py` 换成本机绝对路径。Windows 虚拟环境使用 `.venv/Scripts/python.exe`。端口与 Canvas 一致。Agent 可查询层级、源码和网络，按工程修订号提交编辑，也可导出 Verilog；让 Agent 修改之前建议先保存副本。需要时可使用配套的 [Digital Canvas Skill](skills/digital-canvas/SKILL.md)。
- **范围**：直接读 KDB 需要目标环境具有兼容的 Verdi Python NPI 和有效许可证。现有 Wave-MCP 可独立使用，Canvas 只提供候选信号路径，不解析 FSDB。

## 版本

见 [更新日志](RELEASE.md)。

## 依赖与限制

- [Yosys](https://github.com/YosysHQ/yosys) / [YoWASP](https://github.com/YoWASP/yosys) 处理 HDL；[Graphviz](https://graphviz.org/) 提供自动布局；[MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) 提供本地接口。仓库不捆绑这些项目的二进制，也不包含商业 EDA 工具、PDK 或真实工程。
- 门符号以 SVG 绘制；[CircuitVerse 教学图示](https://learn.circuitverse.org/docs/comb-ssi/logic-gates.html) 是视觉参考。符号编辑交互参考 [KiCad](https://docs.kicad.org/10.0/en/eeschema/eeschema.html) 和 [draw.io](https://www.drawio.com/docs/manual/shapes/shape-connection-points-customise/)，对齐交互参考 [PowerPoint](https://support.microsoft.com/en-us/office/graphics-visuals/align-or-arrange-objects)。这些工具都不是运行依赖。
- 仅支持 Yosys 可处理的 HDL 子集，不直接导入加密 IP 或依赖外部 `include` 的工程。复杂工程可先在 EDA 环境导出结构网表。Liberty 不替代功能仿真模型；本工具不做签核、等价验证、STA 或晶体管级分析。
- **分享工程前先脱敏**：`.canvas.json` 可能包含绑定的 HDL 或标准单元模型，不要把真实设计或 PDK 当作示例上传。仓库中的演示均为教学电路。

## 联系

有问题或建议，可发邮件给维护者：[leemike0778@gmail.com](mailto:leemike0778@gmail.com)。反馈时建议附上 Canvas 版本、操作系统、复现步骤和已脱敏的最小示例；请不要发送专有 RTL、PDK 或访问密钥。

## 许可证

源码按 [MIT](LICENSE) 发布；可选第三方工具见 [第三方说明](THIRD_PARTY_NOTICES.md)。
