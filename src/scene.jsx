import React, { Suspense, useState, useRef, useMemo, useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as T from 'three'
import {
  Plus,
  Minus,
  Scan,
  RotateCcw,
  RotateCw,
  ConciergeBell,
  Coffee,
  Armchair,
  Presentation,
  DoorOpen,
  Headphones,
  Lock,
} from 'lucide-react'
const pts = Array.from({ length: 12 }, (_, i) => [
  'D' + String(i + 1).padStart(2, '0'),
  (Math.floor((i % 6) / 2) - 1) * 4.08 + ((i % 2) - 0.5) * 1.61,
  i < 6 ? -1.6 : -3.34,
  0.9,
])
pts.push(
  ['M01', -7.73, 3.65, 1.3, Presentation],
  ['O01', 7.52, 3.68, 1.45, DoorOpen],
  ['P01', -1.28, 3.52, 1.53, Headphones],
  ['P02', 1.28, 3.52, 1.53, Headphones],
  ['Lounge', -8.8, -2.35, 1, Armchair],
  ['Café', 9.19, -2, 1.3, Coffee],
  null,
  ['Reception', -2.76, -7.82, 1.55, ConciergeBell],
  ['Lockers', 9, -6.2, 1.65, Lock],
)
const coords = pts.filter(Boolean),
  home = () => ({ a: 12, e: 37, x: 0, y: -2, z: 1 })
const enabled = !!document.createElement('canvas').getContext('webgl2')
const clamp = (n, a, b) => Math.max(a, Math.min(n, b))
function view(size, m, plan) {
  const { width: w, height: h } = size,
    small = w < 700
  const scale =
    Math.min(
      w / (small ? 26.8 : 30.8),
      (h - (small ? 125 : 62)) / (plan ? 17.8 : 15.6),
    ) * m.z
  return {
    scale,
    x: w / 2 - (small ? 0 : scale * 0.9),
    y: h / 2 - (small ? 40 : 14),
  }
}
function World({ ctrl, plan, selected, onSelect, hover, pins, ready }) {
  const { scene } = useGLTF('/workform.glb')
  const { camera, size } = useThree()
  const reduced = useMemo(
    () => matchMedia('(prefers-reduced-motion: reduce)'),
    [],
  )
  const state = useRef(home())
  const cars = useMemo(() => {
    const list = []
    scene.traverse((o) => {
      if (!o.isMesh) return
      const tag = Number(o.name.split('_')[1])
      o.userData.place = tag === 22 ? 'Reception' : pts[tag - 1]?.[0]
      o.material = new T.MeshBasicMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        transparent: tag === 255,
        opacity: tag === 255 ? 0.095 : 1,
        depthWrite: tag !== 255,
      })
      if (!o.userData.place) o.raycast = () => {}
      if (tag >= 23 && tag <= 26)
        list.push([o, tag % 2 ? 1 : -1, [2, -4.57, -10.48, 10.25][tag - 23]])
    })
    return list
  }, [scene])
  useEffect(() => {
    ready(true)
  }, [])
  useEffect(() => {
    scene.children.forEach((o) => {
      if (o.isMesh)
        o.material.color.set(
          o.userData.place === selected ? '#82ffc7' : 'white',
        )
    })
  }, [selected, scene])
  const vector = useMemo(() => new T.Vector3(), [])
  useFrame(({ clock }, dt) => {
    let m = state.current,
      target = ctrl.current
    const k = 1 - Math.exp(-Math.min(dt, 0.08) * 8)
    for (let key of Object.keys(m)) m[key] += (target[key] - m[key]) * k
    const a = (m.a * Math.PI) / 180,
      e = (m.e * Math.PI) / 180,
      { scale, x, y } = view(size, m, plan)
    const w = size.width,
      h = size.height
    // Convert screen pixels to world units once, including the off-centre framing.
    if (scale <= 0 || !w || !h) return
    camera.zoom = 1
    camera.left = -x / scale
    camera.right = (w - x) / scale
    camera.top = y / scale
    camera.bottom = (y - h) / scale
    camera.position.set(
      m.x + 40 * Math.sin(a) * Math.cos(e),
      1.15 + 40 * Math.sin(e),
      -m.y + 40 * Math.cos(a) * Math.cos(e),
    )
    camera.lookAt(m.x, 1.15, -m.y)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    for (const [id, u, v, z] of coords) {
      const el = pins.current[id]
      if (!el) continue
      vector.set(u, z, -v).project(camera)
      el.style.left = ((vector.x + 1) * w) / 2 + 'px'
      el.style.top = ((1 - vector.y) * h) / 2 + 'px'
    }
    if (!reduced.matches)
      for (const [o, dir, start] of cars)
        o.position.z =
          ((start + dir * clock.elapsedTime * 2.1 + 240018) % 36) - 18 - start
  })
  return (
    <primitive
      object={scene}
      onPointerOver={(e) => {
        e.stopPropagation()
        hover(e.object.userData.place)
      }}
      onPointerOut={() => hover(null)}
      onClick={(e) => {
        e.stopPropagation()
        if (e.delta < 6) onSelect(e.object.userData.place)
      }}
    />
  )
}
class Safe extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.fail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
export default function Floor({ plan, selected, onSelect, info }) {
  const ctrl = useRef(home()),
    pins = useRef({}),
    root = useRef(),
    drag = useRef()
  const [ready, setReady] = useState(false),
    [hover, setHover] = useState(),
    [size, resize] = useState({ width: 1, height: 1 }),
    [mag, setMag] = useState(1)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => resize(e.contentRect))
    o.observe(root.current)
    return () => o.disconnect()
  }, [])
  const reset = () => {
    ctrl.current = plan ? { ...home(), a: 0, e: 89.99 } : home()
    setMag(1)
  }
  useEffect(() => {
    reset()
    const p = coords.find((x) => x[0] === selected)
    if (p && ready) {
      const mobile = size.width < 700
      Object.assign(ctrl.current, {
        x:
          p[1] +
          (mobile
            ? 0
            : [
                  'D05',
                  'D06',
                  'D11',
                  'D12',
                  'O01',
                  'P02',
                  'Café',
                  'Lockers',
                ].includes(selected)
              ? -4.6
              : 3.2),
        y: p[2] - (mobile ? 3.8 : 0.8),
        z: mobile ? 2.2 : 1.58,
        e: plan ? 89.99 : 48,
        a: plan ? 0 : 7,
      })
    }
  }, [selected, plan, ready])
  const zoom = (d) => {
    ctrl.current.z = clamp(ctrl.current.z * d, 0.82, 3.1)
    setMag(ctrl.current.z)
  }
  const { scale, x, y } = view(size, { z: mag }, plan)
  const project = ([_, u, v, z]) => {
    const a = plan ? 0 : (12 * Math.PI) / 180,
      e = plan ? Math.PI / 2 : (37 * Math.PI) / 180
    return {
      left: x + scale * (u * Math.cos(a) + (v + 2) * Math.sin(a)),
      top:
        y -
        scale *
          ((-u * Math.sin(a) + (v + 2) * Math.cos(a)) * Math.sin(e) +
            (z - 1.15) * Math.cos(e)),
    }
  }
  function pick(id) {
    setHover(null)
    onSelect(id)
  }
  return (
    <div
      className="stage"
      ref={root}
      onWheel={(e) => zoom(Math.exp(-clamp(e.deltaY, -100, 100) * 0.0015))}
      onPointerDown={(e) => {
        if (e.target.tagName === 'CANVAS') drag.current = [e.clientX, e.clientY]
      }}
      onPointerMove={(e) => {
        if (!drag.current || !e.buttons) return
        const m = ctrl.current,
          dx = e.clientX - drag.current[0],
          dy = e.clientY - drag.current[1]
        drag.current = [e.clientX, e.clientY]
        if (plan || e.shiftKey) {
          m.x = clamp(m.x - dx / scale, -13, 13)
          m.y = clamp(m.y + dy / scale, -12, 9)
        } else {
          m.a = clamp(m.a + dx * 0.24, -65, 65)
          m.e = clamp(m.e + dy * 0.19, 24, 79)
        }
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerLeave={() => {
        drag.current = null
        setHover(null)
      }}
    >
      {!ready && (
        <img
          draggable={false}
          className="still"
          style={{ width: scale * 40, left: x, top: y }}
          src={plan ? '/plan.webp' : '/main.webp'}
        />
      )}
      {enabled && (
        <Safe fail={() => setReady(false)}>
          <Canvas
            orthographic
            camera={{ near: 0.1, far: 140 }}
            dpr={[1, 1.4]}
            gl={{
              antialias: true,
              alpha: true,
              powerPreference: 'high-performance',
            }}
            style={{
              opacity: ready ? 1 : 0,
              cursor: hover ? 'pointer' : 'grab',
            }}
          >
            <Suspense fallback={null}>
              <World
                ctrl={ctrl}
                ready={setReady}
                {...{ plan, selected, pins }}
                onSelect={pick}
                hover={setHover}
              />
            </Suspense>
          </Canvas>
        </Safe>
      )}
      {coords.map((p) => {
        const [id, , , , Icon] = p,
          meta = info(id)
        return (
          <button
            key={id}
            aria-label={meta.title}
            ref={(el) => (pins.current[id] = el)}
            style={ready ? {} : project(p)}
            className={
              'pin ' +
              (Icon ? 'facility ' : '') +
              (id === selected ? 'chosen ' : '') +
              (meta.busy ? 'busy' : '')
            }
            onMouseEnter={() => setHover(id)}
            onMouseLeave={() => setHover(null)}
            onClick={() => pick(id)}
          >
            {Icon && <Icon size={16} />}
            {meta.bookable && <i />}
            {(hover === id || selected === id || id === 'Reception') && (
              <span>
                {meta.title}
                {hover === id && <small>{meta.sub}</small>}
              </span>
            )}
          </button>
        )
      })}
      {!selected && (
        <div className="camera">
          {[
            [Plus, () => zoom(1.2), 'Zoom in'],
            [Minus, () => zoom(0.82), 'Zoom out'],
            ...(!plan && ready
              ? [
                  [
                    RotateCcw,
                    () => (ctrl.current.a = Math.max(-65, ctrl.current.a - 18)),
                    'Rotate left',
                  ],
                  [
                    RotateCw,
                    () => (ctrl.current.a = Math.min(65, ctrl.current.a + 18)),
                    'Rotate right',
                  ],
                ]
              : []),
            [Scan, reset, 'Reset view'],
          ].map(([I, fn, t]) => (
            <button key={t} title={t} aria-label={t} onClick={fn}>
              <I size={19} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
