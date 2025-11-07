import express, { Request, Response } from "express"
import { getAllSavedMaps } from "../../utils/files"

const router = express.Router()

// GET /stats/teams - list unique team names
router.get("/teams", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const teams = new Set<string>()
    for (const m of maps) {
      for (const t of m.teams) teams.add(t.name)
    }
    res.json({ teams: Array.from(teams).sort() })
  } catch (err) {
    console.error("Error listing teams:", err)
    res.status(500).json({ error: "Failed to list teams" })
  }
})

// GET /stats/team/:name - aggregate team stats
router.get("/team/:name", async (req: Request, res: Response) => {
  try {
    const name = decodeURIComponent(req.params.name)
    const maps = await getAllSavedMaps()

    let mapsPlayed = 0
    let wins = 0
    let losses = 0
    let draws = 0
    let roundsFor = 0
    let roundsAgainst = 0

    const details: Array<{
      id: string
      map: string
      opponent: string
      score_for: number
      score_against: number
      ended_at: number
    }> = []

    for (const m of maps) {
      const teamIdx = m.teams.findIndex(t => t.name === name)
      if (teamIdx === -1) continue

      const us = m.teams[teamIdx]
      const them = m.teams[teamIdx === 0 ? 1 : 0]

      mapsPlayed += 1
      roundsFor += us.score
      roundsAgainst += them.score
      if (us.score > them.score) wins += 1
      else if (us.score < them.score) losses += 1
      else draws += 1

      details.push({
        id: m.id,
        map: m.map,
        opponent: them.name,
        score_for: us.score,
        score_against: them.score,
        ended_at: m.ended_at,
      })
    }

    res.json({
      team: name,
      maps_played: mapsPlayed,
      wins,
      losses,
      draws,
      rounds_for: roundsFor,
      rounds_against: roundsAgainst,
      maps: details.sort((a, b) => a.ended_at - b.ended_at),
    })
  } catch (err) {
    console.error("Error computing team stats:", err)
    res.status(500).json({ error: "Failed to compute team stats" })
  }
})

export default router

