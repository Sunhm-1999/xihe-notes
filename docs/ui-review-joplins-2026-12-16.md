# Dewquill 桌面端 UI 审查

- 日期：2026-12-16
- 对象：Joplin 仓库，分支 `feature/file-first-storage`，桌面端 `packages/app-desktop`
- 方式：只读静态审查 + 当前运行中的 dev 实例浅色主题截图
- 依据：furball_home_v2 的 `.dsh/skills/` 下 `furball-ui` 与 `design-review`，按 Electron / React / SCSS 适配
- 本轮未修改源码、未新增依赖、未启动新服务

## 结论先行

本轮发现 **0 个 P0、7 个 P1、8 个 P2**。如果按 `design-review` 的三选一口径，这批界面属于 **「修复后合并」**；但更准确地说，现在还不适合直接进入纯视觉美化。

最核心的问题不是「颜色不好看」，而是：

1. 新页面（首页、云盘、侧栏、预览）自建了一套圆角卡片 + 图标底块 + 小号等宽路径的 SaaS 式视觉语言，和 Joplin 现有的紧凑桌面工具界面并行，形成了两套设计系统。
2. 侧栏新增了笔记树、云盘树和全局操作，但层级、图标语义、操作位置还没有收拢，产生了「挤压」「同一图标表示两个概念」等观感问题。
3. 几个核心异步区域缺错误态/重试/忙碌反馈，预览是鼠标双击专属操作；这些是真实可用性问题，会直接影响「看起来是否精致」。

做得好的部分也要记下来：自定义 SCSS/TSX 没有硬编码颜色（颜色都走 theme/CSS 变量或 themeStyle），没有新增图标库或插画依赖，可见文案基本都走 `_()`，全局有 `:focus-visible` 焦点环，云盘页和预览本身已有基础的 loading / empty / error 分支。

## 适配说明

furball 的 Skill 是 Flutter 移动端规范，这里做以下映射后执行：

- Token：使用 Joplin 的 `--joplin-*` CSS 变量与 `themeStyle`，不引入毛球在家的 AppColors，也不新增独立色板。
- 命中尺寸：移动端 44pt 不机械套用，采用桌面端 WCAG 2.2 AA 的 24×24 最低命中，同时保留 Joplin 30px 左右的紧凑密度。
- 图标：只使用项目现有的 Font Awesome 5，不新增图标库。
- 品牌：本报告不把珊瑚红/奶油白/毛球插画当作 Dewquill 的视觉方向，除非后续明确决定引入品牌重塑。
- 结论：沿用 Skill 的 A–I 检查项、P0/P1/P2 分级和「一个页面只花一次大胆」原则，但结论落到「先修什么、哪里值得美化」，不给出合并裁决式结论。

## 审查范围

### 覆盖

- 首页：`gui/HomePage/HomePage.tsx`、`gui/HomePage/style.scss`
- 云盘：`gui/CloudDirectoryPage/CloudDirectoryPage.tsx`、`gui/CloudDirectoryPage/style.scss`
- 云文件预览：`gui/CloudFilePreview/CloudFilePreviewWindow.tsx`、`previewDocument.ts`、`style.scss`
- 侧栏：`gui/Sidebar/SidebarTopNav.tsx`、`SidebarNavItem.tsx`、`FolderItem.tsx`、`NoteItem.tsx`、`FolderAndTagList.tsx`、`hooks/useSidebarNotes.ts`、`hooks/useOnRenderListWrapper.tsx`、相关 SCSS
- 主窗布局：`gui/MainScreen.tsx` 中隐藏 note list 的逻辑
- 笔记头部/工具栏：`gui/NoteToolbar/NoteToolbar.tsx`、`gui/NoteEditor/NoteTitle/NoteTitleBar.tsx`、`gui/ToolbarButton`、`gui/styles/toolbar-button.scss`、`showNoteEditor.ts` / `showNotePreview.ts`
- 主题参考：`packages/lib/themes/light.ts`、`dark.ts`、`packages/lib/theme.ts`
- 通用按钮：`gui/Button/Button.tsx` 作为一致性对照

### 未覆盖 / 排除

- 设置页、插件编辑器/插件商店、同步向导、打印/导出等非主工作区界面。
- 移动端、server、`packages/lib` 内与 UI 无关的代码。
- `docs/` 下的文档内容与开发日志。
- dev 窗口标题里的 `Joplin (DEV - ...)` 路径属于开发态信息，不计入 UI 问题。
- `health` 等 furball 专属排除目录在本仓库不适用。

### 证据与命令

- `git status --short`：本次分支的 UI 变更与新增文件为 39 个已跟踪修改文件加侧栏/预览相关新增文件；未包含提交。
- 静态扫描：grep 了硬编码颜色、字体/字号、圆角、命中尺寸、图标类名、focus/hover 状态、可见文案。
- 对比度：按 WCAG 公式计算了当前浅色主题实际使用的前景/背景组合。
- 运行态：对当前正在运行的 dev 实例截取了首页、云盘、笔记树+编辑器、云文件预览；另截取侧栏局部用于确认挤压问题。截图只保存在临时目录，未写入仓库。
- 未运行 `ui_lint`：furball 的 `tool/design/ui_lint.sh`、`design/search-icons.sh`、`docs/design/DESIGN.md`、`docs/design/ui-review.md` 在 furball_home_v2 中不存在。也未执行 Joplin 的构建/类型检查，因为本轮目标是 UI 审查而不是交付验证。

## 问题清单

| # | 位置 | 规则 | 级别 | 建议 |
| --- | --- | --- | --- | --- |
| 1 | [HomePage/style.scss](../packages/app-desktop/gui/HomePage/style.scss#L23)、[CloudDirectoryPage/style.scss](../packages/app-desktop/gui/CloudDirectoryPage/style.scss#L74)、[HomePage/style.scss](../packages/app-desktop/gui/HomePage/style.scss#L63)、[Button.tsx](../packages/app-desktop/gui/Button/Button.tsx#L106) | A、B、H | P1 | 自定义页同时使用新卡片/图标底块/32px 按钮/8–10px 圆角，而项目既有按钮体系仍是 3px 圆角、30px 高度；字号则混用 `--joplin-font-size` 的任意倍数与 11/12px 固定值。先确认一套 radius/type/spacing/control-height token（可沿用 modern.scss 的 6/8px 体系），再复用或抽出共享按钮、列表与输入原语，避免每页另起一套。 |
| 2 | [sidebar-header-button.scss](../packages/app-desktop/gui/Sidebar/styles/sidebar-header-button.scss#L2)、[useOnRenderListWrapper.tsx](../packages/app-desktop/gui/Sidebar/hooks/useOnRenderListWrapper.tsx#L32)、[FolderItem.tsx](../packages/app-desktop/gui/Sidebar/listItemComponents/FolderItem.tsx#L122) | B、C | P1 | 「折叠全部/新建目录」两个 list 级按钮绝对定位在右上角，没有为第一行预留空间；根文件夹「笔记」的 NoteCount 也在这行的右侧。截图里三个操作与行内容挤在同一格。建议给目录区加一个真正的 header 行放全局操作，或至少为第一行预留右侧空间并让操作与计数分层。 |
| 3 | [HomePage.tsx](../packages/app-desktop/gui/HomePage/HomePage.tsx#L35)、[HomePage.tsx](../packages/app-desktop/gui/HomePage/HomePage.tsx#L186) | D | P1 | `loadRecentNotes` 没有 try/catch/finally；加载失败时 `isLoading` 会一直是 true，页面永久显示 Loading，用户无重试路径。补错误态、重试和 finally 复位。 |
| 4 | [useSidebarNotes.ts](../packages/app-desktop/gui/Sidebar/hooks/useSidebarNotes.ts#L135) | D | P1 | 文件夹内笔记的懒加载失败只 `logger.warn`，树里表现为「空文件夹」，没有加载失败提示、重试或无障碍状态。给每个文件夹补加载/错误状态，或至少 toast + 重试。 |
| 5 | [CloudDirectoryPage.tsx](../packages/app-desktop/gui/CloudDirectoryPage/CloudDirectoryPage.tsx#L227)、[SidebarTopNav.tsx](../packages/app-desktop/gui/Sidebar/SidebarTopNav.tsx#L122) | C、E | P1 | 云文件行的预览只绑定 `onDoubleClick`，文件行没有 role、tabIndex 或键盘处理；侧栏云文件按钮也是双击预览。键盘用户无法打开预览。让文件行可聚焦并支持 Enter，或增加显式的预览按钮/菜单项；双击保留为快捷方式。 |
| 6 | [previewDocument.ts](../packages/app-desktop/gui/CloudFilePreview/previewDocument.ts#L28)、[CloudFilePreview/style.scss](../packages/app-desktop/gui/CloudFilePreview/style.scss#L32) | A、B、E | P1 | 预览 iframe 自己定义字体、15px 正文、1.8em 标题、960px 最大宽度和 28/36px 内边距，不跟随 Joplin 主题字体、用户字号、custom CSS 或笔记阅读设置。「只读预览」标签也是固定 12px。建议复用笔记阅读排版，或至少从主题派生一套统一 token，避免预览和编辑器像两个产品。 |
| 7 | [CloudDirectoryPage/style.scss](../packages/app-desktop/gui/CloudDirectoryPage/style.scss#L219) | E | P1 | 错误横幅使用 `colorError` 文本叠在 10% 同色底上，浅色主题实测对比度约 **4.10:1**，低于正常字号要求的 4.5。提高文字/底色对比，或改为中性背景 + 彩色边框/图标。 |
| 8 | [SidebarTopNav.tsx](../packages/app-desktop/gui/Sidebar/SidebarTopNav.tsx#L129)、[NoteItem.tsx](../packages/app-desktop/gui/Sidebar/listItemComponents/NoteItem.tsx#L59)、[useOnRenderListWrapper.tsx](../packages/app-desktop/gui/Sidebar/hooks/useOnRenderListWrapper.tsx#L29) | A | P2 | 同一个 `far fa-file-alt` 同时表示云盘 `.md` 文件和本地笔记；「折叠全部」用带框 caret，而文件夹树用普通 caret；solid/regular 的风格规则也没有定义。建议建立 icon map：云盘文件加 cloud 标识或换用 cloud-file 语义，折叠图标统一，只从 Font Awesome 5 选。 |
| 9 | [toolbar-button.scss](../packages/app-desktop/gui/styles/toolbar-button.scss#L40)、[theme.ts](../packages/lib/theme.ts#L128) | B、G | P2 | 新加的 `.-active` 用 `backgroundColorActive3`，它由 `backgroundColorHover3` 的 50% alpha 派生，比 hover 的背景还浅；截图里编辑/预览按钮的激活态很容易被当成普通底色。建议增强当前态（selectedColor、边框或下划线），或把 Preview/Edit 改成明确的分段控件。 |
| 10 | [note-count-label.scss](../packages/app-desktop/gui/Sidebar/styles/note-count-label.scss#L2) | E | P2 | NoteCount 使用 `colorFaded2`。按当前浅色主题计算，非选中行上的合成色对比度约 **3.28:1**，低于 4.5。改用 `colorFaded` 或专用辅助文字 token，并核对深色主题。 |
| 11 | [sidebar-top-nav.scss](../packages/app-desktop/gui/Sidebar/styles/sidebar-top-nav.scss#L22)、[sidebar-top-nav.scss](../packages/app-desktop/gui/Sidebar/styles/sidebar-top-nav.scss#L90) | C | P2 | 顶部导航与云盘树的展开/折叠按钮命中宽度只有 22px，低于 24×24 基线；云盘树行高也只有 28px。视觉图标可以保持小巧，但用 padding/伪元素补齐 24px 命中区，并统一 30px 左右的现有行高。 |
| 12 | [HomePage/style.scss](../packages/app-desktop/gui/HomePage/style.scss#L23)、[HomePage/style.scss](../packages/app-desktop/gui/HomePage/style.scss#L86)、[CloudDirectoryPage/style.scss](../packages/app-desktop/gui/CloudDirectoryPage/style.scss#L16) | B、H | P2 | 首页内容上限 1000px 且贴左上；云盘页是标题工具栏、路径条、表头、页脚四段横条加一张全宽空表。宽窗口下大面积留白，视觉上没有一个明确主角，容易落成通用 SaaS 模板。先定方向，再决定内容列宽/居中、削减重复 chrome、把「最近笔记/文件列表」做成真正的主角；不要用更多图标底块和卡片补空。 |
| 13 | [HomePage.tsx](../packages/app-desktop/gui/HomePage/HomePage.tsx#L160)、[CloudDirectoryPage.tsx](../packages/app-desktop/gui/CloudDirectoryPage/CloudDirectoryPage.tsx#L245)、[NoteTitleBar.tsx](../packages/app-desktop/gui/NoteEditor/NoteTitle/NoteTitleBar.tsx#L103) | B | P2 | 日期格式不统一：首页和云盘用 `YYYY-MM-DD HH:mm`，笔记标题栏用 locale 默认格式（截图里是 `16/12/2026 09:49`）。统一 formatter 或统一 locale 策略。 |
| 14 | [CloudFilePreviewWindow.tsx](../packages/app-desktop/gui/CloudFilePreview/CloudFilePreviewWindow.tsx#L70) | D | P2 | 预览加载失败只有错误文案，没有重试；文件读取失败时没有恢复路径。补 retry（或重新打开），错误态遵循「发生了什么 + 怎么修」。 |
| 15 | [HomePage.tsx](../packages/app-desktop/gui/HomePage/HomePage.tsx#L170) | D | P2 | 新建笔记/导入进行时只有按钮 `disabled` 和透明度变化，没有 loading 指示；操作超过 300ms 时用户无法判断是否在处理。增加忙碌文案/spinner，并保留清晰的失败反馈。 |

> 说明：第 10、11 项属于存量 Joplin 共享样式/组件，并非由本分支新增；它们处在本次主工作区视线内，所以仍列入。如果只处理本分支新增界面，可把这两项另立为共享 token/组件修复项。

> 更正：初版审查曾把「根文件夹与笔记同时高亮」列为问题，复核 `useSelectedSidebarIndexes.ts` 后确认这是截图里的 hover 态叠加，代码在选中可见子笔记时会取消父文件夹的 selected 态，因此该项已删除，不计入问题数。

## 美化机会地图

以下不是新问题，而是「如果决定做美化，优先把力气花在哪」。

### 全局（先于页面）

- 定义一套从 `--joplin-font-size` 派生的字号、间距、圆角、控件高度 token；不要每页发明倍数和 px。
- 两套视觉语言必须选一套：要么回到 Joplin 现有紧凑组件，要么明确升级到 modern.scss 的圆角体系并让所有页面遵守；不能旧按钮 3px、新按钮 8px、模态框 10px 混着来。
- 定义 icon map 和 solid/regular 规则：导航用 solid、内容用 regular 可以，但同一类动作必须一致；`caret`、`caret-square` 不能同时表达折叠/展开。
- 每页只保留一个大胆元素。当前首页、云盘页都在用「图标底块 + 圆角卡/按钮」制造亮点，但没有一个视觉焦点真正站住。
- 如果要做美工升级，建议建立少量原创的空态/品牌资产（例如空云盘、空笔记的一小组线描图），并统一许可和深色版本；不要直接引入毛球在家的珊瑚红与宠物插画。

### 侧栏

- 先解决 list 级操作与首行的挤压：增加「笔记本」区头，把折叠全部/新建目录放在区头；或者把操作挂到行尾并给所有行预留宽度。
- 统一行高（28 / 30）和图标起点；统一图标语义，让云盘文件与本地笔记一眼可区分。
- 侧栏现在是主要导航，不只是附属；要像正式树控件一样设计它的 hover / focus / selected / 拖拽状态和键盘路径。

### 首页

- 现在的两张动作卡更像是「功能入口占位」，不像主页的主角。可以保留一个主要的「新建笔记」入口，把「导入」降级为次级操作；把最近访问列表做成真正的页面主体。
- 去掉图标底块或让图标回到行内；用排版和留白而不是卡片堆叠建立层级。
- 最近访问列表缺少列说明，位置「笔记」和日期之间没有视觉分组；可以加轻量列头，或把位置/时间压成一行次级元信息。
- 补加载失败、忙碌状态；空态给出下一步动作，而不仅是「没有最近访问」。

### 云盘

- 当前「云盘」一词出现了三次（侧栏、页面标题、面包屑），四段横条也显得比内容更重。可合并为紧凑的页面头部：面包屑 + 操作按钮，把标题弱化。
- 文件列表是主角，应该借用 Joplin 现有列表的密度和排版，而不是另画一套表格。文件行的预览入口要显式可见或可通过键盘访问；双击可以保留为快捷方式。
- 统一文件/文件夹图标，给云盘文件加明确的云盘标识；处理错误横幅对比度和错误后的重试。
- 「拖动文件到文件夹即可移动」这种提示可以保留，但应该与当前操作上下文绑定，而不是固定占一整条页脚。

### 预览窗口

- 预览内容应该继承 Joplin 阅读体验：同一套字体、行高、代码/表格/引用样式，跟随用户字号与自定义 CSS。现在这套独立的 15px/960px 排版是割裂感的主要来源。
- 预览头部已有文件名；窗口标题又有文件名和「预览」，可以去掉重复信息，把「只读预览」做成轻量 chip。
- 完整 HTML 文档会跳过应用主题，需要考虑深色主题下的可读性或明确这是文件自身样式。

### 编辑器与工具栏

- 编辑/预览两个模式按钮现在的激活态太弱，容易和 hover 混淆；如果保留双图标，建议做成明确的分段切换，或给当前模式更强的填充/下划线。
- 统一日期格式、收紧标题栏右侧图标组；图标的视觉重量（线性/实心）和尺寸要对齐。
- 需要产品确认：移除 note list 后，笔记只以标题形式出现在侧栏树里，丢失了列表摘要。笔记很多时，这会比原来的列表更难扫读；这是布局/信息架构层面的取舍，不只是美化。

## A–I 覆盖

- **A Token 与资产：不通过。** 颜色和主题方向正确（未发现自定义 SCSS/TSX 硬编码颜色，颜色都走 CSS 变量或 themeStyle；未新增图标/插画依赖），但字号、间距、圆角、控件尺寸没有统一 token，图标语义/风格也没有规则；预览还自建了一套排版。见第 1、6、8 项。
- **B 布局与层级：不通过。** 侧栏操作与首行挤压、激活态弱于 hover、首页/云盘构图贴左上且 chrome 过多。见第 1、2、9、12、13 项。
- **C 触控与输入：不通过。** 文件预览只能双击（无键盘路径）；部分导航 toggle 命中宽 22px。见第 2、5、11 项。
- **D 状态：不通过。** 云盘页和预览已有 loading/empty/error 分支，是正向基础；但首页最近访问缺错误态、侧栏笔记加载失败被吞、预览错误无重试、首页操作无忙碌反馈。见第 3、4、14、15 项。
- **E 无障碍：不通过。** 全局 focus ring 和多数图标按钮的 aria-label 是正向基础；但文件行不可键盘预览、错误横幅 4.10:1、NoteCount 3.28:1。见第 5、7、10 项。另外，云盘树使用了 `role=tree/treeitem`，但没有实现类似本地文件夹树的 roving tabindex / 方向键导航，语义和实际键盘行为不一致，建议至少补齐方向键或降级语义。
- **F 文案：通过。** 本次范围内的可见文案都走了 `_()`，包括侧栏云盘错误、预览只读标签、空态和按钮；没有发现未本地化的用户可见硬编码句子。日期格式不一致归入 B 项。
- **G 动效：通过。** 只有 120ms 左右的颜色过渡，没有渐变/发光/大幅动画；当前重点不是动效。激活态问题是状态设计问题，记在第 9 项。
- **H AI 味：不通过（轻度，需要设计决策）。** 没有触碰「奶油底 + 陶土红」「黑底荧光」「渐变/玻璃」这类强特征，但「圆角卡 + 图标底块 + monospace 小路径」的 SaaS 模板感明显，并且缺少每页唯一的大胆焦点。见第 1、12 项。
- **I 验收记录：部分完成。** 已验证浅色主题的首页、云盘、笔记树+编辑器、预览和侧栏局部；未验证深色/自定义主题、窄窗口、长文件名、用户字号放大、键盘全流程、屏幕阅读器。尚无自动化的 token/图标 lint，也无改动前后截图对比（本轮没有改动）。

## 结论

**按 `design-review` 口径：修复后合并（0 P0 / 7 P1 / 8 P2）。**

但本轮不是代码合并审查；对下一步更准确的建议是：

1. **先修 P1**（第 1–7 项）：统一视觉原语和 token、修侧栏挤压、补错误/重试/键盘路径、修预览排版割裂和错误横幅对比度。
2. **再定方向**：确定是走「Joplin modern 紧凑桌面」还是更大胆的品牌化重塑；冻结字号/间距/圆角/图标 token 和 icon map。
3. **再做页面美化**：按侧栏 → 首页 → 云盘 → 预览 → 编辑器的顺序，只做方向内的收敛和打磨；不要先加装饰。
4. **最后验收**：浅色/深色/自定义主题、窄窗口、长文件名、字体放大、键盘全流程、错误态截图都要覆盖。

## 未验证 / 需要设计决策

### 未验证

- 深色主题、用户自定义主题、用户自定义 CSS 下的截图对比。
- 窄窗口、超长文件名/路径、大字号/系统缩放下是否裁切、挤压。
- 首页、侧栏笔记加载失败后的真实界面（目前只从源码确认缺少错误分支）。
- 云盘树的方向键/屏幕阅读器体验；文件行拖拽在真实鼠标操作下的手感。
- 未执行 Joplin 的类型检查/ lint/构建；本轮未改代码。

### 需要设计决策

- **视觉方向**：收敛到 Joplin 现有 modern 控件体系（推荐先做，风险最低），还是允许重新定义主色、圆角、排版和品牌资产？
- **笔记列表去留**：`MainScreen` 目前始终隐藏 note list，笔记只在侧栏树里显示标题。是否接受用侧栏树替代列表面板？若保留，是否要恢复摘要、排序等列表信息？
- **云盘与本地笔记的关系**：同一个 `.md` 同时出现在「云盘」和「笔记」下，是刻意的 file-first 设计还是过渡态？这会影响图标、信息和导航层级怎么统一。
- **默认阅读模式**：`NoteEditor` 在未设置 `visiblePanes` 时默认只显示 `viewer`；新打开的笔记默认预览、需要切换才编辑，是否符合预期？
- **预览的定位**：继续做独立只读窗口，还是复用主编辑器的阅读排版/设置？这会决定字号/字体 token 的复用方式。
- **是否引入美工资产**：是否需要为首页/云盘空态制作一组原创插画或品牌图形？如果继续走紧凑工具路线，建议不加插画，用排版和状态设计解决。

## 实施回执（同日后续）

用户确认了以下方向：允许重塑主色、圆角、排版与品牌资产；接受侧栏树替代 note list；云盘/本地重复出现同一文件是有意设计；默认编辑、预览为显式只读模式；只读预览继续独立窗口但复用主阅读器排版；首页与云盘空态使用原创插画。

选定方向为 **Grove**：常青主色、鼠尾草导航层、白纸工作区、香橼色只作插画点缀；设计约束见 `docs/design/joplins-visual-system.md`。当前分支持续维护的项目级 Skill 在 `.dsh/skills/joplins-ui/SKILL.md`。

### 已收口

- **第 1 项（token / 组件）**：新增 `gui/styles/joplins.scss`，定义圆角、间距、字号、行高、行高与控件节奏；`Button` 与工具栏按钮改用统一圆角；输入框圆角调整为 8px；首页/云盘使用共享 `Button`。默认浅色/深色主题换成 Grove 色板，其他内置主题保持可用。
- **第 2 项（侧栏挤压）**：目录区增加真正的区头，折叠全部/新建目录悬浮按钮落在区头上；补齐行尾内边距，修复 NoteCount 裁切。
- **第 3、4 项（错误与重试）**：首页最近访问有错误态、重试与 finally 复位；侧栏文件夹懒加载失败显示持续错误提示和重试按钮。新增对应 hook 测试。
- **第 5 项（键盘预览）**：云盘文件行与侧栏云文件行都增加显式预览按钮；云盘文件夹行已有 role/tabIndex/Enter/Space 路径。
- **第 6 项（预览排版）**：预览改为复用 Joplin `MarkupToHtml` 的 note style、主题、viewer 字体、custom CSS 与滚动条设置；原独立 `previewDocument` 阅读样式已删除（仅保留完整 HTML 检测）；完整 HTML 文档保留作者样式作为明确例外。
- **第 7 项（对比度）**：错误横幅改为中性背景加错误色文字/图标；NoteCount 改用 `colorFaded`。
- **第 8 项（图标语义）**：本地笔记使用 `far fa-sticky-note`，云盘文件保留 `far fa-file-alt`；折叠全部改用 angle-double 图标。
- **第 9 项（激活态）**：工具栏 `.-active` 改用 `selected-color2`；编辑/预览按钮的当前态强于 hover。
- **第 10、11 项（共享样式）**：NoteCount 对比度已修；顶部导航与云盘树 toggle 补到 24px 命中；行高统一到 30px 桌面密度。
- **第 12 项（构图）**：首页改为居中 960px 内容列；云盘去掉重复标题与固定页脚，改为紧凑面包屑头部 + 主文件列表；空态加入原创插画与主操作。
- **第 13、14、15 项**：首页、云盘、笔记标题栏统一 `YYYY-MM-DD HH:mm`；预览错误有重试；首页新建/导入提供 busy spinner 与无障碍状态。
- **默认模式**：`noteVisiblePanes` 与相关状态 fallback 从 viewer 改为 editor；遗留分栏设置归一化为编辑 pane。

### 验证

- 类型检查：`corepack yarn workspace @joplin/app-desktop tsc --noEmit`、`corepack yarn workspace @joplin/lib tsc --noEmit` 通过。
- 构建：`corepack yarn tsc`、gulp `bundle`、`compileSass` 通过。
- 测试：`useSidebarNotes`、`useSidebarListData`、`isCompleteHtmlDocument` 相关用例通过。
- 运行验证：用隔离 profile 启动构建后的 dev app，检查了首页（有/无最近访问）、云盘、笔记编辑态（移除已保存 pane 设置后仍默认进入编辑）、云文件预览的浅色与深色截图；预览在独立窗口中正确加载 note styles。

### 仍未覆盖

- 云盘空态需要清空线上 COS 目录才能真实触发，未对线上数据做写入；插画组件本身已在浅/深色下独立渲染检查。
- 首页错误、侧栏文件夹错误、预览读取失败只做了源码审查与 hook 测试，没有在运行实例中强制异常截图。
- 侧栏云盘树的完整方向键/roving focus 体验仍是后续事项；本轮的键盘预览路径落在显式按钮与云盘列表文件夹行上。
- 手动在浅色系统上强制 Joplin 深色主题时，macOS 原生标题栏仍跟随系统；这是现有平台行为，不属于本轮主题色板。

## 第二轮：图标与标题字系统（2026-12-17）

用户进一步要求更换主页、云盘、目录、笔记、回收站、标签以及新建/折叠等主图标，并统一所有界面标题的字体、字号和字重。

- 新增 `gui/joplinsIcons.tsx`：20×20 网格、1.7px 圆头线条、`currentColor` 的自绘图标族。主页、云盘、目录（翻开的书）、笔记（带书签的合本）、回收站、标签、新建目录、折叠/展开、树形展开箭头、笔记页、待办、云盘文件、云盘文件夹、预览眼睛均有独立字形。
- 这些图标已接入侧栏顶部导航、目录区头操作、目录/回收站/笔记树、笔记项、云端树、首页最近访问、云盘目录列表、云盘新建目录按钮和只读预览头部；`Button` 增加 `icon` 节点支持。Font Awesome 5 只继续承担导入、刷新、错误、加载等通用命令与工具动作。
- 新增 `--joplins-font-title`、`--joplins-title-weight`、`--joplins-section-weight`、`--joplins-title-letter-spacing` 与 `--joplins-icon-*` 尺寸 token。页面级 UI 标题（Home、云盘当前路径、笔记标题栏、DialogTitle、设置类屏幕标题）统一为同一标题字族、24px/700；分区标题（最近访问、设置分组、空态标题）统一为同一标题字族、16px/600。`packages/lib/theme.ts` 的 `h1Style`/`h2Style`/`dialogTitle` 同步该规则；侧栏「目录」「标签」组标签使用同一字族 12px/600。
- 笔记正文的 Markdown/富文本 H1–H6 仍按笔记内容样式渲染，不套用应用标题系统；这是有意保留的内容排版边界。
- 设计规范与项目级 Skill 已同步更新。图标尺寸与结构通过组件接触表、侧栏实际截图裁剪和真实应用窗口的部分截图检查；ESLint、类型检查、构建与相关测试通过。完整运行态标题/深色复验未能在当前会话完成，因为系统拒绝了对 Electron 窗口的 CUA 访问；仍需重启当前实例后人工确认。

## 第三轮：侧栏快捷新建笔记（2026-12-17）

用户反馈新建笔记必须先回主页，要求在笔记区提供快捷入口。

- 「笔记」根目录行尾、新建目录按钮左侧新增新建笔记按钮，使用共享的 `JoplinsPlusIcon` 和 24×24 命中区，`aria-label`/`title` 为「新建笔记」。点击后在笔记根目录创建新笔记并立即打开，不依赖当前所在的视图或文件夹；创建期间按钮禁用并显示 spinner。
- 首页的新建笔记入口复用同一个 `createNoteInNotesRoot` 流程，行为不变；补充了不依赖 active folder 的命令测试。
- 验证：类型检查、ESLint、cSpell、`newNote` 与侧栏 hook 测试通过；在隔离 profile 中检查了浅色/深色截图、按钮点击后的新笔记选中态，以及首页新建笔记入口。
