# HaruMusic

HaruMusic 是基于 [AlgerMusicPlayer](https://github.com/algerkong/AlgerMusicPlayer) 二次开发的音乐播放器。本分支包含 Windows 桌面应用和 Capacitor Android 工程。

首页部分按钮试用第三方 Vue 组件库 [boardui-vue](https://github.com/nilptr/board-ui-vue)，它基于 BoardUI 免费版设计规范；相关许可见该依赖及其上游声明。

## 本地开发

需要 Node.js 22.12 或更高版本和 npm。在仓库根目录运行：

```powershell
npm install
npm run dev
```

构建 Windows x64 安装包：

```powershell
npm run build
npx electron-builder --win --x64 --publish never
```

Windows 安装版通过本仓库正式 Release 的 `latest.yml` 检查更新。下载和安装需用户确认。构建不会自动发布。安装包及更新元数据的校验方式见 `.github/workflows/build.yml`。

Android 在安装 JDK 21、Android SDK 36 及项目所需的 NDK 和 CMake 后运行 `npm run build:android`，默认生成 arm64 调试包。签名、更新通道和真机验收见 [Android 发布说明](docs/android-release.md)。推送到 `harumusic` 或 `main` 可能触发 Nightly 发布，审查期间请使用其他分支。

原始版权和许可声明见 [LICENSE](LICENSE)。上游 README 另有学习交流及禁止商用声明，分发前请核对其适用条件、依赖许可和相关内容授权。
