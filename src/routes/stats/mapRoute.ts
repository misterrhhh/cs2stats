import express, { Request, Response } from "express"
import { getAllSavedMaps } from "../../utils/files"
import { scoreLine, determineMapOutcome } from "../../utils/stats"

const router = express.Router()

// GET /stats/map/:id - Map info with MVP and all player stats
router.get("/map/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const maps = await getAllSavedMaps()
    const m = maps.find(x => x.id === id)
    if (!m) return res.status(404).json({ error: "Map not found" })

    let best = null as null | {
      steamid: string
      name: string
      team: string
      kills: number
      assists: number
      deaths: number
      adr: number
      score: number
    }

    for (const p of m.players) {
      const score = scoreLine(p.kills, p.assists, p.deaths, p.adr)
      if (
        !best ||
        score > best.score ||
        (score === best.score && (p.kills > best.kills ||
          (p.kills === best.kills && (p.adr > best.adr ||
            (p.adr === best.adr && (p.assists > best.assists ||
              (p.assists === best.assists && p.deaths < best.deaths)))))))
      ) {
        best = {
          steamid: p.steamid,
          name: p.name,
          team: p.team,
          kills: p.kills,
          assists: p.assists,
          deaths: p.deaths,
          adr: p.adr,
          score,
        }
      }
    }

    const [team1, team2] = m.teams
    const outcome = determineMapOutcome(team1.score, team2.score)

    res.json({
      map_id: m.id,
      map: m.map,
      teams: m.teams.map(t => ({ name: t.name, score: t.score, id: t.id ?? null })),
      ended_at: m.ended_at,
      finished: outcome.finished,
      winner: outcome.winnerIndex !== null ? m.teams[outcome.winnerIndex].name : null,
      loser: outcome.loserIndex !== null ? m.teams[outcome.loserIndex].name : null,
      mvp: best,
      players: m.players,
    })
  } catch (err) {
    console.error("Error computing map details:", err)
    res.status(500).json({ error: "Failed to compute map details" })
  }
})

export default router
