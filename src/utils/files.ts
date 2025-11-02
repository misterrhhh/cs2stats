import fs from "fs-extra"
import path from "path"
import { MapData, MapDataRaw } from "../types"
import { generateId } from "./helper"

const DATA_DIR = path.join(process.cwd(), "data")
const MATCH_EXPIRY_HOURS = 7

export const ensureDirs = async () => {
  await fs.ensureDir(DATA_DIR)
}

export const saveJSON = async (filePath: string, data: any) => {
  await fs.writeJson(filePath, data, { spaces: 2 })
}

export const readJSON = async (filePath: string) => {
  if (await fs.pathExists(filePath)) {
    return fs.readJson(filePath)
  }
  return null
}

export const saveMap = async (mapData: MapDataRaw) => {
  await ensureDirs()

  const files = await fs.readdir(DATA_DIR)
  const now = Date.now()

  const teamA = mapData.team_ct
  const teamB = mapData.team_t

  let existingMatchPath: string | null = null

  for (const file of files) {
    if (!file.endsWith(".json")) continue

    const filePath = path.join(DATA_DIR, file)
    const existing = await readJSON(filePath)
    if (!existing) continue

    const sameMap = existing.map === mapData.map
    const withinTimeWindow = now - existing.ended_at < MATCH_EXPIRY_HOURS * 60 * 60 * 1000

    const existingTeamNames = existing.teams.map((t: any) => t.name).sort()
    const currentTeamNames = [teamA.name, teamB.name].sort()

    const sameTeams =
      existingTeamNames[0] === currentTeamNames[0] &&
      existingTeamNames[1] === currentTeamNames[1]

    if (sameMap && sameTeams && withinTimeWindow) {
      existingMatchPath = filePath
      break
    }
  }

  if (existingMatchPath) {
    const existing = await readJSON(existingMatchPath)
    const updated: MapData = {
      ...existing,
      players: mapData.players,
      teams: [teamA, teamB],
      ended_at: now,
    }

    await saveJSON(existingMatchPath, updated)
    return updated
  }

  const id = generateId(7)

  const sortedNames = [teamA.name, teamB.name].sort()
  const fileName = `${id}_${sortedNames[0]}_vs_${sortedNames[1]}_${mapData.map}.json`
  const filePath = path.join(DATA_DIR, fileName)

  const newMap: MapData = {
    id,
    teams: [teamA, teamB],
    map: mapData.map,
    players: mapData.players,
    ended_at: now,
  }

  await saveJSON(filePath, newMap)
  return newMap
}

export const getAllSavedMaps = async (): Promise<MapData[]> => {
  await ensureDirs()

  const files = await fs.readdir(DATA_DIR)
  const maps: MapData[] = []

  for (const file of files) {
    if (!file.endsWith(".json")) continue
    

    const filePath = path.join(DATA_DIR, file)
    const data = await readJSON(filePath)
    
    if (data) maps.push(data as MapData)
  }


  return maps
}
