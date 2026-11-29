# dsh-system-monitor

DSH 插件：在输入框下方的 dock 里用四根进度条显示当前会话所在主机的
**CPU 利用率、内存占用、显卡利用率、显存占用**。

```
CPU ▬▬ MEM ▬▬ GPU ▬▬ VRAM ▬▬
```

- 数据在 **DSH Host 进程**里采集；如果当前会话绑定的是 **dsh-remote 远程工作区**，
  则通过 dshRemote 在那个远程主机上执行只读采集脚本，展示远程机器的 CPU / 内存 /
  GPU / 显存，而不是本机。
- 支持 **Windows / Linux / macOS**；显卡采集覆盖 **NVIDIA（nvidia-smi）**、
  **AMD（Linux amdgpu sysfs；Windows GPU Engine 性能计数器）**、
  **Apple M 系列（IOAccelerator / AGXAccelerator 的 Device Utilization 与
  In use system memory，统一内存口径）**。
- 数字默认收起（dock 一行还要放宿主自己的胶囊），**点一下展开并记住选择**；
  悬停的 title 里始终有精确读数、主机名、运行时间与负载。
- 颜色、字号、圆角全部走宿主主题 token，亮/暗色自动跟随；文案走 Client locale。

## 安装

本仓库就是这个插件包（`package.json` 里声明了 `dsh.bundle.patch`）。整包只依赖
Node 内置模块，没有构建步骤。

- GUI：**插件** → **添加插件** → 选中本目录；或用 `plugin_manager` 的
  `install_bundle` 指向本目录。

安装后它出现在 **插件** 列表里，dock 上的读数在新开 / 刷新后的会话里出现。

## 配置

在 profile 的 `cordis.patch.yml` 里按 id 覆盖（只写要改的字段即可）：

```yaml
- id: system-monitor
  name: dsh-system-monitor
  config:
    intervalMs: 2000      # 浏览器轮询间隔，500..60000
    gpuCacheMs: 1500      # 复用一次 GPU 采集结果的时长
    cacheMs: 1000         # Host 快照缓存（多个标签页时省掉重复采集）
    gpuIndex: all         # all = 汇总所有显卡；给数字则只看那一块
    commandTimeoutMs: 3000
```

坏值不会让插件消失：每个字段都会退回默认值，并在日志里留一行说明。

## 采集方式

| 指标 | 来源 |
| --- | --- |
| CPU | 本机 `os.cpus()` 的累计 tick；远程 Linux `/proc/stat` 差分，远程 macOS `top -l 2` |
| 内存 | Linux `/proc/meminfo`（MemTotal − MemAvailable）、macOS `vm_stat`（active + wired + compressed）、其他 `os.totalmem()` − `os.freemem()`；远程同样走对应平台的只读命令 |
| 显卡 | 本机：`nvidia-smi` → Windows WMI `GPU Engine` 计数器（AMD/Intel）→ Linux amdgpu sysfs → macOS `ioreg` IOAccelerator/AGXAccelerator → `system_profiler`；远程：同一套命令在远程主机执行 |
| 显存 | 同上；Apple 芯片是统一内存，所以「显存总量」取系统内存总量 |

多卡时：利用率取最大值，显存取合计。

远程采集走 **dsh-remote 的 `dshRemote.exec`**：Client 把当前会话 id 传给
`/api/system-monitor/snapshot?sessionId=…`，Host 用该会话 cwd 定位远程镜像与主机。
没有 dsh-remote、或会话是本地工作区时自动回退本机采集；远程主机暂时不可达时同样
回退本机，并在下一次轮询前暂停重试一段时间。

已知限制：

- Windows 的 WMI `GPU Engine` 计数器需要 Windows 10 1709+ 与正常性能计数器；
  某些虚拟机/远程桌面会没有 `GPU Engine` 实例，此时 GPU/显存显示为不可用，其余正常。
- Windows `Win32_VideoController.AdapterRAM` 在部分 AMD 驱动上会把显存上限截在
  4 GB；数值仍可用，但可能低于显卡真实显存。
- macOS 的 Apple 芯片没有独立显存池，显存取统一内存口径；若 `ioreg` 没有
  `Device Utilization %`，利用率会显示为不可用，但型号/内存仍会显示。

## 接口

Host 半边挂了一个只读路由，供本插件的面板轮询：

- `GET /api/system-monitor/snapshot?sessionId=…` — 一次快照（带 sessionId 时优先远程工作区主机）
- `GET /api/system-monitor/ping` — 版本与平台

两个接口都先过 Connection 的信任判定；Connection 不在该 profile 里时只放行本机
回环请求。返回值形如：

```json
{
  "at": 1763000000000,
  "intervalMs": 2000,
  "platform": "win32",
  "host": { "name": "DESKTOP", "arch": "x64", "cores": 16, "cpuModel": "...", "uptimeMs": 123456 },
  "cpu": { "usage": 0.42, "load": null },
  "memory": { "used": 123, "total": 456, "source": "os" },
  "gpu": {
    "name": "NVIDIA GeForce RTX 5060 Ti",
    "vendor": "nvidia",
    "driver": "617.42",
    "utilization": 0.12,
    "memory": { "used": 1234, "total": 16311 },
    "source": "nvidia-smi"
  },
  "gpuError": null
}
```

## 开发

```sh
npm test                   # 解析器单元测试 + 路由围栏 + 本机真实采样
node --check client.js
```

`lib/` 是 Host 半边（采样 + 路由），`client.js` 是唯一的浏览器模块，直接由宿主
的模块加载器执行，不需要打包。

## 许可

MIT
