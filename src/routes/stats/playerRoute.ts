import express, { Request, Response } from "express"
import { getAllSavedMaps } from "../../utils/files"

const router = express.Router()

// GET /stats/player/:steamid - aggregate player stats
router.get("/player/:steamid", async (req: Request, res: Response) => {
  try {
    const steamid = req.params.steamid
    const maps = await getAllSavedMaps()

    let mapsPlayed = 0
    let kills = 0
    let assists = 0
    let deaths = 0
    let adrSum = 0

    const appearances: Array<{
      id: string
      map: string
      team: string
      kills: number
      assists: number
      deaths: number
      adr: number
      ended_at: number
    }> = []

    for (const m of maps) {
      const p = m.players.find(pl => pl.steamid === steamid)
      if (!p) continue
      mapsPlayed += 1
      kills += p.kills
      assists += p.assists
      deaths += p.deaths
      adrSum += p.adr

      appearances.push({
        id: m.id,
        map: m.map,
        team: p.team,
        kills: p.kills,
        assists: p.assists,
        deaths: p.deaths,
        adr: p.adr,
        ended_at: m.ended_at,
      })
    }

    const adrAvg = mapsPlayed > 0 ? adrSum / mapsPlayed : 0

    res.json({
      steamid,
      maps_played: mapsPlayed,
      kills,
      assists,
      deaths,
      adr_avg: adrAvg,
      appearances: appearances.sort((a, b) => a.ended_at - b.ended_at),
    })
  } catch (err) {
    console.error("Error computing player stats:", err)
    res.status(500).json({ error: "Failed to compute player stats" })
  }
})

export default router

