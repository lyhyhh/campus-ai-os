"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/components/workbench/api"
import { CLOUD_PROVIDERS, CUSTOM_ID, LOCAL_MODELS, OLLAMA_URL, providerById } from "@/lib/model/providers"

type ModelForm = {
  llmConfigured: boolean
  localConfigured: boolean
  llmModel: string
  localModel: string
  cloudBaseUrl: string
  localBaseUrl: string
  cloudProvider: string
  cloudKeySet: boolean
  localKeySet: boolean
  warning: string
}

export function ModelView({ onSaved, canManage }: { onSaved?: () => void; canManage: boolean }) {
  const [status, setStatus] = useState<ModelForm | null>(null)
  const [providerId, setProviderId] = useState("deepseek")
  const [modelId, setModelId] = useState("deepseek-flash")
  const [customModel, setCustomModel] = useState("")
  const [customUrl, setCustomUrl] = useState("")
  const [cloudKey, setCloudKey] = useState("")
  const [localPlace, setLocalPlace] = useState("custom")
  const [localUrl, setLocalUrl] = useState("")
  const [localModelId, setLocalModelId] = useState(CUSTOM_ID)
  const [localCustomModel, setLocalCustomModel] = useState("")
  const [localKey, setLocalKey] = useState("")
  const [saving, setSaving] = useState("")
  const [error, setError] = useState("")

  const provider = providerById(providerId) ?? CLOUD_PROVIDERS[0]
  const presetModels = provider.models
  const modelIsCustom = providerId === CUSTOM_ID || presetModels.length === 0 || modelId === CUSTOM_ID

  function apply(data: ModelForm) {
    setStatus(data)
    const nextProvider = providerById(data.cloudProvider) ? data.cloudProvider : "deepseek"
    const preset = providerById(nextProvider)
    setProviderId(nextProvider)
    if (nextProvider === CUSTOM_ID) {
      setModelId(CUSTOM_ID)
      setCustomModel(data.llmModel)
      setCustomUrl(data.cloudBaseUrl)
    } else if (preset && data.llmModel && preset.models.some((item) => item.id === data.llmModel)) {
      setModelId(data.llmModel)
      setCustomModel("")
      setCustomUrl("")
    } else if (data.llmModel && preset && !preset.models.some((item) => item.id === data.llmModel)) {
      setModelId(CUSTOM_ID)
      setCustomModel(data.llmModel)
      setCustomUrl("")
    } else {
      setModelId(preset?.models[0]?.id ?? CUSTOM_ID)
      setCustomModel("")
      setCustomUrl("")
    }
    if (data.localBaseUrl === OLLAMA_URL) {
      setLocalPlace("ollama")
      setLocalUrl(OLLAMA_URL)
    } else {
      setLocalPlace("custom")
      setLocalUrl(data.localBaseUrl)
    }
    if (LOCAL_MODELS.some((item) => item.id === data.localModel)) {
      setLocalModelId(data.localModel)
      setLocalCustomModel("")
    } else {
      setLocalModelId(CUSTOM_ID)
      setLocalCustomModel(data.localModel)
    }
  }

  useEffect(() => {
    if (!canManage) return
    let cancelled = false
    api<ModelForm>("/api/model")
      .then((data) => {
        if (!cancelled) apply(data)
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "模型设置没有载入")
      })
    return () => {
      cancelled = true
    }
  }, [canManage])

  function chooseProvider(id: string) {
    const next = providerById(id)
    setProviderId(id)
    setModelId(next?.models[0]?.id ?? CUSTOM_ID)
    setCustomModel("")
    if (id !== CUSTOM_ID) setCustomUrl("")
  }

  async function saveCloud() {
    const model = modelIsCustom ? customModel.trim() : modelId
    setSaving("cloud")
    try {
      const data = await api<ModelForm>("/api/model", {
        method: "POST",
        body: JSON.stringify({ target: "cloud", provider: providerId, model, baseUrl: customUrl, apiKey: cloudKey }),
      })
      apply({
        ...data,
        cloudKeySet: Boolean(cloudKey) || Boolean(status?.cloudKeySet),
        localKeySet: Boolean(status?.localKeySet),
      })
      setCloudKey("")
      toast.success("云端模型已保存，回到任务里就能用")
      onSaved?.()
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "没有保存")
    } finally {
      setSaving("")
    }
  }

  async function saveLocal() {
    const baseUrl = localPlace === "ollama" ? OLLAMA_URL : localUrl.trim()
    const model = localModelId === CUSTOM_ID ? localCustomModel.trim() : localModelId
    setSaving("local")
    try {
      const data = await api<ModelForm>("/api/model", {
        method: "POST",
        body: JSON.stringify({ target: "local", baseUrl, model, apiKey: localKey }),
      })
      apply({
        ...data,
        cloudKeySet: Boolean(status?.cloudKeySet),
        localKeySet: Boolean(localKey) || Boolean(status?.localKeySet),
      })
      setLocalKey("")
      toast.success(baseUrl ? "校园本地模型已保存" : "已清空校园本地模型")
      onSaved?.()
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "没有保存")
    } finally {
      setSaving("")
    }
  }

  const address = providerId === CUSTOM_ID ? customUrl.trim() : provider.baseUrl

  if (!canManage) {
    return (
      <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
        <div className="mx-auto max-w-3xl">
          <p className="text-xs tracking-[0.16em] text-zinc-500">路由</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">模型</h1>
          <p className="mt-3 rounded-2xl border bg-white px-4 py-3 text-sm leading-6 text-zinc-700">
            模型配置仅管理员可用。云端与校园本地模型的服务商、密钥和路由由管理员统一维护，需要调整时请联系管理员。
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs tracking-[0.16em] text-zinc-500">路由</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">模型</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">选服务商和模型，再粘贴 API Key，保存后任务就会调用它。接口地址已经按服务商填好，不用自己查。</p>
        <p className="mt-2 text-sm leading-6 text-zinc-600">个人成绩和内部资料不会发到云端。学校机器上的本地模型可以另外接，没有也可以先用云端处理公开资料。</p>
        {status ? <p className="mt-3 rounded-2xl border bg-white px-4 py-3 text-sm leading-6 text-zinc-700">{status.warning}</p> : null}
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <form
          className="mt-4 rounded-2xl border bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void saveCloud()
          }}
        >
          <h2 className="font-medium">云端模型</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">{status?.cloudKeySet ? "密钥已保存。要换一把新的，粘贴后再次保存；留空则继续用原来的。" : "还没有密钥。到服务商网站创建一个，粘贴到下面即可。"}</p>
          <label className="mt-3 block text-xs text-zinc-500">
            服务商
            <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={providerId} onChange={(event) => chooseProvider(event.target.value)}>
              {CLOUD_PROVIDERS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-1 text-xs leading-5 text-zinc-500">{provider.description}</p>
          {presetModels.length > 0 ? (
            <label className="mt-3 block text-xs text-zinc-500">
              模型
              <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={modelId} onChange={(event) => setModelId(event.target.value)}>
                {presetModels.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
                <option value={CUSTOM_ID}>手动填写模型名</option>
              </select>
            </label>
          ) : null}
          {modelIsCustom ? (
            <label className="mt-3 block text-xs text-zinc-500">
              模型名
              <Input className="mt-1" value={customModel} placeholder={provider.modelHint ? "ep- 开头的接入点 ID" : "例如厂商文档里的模型名"} onChange={(event) => setCustomModel(event.target.value)} />
            </label>
          ) : null}
          {provider.modelHint ? <p className="mt-1 text-xs leading-5 text-zinc-500">{provider.modelHint}</p> : null}
          {providerId === CUSTOM_ID ? (
            <label className="mt-3 block text-xs text-zinc-500">
              接口地址
              <Input className="mt-1" value={customUrl} placeholder="https://api.example.com/v1" onChange={(event) => setCustomUrl(event.target.value)} />
            </label>
          ) : (
            <p className="mt-3 text-xs leading-5 text-zinc-500">接口地址已填好：{address}</p>
          )}
          <label className="mt-4 block text-sm font-medium">
            API Key
            <Input className="mt-1" type="password" autoComplete="off" value={cloudKey} placeholder="粘贴 API Key" onChange={(event) => setCloudKey(event.target.value)} />
          </label>
          {provider.keyUrl ? (
            <a className="mt-2 inline-block text-xs text-zinc-600 underline" href={provider.keyUrl} target="_blank" rel="noreferrer">
              去{provider.label}创建密钥
            </a>
          ) : null}
          <Button className="mt-4" type="submit" disabled={saving === "cloud"}>
            {saving === "cloud" ? "正在保存…" : "保存并使用"}
          </Button>
        </form>
        <form
          className="mt-4 rounded-2xl border bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void saveLocal()
          }}
        >
          <h2 className="font-medium">校园本地模型</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">学校已经在内网部署模型时再填。没有可以留空。敏感内容只会发到这里。</p>
          <label className="mt-3 block text-xs text-zinc-500">
            运行位置
            <select
              className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm"
              value={localPlace}
              onChange={(event) => {
                const value = event.target.value
                setLocalPlace(value)
                if (value === "ollama") setLocalUrl(OLLAMA_URL)
              }}
            >
              <option value="ollama">Ollama（这台电脑）</option>
              <option value="custom">学校给定的地址</option>
            </select>
          </label>
          {localPlace === "custom" ? (
            <label className="mt-3 block text-xs text-zinc-500">
              接口地址
              <Input className="mt-1" value={localUrl} placeholder="http://10.0.0.8:8000/v1" onChange={(event) => setLocalUrl(event.target.value)} />
            </label>
          ) : (
            <p className="mt-3 text-xs leading-5 text-zinc-500">接口地址已填好：{OLLAMA_URL}</p>
          )}
          <label className="mt-3 block text-xs text-zinc-500">
            模型
            <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={localModelId} onChange={(event) => setLocalModelId(event.target.value)}>
              {LOCAL_MODELS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
              <option value={CUSTOM_ID}>手动填写模型名</option>
            </select>
          </label>
          {localModelId === CUSTOM_ID ? (
            <label className="mt-3 block text-xs text-zinc-500">
              模型名
              <Input className="mt-1" value={localCustomModel} placeholder="与学校部署的名称一致" onChange={(event) => setLocalCustomModel(event.target.value)} />
            </label>
          ) : null}
          <label className="mt-3 block text-xs text-zinc-500">
            API 密钥
            <Input className="mt-1" type="password" autoComplete="off" value={localKey} placeholder="本地没有密钥就留空" onChange={(event) => setLocalKey(event.target.value)} />
          </label>
          <Button className="mt-4" type="submit" disabled={saving === "local"}>
            {saving === "local" ? "正在保存…" : "保存本地模型"}
          </Button>
        </form>
      </div>
    </div>
  )
}
