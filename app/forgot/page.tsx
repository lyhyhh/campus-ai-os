import type { Metadata } from "next"
import { casForgotUrl } from "@/lib/auth/cas"

export const metadata: Metadata = { title: "找回密码 · 校园智能助手" }
export const dynamic = "force-dynamic"

export default function ForgotPage() {
  const schoolReset = casForgotUrl()
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f3f2ef] px-4 py-10">
      <article className="w-full max-w-lg rounded-2xl border bg-white p-6">
        <p className="text-xs tracking-[0.16em] text-zinc-500">校园智能助手</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">找回密码</h1>
        <p className="mt-3 text-sm leading-6 text-zinc-600">本系统不开放注册，也不用短信重置密码。密码分两种，走不同的找回方式。</p>
        <section className="mt-5 rounded-xl bg-zinc-50 p-4 text-sm leading-6">
          <h2 className="font-medium">华商E家密码</h2>
          <p className="mt-1 text-zinc-600">学校统一身份认证的密码在华商E家找回。已绑定手机的，用短信验证；手机不能用时，按学校页面的身份核验办理。</p>
          <a className="mt-3 inline-flex h-8 items-center rounded-lg bg-zinc-950 px-3 text-sm text-white" href={schoolReset} target="_blank" rel="noreferrer">
            前往华商E家找回密码
          </a>
        </section>
        <section className="mt-3 rounded-xl bg-zinc-50 p-4 text-sm leading-6">
          <h2 className="font-medium">管理员开通的本地密码</h2>
          <p className="mt-1 text-zinc-600">这类密码只由管理员在「账号」里重置。请联系管理员，不要在这里自行设置新密码。</p>
        </section>
        <a className="mt-5 inline-block text-sm text-zinc-600 underline" href="/login">
          返回登录
        </a>
      </article>
    </main>
  )
}
