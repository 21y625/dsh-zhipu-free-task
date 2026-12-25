# 智谱免费任务 · 给主模型省钱的 DSH 插件

[![GitHub stars](https://img.shields.io/github/stars/21y625/dsh-zhipu-free-task?style=social)](https://github.com/21y625/dsh-zhipu-free-task/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%5E0.3.0--rc.5-blue)](package.json)
[![Listed on awesome-dsh-plugin](https://img.shields.io/badge/awesome--dsh--plugin-listed-2ea44f.svg)](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)

> **这个插件的用途就是省钱：** 把适合的简单文字任务交给智谱的免费模型，减少主模型的 token 消耗和 API 费用。主模型仍负责拆解、核验和最终交付。
>
> **English:** Save main-model tokens by delegating small, self-contained text tasks to Zhipu's free GLM models through the `zhipu_free_task` tool — with a global auto-delegation switch.

![智谱自动分配开关与三步流程](docs/feature.png)

## 30 秒上手

1. 在 DSH 的 **插件市场** 搜索 `智谱免费任务`（`dsh-zhipu-free-task`），安装并启用。
2. 用浏览器打开 `http://127.0.0.1:7268/zhipu-free/setup`，粘贴智谱开放平台（BigModel.cn）的 API Key 并保存。端口不同时，以工具错误里给出的地址为准。
3. 对助手说：“**用智谱免费模型把下面这段文字压缩成三条要点：……**”；或者打开左下角的 **智谱自动分配** 开关，让主模型自己把简单子任务交给它。

如果它帮你省了 token，欢迎 **[点这里给项目点一个 Star ⭐](https://github.com/21y625/dsh-zhipu-free-task/stargazers)**，也欢迎提 bug 或使用建议。

一次实际调用：

```text
task：只回复这一句话，不要添加其他内容：智谱免费任务接入成功。
返回：智谱免费任务接入成功。
[Zhipu glm-4-flash · input 106 / output 9 tokens · finish_reason=stop · unverified draft, verify before use]
```

## 为什么能省钱

主模型的输入、推理和输出都要计费。把整条任务交给主模型，它会自己承担全部生成和推理；用这个插件，主模型只发一段任务说明和必要材料，实际草稿由智谱免费模型生成，主模型只保留少量拆解、核验和收尾工作。

`dsh-zhipu-free-task` 给 DeepSeek Harness 增加 `zhipu_free_task` 工具：主助手把一条独立、低风险的文字任务发给智谱开放平台（BigModel.cn）免费的 `glm-4.7-flash`，拿回一份可供自己核验的草稿。`glm-4.7-flash` 访问量过大时，会自动回退到同样免费的 `glm-4-flash`。

**适合外包的情况：**

- 独立、自包含：只看任务说明和给定材料就能做，不需要当前对话或项目上下文。
- 低风险、可验收：摘要、从给定文本中抽取字段、翻译、分类、起标题、简单改写、按材料起草短文案。
- 输入长、输出短：这样省下的主模型工作，明显大于写任务说明和核验的成本。
- 材料可以外发：不包含密钥、私密代码或个人信息。

**不适合外包的情况：**

- 需要读项目文件、运行工具、改代码或联网查证的工作。
- 需要结合前文、做架构或最终决定、或给出医疗/法律/金融/安全等高风险建议。
- 很短的一两句话改写：任务单和核验的固定开销可能比主模型直接做还贵。

**一次小测试（只有一个样本，不等于平均保证）：**

- 不用插件：主模型缓存未命中输入 1,812、缓存读 14,720、输出 40,340 token，按本地 cost-meter 的 DeepSeek Flash 价目粗算约 **¥0.163**。
- 用插件：主模型输入 2,051、缓存读 31,872、输出 31,063 token，粗算约 **¥0.127**；智谱免费侧 423 输入 + 108 输出 token；主模型费用约省 **22%**（约 ¥0.036）。
- 但总 token 多了约 14%，而且智谱初稿只有 107 个汉字、写了给定事实之外的表述，主模型核验后自己重写了文案（上面的费用已包含核验和重写）。**想真正省钱，这个任务还不够稳；长材料类任务优先用 `inputFile`，由插件直接读文件，不要主模型再复制一遍。**

## 配置 API Key

插件安装并启用后，在浏览器打开 `http://127.0.0.1:7268/zhipu-free/setup`（DSH 的端口可能不同，以工具错误里给出的地址为准）。这个设置页只在本机回环地址开放，**不需要 DSH 登录**，所以从 Desktop 界面点链接或在普通浏览器里粘贴地址都可以打开。

<http://127.0.0.1:7268/zhipu-free/setup>

在智谱开放平台（<https://open.bigmodel.cn/>）的控制台创建 API Key，粘贴到设置页保存。密钥保存在本机 DSH 凭据存储的 `ZHIPU_API_KEY` 引用中，不进入会话记录或插件配置。设置页可以查看“是否已配置”，也可以清除保存的密钥。保存后不需要重启。

为支持无需 DSH 登录的本机设置页，插件注册了 `auth: 'anonymous'` 的本地 HTTP 路由 `/zhipu-free/setup` 和 `/zhipu-free/auto`。它们只接受回环地址、同源 Host/Origin 的请求，写入只接受 JSON；页面不会返回已保存密钥的值。只在同一台机器上使用。

## 使用

直接告诉助手把简单任务交给智谱：

> 用智谱免费模型把这段说明压缩成三条要点，我再决定采用哪条。

主模型也可以自行判断何时调用。工具输入是：

- `task`（必填）：完整、独立的任务说明和交付格式。不要把任务写成“把上面的内容……”，外包模型看不到当前对话。
- `input`（可选）：任务要使用的文本或事实材料。把本文的内容放进这里；只传任务真正需要的片段。
- `inputFile`（可选）：会话工作目录内的 UTF-8 文本文件路径。插件直接读取文件作为材料，主模型不需要把大段内容复制进 `input` 或工具参数，适合长文档摘要、抽取等任务；总字符数仍受 `maxInputChars` 限制。只接受当前会话工作目录内的普通文件。

工具会返回模型答案，并在末尾附上 `finish_reason` 和本次 token 用量。`finish_reason=length` 表示回答被输出上限截断；`sensitive` 表示被内容安全机制拦截。

## 自动分配开关

左下角侧栏底部（账户区域）有一个 **智谱自动分配** 开关，对本机所有会话生效。打开后，主助手在之后的每一轮里会自行判断并调用 `zhipu_free_task`，不需要你每轮都说“用智谱”：

- 只把独立、低风险、输入长而输出短的文字子任务交出去，例如写一段草稿、整理给定材料、抽取字段、翻译、分类、起标题。
- 开关会把一条简短的自动分配策略加入会话的系统提示，不改写你的消息，也不强制每一轮都调用工具。
- 主助手仍负责最终结果：检查格式与事实，失败或不合格时重做。需要项目上下文、工具、文件、决策或高风险建议的工作仍由主助手完成。
- 所有会话默认关闭；打开后新会话也会生效。开关状态保存在 profile 的 `zhipu-free-task.auto.json`，重启后会恢复。
- 关闭开关只是移除自动分配策略；工具仍在，主模型仍可能按工具说明在合适的小任务上使用。要彻底禁用，请停用整个插件。
- 未配置 API Key 时，开关旁会显示“未配置 API Key”；请先完成上面的设置。设置页打开失败时，开关显示“重试”，点击只会重新读取状态，不会改变开关。

## 边界

- **纯聊天**：该模型没有工具，不能读本地文件，也不能上网。插件不开启智谱的付费联网搜索工具。需要查资料时，先由主模型用 DSH 的 `web_search` / `web_fetch` 取回材料，再由主模型挑选要交给免费模型的片段并自行核对引用。
- **输出未经核验**：把返回当作草稿；主模型要按格式、事实、风格检查后再并入结果。失败一两次就由主模型接手。
- **数据会发给智谱**：任务说明、输入材料以及模型回复都会经过智谱 API。不要发送密钥、私密代码或个人信息。免费额度和数据使用规则以智谱开放平台为准。
- **限流与变动**：免费模型、额度和限速由智谱控制，可能变化。遇到 429 时会返回限流错误信息。
- **自动模式改变的是提示策略**：打开开关会把自动分配要求加入会话的系统提示；插件不会绕过主模型或改写用户消息，也不会强制每一轮都调用工具。

## 配置

插件的配置在 profile 的 `cordis.patch.yml` 里，通过 `/zhipu-free/setup` 不需要改这些值：

| 字段 | 默认值 | 含义 |
|---|---|---|
| `model` | `glm-4.7-flash` | 智谱模型 ID |
| `fallbackModels` | `[glm-4-flash]` | 主模型遇到限流或 5xx 时依次尝试的免费模型 |
| `endpoint` | `https://open.bigmodel.cn/api/paas/v4/chat/completions` | 对话补全端点 |
| `apiKeyEnv` | `ZHIPU_API_KEY` | DSH 凭据引用名（也作为环境变量名回退） |
| `maxOutputTokens` | `2048` | 输出 token 上限（64–32768） |
| `temperature` | `0.6` | 采样温度（0–1） |
| `enableThinking` | `false` | 是否开启思考；默认关闭，适合简单任务 |
| `timeoutMs` | `120000` | 单次请求超时（毫秒） |
| `maxInputChars` | `120000` | `task` 加 `input`/`inputFile` 的总字符上限（1000–500000） |

修改配置后，让插件重新加载或启动新的 DSH 会话即可。停用插件会移除工具和设置页。

## 错误排查

- **未配置智谱 API Key**：打开 `/zhipu-free/setup` 保存后重试。
- **HTTP 401 / 403**：在设置页重新保存有效的 BigModel API Key。
- **HTTP 429**：智谱限流，稍后重试或让主模型自己完成。
- **免费模型高峰期 429 / 5xx**：插件会先尝试 `fallbackModels`（默认 `glm-4-flash`）；全部失败时才会返回错误。
- **HTTP 400**：通常是模型 ID、限额或参数问题；错误信息会带上智谱的原始提示。
- **超时**：默认 120 秒，可以增大 `timeoutMs` 或让主模型自己做。

## 文件

- `index.js`：Host 插件入口、工具、设置页。
- `client.js`：左下角侧栏底部的“智谱自动分配”开关。
- `cordis.patch.yml`：安装时插入的配置行。
- `locale/en.json`、`locale/zh.json`：插件管理器的标题和说明。
- `icon.svg`：插件图标。
- `docs/feature.png`：README 首屏功能图。
- `test/plugin.test.mjs`：单元测试（12 项）。
- `LICENSE`：MIT 许可证。

## 许可

MIT，见 [LICENSE](LICENSE)。
