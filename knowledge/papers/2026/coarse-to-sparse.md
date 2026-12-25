---
contentType: paper
domains: ["多模态学习与生成/图像与视频生成"]
title: "Coarse-to-Sparse Diffusion for Efficient Image and Video Generation"
shortName: "C2S Diffusion"
aliases: ["Coarse-to-Sparse Diffusion", "C2S", "C2S Diffusion"]
readingDepth: deep
year: 2026
categories: ["多模态学习与生成/图像与视频生成"]
summaryZh: "从 latent 功率谱闭式推导时空 coarse 分辨率日程与稀疏注意力窗口，仅两个超参数、训练无关地加速图像/视频扩散去噪，并扩展到后训练、预训练与世界动作模型。"
status: untracked
rating: 0
authors: ["Howard Xiao", "Weiwei Wu", "Gordon Wetzstein"]
venue: "arXiv preprint（2026-12-07，v1；截至 2026-12-25 未核实正式录用）"
tags: ["Diffusion Transformer", "Inference Acceleration", "Sparse Attention", "Progressive Resolution", "Power Spectrum", "Flow Matching", "World-Action Models", "Post-training"]
links:
  arxiv: "https://arxiv.org/abs/2612.10446"
  pdf: "https://arxiv.org/pdf/2612.10446"
  project: "https://weiweiwu007.github.io/c2s/"
comparison:
  objective: "训练无关地降低高分辨率图像与长视频扩散去噪的 token 及注意力计算，同时保持生成质量"
  training: "推理时按功率谱改变每步分辨率与注意力窗口；可选 post-training 或 pre-training 使用同一日程与逐频速度目标"
  signal: "式 (5)(7) 的 coarse 激活/分辨率日程与式 (10)(12) 的 Wiener 不确定度/窗口日程；训练时式 (13) 的频率级速度回归"
  evidence: "作者报告 4K 图像去噪 12.8×/8.2×、720p/960p 视频 3.9×/7.6×；叠加蒸馏达 86.6×/57.5×；LingBot-VA 在 RoboMME 为 31.4% vs 30.5%、2.5× 更快、少 32% memory tokens"
  limitation: "平均功率谱全样本共享、非逐内容自适应；预训练仅到 57M 参数图像模型；去噪计时不含文本编码/VAE 解码；截至 2026-12-25 代码未发布"
catalogTitleZh: "C2S Diffusion：用功率谱安排分辨率与稀疏注意力"
---

# Coarse-to-Sparse Diffusion：用数据功率谱决定“每一步看多细、看多远”

*Howard Xiao、Weiwei Wu、Gordon Wetzstein · Stanford University · arXiv:2612.10446v1（2026-12-07 提交）*

> **文献与证据状态**：2026-12-25 对照 [arXiv 原文](https://arxiv.org/abs/2612.10446)、[PDF](https://arxiv.org/pdf/2612.10446)、[HTML 版](https://arxiv.org/html/2612.10446v1) 及[项目主页](https://weiweiwu007.github.io/c2s/) 核验了摘要、§3–§6、附录 A–C 与主要表格。论文为单版本 v1；截至核验日项目页仍显示 “Code soon”，未找到公开官方实现或独立复现。下文严格区分**作者报告的原论文结果**、**方便理解的推导/教学例子**和**本知识库的分析判断**；自绘 SVG 为教学性重绘，不是原论文原图或实验曲线。

## 一、一句话概括

**C2S（Coarse-to-Sparse Diffusion）不修改扩散 Transformer 的权重和架构，而是从数据 latent 的功率谱出发，用闭式公式决定每个去噪时刻“需要多高的时空分辨率”和“注意力窗口需要覆盖多大范围”：早期用粗分辨率降低 token 数，后期分辨率升到全尺寸时用局部注意力窗口控制 $O(N^2)$ 的开销。**

它只有两个按模型调节的超参数——coarse 日程的误差容限 $\delta$ 与 sparse 日程的不确定度阈值 $\eta$，功率谱系数 $A,\beta$ 由数据直接拟合。作者报告的突出结果是：在单张 NVIDIA B200 上，图像 4K 生成的**去噪循环**加速 **12.8×（Ideogram 4）** 与 **8.2×（FLUX 3 Image Klein Base）**，视频 720p / 960p 分别加速 **3.9× / 7.6×（WAN 2.2 A14B）**，并在多数质量指标上匹配或略高于 Full-Dense；与少步蒸馏叠加可达 **86.6× / 57.5×**（相对未蒸馏基座的总去噪加速）。它也支持用同一日程做 post-training 与 pre-training，并用于世界动作模型 LingBot-VA。

需要先记住边界：这些是**作者在特定模型、数据、prompt 集与单卡计时协议下的结果**；“训练无关”“不改架构”不等于“任何模型可直接套用”——功率谱要从同域 latent 拟合，$(\delta,\eta)$ 也需按模型在验证 prompt 上选择。

## 二、核心概念：读这篇论文真正需要的八组知识

| 概念 | 通俗理解 | 在本文中的具体作用 |
|---|---|---|
| Flow Matching 扩散路径 | 从噪声 $\epsilon$ 沿线性路径走到数据 $x_0$，网络学速度场 | 原论文用 $x_t=(1-t)x_0+t\epsilon$（$t:1\to0$）；C2S 把同一去噪过程放进频域分析 |
| DiT 的 $N^2$ 与 $ND^2$ 两项 | token 数 $N$ 变大时，自注意力二次增长，MLP/投影也线性增长 | 说明只做“降分辨率”或只做“稀疏注意力”各只解决一项；C2S 要同时处理两项 |
| 功率律频谱 | 自然图像/视频 latent 的能量随频率增加按幂律下降 | $P_\omega=A|\omega|^{-\beta}$ 是整个日程的闭式依据；空间与时间谱分开拟合 |
| Coarse 分辨率日程 | 先低分辨率去噪，随后逐步提高分辨率 | 由激活时刻 $t_\omega$ 和 Nyquist 上限决定每一步最少需要多少 token；共同决定 $N(t)$ |
| 激活时刻 $t_\omega$ | 某频率从“被噪声淹没”转为“需要被表示”的时间点 | 低频功率高、更早激活；当前激活的最高频率 $\omega_{\max}(t)$ 决定分辨率下限 |
| Wiener 滤波与后验不确定度 | 在给定观测和高斯先验下，估计每个频率还剩多少不确定 | 推导“最高已分辨频率” $\omega_\eta(t)$，进而给出注意力窗口 $a(t)$ |
| Sparse 注意力窗口 | 每个 token 只与附近一定范围内的 token 做注意力 | 在保持分辨率后压住注意力二次项；图像用 1D 窗口，视频/动作模型用 3D 邻域窗口 |
| 逐频训练目标 | 每个频率从自己的“可用时刻” $\tau_\omega$ 开始回归速度 | 让 post-training / pre-training 也使用 coarse+sparse 日程；不再要求预定义分辨率档位 |

**两个容易混淆的点**：

1. 这里的 **Coarse** 指“分辨率从粗到细”，**Sparse** 指“注意力从全图到局部窗口”，不是指把注意力矩阵从 coarse 到 sparse 的两种稀疏模式。
2. 论文说的“只有两个超参数”是指 $(\delta,\eta)$；$A,\beta$ 不是凭经验调的，而是从 clean latent 的功率谱做最小二乘拟合得到，但**它们随 VAE/数据域而变**，并非跨模型通用常数。

## 三、研究脉络与相关工作：C2S 继承了什么，又往前走了哪一步？

围绕“扩散/DiT 推理太贵”已有几条不同路线。C2S 的位置不是发明一个全新的网络，而是把“频谱驱动的分辨率日程”和“频谱驱动的注意力局部化”统一到同一个闭式框架中。

| 路线 | 已有做法 | 主要局限 | C2S 的继承与变化 |
|---|---|---|---|
| **减少去噪步数 / 快速求解器** | 用更少步数或蒸馏学生模型直接降低迭代次数 | 步数太少时质量下降；少量步数蒸馏本身成本高 | 把加速放在“每一步算多少 token、看多大范围”的正交轴上，可与少步蒸馏叠加 |
| **渐进分辨率** | 早期在低分辨率去噪，最后回到全分辨率 | 不少方法依赖专门架构/训练，或启发式分辨率日程、额外学习模块；全分辨率后仍付全部注意力成本 | 继承 SPEED 的谱驱动分辨率思想，但把空间与时间分开处理、共享一个 $\delta$，并用支持尺度集合取代固定档位；再配对 sparse 日程 |
| **高效注意力** | 稀疏/线性/窗口注意力、内容自适应路由、特征缓存等 | 很多方法需要训练或修改架构；训练无关方法常用手工/启发式模式；只看注意力项，不降 $N$ | 从 Wiener 后验闭式推出窗口随 $t$ 和当前分辨率 $G(t)$ 变化，不依赖定制内核；同时降低早期 $N$ |
| **联合调度（如 Jenga）** | 同时做渐进分辨率与注意力裁剪，但日程多为启发式且配自定义 kernel | 通用性与调度原则不足；自定义实现可能限制可复现性 | 用功率谱和两个阈值统一产生时空日程；使用现有 FlashAttention / NATTEN 内核 |
| **正交加速** | 少步蒸馏、特征缓存、量化等 | 与调度方法正交，但组合时可能有交互 | 直接叠加，例如在蒸馏模型上再加 C2S 可达 86.6× / 57.5×；与 TeaCache/MagCache/SeaCache 叠加也有收益 |

更具体地说：

- **SPEED** 已经提出用功率谱与阈值 $\delta$ 推导分辨率切换时刻；C2S 的附录 A.2 证明：当时间尺度固定为 1、空间只允许预定义档位时，式 (7) 会退化为 SPEED 的切换时刻。也就是说 C2S 是 SPEED 分辨率日程的时空推广，并额外加入 sparse 日程。
- **DiTFastAttn / AReA / SVG2 / RadialAttention** 代表训练无关的注意力加速路线；C2S 的区别在于窗口不是手工设定或从少量配置启发式搜索，而是与当前噪声水平、功率律指数 $\beta$ 和分辨率 $G(t)$ 联动。
- **“频谱自回归”直觉**（扩散早期先确定低频结构，后期逐步补高频细节）是全文出发点；C2S 把它从定性观察变成可计算的两个 schedule。

## 四、问题与动机：为什么 Full-Dense 在 4K 和长视频上特别贵？

考虑一个具体的失败场景：用 DiT 生成一张 **4096×4096 图像**。若默认 patch 产生 **65,536 个 token**，宽度 $D=4608$，每个 Transformer block 的主要矩阵乘算力近似为

$$
\mathrm{FLOPs}_{\mathrm{block}}\approx \underbrace{4N^2D}_{\text{self-attention}}+\underbrace{24ND^2}_{\text{projections and MLP}},
$$

其中每 token 之间的注意力对数是 $O(N^2)$，而 MLP/投影随 $N$ 线性增长。两者随 $N$ 的变化不同：当 $N<6D$ 时第二项更重，当 $N>6D$ 时第一项逐渐主导。生成 **5 秒、16 FPS、720p 的 81 帧视频**时，WAN 2.2 A14B 的 token 数可达 75,600，此时自注意力项已经是主导开销。

Full-Dense 的问题不是“注意力实现不够快”，而是**每一步都在用最终 token 数做全连接注意力**：

- 去噪最开始，$x_1$ 几乎是纯噪声，高频细节还不存在；仍用 4K 全尺寸 token 和全图注意力，大部分计算花在尚未出现的信息上。
- 去噪后段，$x_t$ 才逐渐出现高频局部细节；此时 token 数确实需要变大，但每个 token 真正需要交互的范围却是局部的。

所以 C2S 同时问两个问题：

1. **在时刻 $t$，哪些频率已经“非表示不可”？**（决定分辨率，进而决定 token 数 $N(t)$ 与第二项）
2. **在时刻 $t$，每个 token 真正需要看多远的邻域？**（决定注意力窗口，进而决定第一项）

**形式化任务**：给定一个预训练好的 flow-matching DiT $v_\theta(x_t,t)$、目标分辨率/帧数、prompt 与默认步数，在**不训练、不改权重、不改架构**的条件下改变每步计算的 token 集合与注意力范围，使去噪墙钟时间下降，同时生成质量分布尽量接近 Full-Dense。训练无关推理是主设定；论文另外研究同一日程如何进入 post-training 与 pre-training。

## 五、方法总览

![C2S 方法总览：离线功率谱、两个 schedule 与推理循环](/research/c2s/overview.svg)

*图 1｜本解读重绘的教学流程，依据论文 §3–§4、§4.3、附录 B。图中所有流程均为作者方法的结构整理，不是原论文原图。*

整个方法可以拆成“一次离线测量 + 两条闭式 schedule + 推理/训练使用”：

### 5.1 第 0 步：在 clean latent 上测量一次功率谱

论文在 VAE 编码后的 **clean latent** 上做正交变换 $\Phi$（图像用 2D 傅里叶，视频额外沿时间做 1D 傅里叶），定义频率 $\omega$ 的功率

$$
P_\omega:=\mathbb{E}\left[\left|x_0^{(\omega)}\right|^2\right]=A|\omega|^{-\beta},\qquad A,\beta>0.
$$

- **图像**：在 Aesthetic-Train-V2 的 10,000 张 $>4096^2$ 图像中心裁剪到 $4096^2$，对通道、径向频带、图像取平均后，在 $4096^2$ 对应 latent 网格的 Nyquist 范围内用最小二乘拟合 $A,\beta$。Ideogram 4、FLUX 3、FLUX.2 Klein 共用同一 VAE 时共用这一组拟合。
- **视频**：在 OpenVid-1M 的 1,000 条视频上分别拟合空间谱 $P_\omega^{\mathrm{sp}}$ 与时间谱 $P_\nu^{\mathrm{tm}}$（拟合范围对应 5 秒、16 FPS、960p latent 网格的 Nyquist）。得到的系数不同：空间谱 $A_{\mathrm{sp}}=1392.95,\beta_{\mathrm{sp}}=2.50$，时间谱 $A_{\mathrm{tm}}=9.96,\beta_{\mathrm{tm}}=1.13$，说明时间和空间不能共用同一 schedule。
- **世界动作模型**：在 LingBot-VA 的 VAE latent 上，用 RoboMME 训练集全部 1,600 条 demonstrations 分别拟合空间/时间谱。

拟合得到的 $A,\beta$ 在生成前固定，代入式 (7) 与式 (12) 生成整套日程；蒸馏模型和后训练模型沿用基座模型的系数（附录 B.1）。

### 5.2 Coarse 分辨率日程：用激活时刻决定每步最少要多少 token

论文先把 flow-matching 路径在频域写成

$$
x_t^{(\omega)}=(1-t)x_0^{(\omega)}+t\epsilon^{(\omega)},\qquad \epsilon^{(\omega)}\sim\mathcal{N}(0,1),
$$

并借用 SPEED 的 $\delta$-optimal 激活时刻（式 (5)）：

$$
t_\omega=\left(1+\sqrt{\frac{\delta}{P_\omega(1+P_\omega-\delta)}}\right)^{-1},\qquad \delta\in(0,1).
$$

直觉上：

- $P_\omega$ 越大（低频），$t_\omega$ 越接近 1，也就是在去噪一开始（$t$ 还很大）就被激活；$P_\omega$ 越小（高频），$t_\omega$ 越接近 0，要到去噪后期才需要表示。
- $t\ge t_\omega$ 时该频率被看作仍由噪声主导（作者引述的 $\delta$-optimal 定义：其 Bayes-optimal velocity 与噪声的速度误差在均方意义下不超过 $\delta$）；当去噪推进到 $t\le t_\omega$ 时才算“激活”。
- 增大 $\delta$ 会降低 $t_\omega$，等于容忍更大的误差、更早把频率当作噪声主导，因此日程更粗、更快但误差预算更大；减小 $\delta$ 则更保守。

因此当前时刻的活跃频率截止为

$$
\omega_{\max}(t)=\max_{\omega:\,t\le t_\omega^{\mathrm{sp}}}|\omega|,
\qquad
\nu_{\max}(t)=\max_{\nu:\,t\le t_\nu^{\mathrm{tm}}}|\nu|.
$$

若目标 latent 的空间尺寸为 $H,W$、时间长度为 $T$，在尺度 $s$ 下的 Nyquist 上限是

$$
\omega_{\mathrm{Nyq}}(s)=s\cdot \frac{\min(H,W)}{2},
\qquad
\nu_{\mathrm{Nyq}}(s)=s\cdot \frac{T}{2}.
$$

论文选择“刚好能表示所有已激活频率”的最小支持尺度（式 (7)）：

$$
\begin{aligned}
s_{\mathrm{sp}}^{*}(t)
&=\min\bigl(\{s\in\mathcal{S}_{\mathrm{sp}}:\omega_{\max}(t)<\omega_{\mathrm{Nyq}}(s)\}\cup\{1\}\bigr),\\
s_{\mathrm{tm}}^{*}(t)
&=\min\bigl(\{s\in\mathcal{S}_{\mathrm{tm}}:\nu_{\max}(t)<\nu_{\mathrm{Nyq}}(s)\}\cup\{1\}\bigr).
\end{aligned}
$$

其中“支持尺度集合”在图像实验约定为 $[0.25,1]$，视频实验为时间 $[0.5,1]$、空间 $[2/3,1]$（720p）或 $[0.5,1]$（960p），保证最低空间分辨率不低于 480p；世界动作模型固定时间尺度 $1$（因为自回归生成）并取空间 $[0.5,1]$。作者特别强调：与 SPEED 不同，除了特征缓存兼容实验外，C2S **不使用预定义的离散分辨率档位**，而是在支持范围内根据 cutoff 选最小可行尺度。

### 5.3 Sparse 注意力日程：从 Wiener 后验推到局部窗口

仅降分辨率仍会在全分辨率阶段付全注意力成本。C2S 从“给定当前带噪观测，每个频率还剩多少不确定”出发。

把式 (4) 除以 $1-t$，令等效噪声水平 $\sigma_t=t/(1-t)$，得到

$$
y_t^{(\omega)}:=\frac{x_t^{(\omega)}}{1-t}=x_0^{(\omega)}+\sigma_t\epsilon^{(\omega)}.
$$

在论文的高斯先验假设 $x_0^{(\omega)}\sim\mathcal{N}(0,P_\omega)$ 下（假设不同频率解耦），$x_0^{(\omega)}$ 的后验均值为 Wiener 滤波：

$$
\mathbb{E}\left[x_0^{(\omega)}\mid \mathbf{x}_t,t\right]
=\underbrace{\frac{P_\omega}{P_\omega+\sigma_t^2}}_{H_\omega(t)}\frac{x_t^{(\omega)}}{1-t},
$$

后验方差归一化为

$$
U_\omega(t):=\frac{\operatorname{Var}\left[x_0^{(\omega)}\mid \mathbf{x}_t,t\right]}{P_\omega}
=\frac{\sigma_t^2}{P_\omega+\sigma_t^2}=1-H_\omega(t).
$$

$U_\omega(t)\le\eta$ 表示该频率已经“足够确定”。在功率律假设下，解出最高 $\eta$-resolved 频率（式 (10)）：

$$
\omega_\eta(t)=\left[\frac{A\eta}{\sigma_t^2(1-\eta)}\right]^{1/\beta}.
$$

时间越往后 $t$ 越小，$\sigma_t$ 越小，$U_\omega$ 下降，于是 $\omega_\eta(t)$ 上升——越来越多的频率被分辨；$\eta$ 越大表示允许后验不确定度越高，会纳入更高的频率、对应更激进的稀疏化。

作者进一步证明 Wiener 核的空间/时间尺度与最高已分辨频率成反比（式 (11)）：

$$
\frac{1}{\omega_\eta(t)}=\left(\frac{1-\eta}{\eta}\right)^{1/\beta}L(t),
\qquad
L(t)=\left(\frac{\sigma_t^2}{A}\right)^{1/\beta},
$$

由傅里叶变换的缩放性质，Wiener 核的形状不变、宽度随 $L(t)$ 收缩。于是直接把注意力窗口设为当前分辨率下 **一个 $\eta$-resolved 最高频率周期**（式 (12)）：

$$
a(t)=\frac{G(t)}{\omega_\eta(t)}.
$$

这里 $G(t)$ 是当前分辨率下用于把频率换算为 token 数的网格尺度（随 coarse 日程变化）。空间谱和时间谱分别得到 $a^{\mathrm{sp}}(t)$ 与 $a^{\mathrm{tm}}(t)$，共用同一个 $\eta$；视频中的邻域窗口是各向异性的 $a^{\mathrm{tm}}(t)\times a^{\mathrm{sp}}(t)\times a^{\mathrm{sp}}(t)$。附录 B.2 还设置窗口下限：窗口至少包含最低分辨率 latent 那么多 token，避免缩到无法计算。

实现上：

- **图像**：用 FlashAttention 的 1D 滑动窗口，按行/列交替展平 token 序列（每一步交替），把较短边方向的窗口设成覆盖 $a(t)$ 个 token；附录 B.3 报告这比 NATTEN 的 2D 邻域 kernel 更快且质量相近。
- **视频与世界动作模型**：用 NATTEN 的 `NA3D` 实现时空 3D 邻域窗口。
- **条件 token**（文本、动作）与图像/视频 token 之间保持全注意力，不把它们裁进局部窗口。

### 5.4 同一个 schedule 如何进入训练：逐频速度目标

训练时若每一步都只取当前分辨率，直接沿用标准 flow-matching 目标会出现一个问题：不同分辨率下最高可用频率不同，标准 velocity target 不知道某个频率何时才“开始存在”。C2S 用逐频路径（式 (13)）解决：

令 $\tau_\omega\ge t$ 为去噪过程中 coarse 日程的 Nyquist 首次超过 $\omega$ 的时刻。对当前 Nyquist 以下的每个频率，

$$
x_t^{(\omega)}=\left(1-\frac{t}{\tau_\omega}\right)x_0^{(\omega)}+t\epsilon^{(\omega)},
\qquad
v^{(\omega)}=\epsilon^{(\omega)}-\frac{x_0^{(\omega)}}{\tau_\omega}.
$$

- 当 $\tau_\omega=1$ 时，它退化成标准的 $x_t=(1-t)x_0+t\epsilon$ 与 $v=\epsilon-x_0$。
- 每个频率从自己的可用时刻 $\tau_\omega$ 走向 $t=0$ 的数据；高于当前分辨率 Nyquist 的频率在该步没有信号，不进入损失。
- 视频中的频率 $(\omega,\nu)$ 取 $\tau_{\omega,\nu}=\min(\tau_\omega^{\mathrm{sp}},\tau_\nu^{\mathrm{tm}})$，即空间和时间 Nyquist 都覆盖它的最早时刻。
- post-training 与 pre-training 都固定训练前选好的 $\delta,\eta$；作者把训练目标写成对频域系数反变换回 latent 后最小化平方误差速度预测损失。对 pre-training，功率谱从训练 latent 的编码结果计算。

![Coarse 分辨率与 sparse 窗口随去噪时间变化的直觉示意](/research/c2s/schedule.svg)

*图 2｜本解读绘制的直觉示意：左为功率律，中为去噪时间轴上的分辨率上升与窗口收缩，右为粗/细网格下的注意力范围。曲线和网格不是论文实测数据。*

### 5.5 一个完整的手算例子（教学设定，不是论文实验）

为了把式 (5)(7)(10)(12) 串起来，取一组**简化参数**：$A=100,\beta=2,\delta=0.1,\eta=0.2$，满分辨率每边 $G=64$ 个 token，支持尺度从 $0.25$ 到 $1$。这些数字与论文实际拟合值不同，只用于展示计算方向。

| 去噪时刻 | 等效噪声 $\sigma_t$ | 活跃最高频率 $\omega_{\max}(t)$ | Coarse 选择 | 最高 $\eta$-resolved 频率 $\omega_\eta(t)$ | 窗口 $a(t)=64/\omega_\eta$ |
|---:|---:|---:|---|---:|---:|
| $t=0.9$（早期） | 9 | 约 6 | 只需 $s>6/32\approx0.19$，受最低尺度约束取 $0.25$ | 约 0.56 | 约 115（超过全图 64，实际覆盖整网格） |
| $t=0.5$（中段） | 1 | 约 31 | 需 $s>31/32\approx0.97$，接近全分辨率 | 5 | 约 12.8 个 token |
| $t=0.2$（后期） | 0.25 | 64（达到满分辨率 Nyquist） | $s=1$ | 20 | 约 3.2 个 token（受窗口下限约束） |

读表要点：

- 早期即使功率谱里有很多高频，它们尚未达到激活时刻，所以 coarse 日程只需要很低的分辨率；同时 $\sigma_t$ 很大、$\omega_\eta$ 很小，窗口相对整张网格反而“很宽”，相当于在低分辨率网格上近似全注意力。
- 中期分辨率接近全尺寸，但 Wiener 不确定度下降使 $a(t)$ 收缩到十几个 token。
- 后期分辨率已到满尺寸，窗口进一步收缩到几个 token 的局部邻域。这样每一步都在“刚好够用的分辨率 + 刚好够用的注意力范围”上计算。

## 六、实验：主张—证据对照

> 以下均先列**作者报告**；“不能推出”一列是本知识库的分析，不代表作者未做相应限制说明。所有图像/视频加速比是单张 NVIDIA B200 上的**去噪循环墙钟加速**（batch size 1，包含各基线自身开销，但不含文本编码与 VAE 解码），基线与 C2S 做时间匹配（减少基线步数使耗时不低于 C2S）。

| 作者想证明什么 | 实验与原文位置 | 观察到什么结果 | 哪些结论还不能推出 |
|---|---|---|---|
| 不改模型即可显著加速高分辨率图像去噪 | Table 1、Table S3；Ideogram 4 与 FLUX 3 Image Klein Base，$4096^2$，500 个 Aesthetic-Eval prompts | Ideogram 4：48 步 Full-Dense 840.0 s → C2S 65.6 s，**12.8×**；HPSv3 11.08 vs 11.04；CLIP-IQA+ 0.602 vs 0.546，MUSIQ 45.68 vs 42.85。FLUX 3：50 步 Full-Dense 156.1 s → C2S 19.0 s，**8.2×**；HPSv3 11.55 vs 11.51 | 不是端到端图像生成加速（未计文本编码/VAE 解码）；不是独立复测；部分指标并非全部更高（如 Ideogram 4 CLIP 32.92 vs 33.32，FLUX 3 PickScore 22.98 vs 23.02），小差异不足以证明“全面更优”；只有一个 GPU 型号 |
| 同时适用于高分辨率视频的时空日程 | Table 2、Table S6；WAN 2.2 T2V A14B，200 prompts，5 秒 16 FPS（81 帧），720p/960p | 720p：**3.9×**，VBench quality 0.8285 vs 0.8269；960p：**7.6×**，0.8288 vs 0.8237；匹配耗时下优于 SPEED、SVG2、RadialAttention、Jenga 等 | VBench 综合分不能覆盖所有运动/物理/文本对齐维度（720p dynamic degree 0.655 vs 0.665 略低）；只测一个视频模型、两个分辨率；720p 加速明显小于 960p，不能把 7.6× 外推到任意分辨率和帧数 |
| 与蒸馏、特征缓存正交，可叠加得更快 | Table 3、Table S9–S10、§C.6 | 蒸馏 FLUX 3：单独 5.8× → 叠加 C2S **86.6×**（相当于 0.58 个基座步），HPSv3 11.91 vs 蒸馏单独 12.11；蒸馏 WAN 2.2：单独 19.9× → 叠加 **57.5×**（0.70 步），VBench quality 0.8362 vs 0.8156。特征缓存：Ideogram 4 上缓存单独 2.6–3.0× → 叠加 21.5–27.7×；WAN 720p 1.5–2.7× → 4.7–6.3× | 86.6×/57.5× 是**相对未蒸馏基座的总加速**，不是 C2S 单独增加 86.6×；叠加蒸馏时图像 HPSv3 比单独蒸馏略降（12.11→11.91），不是无损合成；缓存实验为兼容缓存专门改回离散分辨率档位，不能与主表的连续日程完全等同；最高 27.7× 是 Ideogram 4 的图像结果 |
| 同一日程可后训练，同时提升质量与效率 | Table 4；Ideogram 4 LoRA rank 32，1,000 steps、仅 2,000 张 Aesthetic-Train-V2 图像，8×B200 | C2S-TF（训练无关）HPSv3 11.08 → C2S-PT（$\eta=0.1$）**12.8× 下 11.61**；高于 Full-Dense-PT 11.18 与 SPEED-PT（4.1×）11.40；$\eta=0.7$ 时训练无关质量 10.37 降到较低，后训练恢复到 11.33（13.3×） | 后训练数据量/步数很小且只做 LoRA；CLIP-IQA+ 0.576、MUSIQ 44.67 仍低于训练无关 C2S（0.602、45.68）；不同 $\eta$ 的最优值不能直接迁移到别的模型；提升幅度未在更大规模或更多 prompt 上独立验证 |
| 世界动作模型也能从同一日程受益 | Figure 7、Figure S2、§B.5–B.6；LingBot-VA 在 RoboMME 的 16 个任务 × 50 episodes（共 800 episodes），Full-Dense 与 C2S 都后训练 5,000 步 | 平均成功率 **31.4% vs 30.5%**；端到端每控制步墙钟时间 **2.5×** 加速；memory tokens 为 Full-Dense 的 **68%**（少 32%）；四个 suite 中三个差距在 1.5 个百分点内，Counting 高 5.0 点 | 绝对成功率只有约三成，任务本身难且模拟器评测不等于真机；只测 LingBot-VA/RoboMME；32% memory token 下降依赖对旧历史帧做 2×2 pooling 的实现；结果来自作者后训练，不是零样本直接套用 |
| 从零预训练也能用 C2S 省算力 | Figure 8、§B.7；DiT 0.3M–57M 参数（D=64–512），$4096^2$，Aesthetic-Train-V2 10k 图（9.5k 训练/500 测试），8×B200 | 匹配 Full-Dense 的 held-out negative-ELBO 测试损失最多用 **15.6× 更少训练算力**；最大模型 D=512 时为 13.8×；拟合 scaling 指数 −0.741 vs −0.779 | 模型规模很小（最大 57M），只是图像、非双向视频预训练；测试损失不是生成质量；两曲线外推只在 $>10^{40}$ FLOPs 后才交叉，不能据此断言大规模预训练一定保持优势 |
| 两种 schedule 都不可少，而且窗口必须随 $t$ 变化 | Table 1–2、Table S3/S4、§C.8；消融 `no attention`、`no resolution`、`no schedule`、`coarse + fixed window` | 匹配耗时下，只剩 coarse（no attention）质量下降（Ideogram 4 HPSv3 10.88 vs 11.08；12.7×），只剩 sparse（no resolution）大跌（6.46；12.1×）；同样 50 步下 FLUX 3：no attention 3.4×、no resolution 1.3×、full C2S 8.2×，前两者要牺牲速度才能追回质量；coarse+固定窗口 7.7× 但 HPSv3 11.16 vs 11.55；全分辨率+固定窗口即便 50 步也只有 HPSv3 8.04 | 消融实验的运行时序、步数匹配由作者实现；固定窗口大小设置为 C2S 最小窗口的 2×（图）/1.5×（视频），并非所有可能固定窗口；不能把“两个 schedule 优于固定启发式”直接推成所有内容自适应策略都更差 |

## 七、与代表性研究的横向比较

| 研究路线/论文 | 优化对象 | 核心机制与学习信号 | 与本文的实质区别 | 适用边界 |
|---|---|---|---|---|
| **Full-Dense / 直接减步数** | 去噪步数 | 保持全分辨率+全注意力，减少 NFE | 步数减少时质量在匹配耗时下大幅下降（Ideogram 4 4 步 HPSv3 1.54） | 对质量要求低或蒸馏后才有竞争力 |
| **SPEED** | 分辨率日程 | 从功率谱与 $\delta$ 推出分辨率切换，使用预定义阶段、dense attention | C2S 推广到时空并去掉固定档位，再加入 sparse 窗口；同匹配耗时下 C2S 质量更高 | 只降 token 数，全分辨率后的注意力仍贵 |
| **RALU / JiT** | 分辨率/步数 | 启发式渐进分辨率或阶段混合训练/推理 | 日程不由功率谱闭式决定，C2S 在匹配耗时下质量更高 | 依赖于具体管线；对全分辨率注意力无帮助 |
| **DiTFastAttn / AReA / SVG2 / RadialAttention** | 注意力 | 校准/手工/内容自适应稀疏模式或固定图样 | C2S 窗口来自 Wiener 不确定度且随分辨率缩放；只在注意力项上省，C2S 还降 N | 内容自适应方法可能更贴合单图结构，但常需额外校准/训练/自定义内核 |
| **Jenga** | 分辨率+注意力 | 启发式联合日程与自定义 block-sparse kernel | C2S 提供闭式原则、可使用现有优化内核；匹配耗时下 VBench 质量更好 | 依赖特定实现和模型设置 |
| **蒸馏 / 特征缓存** | 步数 / 跨步复用 | 蒸馏学少步学生；缓存复用或预测特征 | 与 C2S 正交，可同时使用；但组合后质量/加速比不是简单相乘，需重新验证 | 蒸馏需训练成本；缓存对分辨率变化敏感（论文为缓存专门切回离散档位） |
| **内容/提示自适应 token 或 patch 分配** | 每样本的 token/patch 布局 | 根据图像/视频内容学习或搜索如何合并、剪枝、变 patch 大小或改变路由 | C2S 使用全数据集共享的平均功率谱，只按 $t$ 调整全局分辨率与窗口；不读取单样本内容、不改变 token 布局 | 更轻量、可训练无关、易叠加；但无法把更多 token 留给文本密集/高运动局部，也不能自适应难易 prompt |

**分析判断**：C2S 的核心贡献不是某个单独技巧，而是把“功率谱 → 激活时间 → Nyquist 分辨率”和“功率谱 → Wiener 不确定度 → 注意力窗口”统一成两组闭式公式，并在同一套实现下覆盖训练无关、后训练、预训练和世界动作模型。在候选加速方案中，它应当被视为一个很强且低门槛的**时间调度基线**：任何内容/提示自适应分配方法若只和 Full-Dense 或直接减步数比较，不足以证明自己必要；至少应在匹配运行时与 C2S（以及“C2S + 固定窗口/去掉 coarse”等消融）对照。

## 八、局限、适用边界与研究启发

### 8.1 作者明确承认的限制

1. **平均功率谱、全样本共享**：coarse 与 sparse 日程由所有样本共享的平均谱决定，作者把“内容或 prompt 自适应日程”明确列为未来工作。
2. **预训练规模有限**：受算力限制，从零预训练只做到 0.3M–57M 参数的图像模型，且只做图像；更大规模预训练与双向视频模型的 C2S 预训练留待未来工作。
3. **外推谨慎**：从拟合的 scaling 曲线看，两种方法的损失曲线要到 $>10^{40}$ FLOPs 才外推交叉，作者不宣称在更大规模上一定保持优势。

### 8.2 从证据识别的问题与边界

- **高斯解耦与平稳功率律假设**：推导假设不同频率独立、干净系数服从方差为 $P_\omega$ 的高斯，且功率谱严格遵循 $A|\omega|^{-\beta}$。真实图像/视频（尤其文字密集海报、快速运动、镜头切换、非平稳视频）可能出现偏离；平均谱也会抹平单样本差异。
- **对 VAE/数据域的依赖**：$A,\beta$ 在特定 VAE latent 和数据集上拟合，蒸馏/后训练沿用基座系数，但没有系统展示跨 VAE、跨模型、跨分辨率（仅在 4096² 与 2048² 图像、720p/960p 视频等少数设置）迁移的鲁棒性；换模型需要重新测量 latent 谱并在验证 prompt 上选 $\delta,\eta$。
- **计时协议与端到端差距**：图像/视频加速数字只计去噪循环，不含文本编码和 VAE 解码；实际产品端到端收益会小于 12.8×/7.6×。且只在 NVIDIA B200 上计时，结果依赖 FlashAttention/NATTEN 内核实现与硬件；作者声称不需要定制内核，但换 GPU/kernel 后墙钟比例可能变化。
- **基线与实现因素**：部分基线由作者复实现（如 DiTFastAttn）或需要在同一协议下重调（AReA、Jenga 等）；时间匹配通过减少基线步数得到，虽尽量公平，但不同方法对步数缩放并非线性，跨论文比较仍应谨慎。
- **训练实验的规模与指标**：post-training 只做 2,000 张图、1,000 步 LoRA；pre-training 最大 57M 参数，评价是 negative ELBO 而非人类偏好/FID/生成样本盲评；世界动作模型只在 RoboMME 模拟器评测，平均成功率约三成，不能外推到真实机器人或开放世界。
- **可获得性**：截至 2026-12-25，项目页仍写 “Code soon”，未发布官方代码；因此上述公式细节、实现选择（网格取整、$G(t)$ 的具体计算、窗口下限、交替展平策略等）尚无法通过公开代码独立核查。部分实现细节在正文中较简略（如 $G(t)$ 只以“当前分辨率下的 token 尺度”出现），完整复现需等待代码或补充材料。
- **“只有两个超参数”的语境**：$(\delta,\eta)$ 确实被作者在提出验证 prompt 集（与评测 prompt 不相交）上按模型选择，且表格中不同模型取值不同（如 Ideogram 4 $\delta=0.1,\eta=0.1$；FLUX 3 $\delta=0.01,\eta=0.3$；WAN 2.2 $\delta=0.005,\eta=0.1$；LingBot-VA $\delta=0.05,\eta=0.3$）。因此部署新模型时仍需小规模调参和功率谱拟合成本，不是完全无需任何适配。

### 8.3 尚未验证的研究启发

以下为分析性建议，不是论文已证实结论：

- **内容自适应日程**：用单样本/单 prompt 的频谱或局部能量统计动态调整 $\eta$、窗口或分辨率，可能比全数据集平均谱更适合文字密集图像、复杂构图或高运动视频；但需证明收益大于额外估计成本，并与 C2S 固定日程在匹配运行时对照。
- **与 token 合并/剪枝、可变 patch 或路由结合**：C2S 只改变“全局分辨率 + 局部窗口”，不决定哪些 token 应合并或哪些区域值得更多 token；把内容自适应的 token 分配叠加在 C2S 的时间调度之上，可能同时获得时间维度和空间内容维度的节省，但需注意架构改动与训练成本。
- **真正端到端与真实机器人验证**：应报告含 text encoder、VAE 编解码、控制/通信在内的端到端延迟，以及世界动作模型在真实机器人闭环、更长时程记忆任务上的成功率与安全性。
- **更大规模与双向视频预训练**：目前 57M 图像预训练结果不足以判断现代十亿级 DiT、视频/双向注意力和多分辨率训练下的 scaling 行为；需要更多参数规模、数据量与实际生成质量指标（而非只看 ELBO）。
- **稳健性与最坏情况**：功率律失效、频谱域偏移、非平稳视频和极端 prompt 下的质量下界尚不清楚；评测除均值指标外，应给出尾部分位数、人工盲评和失败案例。

## 九、理解检验与延伸阅读

> **自测**：读完应能关掉论文，画出“功率谱拟合 → coarse/sparse 两个 schedule → 推理/训练”的流程，并用公式解释每个 symbol 在做什么。

<details>
<summary>问题 1：这篇工作真正的优化目标和学习信号是什么？训练无关与训练模式分别发生什么？</summary>

参考答案：核心目标是在给定预训练 flow-matching DiT 和默认步数下降低去噪阶段的 token 数与注意力计算，同时保持生成质量。**训练无关推理**不更新任何参数，只按式 (5)(7)(10)(12) 在每一步选择分辨率 $s_{\mathrm{sp}}^*(t),s_{\mathrm{tm}}^*(t)$ 与注意力窗口 $a_{\mathrm{sp}}(t),a_{\mathrm{tm}}(t)$。**训练模式（post-training / pre-training）** 更新参数（Ideogram 4 用 LoRA，LingBot-VA 全参数后训练，预训练从头训练），学习信号是式 (13) 的逐频速度回归 $v^{(\omega)}=\epsilon^{(\omega)}-x_0^{(\omega)}/\tau_\omega$，高于当前 Nyquist 的频率不进该步损失。

</details>

<details>
<summary>问题 2：为什么不能只保留 coarse 分辨率日程，或只保留 sparse 注意力日程？</summary>

参考答案：因为 DiT 每个 block 的算力包含 $4N^2D$（注意力）与 $24ND^2$（投影/MLP）两项。只保留 coarse（no attention）在低分辨率阶段省 token，但到全分辨率后仍付全注意力；只保留 sparse（no resolution）始终用全分辨率，第二项和早期 token 成本降不下来。Table 1–2 和附录 C.8 显示：匹配耗时下两者都要牺牲步数、质量下降；相同步数下 FLUX 3 上 no attention 只有 3.4×、no resolution 只有 1.3×，而完整 C2S 可达 8.2× 并保持质量。固定窗口实验（coarse + fixed window 或 no schedule）进一步说明窗口必须随 $t$ 和分辨率变化，而不是固定常数。

</details>

<details>
<summary>问题 3：两个超参数 $\delta,\eta$ 分别控制什么？如何权衡速度与质量？</summary>

参考答案：$\delta$ 是 coarse 日程的噪声/误差容限：增大 $\delta$ 会降低激活时刻 $t_\omega$，使更高频更晚激活，从而更久使用低分辨率、速度更快但允许更大误差；减小 $\delta$ 更保守。$\eta$ 是 sparse 日程的后验不确定度阈值：$\omega_\eta(t)=[A\eta/(\sigma_t^2(1-\eta))]^{1/\beta}$，增大 $\eta$ 会提高已分辨频率、缩小窗口 $a(t)=G(t)/\omega_\eta(t)$，更激进地局部化；Table 4 中 Ideogram 4 $\eta=0.7$ 训练无关时 HPSv3 从 11.08（$\eta=0.1$）降到 10.37，但 post-training 后可恢复到 11.33 且加速 13.3×。两者需要在与评测集不相交的小验证 prompt 集上选，且 $A,\beta$ 需先从对应 latent 拟合。

</details>

<details>
<summary>问题 4：12.8×、86.6×、2.5× 各自比较的对象和边界是什么？能否直接横向比较？</summary>

参考答案：**12.8×** 是 Ideogram 4 在 $4096^2$、48 步默认设置下，C2S 相对 Full-Dense 的**单张 B200 去噪循环墙钟加速**（840.0 s → 65.6 s），不含文本编码和 VAE 解码。**86.6×** 是 FLUX 3 Image Klein 蒸馏模型（单独相对未蒸馏基座 5.8×）再叠加 C2S 后**相对未蒸馏基座的总去噪加速**（有效 0.58 个基座步），不是 C2S 单独贡献 86.6×。**2.5×** 是 LingBot-VA 在 RoboMME 上 post-training 后，C2S 相对 Full-Dense 的**端到端每控制步墙钟加速**，计时包含文本编码、VAE 编码、历史更新、视频/动作去噪和模拟器；成功率 31.4% vs 30.5%。三者模型、分辨率、是否含解码/环境、硬件协议不同，不能直接比较或混写为同一个加速比。

</details>

<details>
<summary>问题 5：哪些结论不能从这篇论文推出？</summary>

参考答案：不能推出（1）任意 DiT/VAE/分辨率都能零适配直接获得同样加速，因为功率谱系数和 $(\delta,\eta)$ 依赖具体模型与数据；（2）C2S 已是内容/提示自适应分配，它实际使用全数据集共享的平均功率谱，作者也明确把它列为未来工作；（3）预训练结果可外推到十亿级 DiT 或视频/双向模型，因为只做到 57M 参数图像模型且外推交叉在 $>10^{40}$ FLOPs；（4）真实机器人上同样保持成功率，因为世界动作模型只在 RoboMME 模拟器评估且绝对成功率约三成；（5）端到端产品级 12.8×/7.6×，因为计时只覆盖去噪循环；（6）结果已被独立复现，因为截至 2026-12-25 官方代码尚未发布、未找到独立复现。

</details>

### 原论文与相关资源

- **原论文（arXiv v1）**：[Coarse-to-Sparse Diffusion for Efficient Image and Video Generation](https://arxiv.org/abs/2612.10446)（2026-12-07 提交）；[PDF](https://arxiv.org/pdf/2612.10446)；[HTML](https://arxiv.org/html/2612.10446v1)
- **项目主页**：[https://weiweiwu007.github.io/c2s/](https://weiweiwu007.github.io/c2s/)（截至 2026-12-25 显示 “Code soon”，无官方代码/权重可复现）
- **Hugging Face Daily Paper 页面**：[https://huggingface.co/papers/2612.10446](https://huggingface.co/papers/2612.10446)（核验时 4 upvotes）
- **直接相关的基础工作（原文引用）**：SPEED（谱驱动渐进分辨率）、Wiener 滤波/扩散频谱自回归相关工作、DiTFastAttn / AReA / SVG2 / RadialAttention / Jenga、TeaCache / MagCache / SeaCache、Wan 2.2、FLUX 3、Ideogram 4、LingBot-VA / RoboMME 等；具体引用条目见原论文 References。

---

> **内容深度**：`deep`。本笔记覆盖研究脉络、概念表、公式与手算实例、方法图、主张—证据对照、横向比较、局限与自测；其中自绘 SVG 与数值例子均为教学性重绘/计算，不是原论文实验或独立复现。
