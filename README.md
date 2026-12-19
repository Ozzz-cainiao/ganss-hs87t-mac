# HS87T Studio

**在 Mac 上为 HELLO GANSS HS87T 改键、备份和编辑宏。** 提供原生 macOS 应用、单文件网页和独立只读工具。配置留在本机，板载改键生效后可以退出工具。

Native macOS configurator and offline WebHID editor for the **two-AA HS87T RGB, firmware V1.22**. USB configuration only. Chinese interface. Unofficial community project.

[下载发布版](https://github.com/Ozzz-cainiao/ganss-hs87t-mac/releases/latest) · [Studio 使用手册](studio/README.md) · [本地网页版](web/README.md) · [实测范围](TESTED.md) · [协议笔记](PROTOCOL.md)

> **先确认型号。** 目前只适配背面装两节五号电池、USB 产品名为 `HS 87T RGB` 的 V1.22。锂电版、其他固件或其他型号即使外观相似也不应尝试写入。不要为了使用本工具刷固件。

## 选一个入口

| 需求 | 使用方式 |
|---|---|
| 读写键盘、改键和恢复配置 | **HS87T Studio**，macOS 13 或更高版本。AppKit + WebKit + IOKit |
| 只看配置和备份 | **HS87T Reader**，macOS 12 或更高版本，独立只读应用 |
| 不授权浏览器，先编辑本地文件 | **HS87T-Studio.html**，打开后选「离线编辑」，也可载入 Studio 或 Reader 备份 |
| 浏览器直接读取 | 网页选「连接设备」，在支持 WebHID 的桌面 Chrome 或 Edge 选 `HS 87T RGB`。部分系统会拒绝打开接口，详见[实测限制](web/README.md) |

应用下载包包含 Apple 芯片和 Intel 架构，使用本地临时签名，没有 Apple Developer ID 签名或公证。macOS 可能阻止直接打开。建议审核源码后自行构建，参阅 [Apple 关于打开下载应用的说明](https://support.apple.com/zh-cn/102445)。无需关闭系统安全功能。

## 第一次配置

1. 用 USB 数据线连接一把键盘，将拨杆拨到中间的有线档。按住键盘本身的 **Fn + S** 切到 Mac 模式。不要同时使用多个配置工具。
2. 打开 Studio。预览不会访问键盘。需要时在「系统设置 → 隐私与安全性 → 输入监控」中仅允许你选用的应用，完全退出后重新打开。按键测试和录制宏只处理窗口内的输入。
3. 点击「读取键盘」。工具对七个区段各读取两次，共核对 5,184 字节。先在「配置与备份」查看初始备份，再编辑草稿。
4. 例如，选择「桌面切换 · F4 / F5」并套用模板。F4 发出 Control + ←，F5 发出 Control + →。也可以套用「交换 Win 与 Alt」，让空格两侧都是 Command、左 Win 作为 Option。
5. 「查看差异」确认范围后再写入。**读写期间请暂停输入、保持供电，不拔线、不休眠。** 写入前重新核对基准并备份，完成后逐字节回读。不需要保持应用运行。

主层五个改键在有线与 2.4G 输入下通过实测。Mac 侧的地球键、亮度与勿扰等映射需另行选择，见[设备偏好与撤销命令](studio/README.md)。使用接收器和蓝牙时不能配置板载区段。

宏库、Fn 层、灯效与逐键配色提供编辑功能，板载写入仍属实验性。多区段提交可能部分完成。遇到错误先停止，等操作结束后退出工具，重新接线并核对快照。备份覆盖已知区段，不包含整片固件。不要公开包含宏的备份或导出文件。

## 从源码构建

在已安装 Xcode 命令行工具的 Mac 上运行以下命令。应用本身不依赖 Node.js 或 Python。

```sh
git clone https://github.com/Ozzz-cainiao/ganss-hs87t-mac.git
cd ganss-hs87t-mac
./studio/build.sh
open "build/HS87T Studio.app"
```

可单独构建只读版或不依赖服务器的网页。离线测试还需要 Python 3.9+ 和 Node.js 18+。

```sh
./build.sh
python3 web/build.py
./test.sh
```

Reader 点击「读取配置」后，快照保存在 `~/Library/Application Support/HS87T Reader/`。运行 `python3 verify.py` 可核对最近一次 Reader 记录，也可传入包含 `manifest.json` 的快照目录。详见[验证方法](TESTED.md)及[HS87T 适配说明](studio/ADAPTATION.md)。

## 致谢

感谢 **[nmb0725 的 ganss-gm108-remap](https://github.com/nmb0725/ganss-gm108-remap)**。本项目参考了 GM108 的 [HID 传输层](https://github.com/nmb0725/ganss-gm108-remap/blob/aeb20518389c05d25aa5e9f75b48d931f3f3d655/app/main/hid-transport.js)、[协议实现](https://github.com/nmb0725/ganss-gm108-remap/blob/aeb20518389c05d25aa5e9f75b48d931f3f3d655/app/main/protocol.js)以及改键、宏和模板的交互思路。HS87T 使用单独核对的设备描述符、槽位、会话流程与读写边界。两个型号的命令参数不可直接互换。

保留[上游 MIT 许可及作者署名](GM108-LICENSE.txt)。网页连接流程参考了[迈从 M HUB](https://www.mchose.com.cn/#/connectDevice)。本项目独立开发，未附带厂商固件、驱动、品牌素材或个人配置。详见[来源与使用说明](NOTICE.md)。
