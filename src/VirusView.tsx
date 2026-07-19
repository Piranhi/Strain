import { useEffect, useRef, type MouseEvent } from 'react'
import type { InfectionState, Stats } from './game'
import { formatNumber } from './game'

interface VirusViewProps {
  stats: Stats
  biomassPerSecond: number
  score: number
  infection: InfectionState | null
  surgeSeconds: number
  replicationProgress: number
  onSpecimenClick: (value: number) => void
}

type Mote = { x: number; y: number; radius: number; speed: number; phase: number; alpha: number }
type Specimen = { cooldownUntil: number }
type Flyout = { x: number; y: number; text: string; createdAt: number; color: string }

export default function VirusView({ stats, biomassPerSecond, score, infection, surgeSeconds, replicationProgress, onSpecimenClick }: VirusViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const specimenRef = useRef<Specimen>({ cooldownUntil: 0 })
  const targetsRef = useRef<{ x: number; y: number; radius: number; specimen: Specimen }[]>([])
  const flyoutsRef = useRef<Flyout[]>([])
  const callbackRef = useRef(onSpecimenClick)
  const statsRef = useRef(stats)
  const infectionRef = useRef(infection)
  callbackRef.current = onSpecimenClick
  statsRef.current = stats
  infectionRef.current = infection

  function handleCanvasClick(event: MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const now = performance.now()
    const target = targetsRef.current.find((candidate) => candidate.specimen.cooldownUntil <= now && Math.hypot(candidate.x - x, candidate.y - y) <= candidate.radius + 8)
    if (!target) return
    target.specimen.cooldownUntil = now + 3200
    const value = infection ? 8 : 1
    flyoutsRef.current.push({ x: target.x, y: target.y, text: infection ? `+${value * 45} SCORE` : '+CULTURE SURGE', createdAt: now, color: infection ? '#ffd780' : '#82ffd0' })
    callbackRef.current(value)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    let frame = 0
    let animationFrame = 0
    const motes: Mote[] = Array.from({ length: 28 }, (_, index) => ({
      x: ((index * 47) % 101) / 100,
      y: ((index * 71) % 97) / 100,
      radius: 0.8 + (index % 4) * 0.55,
      speed: 0.05 + (index % 5) * 0.012,
      phase: index * 0.71,
      alpha: 0.1 + (index % 4) * 0.04,
    }))

    const draw = () => {
      const currentStats = statsRef.current
      const currentInfection = infectionRef.current
      const rect = canvas.getBoundingClientRect()
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== Math.floor(rect.width * ratio) || canvas.height !== Math.floor(rect.height * ratio)) {
        canvas.width = Math.floor(rect.width * ratio)
        canvas.height = Math.floor(rect.height * ratio)
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      const width = rect.width
      const height = rect.height
      const t = frame / 60

      const bg = context.createRadialGradient(width * 0.5, height * 0.42, 0, width * 0.5, height * 0.45, height * 0.75)
      bg.addColorStop(0, currentInfection ? '#17382d' : '#112b25')
      bg.addColorStop(0.55, '#091714')
      bg.addColorStop(1, '#050b0a')
      context.fillStyle = bg
      context.fillRect(0, 0, width, height)

      context.save()
      context.globalCompositeOperation = 'screen'
      motes.forEach((mote) => {
        const x = (mote.x * width + Math.sin(t * mote.speed * 8 + mote.phase) * 22 + width) % width
        const y = (mote.y * height + Math.cos(t * mote.speed * 5 + mote.phase) * 18 + height) % height
        context.beginPath()
        context.arc(x, y, mote.radius, 0, Math.PI * 2)
        context.fillStyle = `rgba(130, 255, 207, ${mote.alpha})`
        context.fill()
      })
      context.restore()

      const cx = width * 0.5 + Math.sin(t * 0.55) * width * 0.035
      const cy = height * 0.46 + Math.cos(t * 0.42) * height * 0.025
      const total = currentStats.attack + currentStats.defence + currentStats.stealth + currentStats.replication
      const baseRadius = Math.min(width, height) * (0.155 + Math.min(total, 100) * 0.00035)
      const rotation = t * (0.08 + currentStats.replication * 0.0015)
      const spikes = 12 + Math.min(currentStats.attack, 16)

      context.save()
      context.translate(cx, cy)
      context.rotate(rotation)
      context.shadowBlur = 28 + currentStats.stealth * 0.5
      context.shadowColor = currentInfection ? 'rgba(120,255,168,.65)' : 'rgba(102,241,190,.45)'

      for (let i = 0; i < spikes; i += 1) {
        const angle = (Math.PI * 2 * i) / spikes
        const wobble = Math.sin(t * 1.2 + i * 1.9) * 3
        const inner = baseRadius * 0.82
        const outer = baseRadius * (1.28 + Math.min(currentStats.attack, 30) * 0.008) + wobble
        context.beginPath()
        context.moveTo(Math.cos(angle - 0.08) * inner, Math.sin(angle - 0.08) * inner)
        context.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer)
        context.lineTo(Math.cos(angle + 0.08) * inner, Math.sin(angle + 0.08) * inner)
        context.fillStyle = `rgba(77, ${175 + Math.min(currentStats.attack * 2, 55)}, 151, .76)`
        context.fill()
        context.beginPath()
        context.arc(Math.cos(angle) * outer, Math.sin(angle) * outer, 3.2 + currentStats.attack * 0.08, 0, Math.PI * 2)
        context.fillStyle = '#9dffd8'
        context.fill()
      }

      const shell = context.createRadialGradient(-baseRadius * 0.28, -baseRadius * 0.32, 3, 0, 0, baseRadius)
      shell.addColorStop(0, '#b7ffe1')
      shell.addColorStop(0.22, '#4fc69f')
      shell.addColorStop(0.72, '#17614f')
      shell.addColorStop(1, '#0b322b')
      context.beginPath()
      context.arc(0, 0, baseRadius, 0, Math.PI * 2)
      context.fillStyle = shell
      context.fill()
      context.lineWidth = 2 + Math.min(currentStats.defence, 12) * 0.32
      context.strokeStyle = `rgba(172, 255, 221, ${0.25 + Math.min(currentStats.defence, 20) * 0.02})`
      context.stroke()

      const nodes = 7 + Math.min(currentStats.replication, 12)
      for (let i = 0; i < nodes; i += 1) {
        const angle = i * 2.399 + t * 0.07
        const radial = baseRadius * (0.25 + ((i * 37) % 55) / 100)
        const nodeRadius = 3 + (i % 3) * 1.5 + currentStats.replication * 0.04
        context.beginPath()
        context.arc(Math.cos(angle) * radial, Math.sin(angle) * radial, nodeRadius, 0, Math.PI * 2)
        context.fillStyle = i % 2 ? 'rgba(8, 45, 38, .78)' : 'rgba(195, 255, 224, .46)'
        context.fill()
      }
      context.restore()

      targetsRef.current = []
      const specimen = specimenRef.current
      if (specimen.cooldownUntil <= performance.now()) {
        const pass = (t * 0.035) % 1.22
        const x = pass * width - width * 0.11
        const y = height * 0.28 + Math.sin(t * 0.38) * height * 0.14
        const radius = 15
        targetsRef.current.push({ x, y, radius, specimen })
        context.save()
        context.shadowBlur = 16
        context.shadowColor = '#70e9bd'
        context.beginPath()
        context.arc(x, y, radius, 0, Math.PI * 2)
        context.fillStyle = 'rgba(79, 205, 155, .66)'
        context.fill()
        context.lineWidth = 1
        context.strokeStyle = 'rgba(217, 255, 237, .85)'
        context.stroke()
        for (let spike = 0; spike < 9; spike += 1) {
          const spikeAngle = (Math.PI * 2 * spike) / 9 + t * 0.15
          context.beginPath()
          context.moveTo(x + Math.cos(spikeAngle) * radius * .7, y + Math.sin(spikeAngle) * radius * .7)
          context.lineTo(x + Math.cos(spikeAngle) * radius * 1.65, y + Math.sin(spikeAngle) * radius * 1.65)
          context.strokeStyle = 'rgba(143, 255, 211, .55)'
          context.stroke()
        }
        context.restore()
      }

      const now = performance.now()
      flyoutsRef.current = flyoutsRef.current.filter((flyout) => now - flyout.createdAt < 1150)
      flyoutsRef.current.forEach((flyout) => {
        const age = (now - flyout.createdAt) / 1150
        context.save()
        context.globalAlpha = 1 - age
        context.fillStyle = flyout.color
        context.font = '700 10px monospace'
        context.textAlign = 'center'
        context.shadowBlur = 12
        context.shadowColor = flyout.color
        context.fillText(flyout.text, flyout.x, flyout.y - age * 36)
        context.restore()
      })

      frame += 1
      animationFrame = requestAnimationFrame(draw)
    }

    draw()
    return () => cancelAnimationFrame(animationFrame)
  }, [])

  return (
    <aside className="microscope-panel">
      <canvas ref={canvasRef} aria-label="Animated view of the current strain. Click floating specimens for a burst." onClick={handleCanvasClick} />
      <div className="scope-noise" />
      <div className="scope-vignette" />
      <div className="scope-header">
        <span className="live-dot" /> LIVE CULTURE
        <span>× 8,400</span>
      </div>
      <div className="reticle"><i /><i /><i /><i /></div>
      <div className="scope-readout">
        <span>{infection ? 'INFECTION SCORE' : 'BIOMASS / SEC'}</span>
        <strong>{formatNumber(infection ? score : biomassPerSecond)}</strong>
        <small>{infection ? `+${formatNumber(score / Math.max(infection.elapsed, 1))} / sec` : surgeSeconds > 0 ? `CULTURE SURGE ×1.5 · ${Math.ceil(surgeSeconds)}s` : 'CLICK FLOATING SPECIMENS'}</small>
      </div>
      <div className="scope-stats">
        {Object.entries(stats).map(([key, value]) => (
          <div key={key}><span>{key.slice(0, 3).toUpperCase()}</span><b>{value}</b></div>
        ))}
      </div>
      <div className="scope-cycle"><span>REPLICATION CYCLE</span><i><b style={{ width: `${replicationProgress * 100}%` }} /></i><strong>{(replicationProgress * 100).toFixed(1)}%</strong></div>
    </aside>
  )
}
