export type StatKey = 'attack' | 'defence' | 'stealth' | 'replication'

export type Stats = Record<StatKey, number>
export type InterventionKey = 'burst' | 'conceal' | 'reinforce'
export type Interventions = Record<InterventionKey, number>

export interface GameState {
  adaptation: number
  totalInfections: number
  bestInfectionScore: number
  stats: Stats
  focus: StatKey
  investment: Record<StatKey, number>
  replicationCycleStartedAt: number
  lastSavedAt: number
}

export interface InfectionState {
  elapsed: number
  duration: number
  infected: number
  score: number
  detection: number
  treatment: number
  burstCooldown: number
  concealCooldown: number
  reinforceCooldown: number
  replicationMultiplier: number
}

export const statInfo: Record<StatKey, { label: string; symbol: string; description: string; baseCost: number }> = {
  attack: { label: 'Attack', symbol: 'ATK', description: 'Raises infection impact and score.', baseCost: 18 },
  defence: { label: 'Defence', symbol: 'DEF', description: 'Resists treatment and hostile environments.', baseCost: 24 },
  stealth: { label: 'Stealth', symbol: 'STL', description: 'Slows detection during an infection.', baseCost: 28 },
  replication: { label: 'Replication Rate', symbol: 'REP', description: 'Increases biomass flow and spread potential.', baseCost: 12 },
}

export const interventionInfo: Record<InterventionKey, { label: string; symbol: string; description: string; unlockAt: number; stat: StatKey }> = {
  burst: { label: 'Replication Burst', symbol: 'RBT', description: 'Spend a charge to create a sudden wave of new hosts.', unlockAt: 0, stat: 'replication' },
  conceal: { label: 'Dormancy Protocol', symbol: 'DRM', description: 'Shed detection pressure when the culture is exposed.', unlockAt: 5, stat: 'stealth' },
  reinforce: { label: 'Shell Reinforcement', symbol: 'SHL', description: 'Temporarily suppress treatment pressure.', unlockAt: 5, stat: 'defence' },
}

export const stages = [
  { name: 'Microbial Culture', short: 'Culture', threshold: 0, detail: 'Compete with bacteria in a controlled sample.' },
  { name: 'Bacterial Colony', short: 'Colony', threshold: 8, detail: 'Persist and spread between dense colonies.' },
  { name: 'Insect Host', short: 'Insects', threshold: 18, detail: 'Survive inside a simple mobile host.' },
  { name: 'Small Mammal', short: 'Mammals', threshold: 34, detail: 'Adapt to complex warm-blooded hosts.' },
  { name: 'Bat Colony', short: 'Bats', threshold: 56, detail: 'Travel long distances inside wildlife reservoirs.' },
  { name: 'Village', short: 'Village', threshold: 86, detail: 'Reach the first connected human population.' },
]

export const milestones = [
  { threshold: 5, title: 'Viable for minutes', detail: 'Survive briefly outside a host.' },
  { threshold: 14, title: 'Viable for hours', detail: 'Endure short journeys between colonies.' },
  { threshold: 26, title: 'Cold tolerant', detail: 'Remain active through lower temperatures.' },
  { threshold: 42, title: 'Viable for days', detail: 'Survive longer journeys and dormant periods.' },
  { threshold: 62, title: 'Low signature', detail: 'Remain undetected in larger host populations.' },
  { threshold: 86, title: 'Transport ready', detail: 'Persist through aircraft and water travel.' },
]

export const initialState = (): GameState => ({
  adaptation: 0,
  totalInfections: 0,
  bestInfectionScore: 0,
  stats: { attack: 0, defence: 0, stealth: 0, replication: 0 },
  focus: 'replication',
  investment: { attack: 0, defence: 0, stealth: 0, replication: 0 },
  replicationCycleStartedAt: Date.now(),
  lastSavedAt: Date.now(),
})

export function totalLevels(stats: Stats) {
  return Object.values(stats).reduce((total, level) => total + level, 0)
}

export function productionPerSecond(state: GameState) {
  const rep = state.stats.replication
  const milestoneMultiplier = 1 + Math.floor(totalLevels(state.stats) / 10) * 0.08
  return 1.8 * Math.pow(1.18, rep) * (1 + state.adaptation * 0.18) * milestoneMultiplier
}

export function statCost(key: StatKey, level: number) {
  return statInfo[key].baseCost * Math.pow(1.19, level)
}

export function statRequirement(key: StatKey, level: number) {
  const base = { attack: 10, defence: 13, stealth: 15, replication: 9 }[key]
  return base * Math.pow(1.31, level)
}

export function interventionLevels(stats: Stats): Interventions {
  return {
    burst: 1 + Math.floor(stats.replication / 5),
    conceal: stats.stealth < 5 ? 0 : 1 + Math.floor((stats.stealth - 5) / 6),
    reinforce: stats.defence < 5 ? 0 : 1 + Math.floor((stats.defence - 5) / 6),
  }
}

export function investBiomass(state: GameState, seconds: number, multiplier = 1): GameState {
  const investment = { ...state.investment }
  const stats = { ...state.stats }
  const flow = productionPerSecond(state) * seconds * multiplier

  ;(Object.keys(stats) as StatKey[]).forEach((key) => {
    investment[key] += key === state.focus ? flow : 0
    let guard = 0
    while (investment[key] >= statRequirement(key, stats[key]) && guard < 100) {
      investment[key] -= statRequirement(key, stats[key])
      stats[key] += 1
      guard += 1
    }
  })
  return { ...state, stats, investment }
}

export function currentStage(stats: Stats) {
  const levels = totalLevels(stats)
  return stages.reduce((found, stage, index) => (levels >= stage.threshold ? index : found), 0)
}

export function infectionRequirement(state: GameState) {
  return Math.max(18, 18 + state.totalInfections * 3)
}

export function replicationProgress(state: GameState, now = Date.now()) {
  return Math.min(1, Math.max(0, (now - state.replicationCycleStartedAt) / (24 * 60 * 60 * 1000)))
}

export function replicationEffectiveness(progress: number) {
  return 0.25 + 2.75 * Math.pow(progress, 0.43)
}

export function createInfection(replicationMultiplier: number): InfectionState {
  return {
    elapsed: 0,
    duration: 60,
    infected: 1,
    score: 0,
    detection: 0,
    treatment: 0,
    burstCooldown: 0,
    concealCooldown: 0,
    reinforceCooldown: 0,
    replicationMultiplier,
  }
}

export function adaptationReward(score: number, stage: number) {
  return Math.max(1, Math.floor(Math.sqrt(score / 350) * (1 + stage * 0.2)))
}

export function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '∞'
  if (value < 1000) return value < 10 ? value.toFixed(1) : Math.floor(value).toLocaleString()
  const suffixes = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No']
  const tier = Math.min(Math.floor(Math.log10(value) / 3), suffixes.length - 1)
  const scaled = value / Math.pow(1000, tier)
  return `${scaled >= 100 ? scaled.toFixed(0) : scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2)}${suffixes[tier]}`
}
