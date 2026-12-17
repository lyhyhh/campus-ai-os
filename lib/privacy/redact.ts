const LABELED =
  /(学号|工号|身份证号?|证件号|手机号?|联系电话|联系方式|邮箱|[Qq][Qq]号?|微信号?)([:：\s]*)([A-Za-z0-9@._+-]{4,40})/g

const LABELED_NAME = /(姓名|名字)([:：][ \t]*|[ \t]+)([\u4e00-\u9fff]{2,4})/g

// 标签与值跨行时，只有值独占一行（2-4 个汉字）才判定为真实姓名；
// 空表单里换行后紧跟的占位文字或无关内容不触发，避免误脱敏。
const LABELED_NAME_NEXT_LINE = /(姓名|名字)([:：][ \t]*)(\r?\n)[ \t]*([\u4e00-\u9fff]{2,4})[ \t]*(?=\r?\n|$)/gm

const LABELED_BIRTH = /(出生日期|出生年月|生日)([:：][ \t]*|[ \t]+)([0-9０-９]{4}[年/.-][0-9０-９]{1,2}[月/.-][0-9０-９]{1,2}日?)/g

const MOBILE = /(?<![0-9０-９])(?:\+?86[ -]?)?[1１][3-9３-９](?:[ -]?[0-9０-９]){9}(?![0-9０-９])/g
const LANDLINE = /(?<![0-9０-９])0[0-9０-９]{2,3}-?[0-9０-９]{7,8}(?![0-9０-９])/g
const ID_CARD = /(?<![0-9０-９])[0-9０-９]{17}[0-9XxＸｘ０-９](?![0-9０-９XxＸｘ])/g
const BARE_CARD = /(?<![0-9０-９])((?:[0-9０-９][ -]?){15,18}[0-9０-９])(?![0-9０-９])/g
const LABELED_CARD = /(银行卡|卡号)([:：]\s*|\s+)((?:[0-9０-９]{4}[\s-]?){3}[0-9０-９]{4,7})/g

function luhn(digits: string) {
  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = digits.charCodeAt(index) - 48
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

// 只在匹配到的候选段内做全角→半角归一，用于位数与 Luhn 校验；不改动全文其他字符。
function halfWidth(text: string) {
  return text.replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
}

function maskLabeledCards(input: string) {
  return input.replace(LABELED_CARD, (match, label: string, sep: string, raw: string) => {
    const digits = halfWidth(raw).replace(/[\s-]/g, "")
    if ((digits.length !== 16 && digits.length !== 17 && digits.length !== 18 && digits.length !== 19) || !luhn(digits)) return match
    return `${label}${sep}[已脱敏]`
  })
}

function maskBareCards(input: string) {
  return input.replace(BARE_CARD, (match) => {
    const digits = halfWidth(match).replace(/[ -]/g, "")
    if (digits.length === 18 || !luhn(digits)) return match
    return "[银行卡已脱敏]"
  })
}

export function redactCampusText(input: string) {
  let text = input
  text = text.replace(LABELED, "$1$2[已脱敏]")
  text = text.replace(LABELED_NAME, "$1$2[已脱敏]")
  text = text.replace(LABELED_NAME_NEXT_LINE, "$1$2$3[已脱敏]")
  text = text.replace(LABELED_BIRTH, "$1$2[已脱敏]")
  text = maskLabeledCards(text)
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[邮箱已脱敏]")
  text = text.replace(ID_CARD, "[证件已脱敏]")
  text = maskBareCards(text)
  text = text.replace(MOBILE, "[电话已脱敏]")
  text = text.replace(LANDLINE, "[电话已脱敏]")
  return text
}

export function prepareChunkText(_docType: string, text: string) {
  return redactCampusText(text)
}
