import React, { useRef, useEffect, useState } from 'react'
import { X, Check, Copy } from 'lucide-react'
export async function api(path, method = 'GET', data) {
  const binary = data instanceof Blob
  const res = await fetch('/api/' + path, {
    method,
    headers: {
      'X-Endwise': '1',
      'Content-Type': binary ? 'application/octet-stream' : 'application/json',
    },
    body: binary ? data : JSON.stringify(data),
  })
  if (res.status === 401 && path !== 'login') window.dispatchEvent(new Event('expired'))
  const out = await res.json()
  if (!res.ok) throw Error(out.error || res.statusText)
  return out
}
export const pct = (n) => (n == null ? '—' : Math.round(n) + '%')
export const wp = (n) => (n == null ? '—' : (100 * n).toFixed(1) + '%')
export const delta = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + wp(n))
export const split = (n) => (n == null ? '—' : n.toFixed(1) + 's')
export const score = (x) => (x ? x.join(' – ') : 'No scoreboard')
export const result = (p) =>
  p == null ? 'Unknown' : p === 0 ? 'Blank' : (p > 0 ? 'Red ' : 'Yellow ') + Math.abs(p)
export const cls = (...values) => values.filter(Boolean).join(' ')
export function Brand() {
  return (
    <div className="brand">
      <img width="42" src="/stone.svg" alt="" />
      Endwise
    </div>
  )
}
export function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal">
        <div className="spread">
          <h2>{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Dot({ team }) {
  return <i className={'dot ' + team} />
}
export function CopyButton({ value, children }) {
  const [done, set] = useState(false)
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 2000)
        } catch {
          prompt('Copy this text', value)
        }
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? 'Copied' : children}
    </button>
  )
}
export function Choose({ value, set, items }) {
  return (
    <div className="choices">
      {items.map((t) => (
        <button key={t} type="button" aria-pressed={t === value} onClick={() => set(t)}>
          {t}
        </button>
      ))}
    </div>
  )
}
export function ErrorLine({ error }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null
}
export function usePref(key, start) {
  const [v, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('endwise:' + key)) ?? start
    } catch {
      return start
    }
  })
  useEffect(() => localStorage.setItem('endwise:' + key, JSON.stringify(v)), [key, v])
  return [v, set]
}
