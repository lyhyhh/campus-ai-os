import { runEvaluation } from "../lib/eval/run"

async function main() {
  const report = await runEvaluation()
  console.log(report.accuracy.note)
  console.log(`技能触发 ${report.triggers.passed}/${report.triggers.total}`)
  console.log(`权限拦截 ${report.access.passed}/${report.access.total}`)
  console.log(`学业画像 ${report.portrait.passed}/${report.portrait.total}`)
  console.log(`检索自检 ${report.retrieval.passed ? 1 : 0}/${report.retrieval.total}`)
  for (const item of report.triggers.results.filter((row) => !row.passed)) {
    console.log(`未通过触发：${item.id} / ${item.query}`)
  }
  if (!report.ok) process.exit(1)
}

main()
