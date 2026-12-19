# 兼容性与实测范围

实机为一把 HELLO GANSS HS87T RGB 干电池版 V1.22，Apple 芯片 Mac。以下记录汇总开发过程，不包含机器标识、私人路径、宏数据或备份。发布构建经过离线测试，未对每个版本重复全部硬件写入。

| 项目 | 已确认 | 限制 |
|---|---|---|
| USB 有线读取 | 七段共 5,184 字节，每段双读并核对设备返回的字节和。修正读取流程后可继续打字 | 仅适用于已核对的干电池版。见[读取笔记](PROTOCOL.md) |
| 主层板载键位 | 写入 F4、F5 后独立读取一致。另一次写入左 Win 和两侧 Alt，回读仅预期字节变化，拔插后生效 | 其余所有实体键未逐个写入验证 |
| 2.4G | 以上五个板载按键和普通输入有效。接收器重新接入后两接口均加载 11 条可选 Mac 映射 | F7 至 F10 只核对系统表，未逐一实测。接收器没有对应的 64 字节配置接口 |
| 原生应用扩展区 | 宏、Fn 层、灯光和参数的模拟读写、保护范围和故障分支通过测试 | 未在实机逐项写入。灯效预览仅供参考 |
| 网页 | 本地 Chrome 能列出并选中键盘，支持离线配置 | macOS 拒绝 Chrome 的输入监控访问时，打开设备返回 NotAllowedError。浏览器实际双读未通过实机验证 |
| 其他 | 已构建 arm64 和 x86_64 通用程序 | 未在 Intel Mac、Windows、蓝牙或其他固件上验证 |

## 校验自己的备份

在仓库根目录运行以下命令，将路径替换为自己的目录。所有命令只检查文件，不能通过验证时请保留备份并检查型号。

```sh
python3 verify.py "/path/to/session/before"
python3 studio/backup.py "/path/to/first" "/path/to/second" "/path/to/new-archive"
```

第二条为可选封存步骤，要求两次独立快照的七个区段逐字节一致。它和 Studio 自动保存的初始快照相互独立。以下两项用于复现特定改键实验。第一条假设原主层为空，仅套用桌面模板。第二条假设前一份快照已有桌面模板，仅新增三个修饰键。

```sh
python3 studio/verify_spaces.py "/path/to/session" --archive "/path/to/new-archive" --independent "/path/to/fresh-read"
python3 studio/verify_modifiers.py "/path/to/next-session" --source "/path/to/session/after"
```

`./test.sh` 使用合成数据，不请求键盘权限或连接实体设备。问题反馈请附型号、供电版本、固件版本、系统与浏览器版本、操作阶段和报错。请不要上传原始快照、整个配置 JSON 或录制的按键。
