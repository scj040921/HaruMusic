# HaruMusic Android 动效与播放验收

## 适用范围

HaruMusic 的专辑、播放页和音源面板共用一个 Capacitor Activity。应用内部转场使用 WebView 的元素坐标和原生返回手势事件。参考[金标联盟开放能力](https://www.itgsa.com/home/union/openness)和 [SharedViewKit 公开示例](https://gitee.com/itgsa_sharedviewkit/SharedViewDemo)的返回落点、圆角、取消和降级语义。本次没有集成跨 Activity 的 SharedViewKit，也没有取得金标认证。

| 场景                       | 验收行为                                                                     | 自动化脚本                         |
| -------------------------- | ---------------------------------------------------------------------------- | ---------------------------------- |
| 专辑封面移动、滚出视口     | 更新落点，目标消失时就地淡出并移除临时图层                                   | android-source-recovery.mjs        |
| 音源面板预测返回           | 随手势预览，取消后复位，确认只关顶层。尺寸变化后的旧手势不能关掉新界面       | android-source-recovery.mjs        |
| 减少动态效果               | 保留返回功能，跳过缩放预览                                                   | android-source-recovery.mjs        |
| 播放页打开、收起和中途反向 | 封面宽度和展开进度一致，复用播放页，过期封面请求不能覆盖新歌                 | e2e/android-player-motion.mjs      |
| 底栏、下载、队列和设置     | 拖动可中断，返回按层级处理，窄屏不溢出                                       | e2e/android-ui-downloads-smoke.mjs |
| 接口拒绝、备用音源恢复     | 单行摘要不遮住曲目，展开可查看拒绝原因，重试成功后提示消失且音频时钟继续推进 | android-source-recovery.mjs        |

## 复测

在仓库根目录运行。需要 Playwright 与 Edge，可通过 `PLAYWRIGHT_MODULE` 指定本机 Playwright 的模块 URL。开发环境须已启动 Android 模式的渲染进程，`LYRIC_TEST_URL` 指向它的地址。

```powershell
npm test -- --silent
npm run typecheck
npm run test:android-api-smoke
node scripts/android-source-recovery.mjs
node scripts/e2e/android-player-motion.mjs
node scripts/e2e/android-ui-downloads-smoke.mjs
node scripts/e2e/mobile-lyrics-smoke.mjs
```

另可单独验证 APK 内的渲染资源。测试使用模拟的 Capacitor 桥、拒绝响应、备用音源和本地 WAV 数据。开发环境模式会额外检查 35 个插件的导入和重载。

```powershell
$env:ANDROID_TEST_APK = 'artifacts/android/HaruMusic-0.1.23-rc.1-android-release.apk'
try { node scripts/android-source-recovery.mjs }
finally { Remove-Item Env:ANDROID_TEST_APK }
```

## 0.1.23-rc.1 本地采样

在 Windows 无界面 Edge 中加载签名 APK 内的界面和 180 行模拟 LRC，模拟接口拒绝后恢复播放，再通过迷你播放器打开和关闭两次。各阶段相邻回调的最大时间间隔依次为 31、9、22、7 毫秒。开发服务器上相同操作的一次结果是 32、10、11、9 毫秒。

另一个逐字歌词压力脚本在页面刚启动时直接打开 180 行歌词，首次打开的最大间隔在普通速度下为 74 毫秒，模拟两倍 CPU 降速时为 75 毫秒。它与上述用例的进入时机、加载方式和歌词类型不同。首次打开仍有长帧风险。采样按 requestAnimationFrame 记录，不能用于推断安卓屏幕实际呈现的帧数。

## 真机待验收

[金标应用性能标准](https://www.itgsa.com/doc/6336331170120704)的完整文件需要登录下载。以上行为检查无法判断设备掉帧率或认证是否达标。取得适用版本后，需按其机型、刷新率和采样规则记录冷启动、连续开合、滑动列表、前后台切换、系统返回取消及弱网切歌的帧时间、长帧和首声时延，保留设备、系统版本、WebView 版本和测量记录。真实在线播放还取决于当前账号及来源能否返回可播放的音轨。
