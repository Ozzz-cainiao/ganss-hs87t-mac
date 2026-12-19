# HS87T Studio 网页版

在 [Releases](https://github.com/Ozzz-cainiao/ganss-hs87t-mac/releases/latest) 下载 `HS87T-Studio.html`，用桌面 Chrome 或 Edge 打开。无需安装扩展、启动服务器或登录账户。所有样式、脚本和键盘图都在单个 HTML 文件内。

## 连接设备

1. 仅连接一把两节 AA 电池的 HS87T RGB V1.22。使用 USB 数据线和中间有线档，切到 Mac 模式。暂停其他键盘工具的读写。
2. 点击「连接设备」，在浏览器的设备选择框选中 **HS 87T RGB**，点击「连接」。网页检查产品名、厂商号、产品号、用途和 64 字节 Feature Report。设备信息里的版本不符时停止。
3. 接口可用时，网页读取并核对七个区段，读取后关闭设备接口。页面显示的是该次快照，切换连接方式后请重新读取。网页没有自动重连、全局输入监听、固件更新或直接写入指令。

**能在列表看见键盘不代表能打开接口。** 这款键盘的配置报告和键盘输入共用接口。在测试用的 Mac 上，Chrome 可以选中设备，但系统拒绝了输入监控访问，导致 `NotAllowedError`。选择离线编辑不需要给浏览器新增系统权限。无需更改浏览器安全开关。参考 [Chrome 的 WebHID 说明](https://developer.chrome.com/docs/capabilities/hid) 和 [Chromium 对键盘 Feature Report 的处理](https://chromium.googlesource.com/chromium/src/+/main/services/device/public/cpp/hid/hid_report_utils.cc)。

## 从备份编辑

- 在开始页选择「导入 JSON」，打开原生 Studio 导出的配置。或点「打开备份」，只选一次 `before`、`after` 或 Reader 的快照目录。文件夹选择器可能显示「上传」，当前页面仅在本地解析指定的八个文件，网络连接已由页面的内容安全策略禁用。
- 选中键帽，设置动作后应用到草稿。也可以录制宏、预览灯效和测试按键。录制和测试限当前页面，切走后会停止。不要输入密码。系统保留的快捷键可能传不到浏览器。
- 点「查看差异」，再点「导出草稿」。要应用到硬件，在原生 [HS87T Studio](../studio/README.md) 中重新读取同一把键盘，导入 JSON，确认差异后写入。只从空白布局开始的草稿使用独立预览格式，不能覆盖真实配置。
- 手动保存的配置档会留在浏览器本地存储中，清理浏览数据或移动文件后可能无法找回。重要配置请导出留存。备份可能含宏，请勿分享给第三方。

在仓库根目录执行 `python3 web/build.py` 可生成 `build/HS87T-Studio.html`。也可直接打开 `web/index.html`，保留源码目录结构。需要将快照转换为单个 JSON 文件时，执行以下命令。目标文件必须尚不存在。

```sh
python3 web/export.py "/path/to/session/before" "$HOME/HS87T-Web.json"
```

## 验证边界

`node tests/web.cjs` 使用合成数据核对请求、长度、应答、设备标识、双读一致性、断线处理和文件夹导入。完整读取预计有 29 次 Feature SET 和 177 次 Feature GET，SET 用于发送只读查询。网页的真实硬件读取仍需在允许访问的环境验证。经由网页直接写入尚未开放。
