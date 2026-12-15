import type { Extraction } from '../types'

const parseMoney = (value: string | undefined): number | null => {
  if (!value) return null
  const cleaned = value.replace(/[^0-9.,-]/g, '').replace(/,/g, '')
  if (!cleaned || !/\d/.test(cleaned)) return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
}

const fmt = (n: number): string =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Equal within two cents, or 0.5% for large numbers rounded on the source. */
const close = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 0.005)

/**
 * Deterministic arithmetic checks over the extracted values. Catches OCR/parse slips and
 * model arithmetic by recomputing line totals, the subtotal, and subtotal + tax = total.
 * Returns human-readable warnings; empty when the numbers are internally consistent.
 */
export function consistencyChecks(extraction: Extraction): string[] {
  const warnings: string[] = []

  const items = new Map<string, { qty?: number; unit?: number; total?: number }>()
  for (const rel of extraction.relationships) {
    const predicate = rel.predicate.trim().toLowerCase()
    if (predicate !== 'quantity' && predicate !== 'unit price' && predicate !== 'line total') continue
    const num = parseMoney(rel.object)
    if (num === null) continue
    const entry = items.get(rel.subject) ?? {}
    if (predicate === 'quantity') entry.qty = num
    else if (predicate === 'unit price') entry.unit = num
    else entry.total = num
    items.set(rel.subject, entry)
  }

  const lineTotals: number[] = []
  for (const [subject, entry] of items) {
    if (entry.total === undefined) continue
    lineTotals.push(entry.total)
    if (entry.qty !== undefined && entry.unit !== undefined && !close(entry.qty * entry.unit, entry.total)) {
      warnings.push(
        `Line item "${subject}" says ${entry.qty} × ${fmt(entry.unit)} = ${fmt(entry.total)}, but ${entry.qty} × ${fmt(entry.unit)} is ${fmt(entry.qty * entry.unit)}.`,
      )
    }
  }

  const keyValue = (re: RegExp) => extraction.keyValues.find((kv) => re.test(kv.key.trim()))
  const subtotal = parseMoney(keyValue(/^sub\s*total/i)?.value)
  const tax = parseMoney(keyValue(/^(tax|vat|sales\s+tax|gst)/i)?.value)
  const total = parseMoney(
    keyValue(/^(total(\s+due)?|balance(\s+due)?|amount\s+due|grand\s+total|total\s+amount)/i)?.value,
  )

  const lineSum = lineTotals.reduce((sum, value) => sum + value, 0)
  if (lineTotals.length >= 2 && subtotal !== null && !close(lineSum, subtotal)) {
    warnings.push(
      `The ${lineTotals.length} line items add up to ${fmt(lineSum)}, but Subtotal says ${fmt(subtotal)}.`,
    )
  }
  if (subtotal !== null && tax !== null && total !== null) {
    if (!close(subtotal + tax, total)) {
      warnings.push(
        `Subtotal ${fmt(subtotal)} + Tax ${fmt(tax)} = ${fmt(subtotal + tax)}, but Total says ${fmt(total)}.`,
      )
    }
  } else if (subtotal !== null && total !== null && tax === null && !close(subtotal, total)) {
    warnings.push(`Subtotal ${fmt(subtotal)} does not match Total ${fmt(total)} (no tax line found).`)
  }

  return warnings
}
