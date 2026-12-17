import { redirect } from "next/navigation"
import { LoginForm } from "@/components/login-form"
import { loginErrorMessage } from "@/lib/auth/cas"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await readSession()) redirect("/")
  const params = await searchParams
  return <LoginForm notice={loginErrorMessage(params.error)} />
}
