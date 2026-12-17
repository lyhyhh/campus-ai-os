import { createHmac, randomUUID } from "crypto"

export function smsConfigured() {
  return Boolean(
    process.env.SMS_ACCESS_KEY_ID &&
      process.env.SMS_ACCESS_KEY_SECRET &&
      process.env.SMS_SIGN_NAME &&
      process.env.SMS_TEMPLATE_CODE,
  )
}

function percentEncode(value: string) {
  return encodeURIComponent(value).replace(/\+/g, "%20").replace(/\*/g, "%2A").replace(/%7E/g, "~")
}

export async function sendSmsCode(phone: string, code: string) {
  if (!smsConfigured()) throw new Error("短信服务未配置，不能绑定。")
  const params: Record<string, string> = {
    AccessKeyId: process.env.SMS_ACCESS_KEY_ID ?? "",
    Action: "SendSms",
    Format: "JSON",
    PhoneNumbers: phone,
    RegionId: "cn-hangzhou",
    SignName: process.env.SMS_SIGN_NAME ?? "",
    SignatureMethod: "HMAC-SHA1",
    SignatureNonce: randomUUID(),
    SignatureVersion: "1.0",
    TemplateCode: process.env.SMS_TEMPLATE_CODE ?? "",
    TemplateParam: JSON.stringify({ code }),
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    Version: "2017-05-25",
  }
  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(params[key])}`)
    .join("&")
  const stringToSign = `POST&${percentEncode("/")}&${percentEncode(canonical)}`
  const signature = createHmac("sha1", `${process.env.SMS_ACCESS_KEY_SECRET}&`)
    .update(stringToSign)
    .digest("base64")
  const body = `${canonical}&${percentEncode("Signature")}=${percentEncode(signature)}`
  let payload: { Code?: string } = {}
  try {
    const response = await fetch("https://dysmsapi.aliyuncs.com/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10000),
    })
    payload = (await response.json()) as { Code?: string }
  } catch {
    throw new Error("短信服务没有连上。请稍后再试。")
  }
  if (payload.Code !== "OK") {
    throw new Error(`短信没有发出（${payload.Code || "未知错误"}）。请检查签名、模板和密钥。`)
  }
}
