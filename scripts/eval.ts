import { runEvaluation } from "../lib/eval/run"

async function main() {
  const report = await runEvaluation()
  console.log(report.accuracy.note)
  console.log(`技能触发 ${report.triggers.passed}/${report.triggers.total}`)
  console.log(`权限拦截 ${report.access.passed}/${report.access.total}`)
  console.log(`学业画像 ${report.portrait.passed}/${report.portrait.total}`)
  console.log(`检索自检 ${report.retrieval.passed ? 1 : 0}/${report.retrieval.total}`)
  if (report.accuracy.status === "ready") {
    const accuracy = report.accuracy
    console.log(
      `问答准确率 ${accuracy.passed}/${accuracy.total} = 技能命中 ${accuracy.skillPassed}/${accuracy.total} + 引用命中 ${accuracy.citationPassed}/${accuracy.total}`,
    )
    for (const item of accuracy.results) {
      if (!item.skillPassed) {
        console.log(
          `未通过技能：${item.id} / ${item.question} / 期望 ${item.expectedSkill ?? "未指定"}，实际命中 ${item.matchedSkills.length ? item.matchedSkills.join("、") : "无"}`,
        )
      }
      if (!item.citationPassed) {
        console.log(`未通过引用：${item.id} / ${item.question} / 前 5 条缺少 ${item.missingCite.join("、")}`)
        console.log(`  实际前 5 条：${item.topFiles.length ? item.topFiles.join("；") : "无"}`)
      }
    }
  }
  for (const item of report.triggers.results.filter((row) => !row.passed)) {
    console.log(`未通过触发：${item.id} / ${item.query}`)
  }
  if (!report.ok) process.exit(1)
}

main()
