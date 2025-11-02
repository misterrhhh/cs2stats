export interface Team {
  name: string
  score: number
  id?: string | null
}

export interface MapDataRaw {
  map: string
  team_ct: Team
  team_t: Team
  players: Player[]
}

export interface MapData {
  map: string
  teams: Team[]
  players: Player[]
  ended_at: number,
  id: string
}



export interface Player {
  name: string,
  team: string,
  steamid: string,
  kills: number,
  assists : number,
  deaths: number,
  adr: number,
}