export type ModelOption = { id: string; label: string }

export type CloudProvider = {
  id: string
  label: string
  description: string
  baseUrl: string
  keyUrl: string
  models: ModelOption[]
  modelHint?: string
}

export const CUSTOM_ID = "custom"

export const CLOUD_PROVIDERS: CloudProvider[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    description: "适合日常问答，创建一个密钥就能用",
    baseUrl: "https://api.deepseek.com",
    keyUrl: "https://platform.deepseek.com/api_keys",
    models: [
      { id: "deepseek-flash", label: "DeepSeek Flash（推荐）" },
      { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro" },
    ],
  },
  {
    id: "qwen",
    label: "通义千问",
    description: "阿里云百炼，使用北京地域的 API Key",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    keyUrl: "https://bailian.console.aliyun.com/",
    models: [
      { id: "qwen-plus", label: "通义千问 Plus（推荐）" },
      { id: "qwen-turbo", label: "通义千问 Turbo" },
      { id: "qwen-max", label: "通义千问 Max" },
    ],
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    description: "智谱开放平台",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    keyUrl: "https://open.bigmodel.cn/usercenter/apikeys",
    models: [
      { id: "glm-5.3", label: "GLM-5.3（推荐）" },
      { id: "glm-4-flash", label: "GLM-4 Flash" },
    ],
  },
  {
    id: "kimi",
    label: "Kimi",
    description: "月之暗面开放平台",
    baseUrl: "https://api.moonshot.cn/v1",
    keyUrl: "https://platform.moonshot.cn/console/api-keys",
    models: [
      { id: "moonshot-v1-32k", label: "Kimi 32K（推荐）" },
      { id: "moonshot-v1-128k", label: "Kimi 128K" },
      { id: "moonshot-v1-8k", label: "Kimi 8K" },
    ],
  },
  {
    id: "doubao",
    label: "豆包",
    description: "火山方舟。模型名使用推理接入点 ID",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    keyUrl: "https://console.volcengine.com/ark",
    models: [],
    modelHint: "在火山方舟打开推理接入点，把 ep- 开头的 ID 填到下面。",
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    description: "一个密钥可以调用多家模型",
    baseUrl: "https://api.siliconflow.cn/v1",
    keyUrl: "https://cloud.siliconflow.cn/account/ak",
    models: [
      { id: "deepseek-ai/DeepSeek-V3.2", label: "DeepSeek V3.2（推荐）" },
      { id: "Qwen/Qwen2.5-7B-Instruct", label: "通义千问 2.5 7B" },
      { id: "deepseek-ai/DeepSeek-R1", label: "DeepSeek R1" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    description: "使用 OpenAI 的 API Key",
    baseUrl: "https://api.openai.com/v1",
    keyUrl: "https://platform.openai.com/api-keys",
    models: [
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini（推荐）" },
      { id: "gpt-4o", label: "GPT-4o" },
    ],
  },
  {
    id: CUSTOM_ID,
    label: "自定义",
    description: "服务商不在上面时，自己填接口地址和模型名",
    baseUrl: "",
    keyUrl: "",
    models: [],
  },
]

export const LOCAL_MODELS: ModelOption[] = [
  { id: "qwen2.5", label: "Qwen 2.5" },
  { id: "deepseek-r1", label: "DeepSeek R1" },
  { id: "llama3.1", label: "Llama 3.1" },
]

export const OLLAMA_URL = "http://127.0.0.1:11434/v1"

export function providerById(id: string) {
  return CLOUD_PROVIDERS.find((item) => item.id === id) ?? null
}

export function matchProvider(baseUrl: string) {
  const trimmed = baseUrl.replace(/\/$/, "")
  return CLOUD_PROVIDERS.find((item) => item.baseUrl && item.baseUrl.replace(/\/$/, "") === trimmed) ?? null
}
