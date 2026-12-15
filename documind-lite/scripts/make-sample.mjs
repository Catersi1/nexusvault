import { PDFDocument, StandardFonts } from 'pdf-lib'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const outDir = path.dirname(fileURLToPath(import.meta.url))
const doc = await PDFDocument.create()
const font = await doc.embedFont(StandardFonts.Helvetica)
const bold = await doc.embedFont(StandardFonts.HelveticaBold)

const page = doc.addPage([612, 792])
const margin = 72
let y = 720

const line = (text, size = 12, f = font, gap = 22) => {
  page.drawText(text, { x: margin, y, size, font: f })
  y -= gap
}

line('ACME SUPPLY CO.', 20, bold, 28)
line('123 Industrial Blvd, Oklahoma City, OK 73102', 10, font, 24)
line('Invoice INV-2026-0417', 16, bold, 28)

line('Bill To:', 11, bold, 18)
line('Miza Dont Trip', 11, font, 16)
line('1400 N NE 36th St, Shawnee, OK 74864', 11, font, 16)
line('miza@example.com', 11, font, 28)

line('Invoice Date: December 9, 2026', 11, font, 16)
line('Due Date: January 8, 2027', 11, font, 16)
line('PO Number: PO-88213', 11, font, 28)

line('Items:', 12, bold, 20)
line('1. Office chairs ............... 4 x $129.99 .... $519.96', 11, font, 17)
line('2. Desk lamps .................. 6 x $24.50 ..... $147.00', 11, font, 17)
line('3. Shipping .................... 1 x $35.00 ...... $35.00', 11, font, 22)

line('Subtotal: $701.96', 11, font, 16)
line('Tax: $56.16', 11, font, 16)
line('Total Due: $758.12', 12, bold, 28)

line('Notes:', 12, bold, 18)
line('- Please reference the PO number with payment.', 11, font, 17)
line('- Send payment to ACH ending 4412.', 11, font, 17)
line('Action items:', 12, bold, 18)
line('- Confirm delivery schedule with the warehouse.', 11, font, 17)
line('- Review the quote before January 8.', 11, font, 20)

await mkdir(path.join(outDir, '..', 'public'), { recursive: true })
await writeFile(path.join(outDir, '..', 'public', 'sample.pdf'), await doc.save())
console.log('wrote public/sample.pdf')
