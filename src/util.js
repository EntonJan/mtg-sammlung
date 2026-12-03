export const COLORS = ['W', 'U', 'B', 'R', 'G']
export const COLOR_NAMES = { W: 'Weiß', U: 'Blau', B: 'Schwarz', R: 'Rot', G: 'Grün', C: 'Farblos' }

export const TYPES = [
  ['Creature', 'Kreatur'],
  ['Instant', 'Spontanzauber'],
  ['Sorcery', 'Hexerei'],
  ['Enchantment', 'Verzauberung'],
  ['Artifact', 'Artefakt'],
  ['Planeswalker', 'Planeswalker'],
  ['Land', 'Land'],
  ['Battle', 'Kampf'],
  ['Legendary Creature', 'Legendäre Kreatur'],
]

export const RARITIES = [
  ['common', 'Common'],
  ['uncommon', 'Uncommon'],
  ['rare', 'Rare'],
  ['mythic', 'Mythic'],
  ['special', 'Special'],
]

export const FINISH_LABEL = { normal: '', foil: 'Foil', etched: 'Etched', proxy: 'Proxy' }

export function unitPrice(card, finish) {
  if (!card) return null
  if (finish === 'proxy') return 0
  if (finish === 'normal') return card.eur ?? card.eurFoil
  return card.eurFoil ?? card.eur
}

export const euro = (v) =>
  v == null ? '–' : v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })

// Manakosten wie {2}{G}{G} in kleine farbige Symbole umwandeln
export function manaSymbols(cost) {
  if (!cost) return []
  return [...cost.matchAll(/\{([^}]+)\}|( \/\/ )/g)].map((m) => m[1] ?? '//')
}

// Hauptkategorien nach Kartentyp (Vorderseite zählt; Länder haben Vorrang)
export const GROUPS = [
  ['Creature', 'Kreaturen'],
  ['Planeswalker', 'Planeswalker'],
  ['Battle', 'Kämpfe'],
  ['Instant', 'Spontanzauber'],
  ['Sorcery', 'Hexereien'],
  ['Artifact', 'Artefakte'],
  ['Enchantment', 'Verzauberungen'],
  ['MDFC', 'MDFC (Zauber / Land)'],
  ['Land', 'Länder'],
  ['Other', 'Sonstige'],
]

export function groupOf(type = '') {
  const [front, back = ''] = type.split(' // ')
  if (front.includes('Land')) return 'Land'
  // Modale doppelseitige Karten: Zauber vorne, Land hinten (z. B. Sea Gate Restoration)
  if (back.includes('Land')) return 'MDFC'
  for (const [k] of GROUPS) if (k !== 'MDFC' && front.includes(k)) return k
  return 'Other'
}

// Untertypen der Vorderseite, z. B. "Creature — Elf Druid" → ["Elf", "Druid"]
export function subtypesOf(type = '') {
  const front = type.split(' // ')[0]
  const i = front.indexOf('—')
  return i < 0 ? [] : front.slice(i + 1).trim().split(/\s+/).filter(Boolean)
}

// Wunschliste: aktueller Preis ≤ Zielpreis?
export const wishAlarm = (w, cards) => {
  const p = unitPrice(cards[w.id], w.finish)
  return w.target != null && w.target !== '' && p != null && p <= Number(w.target)
}

// Läuft die App als Android-App (Capacitor)?
export const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.()

// Link zur Cardmarket-Seite der Karte (genaues Produkt, sonst Suche nach dem Namen)
// Cardmarket-Angebote genau dieses Printings: Verkäufer aus Deutschland (sellerCountry=7),
// Zustand Near Mint oder besser (minCondition=2); die Produktseite listet Angebote nach Preis aufsteigend.
// Nur möglich, wenn Scryfall die genaue Produktseite kennt – sonst null.
export const cardmarketBestUrl = (card, foil = false) => {
  if (!card?.cm || !/\/Products\/Singles\//.test(card.cm)) return null
  try {
    const u = new URL(card.cm)
    u.pathname = u.pathname.replace(/^\/(en|fr|es|it)\//, '/de/')
    u.searchParams.set('sellerCountry', '7')
    u.searchParams.set('minCondition', '2')
    if (foil) u.searchParams.set('isFoil', 'Y')
    else u.searchParams.delete('isFoil')
    return u.toString()
  } catch { return null }
}

export const cardmarketUrl = (card) =>
  card.cm || `https://www.cardmarket.com/de/Magic/Products/Search?searchString=${encodeURIComponent(card.name.split(' // ')[0])}`
