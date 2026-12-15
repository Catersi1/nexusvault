import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildFeatureGuidePdf, guideFileName } from '../src/lib/guide.ts'
const generatedAt = new Date().toISOString()
const bytes = buildFeatureGuidePdf({
  generatedAt, docs: 3, characters: 2841, entities: 9, located: 2,
  provider: 'DeepSeek API', model: 'deepseek-chat', cloud: true, appOrigin: 'http://192.168.4.20:4175',
})
const out = path.join('/tmp', guideFileName(generatedAt))
writeFileSync(out, bytes)
console.log('wrote', out, bytes.length, 'bytes ->', guideFileName(generatedAt))
