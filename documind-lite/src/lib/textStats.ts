const STOPWORDS = new Set(
  (
    'a about above after again against all am an and any are as at be because been before being below between both but by ' +
      'can did do does doing down during each few for from further had has have having he her here hers herself him ' +
      'himself his how if in into is it its itself just me more most my myself no nor not now of off on once only ' +
      'or other our ours ourselves out over own same she should so some such than that the their theirs them ' +
      'themselves then there these they this those through to too under until up very was we were what when ' +
      'where which while who whom why will with you your yours yourself yourselves pdf pdfs document documents ' +
      'page pages image images file files text amount amounts date dates number numbers total totals'
  ).split(/\s+/),
)

export function topWords(text: string, limit = 40): { word: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const raw of text.toLowerCase().match(/[a-z][a-z']{2,}/g) ?? []) {
    const word = raw.replace(/'/g, '')
    if (word.length < 4 || STOPWORDS.has(word)) continue
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit)
}