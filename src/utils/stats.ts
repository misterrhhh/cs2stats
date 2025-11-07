import { MapData } from "../types"
import { createHash } from "node:crypto"

export const scoreLine = (kills: number, assists: number, deaths: number, adr: number) => {
  return kills * 1 + assists * 0.5 - deaths * 0.5 + adr * 0.1
}

// Determine CS2 MR12 + OT outcome
// - Regulation: first to 13 wins (max 24 rounds, 13-11 closest)
// - Overtime: blocks of 6 rounds; first to 4 in a block wins. If 3-3, start another OT block.
export const determineMapOutcome = (
  scoreA: number,
  scoreB: number,
): { finished: boolean; winnerIndex: 0 | 1 | null; loserIndex: 0 | 1 | null } => {
  const a = scoreA
  const b = scoreB
  const max = Math.max(a, b)
  const min = Math.min(a, b)

  // In-progress regulation
  if (a + b < 24 && max < 13) {
    return { finished: false, winnerIndex: null, loserIndex: null }
  }

  // Regulation finished
  if (max >= 13 && min <= 11 && a + b <= 24) {
    const winnerIndex = a > b ? 0 : 1
    const loserIndex = winnerIndex === 0 ? 1 : 0
    return { finished: true, winnerIndex, loserIndex }
  }

  // Exactly 12-12 at 24 rounds -> OT begins (not finished)
  if (a === 12 && b === 12) {
    return { finished: false, winnerIndex: null, loserIndex: null }
  }

  // Overtime logic
  if (a >= 12 && b >= 12) {
    const otTotalRounds = (a + b) - 24 // rounds played beyond regulation
    if (otTotalRounds < 0) {
      return { finished: false, winnerIndex: null, loserIndex: null }
    }

    // Number of prior drawn OT blocks (3-3 each) completed before the current one
    const priorDrawBlocks = Math.max(0, Math.floor((otTotalRounds - 4) / 6))

    const winnerThreshold = 12 + 4 + 3 * priorDrawBlocks
    const loserMax = 12 + 2 + 3 * priorDrawBlocks

    if (max >= winnerThreshold && min <= loserMax) {
      const winnerIndex = a > b ? 0 : 1
      const loserIndex = winnerIndex === 0 ? 1 : 0
      return { finished: true, winnerIndex, loserIndex }
    }

    // still in OT but undecided
    return { finished: false, winnerIndex: null, loserIndex: null }
  }

  // Fallback: not finished
  return { finished: false, winnerIndex: null, loserIndex: null }
}

export const computeSeries = (maps: MapData[]) => {
  const byPair = new Map<string, MapData[]>()
  for (const m of maps) {
    const names = m.teams.map(t => t.name).sort()
    const key = `${names[0]}||${names[1]}`
    const list = byPair.get(key) || []
    list.push(m)
    byPair.set(key, list)
  }

  const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000
  const series: Array<{
    teams: string[]
    started_at: number
    ended_at: number
    finished: boolean
    winner: string | null
    maps: Array<{
      id: string
      map: string,
      team1: { name: string; score: number }
      team2: { name: string; score: number }
      ended_at: number
      finished: boolean
      winner: string | null
    }>
  }> = []

  for (const [key, list] of byPair.entries()) {
    const [a, b] = key.split("||")
    const sorted = list.sort((x, y) => x.ended_at - y.ended_at)

    let current: typeof series[number] | null = null
    const finalizeCurrent = (s: typeof series[number]) => {
      const wins = new Map<string, number>()
      for (const m of s.maps) {
        if (m.finished && m.winner) wins.set(m.winner, (wins.get(m.winner) || 0) + 1)
      }
      const [t1, t2] = s.teams
      const w1 = wins.get(t1) || 0
      const w2 = wins.get(t2) || 0
      const seriesWinner = w1 === w2 ? null : (w1 > w2 ? t1 : t2)
      const allFinished = s.maps.every(m => m.finished)
      s.winner = seriesWinner
      s.finished = allFinished
      return s
    }
    for (const m of sorted) {
      if (!current) {
        const outcome = determineMapOutcome(m.teams[0].score, m.teams[1].score)
        const winnerName = outcome.winnerIndex !== null ? m.teams[outcome.winnerIndex].name : null
        current = {
          teams: [a, b],
          started_at: m.ended_at,
          ended_at: m.ended_at,
          maps: [
            {
              id: m.id,
              map: m.map,
              team1: { name: m.teams[0].name, score: m.teams[0].score },
              team2: { name: m.teams[1].name, score: m.teams[1].score },
              ended_at: m.ended_at,
              finished: outcome.finished,
              winner: winnerName,
            },
          ],
          finished: outcome.finished,
          winner: winnerName,
        }
        continue
      }

      const gap = m.ended_at - current.ended_at
      if (gap <= EIGHT_HOURS_MS) {
        const outcome = determineMapOutcome(m.teams[0].score, m.teams[1].score)
        const winnerName = outcome.winnerIndex !== null ? m.teams[outcome.winnerIndex].name : null
        current.maps.push({
          id: m.id,
          map: m.map,
          team1: { name: m.teams[0].name, score: m.teams[0].score },
          team2: { name: m.teams[1].name, score: m.teams[1].score },
          ended_at: m.ended_at,
          finished: outcome.finished,
          winner: winnerName,
        })
        current.ended_at = m.ended_at
      } else {
        series.push(finalizeCurrent(current))
        const outcome = determineMapOutcome(m.teams[0].score, m.teams[1].score)
        const winnerName = outcome.winnerIndex !== null ? m.teams[outcome.winnerIndex].name : null
        current = {
          teams: [a, b],
          started_at: m.ended_at,
          ended_at: m.ended_at,
          maps: [
            {
              id: m.id,
              map: m.map,
              team1: { name: m.teams[0].name, score: m.teams[0].score },
              team2: { name: m.teams[1].name, score: m.teams[1].score },
              ended_at: m.ended_at,
              finished: outcome.finished,
              winner: winnerName,
            },
          ],
          finished: outcome.finished,
          winner: winnerName,
        }
      }
    }
    if (current) series.push(finalizeCurrent(current))
  }

  series.sort((x, y) => x.started_at - y.started_at)
  return series
}

export const makeSeriesId = (teams: string[], started_at: number) => {
  const input = `${teams[0]}||${teams[1]}||${started_at}`
  const buf = createHash("sha1").update(input).digest()
  // Use first 8 bytes (64 bits) for a compact, deterministic id
  const val = (buf.readBigUInt64BE(0))
  const base36 = val.toString(36)
  // Normalize to a short, readable id (8-10 chars). Pad to at least 6.
  const id = base36.length >= 9 ? base36.slice(0, 9) : base36.padStart(6, "0")
  return id
}

// Legacy id kept for backwards-compatible lookups
export const makeLegacySeriesId = (teams: string[], started_at: number) => {
  return `${encodeURIComponent(teams[0])}__${encodeURIComponent(teams[1])}__${started_at}`
}
