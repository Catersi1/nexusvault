import fitz

doc = fitz.open('public/sample.pdf')
pix = doc[0].get_pixmap(dpi=200)
pix.save('public/scanned.png')

out = fitz.open()
page = out.new_page(width=pix.width, height=pix.height)
page.insert_image(fitz.Rect(0, 0, pix.width, pix.height), filename='public/scanned.png')
out.save('public/scanned.pdf')

print('wrote scanned.png', pix.width, pix.height)
