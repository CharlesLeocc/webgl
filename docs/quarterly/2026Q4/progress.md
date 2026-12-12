# 2026Q4 学习进度

学习路线见[季度计划](plan.md)。

**当前：第 1 至 7 周学习已完成，第 8 周待开始。** 第 7 周通过内置矩阵、场景图矩阵链与材质输出差异排错问答；Demo 为引导实现，未单独验收代码实现。

| 完成了什么 | 如何验证 | 证据链接 | 还差什么 |
|---|---|---|---|
| 第 1 周：完成两道绘制预测 | 学习者回答片元颜色来自顶点颜色插值，调节亮度只改颜色、不需要重传顶点 | [预测题与实验说明](../../../projects/webgl-lab/experiments/pipeline-check/README.md) | 无 |
| 第 1 周：独立实现亮度交互三角形 | 学习者确认独立完成渲染闭环，并通过亮度预测与 uniform 设置顺序问答。参考 Demo 的 Chrome WebGL 像素读回结果为：亮度 `1.0`、`0.5`、`0.0` 时中心 RGB 分别为 `(115, 70, 71)`、`(57, 35, 35)`、`(0, 0, 0)`，背景未变；两次调节未增加顶点上传，始终共上传 1 次 | [Day6-7 整合与盲写](../../../Week1/Day6-7/index.html)、[盲写清单与薄弱点记录](../../../Week1/Day6-7/盲写清单与薄弱点记录.md)、[参考 Demo](../../../projects/webgl-lab/experiments/pipeline-check/index.html) | 无 |
| 第 1 周：通过交错缓冲布局换序题 | 在纸面推导中，给定 `[r, g, b, x, y]`，学习者正确算出两个 stride 都是 20 字节，位置 offset 为 12 字节、颜色 offset 为 0 | [实验源码](../../../projects/webgl-lab/experiments/pipeline-check/main.js) | 无 |
| 第 1 周：通过光栅化与亮度的对照题 | 学习者判断三个顶点同色时插值结果相同，并正确预测亮度为 `0` 时仍生成片元、画面显示黑色三角形 | [实验说明](../../../projects/webgl-lab/experiments/pipeline-check/README.md)、[着色器源码](../../../projects/webgl-lab/experiments/pipeline-check/main.js) | 无 |
| 第 1 周：通过 uniform 与绘制顺序的排错迁移题 | 在同一个程序连续绘制两个三角形的口头推演中，正确指出两次绘制都会使用 `0.5`，并将第二次 uniform 设置移到两次绘制之间 | [Demo 中设置后再绘制的源码](../../../projects/webgl-lab/experiments/pipeline-check/main.js) | 无 |
| 第 1 周：完成渲染数据流学习 | 学习者口述了主要顺序，经讲解补齐光栅化确定覆盖范围、片元着色器将插值颜色乘以亮度，随后确认已掌握 | [实验讲解](../../../projects/webgl-lab/experiments/pipeline-check/README.md) | 无 |
| 第 2 周：完成向量光照 Demo（引导实现） | Chrome WebGL 像素读回：法线朝 `+Z` 时，指向光源的方向角 `0°`、`60°`、`90°`、`180°` 对应漫反射系数 `1`、`0.5`、`0`、`0`；保持 `180°` 并交换 B、C，法线反转，漫反射系数恢复为 `1` | [实验](../../../projects/webgl-lab/experiments/vector-light/index.html)、[源码](../../../projects/webgl-lab/experiments/vector-light/main.js)、[已有 GLSL 函数练习](../../../Week3/Day2/index.html) | 未验收代码独立实现 |
| 第 2 周：完成方向光明暗对照 | 学习者正确预测 `0°` 最亮、`90°` 与 `180°` 都为黑色；经讨论区分了方向光与点光源，并说明交换顶点顺序后为什么原来背向的一侧可受光 | [向量光照实验](../../../projects/webgl-lab/experiments/vector-light/index.html) | 无 |
| 第 2 周：理解右手定则与叉积方向 | 结合 3D 动画区分了固定坐标轴与拇指所指的叉积结果；学习者确认已理解交换两条边的顺序会翻转法线 | [三维右手动画](../../../projects/webgl-lab/experiments/vector-light/right-hand-3d.html) | 无 |
| 第 2 周：通过归一化对照题 | 将三角形的一条边长度加倍，学习者正确判断原始点积从 `2` 变 `4`，归一化后漫反射亮度不变 | [光照实验源码](../../../projects/webgl-lab/experiments/vector-light/main.js) | 无 |
| 第 2 周：通过坐标基换算题 | 已知物体局部 `+Z` 对应世界 `+X`，学习者正确将世界光源方向 `(1, 0, 0)` 写成局部方向 `(0, 0, 1)` | [光照实验源码](../../../projects/webgl-lab/experiments/vector-light/main.js)（同一坐标空间中的点积示例） | 无 |
| 第 2 周：通过倾斜三角形综合推导 | 学习者正确从两条边求得法线 `(0, -1, 1)`，算出长度 `sqrt(2)`，归一化后与 `+Z` 方向做点积并截取非负值，得到漫反射系数 `sqrt(2)/2` | [光照实验源码](../../../projects/webgl-lab/experiments/vector-light/main.js)（同一计算流程） | 无 |
| 第 3 周：完成 3D 矩阵顺序对照 Demo（引导实现） | 在 Chrome 的桌面与窄屏视口验证：默认参数下两种顺序的中心分别为 `(1, 0, 0)`、`(0, 1, 0)`，画面位置不同；只改局部缩放时形状变化但中心不变；取消平移时中心重合 | [矩阵顺序实验](../../../projects/webgl-lab/experiments/matrix-order/index.html)、[矩阵实现](../../../projects/webgl-lab/experiments/matrix-order/main.js)、[已有 2D 变换练习](../../../Week2/Day5/index.html) | 未单独验收代码实现 |
| 第 3 周：通过平移与旋转的矩阵顺序题 | 学习者判断平移为 `0` 时两边中心和朝向均相同，并正确用 `R × T × p` 表示先平移再旋转 | [矩阵顺序实验](../../../projects/webgl-lab/experiments/matrix-order/index.html) | 无 |
| 第 3 周：通过缩放与平移顺序题 | 对点 `(1, 0, 0)`，学习者正确算出先沿 X 缩放两倍再平移得到 `(3, 0, 0)`，先平移再缩放得到 `(4, 0, 0)` | [平移、缩放和矩阵乘法源码](../../../projects/webgl-lab/experiments/matrix-order/main.js)（两种顺序为纸面推演） | 无 |
| 第 3 周：通过三种变换的综合推导 | 学习者正确写出列向量表达式 `T × R × S × p`，并按缩放、旋转、平移将 `(1, 0, 0)` 依次变换为 `(2, 0, 0)`、`(0, 2, 0)`、`(1, 2, 0)` | [组合变换源码](../../../projects/webgl-lab/experiments/matrix-order/main.js)（同一组合顺序） | 无 |
| 第 4 周：完成相机与投影对照 Demo（引导实现） | Chrome 桌面与窄屏像素读回：透视下远处立方体更窄，正交下等宽；移动相机后视空间 Z 和透视裁剪坐标的 `w` 随之改变；远裁剪面穿过远处立方体中心时仍有像素，继续拉近后只剩近处立方体 | [相机投影实验](../../../projects/webgl-lab/experiments/camera-projection/index.html)、[矩阵与着色器源码](../../../projects/webgl-lab/experiments/camera-projection/main.js) | 未单独验收代码实现 |
| 第 4 周：通过透视与正交投影预测题 | 学习者正确判断透视下近处立方体更大，正交下两个等大的立方体看起来同样大 | [相机投影实验](../../../projects/webgl-lab/experiments/camera-projection/index.html) | 无 |
| 第 4 周：通过相机移动预测题 | 相机从世界 `Z = 4` 移到 `Z = 5` 时，学习者正确预测青色立方体中心的视空间 `Z` 变为 `-8`，透视下看起来更小；正确判断只有视图矩阵 `V` 需要更新 | [相机与投影实现](../../../projects/webgl-lab/experiments/camera-projection/main.js) | 无 |
| 第 4 周：区分裁剪范围与物体中心 | 学习者指出裁剪取决于物体实际占据的范围，而非只看中心点；经讲解后正确复述先裁剪再做透视除法 | [远裁剪面对照实验](../../../projects/webgl-lab/experiments/camera-projection/index.html) | 无 |
| 第 4 周：通过 MVP 与坐标空间综合推导 | 学习者用 `P × V × M` 串起局部、世界、视图和齐次裁剪坐标，正确算出示例的世界坐标 `(4, 0, 0)` 和视空间坐标 `(4, 0, -4)`，并说明裁剪、透视除法、视口映射的顺序；在排错题中正确识别 `gl_Position` 需要裁剪坐标，修正写法经讲解确认 | [坐标读数与着色器实现](../../../projects/webgl-lab/experiments/camera-projection/main.js) | 无 |
| 第 5 周：完成表面着色与法线矩阵对照 Demo（引导实现） | Chrome 桌面与窄屏像素读回验证三个着色开关；Y 缩放为 `1` 时两侧结果相同，Y 缩放为 `2`、光源方向角为 `30°` 时，直接变换与逆转置变换的漫反射系数分别为 `0.00` 和 `0.55`，画面明暗与读数一致 | [表面着色实验](../../../projects/webgl-lab/experiments/surface-shading/index.html)、[着色器与法线变换源码](../../../projects/webgl-lab/experiments/surface-shading/main.js) | 未单独验收代码实现 |
| 第 5 周：通过纹理与高光开关预测题 | 学习者正确判断关闭纹理只会移除棋盘格、保留高光；关闭高光只会移除亮斑、保留棋盘格 | [表面着色实验](../../../projects/webgl-lab/experiments/surface-shading/index.html) | 无 |
| 第 5 周：通过漫反射开关预测题 | 学习者正确判断只关闭漫反射时，基础补光让棋盘格仍可见，高光仍保留 | [片元着色器源码](../../../projects/webgl-lab/experiments/surface-shading/main.js) | 无 |
| 第 5 周：通过非均匀缩放的法线正交题 | 给定缩放后的切线 `(0, 3, 1)`，学习者正确求出法线的 Y 分量应为 `-1/3`（Z 分量固定为 `1`），使点积为 `0` | [法线变换对照源码](../../../projects/webgl-lab/experiments/surface-shading/main.js) | 无 |
| 第 5 周：通过法线变换排错题 | 学习者提出用变换后表面切向量与待检查法向量的点积判断是否垂直，并用原法线乘线性部分的逆转置求出新法线 | [切平面与向量演示](../../../projects/webgl-lab/experiments/surface-shading/index.html#plane-demo) | 排错为口头推演，未单独验收实机操作 |
| 第 6 周：完成帧缓冲后处理与程序化动画 Demo（引导实现） | Chrome 桌面与窄屏像素读回：第二遍绘制后左半保留原始颜色、右半反色加暗角，连续多帧读数不同证明程序化动画随时间变化；调试中发现并修复顶点与片元着色器同名 uniform 精度不一致导致的链接失败 | [两遍渲染实验](../../../projects/webgl-lab/experiments/framebuffer-post/index.html)、[多 Pass 源码](../../../projects/webgl-lab/experiments/framebuffer-post/main.js) | 未单独验收代码实现 |
| 第 6 周：通过多 Pass 数据流预测题 | 学习者正确判断第二遍不会重新计算扇形顶点与动画，两遍之间传递的只是纹理中的像素颜色数据，画面模糊源于低分辨率纹理被放大 | [多 Pass 源码](../../../projects/webgl-lab/experiments/framebuffer-post/main.js) | 无 |
| 第 6 周：通过多 Pass 成本分析题 | 学习者正确算出每帧写入量为两遍像素面积之和，离屏纹理约占 `320×200×4 = 256000` 字节；指出帧缓冲切换、绘制调用与纹理采样也是成本，并说明半分辨率纹理面积是画布的四分之一，升回全分辨率时写入量与显存约增至四倍 | [多 Pass 源码](../../../projects/webgl-lab/experiments/framebuffer-post/main.js) | 无 |
| 第 6 周：通过程序化动画问答题 | 学习者指出运动唯一随时间变化的输入是 `u_time`，固定时间后画面静止；并对比了无状态的 `位置 = f(时间)` 与依赖历史的累加位移，说明前者漏帧不影响状态，还主动提出 `速度 × 实际时间差` 的改进方向 | [程序化动画顶点着色器](../../../projects/webgl-lab/experiments/framebuffer-post/main.js) | 无 |
| 第 7 周：完成 Three.js 场景迁移对照 Demo（引导实现） | 将第 4 周立方体场景迁移到固定版本 `three@0.187.0`（浏览器 ES Module、import map、含 `three.core.js` 拆分文件）；Chrome 桌面与窄屏像素读回：内置 Lambert 材质立方体呈橙色 `(255,159,70)` 与青色 `(64,201,240)`，手写 `ShaderMaterial` 切换后同样渲染，视空间 Z 读数 `-7.00` 与第 4 周手算一致；调试中发现新版构建拆分为 `three.module.js` + `three.core.js` 两个文件，缺一会静默加载失败 | [迁移实验](../../../projects/threejs-lab/experiments/scene-migration/index.html)、[场景与手写着色器源码](../../../projects/threejs-lab/experiments/scene-migration/main.js)、[固定版本库文件](../../../projects/threejs-lab/vendor/three-0.187.0/three.module.js) | 未单独验收代码实现 |
| 第 7 周：通过内置矩阵与方向向量问答题 | 学习者正确对应 `modelViewMatrix = V×M`、`projectionMatrix = P`、`normalMatrix` 为视空间逆转置矩阵，指出声明由 ShaderMaterial 自动补充、数值在 `render()` 时逐物体上传；正确解释相机无旋转时方向向量在世界系与视系数值相同（平移不影响 `w=0` 的方向），并给出相机旋转时用 `transformDirection(camera.matrixWorldInverse)` 变换光源方向的正确写法 | [手写着色器与光源更新源码](../../../projects/threejs-lab/experiments/scene-migration/main.js) | 无 |
| 第 7 周：通过场景图矩阵链推导题 | 学习者正确预测青色立方体改为橙色子节点后会随父节点公转且保持自转，并指出 `position` 语义变为父节点局部坐标、即使未旋转世界位置也已变为 `(0, 0, -3)`；正确写出 `modelViewMatrix = V × M_orange × M_cyan` 与递归规则 `M_world,子 = M_world,父 × M_local,子`，说明手写时代需每帧自行完成这些乘法再上传 | [场景与动画源码](../../../projects/threejs-lab/experiments/scene-migration/main.js)（父子改为纸面推演） | 无 |
| 第 7 周：通过材质输出差异排错题 | 学习者指出 Lambert 无高光项、补光与灯光强度不同，仅凭「更亮泛白」无法归因；给出冻结动画相机、逐步加入 `tonemapping_fragment` 与 `colorspace_fragment` 隔离贡献的验证设计，并正确判断 linear→sRGB 会提亮中间调、缺转换应偏暗而非偏亮，输出顺序为先色调映射再色彩空间转换 | [手写着色器源码](../../../projects/threejs-lab/experiments/scene-migration/main.js)（实验设计为纸面方案，未实机执行） | 验证方案未实机执行 |
