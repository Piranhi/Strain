import { useEffect, useMemo, useRef, useState } from 'react'
import VirusView from './VirusView'
import {
  adaptationReward,
  createInfection,
  currentStage,
  formatNumber,
  infectionRequirement,
  initialState,
  interventionInfo,
  interventionLevels,
  investBiomass,
  milestones,
  productionPerSecond,
  replicationEffectiveness,
  replicationProgress,
  stages,
  statInfo,
  statRequirement,
  totalLevels,
  type GameState,
  type InfectionState,
  type InterventionKey,
  type Interventions,
  type StatKey,
  type Stats,
} from './game'

const SAVE_KEY = 'strain-prototype-save-v2'
const statKeys = Object.keys(statInfo) as StatKey[]
const interventionKeys = Object.keys(interventionInfo) as InterventionKey[]
type FeatureTab = 'culture' | 'lab' | 'archive'

function formatDuration(seconds: number) {
  if (seconds < 10) return `${seconds.toFixed(1)}s`
  if (seconds < 60) return `${Math.ceil(seconds)}s`
  const rounded = Math.ceil(seconds)
  if (rounded < 60 * 60) return `${Math.floor(rounded / 60)}m ${rounded % 60}s`
  const hours = Math.floor(rounded / (60 * 60))
  const minutes = Math.floor((rounded % (60 * 60)) / 60)
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`
}

interface InfectionReport {
  result: InfectionState
  reward: number
  stageIndex: number
  stats: Stats
  interventions: Interventions
  replicationMultiplier: number
}

function loadGame(): { game: GameState; offlineGain: number } {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return { game: initialState(), offlineGain: 0 }
    const saved = JSON.parse(raw) as Partial<GameState>
    const defaults = initialState()
    const game = { ...defaults, ...saved, stats: { ...defaults.stats, ...saved.stats }, focus: saved.focus ?? defaults.focus, investment: { ...defaults.investment, ...saved.investment } }
    const elapsedSeconds = Math.min(Math.max((Date.now() - game.lastSavedAt) / 1000, 0), 60 * 60 * 8)
    const offlineGain = productionPerSecond(game) * elapsedSeconds * 0.6
    return { game: { ...investBiomass(game, elapsedSeconds, 0.6), lastSavedAt: Date.now() }, offlineGain }
  } catch {
    return { game: initialState(), offlineGain: 0 }
  }
}

export default function App() {
  const loaded = useMemo(loadGame, [])
  const [game, setGame] = useState<GameState>(loaded.game)
  const [infection, setInfection] = useState<InfectionState | null>(null)
  const [report, setReport] = useState<InfectionReport | null>(null)
  const [activeTab, setActiveTab] = useState<FeatureTab>('culture')
  const [offlineGain, setOfflineGain] = useState(loaded.offlineGain)
  const [surgeSeconds, setSurgeSeconds] = useState(0)
  const gameRef = useRef(game)
  const infectionRef = useRef(infection)
  const reportRef = useRef(report)
  const surgeRef = useRef(surgeSeconds)
  gameRef.current = game
  infectionRef.current = infection
  reportRef.current = report
  surgeRef.current = surgeSeconds

  const levelTotal = totalLevels(game.stats)
  const stageIndex = currentStage(game.stats)
  const stage = stages[stageIndex]
  const nextStage = stages[stageIndex + 1]
  const production = productionPerSecond(game) * (surgeSeconds > 0 ? 1.5 : 1)
  const cycleProgress = replicationProgress(game)
  const cycleMultiplier = replicationEffectiveness(cycleProgress)
  const releaseRequirement = infectionRequirement(game)
  const canRelease = levelTotal >= releaseRequirement

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (reportRef.current) return
      const activeInfection = infectionRef.current
      if (!activeInfection) {
        setGame((previous) => investBiomass(previous, 0.1, surgeRef.current > 0 ? 1.5 : 1))
        setSurgeSeconds((previous) => Math.max(0, previous - 0.1))
        return
      }

      setInfection((previous) => {
        if (!previous) return null
        const dt = 0.1
        const currentGame = gameRef.current
        const attackPower = 1 + currentGame.stats.attack * 0.19
        const replicationPower = (1 + currentGame.stats.replication * 0.16) * previous.replicationMultiplier
        const defencePower = 1 + currentGame.stats.defence * 0.12
        const stealthPower = 1 + currentGame.stats.stealth * 0.1
        const elapsed = previous.elapsed + dt
        const detection = Math.min(100, previous.detection + dt * (1.25 + stageIndex * 0.18) / stealthPower)
        const treatment = Math.max(0, (detection - 30) * 0.014 / defencePower)
        const growth = Math.max(1, previous.infected * 0.055 * replicationPower * (1 - treatment)) * dt
        const infected = previous.infected + growth
        const scoreGain = growth * attackPower * (1 + stageIndex * 0.28) * 10
        const updated = {
          ...previous,
          elapsed,
          infected,
          score: previous.score + scoreGain,
          detection,
          treatment,
          burstCooldown: Math.max(0, previous.burstCooldown - dt),
          concealCooldown: Math.max(0, previous.concealCooldown - dt),
          reinforceCooldown: Math.max(0, previous.reinforceCooldown - dt),
        }
        if (elapsed >= previous.duration) window.setTimeout(() => finishInfection(updated), 0)
        return updated
      })
    }, 100)
    return () => window.clearInterval(interval)
  }, [stageIndex])

  useEffect(() => {
    const interval = window.setInterval(() => {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...gameRef.current, lastSavedAt: Date.now() }))
    }, 5000)
    return () => window.clearInterval(interval)
  }, [])

  function focusStat(key: StatKey) {
    if (infection || report) return
    setGame((previous) => ({ ...previous, focus: key }))
  }

  function startInfection() {
    if (!canRelease || infection || report) return
    setInfection(createInfection(cycleMultiplier))
  }

  function finishInfection(result = infectionRef.current) {
    if (!result || !infectionRef.current) return
    const currentGame = gameRef.current
    const reward = adaptationReward(result.score, stageIndex)
    setReport({ result, reward, stageIndex, stats: currentGame.stats, interventions: interventionLevels(currentGame.stats), replicationMultiplier: result.replicationMultiplier })
    setGame((previous) => ({
      ...previous,
      adaptation: previous.adaptation + reward,
      totalInfections: previous.totalInfections + 1,
      bestInfectionScore: Math.max(previous.bestInfectionScore, result.score),
      stats: { attack: 0, defence: 0, stealth: 0, replication: 0 },
      focus: 'replication',
      investment: { attack: 0, defence: 0, stealth: 0, replication: 0 },
      replicationCycleStartedAt: Date.now(),
      lastSavedAt: Date.now(),
    }))
    setInfection(null)
  }

  function useAction(action: InterventionKey) {
    const level = interventionLevels(game.stats)[action]
    if (level < 1) return
    setInfection((previous) => {
      if (!previous) return previous
      if (action === 'burst' && previous.burstCooldown <= 0) {
        return { ...previous, infected: previous.infected * (1.2 + level * 0.25) + 25 * level, score: previous.score + 180 * level, burstCooldown: Math.max(7, 18 - level * 2) }
      }
      if (action === 'conceal' && previous.concealCooldown <= 0) {
        return { ...previous, detection: Math.max(0, previous.detection - (14 + level * 8)), concealCooldown: Math.max(8, 21 - level * 2) }
      }
      if (action === 'reinforce' && previous.reinforceCooldown <= 0) {
        return { ...previous, treatment: Math.max(0, previous.treatment - (0.14 + level * 0.11)), score: previous.score + 90 * level, reinforceCooldown: Math.max(9, 23 - level * 2) }
      }
      return previous
    })
  }

  function clickSpecimen(value: number) {
    if (infection) {
      setInfection((previous) => previous ? { ...previous, score: previous.score + value * 45, infected: previous.infected + value * 2 } : previous)
      return
    }
    if (!report) setSurgeSeconds((previous) => Math.min(18, previous + 2.5))
  }

  const features: { id: FeatureTab; symbol: string; label: string; detail: string }[] = [
    { id: 'culture', symbol: '01', label: 'Culture', detail: 'Build strain' },
    { id: 'lab', symbol: '02', label: 'Infection Lab', detail: 'Prep actions' },
    { id: 'archive', symbol: '03', label: 'Archive', detail: 'Legacy data' },
  ]

  return (
    <main className="game-shell">
      <section className="game-area">
        <header className="topbar">
          <div className="brand"><div className="brand-mark"><span /></div><div><h1>STRAIN</h1><p>INCREMENTAL PROTOTYPE</p></div></div>
          <div className="resource-strip">
            <div><span>BIOMASS / SEC</span><strong>{formatNumber(production)}</strong><small>{surgeSeconds > 0 ? `SURGE ×1.5 · ${Math.ceil(surgeSeconds)}s` : 'LIVE ALLOCATION'}</small></div>
            <div><span>ADAPTATION</span><strong>{formatNumber(game.adaptation)}</strong><small>{game.totalInfections} releases</small></div>
            <div><span>BEST SCORE</span><strong>{formatNumber(game.bestInfectionScore)}</strong><small>archive record</small></div>
          </div>
        </header>

        <div className="workspace">
          <nav className="feature-rail" aria-label="Game features">
            <span className="rail-title">SYSTEMS</span>
            {features.map((feature) => (
              <button className={`feature-tab ${activeTab === feature.id ? 'active' : ''}`} key={feature.id} onClick={() => setActiveTab(feature.id)} disabled={Boolean(infection || report)}>
                <i>{feature.symbol}</i><b>{feature.label}</b><small>{feature.detail}</small>
              </button>
            ))}
            <div className="rail-footer"><span>EVOLUTION</span><b>α-01</b><small>SECOND PRESTIGE<br />LOCKED</small></div>
          </nav>

          <div className="content">
            {offlineGain > 1 && !infection && !report && <button className="offline-banner" onClick={() => setOfflineGain(0)}>Culture resumed · +{formatNumber(offlineGain)} biomass flow invested <span>×</span></button>}

            {report ? <Debrief report={report} onRebuild={() => { setReport(null); setActiveTab('culture') }} /> : infection ? (
              <InfectionScreen infection={infection} stageName={stage.name} interventions={interventionLevels(game.stats)} useAction={useAction} finish={() => finishInfection()} />
            ) : activeTab === 'culture' ? (
              <CultureView stage={stage} stageIndex={stageIndex} nextStage={nextStage} levelTotal={levelTotal} game={game} releaseRequirement={releaseRequirement} canRelease={canRelease} production={production} cycleProgress={cycleProgress} cycleMultiplier={cycleMultiplier} focusStat={focusStat} startInfection={startInfection} />
            ) : activeTab === 'lab' ? (
              <LabView game={game} />
            ) : <ArchiveView game={game} />}
          </div>
        </div>
      </section>
      <VirusView stats={game.stats} biomassPerSecond={production} score={infection?.score ?? report?.result.score ?? 0} infection={infection} onSpecimenClick={clickSpecimen} surgeSeconds={surgeSeconds} replicationProgress={infection ? 1 : cycleProgress} />
    </main>
  )
}

function CultureView({ stage, stageIndex, nextStage, levelTotal, game, releaseRequirement, canRelease, production, cycleProgress, cycleMultiplier, focusStat, startInfection }: { stage: typeof stages[number]; stageIndex: number; nextStage: typeof stages[number] | undefined; levelTotal: number; game: GameState; releaseRequirement: number; canRelease: boolean; production: number; cycleProgress: number; cycleMultiplier: number; focusStat: (key: StatKey) => void; startInfection: () => void }) {
  const cycleRemaining = Math.max(0, 24 * 60 * 60 * (1 - cycleProgress))
  return <>
    <div className="section-heading"><div><span className="eyebrow">ACTIVE CULTURE</span><h2>{stage.name}</h2><p>{stage.detail}</p></div>{nextStage && <div className="next-stage"><span>NEXT: {nextStage.name.toUpperCase()}</span><strong>{levelTotal} / {nextStage.threshold}</strong><div><i style={{ width: `${Math.min(100, (levelTotal / nextStage.threshold) * 100)}%` }} /></div></div>}</div>
    <section className="pathway-panel panel"><div className="panel-title"><div><span className="eyebrow">SCALE PROGRESSION</span><h3>Evolution Pathway</h3></div><b>{stageIndex + 1} / {stages.length}</b></div><div className="pathway">{stages.map((item, index) => <div className={`pathway-node ${index < stageIndex ? 'complete' : ''} ${index === stageIndex ? 'active' : ''}`} key={item.name}><i>{index < stageIndex ? '✓' : String(index + 1).padStart(2, '0')}</i><span>{item.short}</span><small>{item.threshold} levels</small></div>)}</div></section>
    <section className="replication-cycle panel"><div className="cycle-orb"><span>{(cycleProgress * 100).toFixed(1)}%</span><small>CYCLE</small></div><div className="cycle-copy"><span className="eyebrow">REAL-TIME REPLICATION</span><h3>Replication Cycle</h3><p>The strain matures over 24 hours. Releasing now is allowed, but waiting creates a much more effective infection.</p><div className="cycle-meta"><span>EFFECTIVENESS <b>×{cycleMultiplier.toFixed(2)}</b></span><span>{cycleProgress >= 1 ? 'OPTIMAL RELEASE READY' : `OPTIMAL IN ${formatDuration(cycleRemaining)}`}</span></div><div className="progress"><i style={{ width: `${cycleProgress * 100}%` }} /></div></div></section>
    <section className="allocation-note"><span>BIOMASS FOCUS</span><p>All biomass production is currently directed into <b>{statInfo[game.focus].label}</b>. Multi-stat allocation unlocks later.</p></section>
    <section className="upgrade-grid">{statKeys.map((key) => { const info = statInfo[key]; const requirement = statRequirement(key, game.stats[key]); const investment = game.investment[key]; const active = game.focus === key; const time = active ? Math.max(0, (requirement - investment) / production) : null; return <article className={`upgrade-card ${key} ${active ? 'focused' : ''}`} key={key}><div className="upgrade-icon">{info.symbol}</div><div className="upgrade-copy"><span>{info.label.toUpperCase()}</span><strong>LEVEL {game.stats[key]}</strong><p>{info.description}</p></div><div className="flow-controls"><div><span>{active ? 'ACTIVE BIOMASS FLOW' : 'FLOW STATUS'}</span><strong>{active ? '100%' : 'STANDBY'}</strong><small>{formatNumber(investment)} / {formatNumber(requirement)} · {time === null ? 'AWAITING FLOW' : `NEXT LEVEL ${formatDuration(time)}`}</small></div><button className="focus-button" disabled={active} onClick={() => focusStat(key)}>{active ? 'FOCUSED' : 'DIRECT FLOW'}</button></div><div className="flow-progress"><i style={{ width: `${Math.min(100, (investment / requirement) * 100)}%` }} /></div></article>})}</section>
    <section className="lower-grid"><div className="milestone-panel panel"><div className="panel-title"><div><span className="eyebrow">PERMANENT CAPABILITIES</span><h3>Milestones</h3></div><b>{milestones.filter((m) => levelTotal >= m.threshold).length}/{milestones.length}</b></div><div className="milestone-list">{milestones.map((milestone) => { const unlocked = levelTotal >= milestone.threshold; return <div className={unlocked ? 'unlocked' : ''} key={milestone.title}><i>{unlocked ? '✓' : '·'}</i><span><b>{milestone.title}</b><small>{milestone.detail}</small></span><em>{milestone.threshold}</em></div> })}</div></div><div className="release-panel panel"><span className="eyebrow">FIRST PRESTIGE</span><h3>Release the strain</h3><p>Run a short infection. Your current culture and action loadout reset; Adaptation survives and accelerates future growth.</p><div className="release-ready"><span>STRAIN READINESS</span><strong>{Math.min(levelTotal, releaseRequirement)} / {releaseRequirement}</strong></div><div className="progress"><i style={{ width: `${Math.min(100, (levelTotal / releaseRequirement) * 100)}%` }} /></div><button className="release-button" disabled={!canRelease} onClick={startInfection}>{canRelease ? 'BEGIN INFECTION' : `REQUIRES ${releaseRequirement - levelTotal} LEVELS`}</button></div></section>
  </>
}

function LabView({ game }: { game: GameState }) {
  const levels = interventionLevels(game.stats)
  return <section className="feature-page"><div className="section-heading"><div><span className="eyebrow">INFECTION PREPARATION</span><h2>Intervention Lab</h2><p>Your action loadout is refined automatically by the strain attributes it depends on. Direct more biomass into those attributes to improve it.</p></div></div><div className="lab-note"><span>LOADOUT PROTOCOL</span><p>Each action stays compact and familiar. Its potency grows with the relevant strain level, then returns to its base configuration after infection.</p></div><div className="intervention-grid">{interventionKeys.map((key) => { const info = interventionInfo[key]; const level = levels[key]; const statLevel = game.stats[info.stat]; const unlocked = level > 0; return <article className={`intervention-card ${unlocked ? 'unlocked' : 'locked'}`} key={key}><div className="intervention-icon">{info.symbol}</div><span>{info.label.toUpperCase()}</span><strong>LEVEL {level}</strong><p>{info.description}</p>{unlocked ? <div className="linked-stat">LINKED TO {statInfo[info.stat].label.toUpperCase()} · LEVEL {statLevel}</div> : <div className="locked-note">REQUIRES {info.unlockAt} {statInfo[info.stat].label.toUpperCase()} LEVELS</div>}</article> })}</div><div className="action-preview panel"><span className="eyebrow">NEXT INFECTION</span><h3>Equipped actions</h3><div>{interventionKeys.map((key) => <span className={levels[key] > 0 ? 'equipped' : ''} key={key}>{levels[key] > 0 ? '●' : '○'} {interventionInfo[key].label} · Lv {levels[key]}</span>)}</div></div></section>
}

function ArchiveView({ game }: { game: GameState }) {
  return <section className="feature-page"><div className="section-heading"><div><span className="eyebrow">GENETIC ARCHIVE</span><h2>Persistent record</h2><p>Everything here survives an infection. It is the foundation of faster future reconstructions.</p></div></div><div className="archive-grid"><article className="archive-card"><span>ADAPTATION</span><strong>{formatNumber(game.adaptation)}</strong><p>+{(game.adaptation * 18).toFixed(0)}% production from recovered genetic knowledge.</p></article><article className="archive-card"><span>RELEASES</span><strong>{game.totalInfections}</strong><p>Each archived infection grants permanent momentum.</p></article><article className="archive-card"><span>BEST SCORE</span><strong>{formatNumber(game.bestInfectionScore)}</strong><p>Highest recorded infection outcome.</p></article></div><div className="evolution-lock panel"><span className="eyebrow">SECOND PRESTIGE</span><h3>Evolution is not yet available</h3><p>Complete the Earth pathway to unlock the longer-term reset layer and begin moving beyond a single world.</p><div><span>EARTH PATHWAY</span><b>0 / 1 COMPLETE</b></div><div className="progress"><i style={{ width: '4%' }} /></div></div></section>
}

function InfectionScreen({ infection, stageName, interventions, useAction, finish }: { infection: InfectionState; stageName: string; interventions: Interventions; useAction: (action: InterventionKey) => void; finish: () => void }) {
  const actionDetails: Record<InterventionKey, { cooldown: number; effect: string }> = { burst: { cooldown: infection.burstCooldown, effect: `+${Math.round((0.2 + interventions.burst * .25) * 100)}% hosts` }, conceal: { cooldown: infection.concealCooldown, effect: `−${14 + interventions.conceal * 8}% detection` }, reinforce: { cooldown: infection.reinforceCooldown, effect: 'Suppress treatment' } }
  return <section className="infection-screen"><div className="infection-title"><span className="eyebrow">LIVE INFECTION · {stageName.toUpperCase()}</span><h2>{formatNumber(infection.infected)} hosts</h2><p>The simulation advances automatically. Your prepared loadout gives you a few decisive interventions.</p></div><div className="infection-timer"><span>TIME REMAINING</span><strong>{Math.max(0, Math.ceil(infection.duration - infection.elapsed))}s</strong><div><i style={{ width: `${(infection.elapsed / infection.duration) * 100}%` }} /></div></div><div className="infection-metrics"><div><span>SCORE</span><strong>{formatNumber(infection.score)}</strong></div><div><span>DETECTION</span><strong>{infection.detection.toFixed(0)}%</strong></div><div><span>TREATMENT</span><strong>{Math.min(100, infection.treatment * 100).toFixed(0)}%</strong></div></div><div className="infection-actions">{interventionKeys.map((key) => { const info = interventionInfo[key]; const detail = actionDetails[key]; const enabled = interventions[key] > 0 && detail.cooldown <= 0; return <button className={interventions[key] ? '' : 'unprepared'} disabled={!enabled} onClick={() => useAction(key)} key={key}><b>{info.label}</b><span>{interventions[key] < 1 ? 'Not prepared' : detail.cooldown > 0 ? `${Math.ceil(detail.cooldown)}s` : detail.effect}</span></button> })}</div><button className="finish-early" onClick={finish}>End simulation early</button></section>
}

function Debrief({ report, onRebuild }: { report: InfectionReport; onRebuild: () => void }) {
  const completed = milestones.filter((milestone) => totalLevels(report.stats) >= milestone.threshold)
  return <section className="debrief-screen"><span className="eyebrow">INFECTION ARCHIVED · {stages[report.stageIndex].name.toUpperCase()}</span><h2>Strain debrief</h2><p>Your infection has been converted into permanent genetic knowledge. The active strain has now been dismantled for reconstruction.</p><div className="debrief-score"><span>INFECTION SCORE</span><strong>{formatNumber(report.result.score)}</strong><small>{formatNumber(report.result.infected)} peak hosts · ×{report.replicationMultiplier.toFixed(2)} replication effectiveness · {report.result.detection.toFixed(0)}% final detection</small></div><div className="debrief-grid"><article><span>PRESERVED</span><strong>+{report.reward} Adaptation</strong><p>Permanent production and reconstruction momentum.</p></article><article><span>ARCHIVED</span><strong>{completed.length} milestones</strong><p>Capabilities reached during this strain.</p></article><article className="reset-card"><span>RESET</span><strong>Current strain</strong><p>{totalLevels(report.stats)} stat levels and {Object.values(report.interventions).reduce((sum, level) => sum + level, 0)} action levels returned to base.</p></article></div><div className="debrief-loadout"><span>LOADOUT ARCHIVED</span>{interventionKeys.map((key) => <b key={key}>{interventionInfo[key].label} · Lv {report.interventions[key]}</b>)}</div><button className="rebuild-button" onClick={onRebuild}>BEGIN RECONSTRUCTION</button></section>
}
