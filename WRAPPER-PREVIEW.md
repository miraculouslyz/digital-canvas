# Wrapper 工作台 · 0.5.7

Wrapper 工作台已合入 0.5.7。无需覆盖正式安装，请解压至独立目录；端口号选择未使用的值。沿用系统 Python 3.11+、既有 Yosys 和 Graphviz，不附带以上程序。未在实体麒麟或内网 Verdi 上验证。

```sh
./start.sh --port 8796
```

打开 http://127.0.0.1:8796/。试用建议复制工程或打开包内匿名文件 `examples/wrapper_demo.canvas.json`。

1. 在工程层级点 **Wrap / 创建 Wrapper**，输入顶层模块名，例如 `Generated`；勾选 `Producer`、`Consumer`（可改实例名，也可重复添加同类模块）。点「创建并打开」。它创建一个可编辑的独立模块，不改工程原 top，不改两个子模块，也不自动连线。
2. 直接用画布连线工具点击 pin，或在下方 Manager 手动连接。需要自动查找时才点「按同名自动互联」，预览并确认。Wrapper 仅建议名称完全一致、声明范围与位序相同、唯一明确驱动到兼容悬空负载的连接。不猜测 `valid_o → valid_i`、时钟域或复位极性。示例可勾选 `Producer.data → Consumer.data`。
3. Manager 点「引出 Wrapper 端口」。可勾悬空 pin、已接 pin 或命名网络；可填名称与单 bit 或连续位段。不填取整段，可先点筛选，也可手动只选想暴露的信号。**预览后才提交**。示例：把 `Producer.feed` 引为输入、`Consumer.result` 引为输出，再将已接的 `Consumer.data[1:2]` 引出为 `tap`。虽然点的是子模块输入，`tap` 仍是顶层输出，内部数据连线不变。
4. 使用已有「连接检查」、按网络 Driver → Loads 等功能复核。导出抽屉选「Verilog」而非「门级网表」，以当前 Wrapper 为根，仅勾顶层得到一个 .v；也可勾选子模块。若要在工程树以新模块为根，用现有 Set as Top 明确设置。

### 规则与边界
- 同网同位段选多个来源只创建一个口；现有边界端口不重复创建。存在明确驱动建议 output，无驱动网络建议 input。常量、双向或未知方向、已有多驱动、同段命名冲突等情况不自动推断。参数化端口依赖导入结果给出的实际位宽；不会替你插入 CDC、适配位宽或转换极性。
- 单次最多选择 250 个实例/引出项/连接对；同一事务支持整批撤销重做。Wrapper 批量操作不能可靠进入现有 32 MiB 撤销记录时会提示并不提交。它不是跨多个模块的全局事务。
- 空 pin 的部分位引出时，剩余位不绑定到逻辑 0/1；仍需设计者决定是否连接。首版引出一次选择一个连续位段；同一对象要暴露多个不连续位段可分次操作。
- 源工程绑定关系不会因创建 Wrapper 改变；工程的保存仍沿用原来的「保存」「另存为」流程。请不要用内网原始设计作为首次试用样例。

### 开发验证
`tests/wrapper_create_test.py`、`wrapper_match_range_test.py`、`wrapper_ports_test.py` 检查原子操作、真实 HTTP、位序、手动布线路径以及撤销；`wrapper_generator_browser.py` 通过 Chromium 点击实际画布与 Manager；`wrapper_export_roundtrip.py` 使用真实 Yosys 导入、导出并重新 elaborate，逐位检查后保存在原文件。浏览器用例需 Playwright 及 CHROMIUM；导出验证需 Yosys，不要求商业 EDA。
