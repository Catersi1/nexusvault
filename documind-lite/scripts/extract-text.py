import fitz

doc = fitz.open('public/sample.pdf')
text = doc[0].get_text()
import os

os.makedirs('/tmp', exist_ok=True)
open('/tmp/sample.txt', 'w').write(text)
print('chars', len(text))
