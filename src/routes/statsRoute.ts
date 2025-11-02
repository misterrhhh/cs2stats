import express, { Request, Response } from "express"
import { getAllSavedMaps } from "../utils/files"
import { MapData } from "../types"

const router = express.Router()

// Basic scoring heuristic for MVP selection
const scoreLine = (kills: number, assists: number, deaths: number, adr: number) => {
  return kills * 1 + assists * 0.5 - deaths * 0.5 + adr * 0.1
}

const computeSeries = (maps: MapData[]) => {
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
    maps: Array<{
      id: string
      map: string
      team1: { name: string; score: number }
      team2: { name: string; score: number }
      ended_at: number
    }>
  }> = []

  for (const [key, list] of byPair.entries()) {
    const [a, b] = key.split("||")
    const sorted = list.sort((x, y) => x.ended_at - y.ended_at)

    let current: typeof series[number] | null = null
    for (const m of sorted) {
      if (!current) {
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
            },
          ],
        }
        continue
      }

      const gap = m.ended_at - current.ended_at
      if (gap <= EIGHT_HOURS_MS) {
        current.maps.push({
          id: m.id,
          map: m.map,
          team1: { name: m.teams[0].name, score: m.teams[0].score },
          team2: { name: m.teams[1].name, score: m.teams[1].score },
          ended_at: m.ended_at,
        })
        current.ended_at = m.ended_at
      } else {
        series.push(current)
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
            },
          ],
        }
      }
    }
    if (current) series.push(current)
  }

  // sort series chronologically
  series.sort((x, y) => x.started_at - y.started_at)
  return series
}

const makeSeriesId = (teams: string[], started_at: number) => {
  // Deterministic id from teams and start timestamp
  return `${encodeURIComponent(teams[0])}__${encodeURIComponent(teams[1])}__${started_at}`
}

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

// GET /stats/series - group maps into series (<= 8 hours window)
router.get("/series", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const series = computeSeries(maps)
    res.json(series)
  } catch (err) {
    console.error("Error computing series:", err)
    res.status(500).json({ error: "Failed to compute series" })
  }
})

// GET /stats/series/simple - simple list of series: id, teams, maps
router.get("/series/simple", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const series = computeSeries(maps)
    const simple = series.map(s => ({
      id: makeSeriesId(s.teams, s.started_at),
      teams: s.teams,
      maps: s.maps.map(m => ({ id: m.id, map: m.map })),
    }))
    res.json(simple)
  } catch (err) {
    console.error("Error computing simple series list:", err)
    res.status(500).json({ error: "Failed to compute simple series list" })
  }
})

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

    res.json({
      map_id: m.id,
      map: m.map,
      teams: m.teams.map(t => t.name),
      ended_at: m.ended_at,
      mvp: best,
      players: m.players,
    })
  } catch (err) {
    console.error("Error computing map details:", err)
    res.status(500).json({ error: "Failed to compute map details" })
  }
})



// GET /stats/series/mvps - MVP for each computed series
router.get("/series/mvps", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const seriesList = computeSeries(maps)

    const result = seriesList.map(series => {
      // aggregate by player across series maps
      const agg = new Map<string, {
        steamid: string
        name: string
        teamCounts: Map<string, number>
        kills: number
        assists: number
        deaths: number
        adrSum: number
        mapsPlayed: number
      }>()

      for (const sMap of series.maps) {
        const full = maps.find(x => x.id === sMap.id)
        if (!full) continue
        for (const p of full.players) {
          const cur = agg.get(p.steamid) || {
            steamid: p.steamid,
            name: p.name,
            teamCounts: new Map<string, number>(),
            kills: 0,
            assists: 0,
            deaths: 0,
            adrSum: 0,
            mapsPlayed: 0,
          }
          cur.name = p.name || cur.name
          cur.kills += p.kills
          cur.assists += p.assists
          cur.deaths += p.deaths
          cur.adrSum += p.adr
          cur.mapsPlayed += 1
          cur.teamCounts.set(p.team, (cur.teamCounts.get(p.team) || 0) + 1)
          agg.set(p.steamid, cur)
        }
      }

      let best: any = null
      for (const p of agg.values()) {
        const adrAvg = p.mapsPlayed > 0 ? p.adrSum / p.mapsPlayed : 0
        const score = scoreLine(p.kills, p.assists, p.deaths, adrAvg)

        const team = Array.from(p.teamCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown"

        const candidate = {
          steamid: p.steamid,
          name: p.name,
          team,
          kills: p.kills,
          assists: p.assists,
          deaths: p.deaths,
          adr_avg: adrAvg,
          maps_played: p.mapsPlayed,
          score,
        }

        if (
          !best ||
          candidate.score > best.score ||
          (candidate.score === best.score && (candidate.kills > best.kills ||
            (candidate.kills === best.kills && (candidate.adr_avg > best.adr_avg ||
              (candidate.adr_avg === best.adr_avg && (candidate.assists > best.assists ||
                (candidate.assists === best.assists && candidate.deaths < best.deaths)))))))
        ) {
          best = candidate
        }
      }

      return {
        teams: series.teams,
        started_at: series.started_at,
        ended_at: series.ended_at,
        maps_count: series.maps.length,
        mvp: best,
      }
    })

    res.json(result)
  } catch (err) {
    console.error("Error computing series MVPs:", err)
    res.status(500).json({ error: "Failed to compute series MVPs" })
  }
})



export default router
