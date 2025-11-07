import express, { Request, Response } from "express"
import { getAllSavedMaps } from "../../utils/files"
import { computeSeries, determineMapOutcome, makeSeriesId } from "../../utils/stats"

const router = express.Router()

// GET /stats/maps?detail=min|full (default: min)
router.get("/maps", async (req: Request, res: Response) => {
  try {
    const detail = String(req.query.detail || "min").toLowerCase()
    const maps = await getAllSavedMaps()
    const result = maps
      .sort((a, b) => a.ended_at - b.ended_at)
      .map(m => {
        if (detail === "full") return m
        const [t1, t2] = m.teams
        const outcome = determineMapOutcome(t1.score, t2.score)
        return {
          id: m.id,
          map: m.map,
          teams: m.teams.map(t => ({ name: t.name, score: t.score, id: t.id ?? null })),
          ended_at: m.ended_at,
          finished: outcome.finished,
          winner: outcome.winnerIndex !== null ? m.teams[outcome.winnerIndex].name : null,
          loser: outcome.loserIndex !== null ? m.teams[outcome.loserIndex].name : null,
        }
      })
    res.json(result)
  } catch (err) {
    console.error("Error listing maps:", err)
    res.status(500).json({ error: "Failed to list maps" })
  }
})

// GET /stats/players - unique players across all maps
router.get("/players", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const byPlayer = new Map<string, { steamid: string; name: string; teams: Set<string>; appearances: number }>()
    for (const m of maps) {
      for (const p of m.players) {
        const cur = byPlayer.get(p.steamid) || { steamid: p.steamid, name: p.name, teams: new Set<string>(), appearances: 0 }
        cur.name = p.name || cur.name
        cur.teams.add(p.team)
        cur.appearances += 1
        byPlayer.set(p.steamid, cur)
      }
    }
    const list = Array.from(byPlayer.values())
      .map(p => ({ steamid: p.steamid, name: p.name, teams: Array.from(p.teams).sort(), appearances: p.appearances }))
      .sort((a, b) => a.name.localeCompare(b.name))
    res.json(list)
  } catch (err) {
    console.error("Error listing players:", err)
    res.status(500).json({ error: "Failed to list players" })
  }
})

// GET /stats/all?detail=min|full (maps detail)
router.get("/all", async (req: Request, res: Response) => {
  try {
    const detail = String(req.query.detail || "min").toLowerCase()
    const maps = await getAllSavedMaps()

    // Teams
    const teamsSet = new Set<string>()
    for (const m of maps) for (const t of m.teams) teamsSet.add(t.name)
    const teams = Array.from(teamsSet).sort()

    // Players
    const byPlayer = new Map<string, { steamid: string; name: string; teams: Set<string>; appearances: number }>()
    for (const m of maps) {
      for (const p of m.players) {
        const cur = byPlayer.get(p.steamid) || { steamid: p.steamid, name: p.name, teams: new Set<string>(), appearances: 0 }
        cur.name = p.name || cur.name
        cur.teams.add(p.team)
        cur.appearances += 1
        byPlayer.set(p.steamid, cur)
      }
    }
    const players = Array.from(byPlayer.values())
      .map(p => ({ steamid: p.steamid, name: p.name, teams: Array.from(p.teams).sort(), appearances: p.appearances }))
      .sort((a, b) => a.name.localeCompare(b.name))

    // Maps
    const mapsList = maps
      .sort((a, b) => a.ended_at - b.ended_at)
      .map(m => {
        if (detail === "full") return m
        const [t1, t2] = m.teams
        const outcome = determineMapOutcome(t1.score, t2.score)
        return {
          id: m.id,
          map: m.map,
          teams: m.teams.map(t => ({ name: t.name, score: t.score, id: t.id ?? null })),
          ended_at: m.ended_at,
          finished: outcome.finished,
          winner: outcome.winnerIndex !== null ? m.teams[outcome.winnerIndex].name : null,
          loser: outcome.loserIndex !== null ? m.teams[outcome.loserIndex].name : null,
        }
      })

    // Series
    const rawSeries = computeSeries(maps)
    const series = rawSeries.map(s => {
      const teamMeta = new Map<string, { name: string; id: string | null }>()
      for (const sm of s.maps) {
        const full = maps.find(x => x.id === sm.id)
        if (!full) continue
        for (const t of full.teams) {
          if (!teamMeta.has(t.name)) teamMeta.set(t.name, { name: t.name, id: t.id ?? null })
        }
      }

      const t0 = s.teams[0]
      const t1 = s.teams[1]
      let score0 = 0
      let score1 = 0
      for (const m of s.maps) {
        if (m.finished && m.winner === t0) score0 += 1
        else if (m.finished && m.winner === t1) score1 += 1
      }

      const team0 = teamMeta.get(t0) || { name: t0, id: null }
      const team1 = teamMeta.get(t1) || { name: t1, id: null }

      return {
        id: makeSeriesId(s.teams, s.started_at),
        teams: [
          { name: team0.name, id: team0.id, score: score0 },
          { name: team1.name, id: team1.id, score: score1 },
        ],
        started_at: s.started_at,
        ended_at: s.ended_at,
        finished: s.finished,
        winner: s.winner,
        maps: s.maps,
      }
    })

    res.json({ maps: mapsList, players, series, teams })
  } catch (err) {
    console.error("Error building catalog:", err)
    res.status(500).json({ error: "Failed to build catalog" })
  }
})

export default router
