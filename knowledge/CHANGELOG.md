# 更新记录

## 2026-12-25 · 文献库新增 MimicNow 与 C2S Diffusion；新增 C2S 深度精读
- 文献库新增 MimicNow（arXiv:2612.39768，`robotics/world_action_models`），链接项目主页并记录 0.25 RTX 5090·h 的端到端训练算力；未找到可核验的公开代码或 Hugging Face Daily Paper 页面，因此不添加对应资源。
- 文献库新增 Coarse-to-Sparse Diffusion（C2S，arXiv:2612.10446，`video_world_models/video_generation`），链接 Hugging Face Daily Paper（核验时 4 upvotes）与项目主页；截至 2026-12-25 官方代码仍显示 “Code soon”。
- 新增 [C2S Diffusion 深度精读](papers/2026/coarse-to-sparse.md)，覆盖功率律、coarse 激活/分辨率日程、Wiener 不确定度与稀疏窗口、逐频训练目标、手算实例、主张—证据对照、横向比较、局限与自测；新绘两张教学性 SVG 于 `web/public/research/c2s/`。公开正文不包含任何私人项目名称、路径、内部实验或私人指标。
- 更新 [论文卡片总索引](papers/README.md) 与文献库主题计数/日期；核验日期：2026-12-25。

## 2026-11-09 · 文本检索专题：从 grep 到 BM25 和 Hybrid Search
- 新增 [文本检索专题](topics/text-retrieval/README.md) 与六篇顺序阅读的深度文章：grep/倒排索引、TF-IDF/BM25、Dense/SPLADE/ColBERT、Hybrid/RRF/Rerank、评测选型、Agent/RAG 检索。
- 单独创建 [检索术语权威词典](glossary/information-retrieval.md)，明确“匹配/排序模型—索引结构—系统流水线”三层关系；新增领域“信息检索与知识系统”。
- 用经典教材、算法原论文与官方项目文档作为可复查来源。本文中的案例为教学示意，不声称已执行性能对照或自动更新。

## 2026-11-04 · 深度感知与几何估计专题
- 在 [深度专题](topics/depth-perception/README.md) 建立「深度从哪里来、什么时候能信」的统一入口，新增 9 篇主题文章：获取机制、被动/主动双目、结构光/ToF/LiDAR、单目、视频/多视角、RGB-D 融合、可信度、标定坐标和受控评测。
- 五张可编辑教学性 SVG 归档于 `web/public/research/figures/depth-perception/`，交叉链接到适当的正文位置并更新 [图示索引](FIGURES.md)。
- 将新方向登记在正式 taxonomy，补充知识库目录及 Research 页面专题入口；链接 [FoveaVLA 论文解读](papers/2026/foveavla.md)。
- 公开正文仅使用公开论文、厂家说明和一般学术推论；区分相机输出的有效数值、物理测量来源和经独立验证的可靠性，未宣称实机对照已经执行。

## 2026-10-28 · HIL-SERL 按新论文解读原则完整重构
- 依照 [论文解读设计原则](https://github.com/Suchenl/Suchenl.github.io/blob/main/docs/design-principles/PAPER_NOTES.md)，将 [HIL-SERL](papers/2024/hil-serl.md) 整体组织成「一句话概括 → 核心概念 → 研究脉络 → 问题动机 → 方法总览 → 机制精读 → 主张—证据 → 机制解释与证据边界 → 横向比较与研究判断 → 理解检验和复现」十个模块；清除重复概念表和旧编号。
- 用 RAM 插入贯穿数据闭环，明确 HIL/SERL/RLPD/BC/DAgger 不同层级的技术作用；增加教学性价值传播数值例子、逐模块删减预期与独立消融证据的区别、示范预算及 100% 成功率边界。
- 原有十张 SVG、全部任务成功率表、关键消融、Funnel、Reactive/Predictive 与预印本数值差异全部保留。同步修改构建与浏览器测试断言，使用新内容设计而非旧插入式章节作为验收标准。

## 2026-10-28 · 研究内容分类与专题路由修正
- 将通用 Actor–Critic 互相依赖、策略评价与改进、Q 值误差上限等问题独立为技术问答，不再让 RLPD 论文以此命名或作为研究贡献。
- RLPD 正文回归作者研究问题与 ICML 2023 的具体方法；HIL-SERL 与专题索引补充知识链接。公开研究稿统一改为作者面向读者的语气，移除针对对话者的用语。
- 修复 `knowledge/topics/**/README.md` 生成的访问地址：新增 `/research/topics/<slug>/`，保留旧 `/README/` 别名；自动化加入路由与浏览器加载回归检查。

## 2026-10-28 · RLPD / 机器人控制学习专题
- 为 HIL-SERL 一句话总结追加 17 项读者术语表、RAM 插入示例与独立学习入口，修正 RLPD 全称。
- 新增 ICML 2023 [RLPD 独立精读](papers/2023/rlpd.md)：Actor–Critic 相互依赖、混合采样、LN / Ensemble / UTD、值函数偏差与工具 Agent 的适用边界；两张可编辑 SVG。
- 新增 [机器人控制入门专题](topics/robot-control/README.md)：PD、阻抗、前馈 wrench、导纳、OSC、视觉伺服、RoboTwin/RoboDojo 的公开证据与边界；重绘弹簧阻尼器与控制层级 SVG。

## 2026-10-28
- 在「研究知识库 → 论文解读」新增 [HIL-SERL 完整图文解读](papers/2024/hil-serl.md)：从人工接管、双 Replay Buffer、RLPD、训练准备、奖励与动作接口，到底层阻抗控制、实机实验、Funnel、统计边界与可复现配置。保存 10 张原始可编辑 SVG，穿插对应章节；核对 Science Robotics 正式发表信息及预印本数值不一致问题。无需创建第二套 HTML 正文。

## 2026-10-27
- 完成 Research 领域优先重构：建立统一 taxonomy，逐篇标注论文、专题综述、技术 QA、研究探索、研究计划、术语和学习路线的实际领域；不移动原 Markdown、公式和图示。
- Research 目录不再由论文独占，支持在同一领域切换各类正文、全文搜索、恢复浏览状态；Questions 仅展示人工精选的四个长期问题，并按明确顺序而非相同发布日期排序。
- 新增元数据和精选约束自动校验，扩展静态构建、OPD 图示与移动端交互回归；建立 OPD 原问答与后训练术语/综述的交叉引用。

## 2026-10-25
- 将原有 MiMo-V2.6/MOPD2 短卡片扩写为 15 节完整论文解读，覆盖模型与训练、GRPO、任务环境、GRS/GAR、长度惩罚、Multi-Harness、RL 基础设施、MOPD2、实验、开源与证据边界；用读者视角而不是聊天式建议写作。
- 根据研究对话构图重建七张可编辑 SVG：三维 Scaling、完整训练流程、Rollout 循环、Groupwise Grading、轨迹层级和两张性能对比图；更新 FIGURES 索引。
- 完成公开知识库隐私清理：将旧论文卡片和主题综述中涉及私有项目的具体指称替换成通用技术讨论，不发布私人研究路线或仓库细节。

## 2026-10-23
- 回收研究聊天中值得长期保留的可编辑 SVG 图示：恢复灰蓝/橙色视觉梯度回传简图并嵌入 SuperMimic §4.4，另存三栏对照的早期构图；归档视频证据检索时间窗和 Reference-Based Assessment / 2AFC 示意。统一建立 [SVG 图示索引](FIGURES.md) 标注正文用途、备选稿与概念示意，避免错把旧图当成等预算实验或私人项目素材。
- 更新 [SuperMimic 深度解读](papers/2026/supermimic.md)：把 2026 年 9 月历史视觉梯度实验 G0/G1/G3a（渲染器/像素损失有效）与 G3b/G3c（H3 v-loss、SDEdit 梯度连通但动作恢复无效）作为作者研究反例纳入第 4.4 节；新增三路径对照 SVG `web/public/research/supermimic/gradient-usefulness.svg`，并深化第六章的 Gradient Usefulness、Stop-gradient 对照、奖励对齐及自适应想象预算。数据明确标记为单案例历史记录、不作等预算比较；公开站点不出现私人仓库链接或本地机器路径。同步扩展构建验收。
- 微调 [SuperMimic 全文解读](papers/2026/supermimic.md)的作者叙述视角：去除问答式第二人称、旧聊天记录说明和“我们此前讨论”等表述，统一为作者面向读者的研究判断；保留技术结论、公式、图片与社区复现信息。
- [SuperMimic 深度解读](papers/2026/supermimic.md)增补 9 个第三方社区仓库及复现证据核查：记录 zita-ch、CuboiLeo、Motphys、dhmbb2 的 LAFAN1 量化结果，及其它移植、未收敛实现和静态站立对照；区分原论文观测与额外锚点观测、项目之间代码继承关系、部分数据集结果与完整 129,514 条基准。


## 2026-10-22

- 新增 [SuperMimic 论文深度解读](papers/2026/supermimic.md)：完整记录共享可微分 World Model、8 步动力学训练、32 步 BPTT 策略优化、Critic、自适应想象与 VPP2 / 视觉未来预测的差异、作者消融数据、方法缺陷和 A–E 可证伪验证实验。包含四张仓库内 SVG 图表和原论文 Figure 1、Figure 2、Figure 5(b) 图片，均注明图片来源与实际保存方式。未将动态图片搜索中的通用机器人图片冒充为论文实拍。

## 2026-10-21

- 在「问题与探索」新增公开研究问题《目前的 Tokenizer，是否天然具备数值连续性？》：系统区分文本数字、连续视觉特征、离散几何坐标、离散 Action Codebook 与连续动作 Head；核对 xVal、BitTokens、Pix2Seq、SpatialVLM、Metric-Bench、OpenVLA、FAST、X-Tokenizer、ActionPiece、ProAct、π₀ 与 OpenVLA-OFT 等公开原始资料。提出数值专用编码、物理几何保持、粗意图加连续残差、多频率跨本体动作编码、策略可预测性等待验证路线，附可复现实验与公开来源。新条目由 Research Markdown 的 `publicQuestion: true` 自动出现在首页精选与独立问题列表，无需重复维护页面内容。


## 2026-10-20
- 完善预训练专题来源：增加用户提供的知乎原文对应作者授权转载入口，并补 DataTrove/FineWeb 完整处理脚本、Megatron Core Quick Start 与 Training Examples，以及数据/算力/质量/训练阶段选择的自测问题。

- 按用户要求移除公开 CoT Topic 中任何从私人仓库得到的实现片段、日志线索与特定私有路径，仅保留通用公开协议事实；新增公开主页禁止泄露私有内容的维护规则。
- Blog 与 Research 使用同一套较大字号的左侧可收起章节目录；章节高亮与内部目录滚动同步，移动端左侧抽屉。
- 新增「大模型预训练」Topic，列入用户指定的 ybq 知乎文章，并补充数据治理、Tokenization、Scaling Laws、分布式训练、Qwen3/DeepSeek-V3 官方资料与小规模实验建议。

- 完善 CoT 专题中的跨工具轮次上下文说明；移除私人仓库的实现细节，仅保留公开 API 协议与通用推理状态回放原理。
- 明确 Responses opaque/encrypted reasoning item 不等于 GLM `reasoning_content`，补充 vLLM Prefix Cache 的精确 token 前缀、缓存淘汰等条件与真实指标监测要求；纠正“回填 CoT 一定命中缓存”“Harness 完全不能调度推理”等过强论断。

- 新增《Agent 长程推理与工具调用》Topic 和详细 Q&A：区分 CoT、工具请求、显式计划与真实观测；逐项核对 Codex update_plan/Responses reasoning item、GLM-5.3-Flash 强制 Thinking 与跨轮保留、Qwen3.8-27B thinking 开关/effort/preserve_thinking；补 RACE/CogRouter/AdaReasoner/MOSAIC 研究及可证伪实验设计。该专题依据公开官方资料，不假设未披露的推理调度 RL 内部实现。

- 新增《SFT × RL × Agent：研究主张与证据地图》，整理 C01–C07 七项可证伪主张、四种证据状态、三组常见表面冲突、指标口径和待核对清单。
- 新增《Agent 后训练：从争议主张到可证伪实验》，给出 E0–E5、监督与 RL 信息来源/预算分离、真实工具与代理奖励有效性、失败恢复的 2×2 对照和停止规则；为研究提案，未声称已跑实验。
- 将两篇内容接入 Research 主题入口、全局综述、七步学习路线的非必修延伸阅读、研究问题导航和维护规则；保留原有七步进度和个人研究方向。

- 深化 SFT/RL 与 LLM Agent 后训练综述：修正 BRIDGE 的双层结构、纯 RL 辅助分支和上/下层符号；补证据口径对照表，纠正粗略 FLOPs 估算被误写成运行时间比例的风险。
- 深读 ReLIFT：增加独立二元采样的组内有效奖励概率例子、教师/示范预算的公平比较；核实官方训练/数据/评测仓库。
- 深读 DAPO：给出 token-level vs sample-level loss 的简化归一化公式，加入被丢弃采样组的隐藏计算成本，核实项目公开的计算资源与数据集。
- 深读工具调用受控比较与回溯理论：分别补数据与算法混杂、成功路径 SFT 理论前提的反例、机器人不可逆状态的局限。
- 发现论文版本差异：BRIDGE 2025-09 首发、ICML 2026 正式发表；ReLIFT 2025 arXiv 早期 +5.2 points 与 ICLR 2026 最终 +6.7 points，改用版本明确的陈述。
- 清理旧的个人笔记和论文弹窗维护指令，避免后续 AI 恢复用户已明确否定的界面。

- 新增本机个人学习笔记：从每篇论文、综述、术语或研究设想记录理解、疑问与启发，支持复制为带来源的 Markdown；保存失败会提醒备份，且不与已读状态混同。
- 缩小 Pages 自动构建范围，纯维护文档改动不会触发没有必要的部署。
- 离线核对 33 个研究内容文件的站内 Markdown 引用，以及学习路线的 7 个目标，未发现缺失路径。
- GitHub 官方确认 Actions / Pages / Webhooks 服务降级；新页面仍需等待 runner 恢复后完成生产构建验收。

## 2026-10-19
- 新增知识关联图层：从唯一 Markdown 的相对链接和学习路线 `steps.ref` 建立双向导航，论文/综述/术语/研究想法之间不再复制内容。
- 增加 SFT、RL 与 LLM Agent 后训练的七步人工编排学习路线；网页内可勾选学习步骤，本地保存进度，不改变论文已读状态。
- 术语词典自动索引到二级标题，搜索结果可直接进入 GRPO、RLVR、OPD 等精确章节；搜索按标题、术语和摘要相关度优先。
- 阅读页面增加快速定位、关联入口、可展开的自我复述题，以及本机最近阅读章节和继续学习功能。
- 构建验收增加学习路线存在性、关键反向链接与术语深链接检查；本地知识库脚本加入 `steps.ref` 目标检查。
- 追加页面交互优化：移动端研究目录改为显式折叠面板，避免 196px 高度的隐形滚动区；分类选择后自动收起。论文列表默认展示 12 条，可逐批加载。
- 搜索词、分类、阅读状态和排序条件同步 URL；阅读详细论文后返回可恢复搜索现场，而不是丢失关键词。

- 对全站进行一次基于 NN/g 可用性启发式和 WAI-ARIA / WCAG 的前端体验审查：分类目录整行点击兼容选择/展开/收起，不再单独要求点击小三角；增加完整的键盘方向键、Home/End、Enter/Space 导航和状态属性。
- 目录/论文之间保存来源分类，浏览器前进后退恢复分类状态；论文清单卡片提供大面积可点击区域，保留原始来源作为独立链接。
- 全站增加跳至主要内容、键盘可见焦点、减少动画偏好；移动端全站主导航改为可展开菜单；改进文章目录与回到顶部的可访问性。
- 检查 MarkView-Pro 渲染链路：ReactMarkdown + remark-gfm/remark-math/rehype-katex；个人主页已有同样的 KaTeX 核心，不迁移 React。
- 核实 GitHub public repository 标准 runner 和 GitHub Pages 部署不扣私人仓库计费分钟；保留当前自动部署但尽量批量提交，避免重复构建。

- 修复公式渲染：移除导致原始 LaTeX 显示的自定义数学 AST 转换器，8 处公式改为原生 `$ ... $`，增加生产 HTML 结果检查。
- 重做 Research 长文阅读器：阅读版心、字号、目录定位、进度显示、专注模式、移动端目录、响应式公式与表格。
- 升级论文浏览：中文分层目录、跨正文搜索、键盘快捷搜索、排序、阅读状态筛选、来源与笔记的清晰跳转。
- 为综述、术语、研究设想添加领域关联，使它们在相应研究分类内与论文并列可发现。

- **合并 Reading 与 Research**：以 `/research/` 为唯一入口，保留多层级分类树、检索、阅读状态与评分；旧 `/reading/` 重定向到 Research。
- 将 Reading 旧 8 篇论文卡片迁入唯一 `knowledge/papers/`，为原有 15 篇深度卡片加上 `categories` 与 `untracked`；不把 AI 阅读笔记误标为用户已读。
- 论文元数据支持一篇论文出现在多个研究分类；点击目录条目进入现有 Markdown 解读，原始英文标题保留、中文摘要和分类优先。
- 把「SFT、RL 与 LLM Agent 的协同训练：2025–2026 年中文文献综述」更名为「SFT、RL 与 LLM Agent 的协同训练：2025–2026 年文献综述」。
- 迁入个人主页仓库的 `knowledge/`，由 Astro 内容集合在 `/research/` 展示；旧仓库停止同步，未来只维护此处。
- 进一步检索 10 月近期研究，补充 TSRL（困难状态触发 SFT）、AgentTune（统一 EventLog）及腾讯混元 UniRL（多模式训练基础设施），均标注论文/仓库证据等级。
- 初始化中文 Markdown 个人研究知识库及 AI 维护规范。
- 建立 SFT、RL、RLVR、OPD、混合训练等共享术语。
- 创建首个主题：LLM/多模态 Agent 的 SFT × RL 协同训练综述。
- 收录 2025–2026 年代表文献的独立中文解读与来源链接。
- 单独保存“真实轨迹作为 RLVR 奖励、SFT Loss 不变”的研究方案及风险。
- 增加本地内部链接与重复路径检查；**不部署定时自动爬虫或收费 GitHub Actions**。
