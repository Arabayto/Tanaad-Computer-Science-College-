import { num, money } from './format'
import { feeStructureFor } from './registration'
export { stageInfo, stageText }

function stageInfo(source, courseId, totalPaid) {
  if (
    source &&
    (source.currentStageLabel ||
      source.currentStageDue !== undefined ||
      source.paidStages !== undefined ||
      source.totalStages !== undefined)
  ) {
    return {
      label: source.currentStageLabel || '',
      due:
        source.currentStageDue !== undefined && source.currentStageDue !== null
          ? num(source.currentStageDue)
          : null,
      paidStages: source.paidStages,
      totalStages: source.totalStages,
    }
  }
  const items = [...(feeStructureFor(courseId)?.items || [])].sort(
    (a, b) => num(a.sequenceOrder) - num(b.sequenceOrder),
  )
  if (!items.length) return null
  let paidLeft = num(totalPaid),
    paidStages = 0
  for (const item of items) {
    if (paidLeft >= num(item.amount)) {
      paidLeft -= num(item.amount)
      paidStages++
    } else
      return { label: item.itemName, due: num(item.amount) - paidLeft, paidStages, totalStages: items.length }
  }
  return { label: 'All stages paid', due: 0, paidStages, totalStages: items.length }
}
function stageText(info) {
  if (!info) return ''
  const parts: any[] = []
  if (info.label) parts.push(info.label)
  if (info.due !== null && info.due !== undefined) {
    parts.push(num(info.due) > 0 ? `${money(info.due)} due` : 'nothing due')
  }
  if (info.totalStages) parts.push(`${num(info.paidStages)}/${num(info.totalStages)} stages paid`)
  return parts.join(' · ')
}
