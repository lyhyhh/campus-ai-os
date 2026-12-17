import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Toaster } from "@/components/ui/sonner";
import { parseAppearance } from "@/lib/auth/preferences";
import "./globals.css";

export const metadata: Metadata = {
  title: "校园智能助手",
  description: "导入学校资料、调用技能，并根据学生自己提交的信息生成学业画像。",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const appearance = parseAppearance((await cookies()).get("campus_appearance")?.value)
  return (
    <html
      lang="zh-CN"
      className={`${appearance.theme === "dark" ? "dark" : "light"} h-full antialiased`}
      data-font={appearance.fontSize}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-background font-sans text-foreground">
        {children}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
