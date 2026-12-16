---
name: ela-widget-tools
description: 使用 Liniyous/ElaWidgetTools（Qt Widgets 的 Fluent 风格组件库）为 Qt/C++ 桌面应用做控件选型、CMake 集成与界面开发。当用户想用 Fluent 风格的 Qt Widgets、提到 ElaWidgetTools / ElaWindow / ElaNavigationBar / ElaPushButton / ElaTableView，或需要排查 ElaWidgetTools 的构建与集成问题时使用。
metadata:
  upstream: "https://github.com/Liniyous/ElaWidgetTools"
  license: "MIT"
---

# ElaWidgetTools

`ElaWidgetTools` 是 [Liniyous/ElaWidgetTools](https://github.com/Liniyous/ElaWidgetTools) 的上游仓库，一个基于 **Qt Widgets** 的 Fluent 风格组件库：浅色/深色主题、无边框窗口、导航、输入控件、数据视图与交互动画。该仓库本身是一个 C++/Qt 组件库，**不是**自带 `SKILL.md` 的技能仓库；本文件是 sch-skills 提供的使用技能，上游代码不随技能打包。

- 原项目：https://github.com/Liniyous/ElaWidgetTools （官网 https://liniyous.com）
- 许可证：MIT；分发上游源码或软件时保留版权与许可证。第三方图标许可见上游仓库。
- 已核对的上游状态：`main`，2026-11-19 更新，README 记录在 Windows / Qt 5.15.2 / MSVC x64 上验证；使用前以上游当前 README 与 `CMakeLists.txt` 的实际要求为准。

## 工作流程

1. **先读上游，再写代码**。不要凭记忆猜类名或 API。先获取上游仓库（在项目外或 `third_party/` 中）：
   ```bash
   git clone --depth 1 https://github.com/Liniyous/ElaWidgetTools.git third_party/ElaWidgetTools
   ```
   然后阅读 `third_party/ElaWidgetTools/README.md`、`CMakeLists.txt`、`ElaWidgetTools/` 中实际头文件与 `ElaWidgetToolsExample/ExamplePage/` 对应示例。
2. 确认用户环境：Qt 版本（上游 README 推荐 Qt 5.15.2 / Qt 6.6.2–6.6.3，具体限制看 `CMakeLists.txt`）、CMake ≥ 3.14、与 Qt SDK 匹配的 C++ 编译器、Qt Widgets 及相应 Qt SDK 私有开发头文件；DXGI 与原生 Windows 材质只用于 Windows。
3. **选控件**：按用户目标在 README 的组件概览里找对应类（如 `ElaWindow`、`ElaNavigationBar`、`ElaPushButton`、`ElaLineEdit`、`ElaTableView`、`ElaMessageBar`、`ElaTheme`），优先参考 `ElaWidgetToolsExample` 中同名示例的用法，不要发明接口。
4. **集成到现有 Qt/CMake 项目**：上游 README 给出的最小接入方式：
   ```cmake
   set(ELAWIDGETTOOLS_BUILD_EXAMPLE OFF CACHE BOOL "Build the widget gallery")
   add_subdirectory(third_party/ElaWidgetTools)
   target_link_libraries(MyApp PRIVATE Ela::WidgetTools)
   ```
   在创建 `QApplication` 后调用 `eApp->init()` 初始化字体、图标与平台支持，再创建 `ElaWindow` 等控件：
   ```cpp
   #include "ElaApplication.h"
   #include "ElaWindow.h"
   #include <QApplication>

   int main(int argc, char* argv[])
   {
       QApplication application(argc, argv);
       eApp->init();
       ElaWindow window;
       window.show();
       return application.exec();
   }
   ```
5. **构建/验证**：
   ```bash
   cmake -S . -B build -DQT_SDK_DIR="<Qt SDK 路径>" -DCMAKE_BUILD_TYPE=Release
   cmake --build build --parallel 4
   ```
   `QT_SDK_DIR` 指向对应工具链的 Qt SDK 根目录（例如 `D:/Qt/5.15.2/msvc2019_64`）；若 CMake 已找到 Qt 可省略。只构建组件库时加 `-DELAWIDGETTOOLS_BUILD_EXAMPLE=OFF`。Windows + MSVC + Ninja 需在 x64 开发者命令行中执行；多配置生成器可追加 `--config Release`。也可 `cmake --install build --prefix "<安装目录>"` 后用 `find_package(ElaWidgetTools CONFIG REQUIRED)` 与 `Ela::WidgetTools` 链接。
6. **排错**：先确认 Qt/编译器/SDK 匹配、是否初始化 `eApp->init()`、是否链接 `Ela::WidgetTools`，再查上游 README、CMakeLists 与示例源码；不要为本机编造未验证的控件名。上游不接受 PR，反馈渠道见其 README。

## 注意

- 该技能只提供上游项目的路由/使用指引，**不包含** ElaWidgetTools 源码；需要时将上游仓库拉取到用户项目或工具目录，并告诉用户仓库来源与版本。
- 不要修改 DSH 自己的安装目录；只在用户项目/工作区内操作。
- 用户只是询问这个库是什么时，直接介绍并给出原项目链接，不必克隆或改代码。
