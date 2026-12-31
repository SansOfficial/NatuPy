# NatuPy 本地 3D 演示

在 macOS 上双击仓库根目录的「启动演示.command」。首次使用需要 Python 3.9+、Node.js 和 npm，脚本会按锁文件安装 Three.js。依赖装好后可离线运行。服务只监听本机，默认地址为 http://127.0.0.1:8765/ 。再次双击可打开已运行的演示。到启动它的终端按 Ctrl+C 退出。

其他平台可在本目录执行 `npm ci --ignore-scripts`，再运行 `python3 server.py --open`。端口被占用时可用 `python3 server.py --port 8766 --open`。

## 观察方法

选「急停」，打开「锁定胸廓」，用 0.5× 播放，再降低阻尼观察回弹。拖动时间轴会暂停，便于对比同一帧打开和关闭「网格形变」时的差别。空格键切换播放，拖动视图旋转，滚轮缩放。

四种动作使用程序生成的胸廓位置、转角和摆臂值。两侧各用一个 NatuPy SwayModel 实例，按 60 Hz 计算后在浏览器插值播放。图表是两侧 N3 相对胸廓的原始垂直位移，峰峰值为左侧最大值减最小值。锁定胸廓只固定曲面整体的位置和方向，显示开关不影响计算。急停从静止开始，记录至回弹趋稳或满 6 秒，极低阻尼下重播时可能仍有残余位移。

画面只显示灰色曲面。蓝色和青绿色分别代表模型左、右两侧，白心测点标出 N3。曲面的静态轮廓根据体积和 N3 参考位置近似构建，网格随相邻测点加权形变。支撑条件对应原库的四组计算系数。原库的验证范围见 [简体中文说明](../README.zh-CN.md)。

## 上一版素材来源

仓库中保留了上一版的运动员素材，当前页面不会加载它。

[runner.glb](runner.glb) 由 [Ara 3D](https://github.com/olatunde85/3d-gen) 0.34.0 在本地生成，使用 MakeHuman 的 CC0 素材。角色使用 Athletic woman 预设，年龄为 27 岁，搭配 ponytail01 和 female_sportsuit01。文件保留了走、跑、站立三段动作和眨眼、下颌、微笑表情。运行时只需本地文件。

跑步和步行使用 Ara 重定向的 CMU 动作捕捉片段。上一版演示移除动作中胸廓的整体变换，再应用 NatuPy 的输入轨迹，以免重复起伏。转体使用脊柱旋转，急停在跑步和站立之间混合。马尾摆动根据胸廓轨迹估算。

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. Motion data via cgspeed BVH conversion and Ara 3D. See the [asset credits and motion terms](https://github.com/olatunde85/3d-gen/blob/42984af36e8b64b4ae71109543b7748252ad484e/scripts/ASSETS_LICENSE.txt).
