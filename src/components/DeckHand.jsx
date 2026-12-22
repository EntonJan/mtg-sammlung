import { useMemo, useState } from 'react'
import { catsOf, tagKey } from '../categories'
import { groupOf } from '../util'

// Fisher-Yates
function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// MDFCs (Zauber / Land) zählen in der Starthand als spielbares Land
const isLand = (c) => ['Land', 'MDFC'].includes(groupOf(c.type))

// Ramp-Modell für die Commander-on-Curve-Simulation (Farben werden nicht berücksichtigt):
// { cost, amount, now } – now = Mana schon im selben Zug nutzbar (Artefakte), sonst ab dem nächsten Zug
const ADD_RE = /\{T\}(?:,[^:]*)?: Add ((?:\{[^}]+\})+|one mana|two mana|three mana)/i
function rampOf(card, tagged) {
  const type = (card.type || '').split(' // ')[0]
  if (/Land/.test(type)) return null
  const text = card.text || ''
  const cost = card.cmc || 0
  if (/land cards?[^.]*onto the battlefield/i.test(text)) {
    return { cost, amount: /put (them|both|those cards) onto the battlefield/i.test(text) ? 2 : 1, now: false }
  }
  if (!/Instant|Sorcery/.test(type)) {
    const m = text.match(ADD_RE)
    if (m) {
      const amount = /^two/i.test(m[1]) ? 2 : /^three/i.test(m[1]) ? 3 : /^one/i.test(m[1]) ? 1 : Math.min(3, (m[1].match(/\{/g) || []).length)
      return { cost, amount, now: /Artifact/.test(type) && !/Creature/.test(type) }
    }
  }
  return tagged ? { cost, amount: 1, now: false } : null
}

// Eine Partie bis Zug `limit`: 1 Landdrop pro Zug, Ramp wird gierig gewirkt (günstigste zuerst).
// Liefert den ersten Zug, in dem `need` Mana verfügbar ist (oder 0, wenn nicht bis `limit`).
function firstCastTurn(order, need, limit) {
  const hand = order.slice(0, 7)
  let next = 7, lands = 0, rocks = 0, pending = 0
  for (let t = 1; t <= limit; t++) {
    if (next < order.length) hand.push(order[next++]) // Commander/Mehrspieler: auch in Zug 1 ziehen
    rocks += pending; pending = 0
    const li = hand.findIndex((x) => x.land)
    if (li >= 0) { hand.splice(li, 1); lands++ }
    let mana = lands + rocks
    if (mana >= need) return t
    const ramps = hand.filter((x) => x.ramp).sort((a, b) => a.ramp.cost - b.ramp.cost)
    for (const x of ramps) {
      if (x.ramp.cost > mana) break
      mana -= x.ramp.cost
      hand.splice(hand.indexOf(x), 1)
      if (x.ramp.now) { rocks += x.ramp.amount; mana += x.ramp.amount } else pending += x.ramp.amount
    }
    if (mana >= need) return t
  }
  return 0
}

// Reiter „Probehand“: Starthand ziehen, Mulligan, weiterziehen + Simulation über viele Hände
export default function DeckHand({ deck, rows, commanderKeys, onOpen, onPlay }) {
  // Bibliothek = alle Karten außer Commander, nach Anzahl aufgefächert
  const library = useMemo(() => {
    const lib = []
    for (const r of rows) {
      if (commanderKeys.has(r.key)) continue
      for (let i = 0; i < r.qty; i++) lib.push({ uid: `${r.key}#${i}`, card: r.card })
    }
    return lib
  }, [rows, commanderKeys])

  const [deckOrder, setDeckOrder] = useState(() => shuffle(library))
  const [drawn, setDrawn] = useState(7)
  const [mulligans, setMulligans] = useState(0)

  const newHand = (mull = 0) => { setDeckOrder(shuffle(library)); setDrawn(7); setMulligans(mull) }
  const hand = deckOrder.slice(0, drawn)
  const lands = hand.filter((x) => isLand(x.card)).length

  if (library.length < 7) return <p className="muted">Für eine Probehand braucht das Deck mindestens 7 Karten (ohne Commander).</p>

  return (
    <div className="hand-wrap">
      <div className="hand-actions">
        <button className="btn primary" onClick={() => newHand(0)}>Neue Hand</button>
        <button className="btn" onClick={() => newHand(mulligans + 1)}>Mulligan</button>
        <button className="btn" disabled={drawn >= deckOrder.length} onClick={() => setDrawn((d) => d + 1)}>Karte ziehen</button>
        {onPlay && <button className="btn" onClick={onPlay} title="Dein Deck mit echten Regeln in Forge Web gegen eine KI testen">Mit Forge testen →</button>}
        <span className="muted">
          {drawn} Karten · {lands} {lands === 1 ? 'Land' : 'Länder'}
          {drawn > 7 && ` · Zug ${drawn - 7}`}
        </span>
      </div>
      {mulligans > 0 && (
        <p className="hint">
          Mulligan {mulligans}: Lege {mulligans === 1 ? 'keine Karte (der erste Mulligan ist im Commander frei)' : `${mulligans - 1} Karte${mulligans > 2 ? 'n' : ''}`} unter die Bibliothek.
        </p>
      )}
      <div className="hand">
        {hand.map((x, i) => (
          <img key={x.uid} src={x.card.img} alt={x.card.name} title={x.card.name}
            className={i >= 7 ? 'drawn' : ''} onClick={() => onOpen(x.card)} />
        ))}
      </div>

      <Simulation library={library} deck={deck} commanders={rows.filter((r) => commanderKeys.has(r.key)).map((r) => r.card)} />
    </div>
  )
}

function Simulation({ library, deck, commanders = [] }) {
  const [res, setRes] = useState(null)
  const N = 2000

  const run = () => {
    const tags = deck.tags || {}
    const cats = catsOf(deck).map((c) => c.name)
    const landDist = Array(8).fill(0)
    const catOpen = Object.fromEntries(cats.map((c) => [c, 0]))
    const catT3 = Object.fromEntries(cats.map((c) => [c, 0]))
    let goodHands = 0
    const prepped = library.map((x) => ({ ...x, land: isLand(x.card), ramp: isLand(x.card) ? null : rampOf(x.card, (tags[tagKey(x.card)] || []).includes('Ramp')) }))
    const cmds = commanders.map((c) => ({ name: c.name, cmc: Math.max(1, Math.round(c.cmc || 0)), onCurve: 0, early: 0 }))
    for (let n = 0; n < N; n++) {
      const s = shuffle(library)
      const sp = shuffle(prepped)
      for (const c of cmds) {
        const t = firstCastTurn(sp, c.cmc, c.cmc)
        if (t) { c.onCurve++; if (t < c.cmc) c.early++ }
      }
      const open = s.slice(0, 7)
      const t3 = s.slice(0, 10) // Commander/Mehrspieler: jeder zieht ab Zug 1 → bis Zug 3 = 10 Karten
      const l = open.filter((x) => isLand(x.card)).length
      landDist[l]++
      if (l >= 2 && l <= 4) goodHands++
      for (const c of cats) {
        if (open.some((x) => (tags[tagKey(x.card)] || []).includes(c))) catOpen[c]++
        if (t3.some((x) => (tags[tagKey(x.card)] || []).includes(c))) catT3[c]++
      }
    }
    setRes({ landDist, catOpen, catT3, goodHands, cmds, rampCount: prepped.filter((x) => x.ramp).length, cats: cats.filter((c) => library.some((x) => (tags[tagKey(x.card)] || []).includes(c))) })
  }

  const pct = (n) => `${Math.round((n / N) * 100)} %`
  const max = res ? Math.max(...res.landDist) : 1

  return (
    <section className="stat-card sim">
      <div className="cat-top">
        <h3>Simulation ({N.toLocaleString('de-DE')} Starthände)</h3>
        <button className="btn small" onClick={run}>{res ? 'Neu berechnen' : 'Berechnen'}</button>
      </div>
      {!res && <p className="muted small">Wie oft hat deine Starthand genug Länder – und wie oft Ramp, Draw usw.?</p>}
      {res && (
        <>
          <div className="stat-tiles">
            <div className="tile-stat"><span className="muted small">Starthand mit 2–4 Ländern</span><b>{pct(res.goodHands)}</b></div>
            {res.cmds.map((c) => (
              <div key={c.name} className="tile-stat" title={`Wahrscheinlichkeit, dass bis spätestens Zug ${c.cmc} genug Mana für ${c.name} (${c.cmc} Mana) da ist: 1 Landdrop pro Zug, Ramp wird früh gewirkt (${res.rampCount} Ramp-Karten erkannt). Farben werden nicht geprüft, Mulligans nicht simuliert.`}>
                <span className="muted small">Commander on Curve{res.cmds.length > 1 ? ` · ${c.name.split(',')[0]}` : ''} (bis Zug {c.cmc})</span>
                <b>{pct(c.onCurve)}</b>
                {c.early > 0 && <span className="muted small">davon früher dank Ramp: {pct(c.early)}</span>}
              </div>
            ))}
            {!res.cmds.length && <div className="tile-stat"><span className="muted small">Commander on Curve</span><b>–</b><span className="muted small">Kein Commander markiert</span></div>}
          </div>
          <h4>Länder in der Starthand</h4>
          <div className="curve small-curve">
            {res.landDist.map((n, i) => (
              <div key={i} className="curve-col">
                <span className="curve-n">{n ? pct(n) : ''}</span>
                <div className={`curve-bar ${i >= 2 && i <= 4 ? 'good' : ''}`} style={{ height: `${(n / max) * 100}%` }} />
                <span className="curve-x">{i}</span>
              </div>
            ))}
          </div>
          {res.cats.length > 0 ? (
            <table className="pip-table">
              <thead><tr><th>Kategorie</th><th>in der Starthand</th><th>bis Zug 3</th></tr></thead>
              <tbody>
                {res.cats.map((c) => (
                  <tr key={c}><td>{c}</td><td>{pct(res.catOpen[c])}</td><td>{pct(res.catT3[c])}</td></tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted small">Tipp: Ordne im Reiter „Kategorien“ Karten zu, dann siehst du hier z. B. wie oft du früh Ramp hast.</p>
          )}
        </>
      )}
    </section>
  )
}
