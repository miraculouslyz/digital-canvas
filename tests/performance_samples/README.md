匿名合成 64/256/590 单元压力样例，保留固定 manifest 与 SHA 检查。运行：
```sh
CHROMIUM=/path/to/chrome python -B tests/performance_samples/replay.py --repo . --fixtures tests/performance_samples/fixtures --sizes 256 590 --modes editor offline
```
用独立服务和临时工程，不读取用户工程。测试时长随规模与机器变化。
