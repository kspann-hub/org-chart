import { useMemo, useState } from 'react'
import type { ChartNode } from '../lib/types'
import { Avatar } from './Avatar'

/** One vertical and the seats in it, as the full org chart page holds them. */
export type ListVertical = { key: string; name: string; accent: string; members: ChartNode[] }

type Row = {
  id: string
  node: ChartNode
  name: string
  title: string
  vertical: string
  accent: string
  manager: string
  /** ISO yyyy-mm-dd, or '' when Ajera has no hire date. */
  hired: string
}

type Sort = { by: 'name' | 'hired'; desc: boolean }

const DAY = 864e5

/** "2019-03-11" → "Mar 11, 2019", read as a calendar date, not a UTC instant. */
function formatDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return '—'
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * Everyone in one table: name, title, department (their vertical), manager and
 * hire date, with one row of filters above it. The third view of the full org
 * chart, beside Map view and the CriticalArc map.
 *
 * One row per person: someone in two seats is listed once, under the first.
 * Empty seats are left out — there is nobody to list.
 */
export function EmployeeList(props: {
  verticals: ListVertical[]
  /** Every seat, so a manager outside this person's vertical still has a name. */
  byId: Map<string, ChartNode>
  selectedId: string | null
  onOpen: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('')
  const [hired, setHired] = useState('')
  const [sort, setSort] = useState<Sort>({ by: 'hired', desc: true })

  const rows = useMemo(() => {
    const seen = new Set<string>()
    const out: Row[] = []
    for (const v of props.verticals) {
      for (const n of v.members) {
        if (n.vacant) continue
        const person = n.employee?.employee_key ?? n.id
        if (seen.has(person)) continue
        seen.add(person)
        const boss = n.position.parent_id ? props.byId.get(n.position.parent_id) : undefined
        out.push({
          id: n.id,
          node: n,
          name: n.name,
          title: n.title ?? '',
          vertical: v.name,
          accent: v.accent,
          manager: boss && !boss.vacant ? boss.name : '',
          hired: n.employee?.hire_date?.slice(0, 10) ?? '',
        })
      }
    }
    return out
  }, [props.verticals, props.byId])

  // Hire-date choices: rolling windows, then each of the last five years that
  // anyone was hired in, then everything older in one bucket.
  const hireOptions = useMemo(() => {
    const years = [...new Set(rows.map((r) => r.hired.slice(0, 4)).filter(Boolean))].sort().reverse()
    const recent = years.slice(0, 5)
    const opts: { value: string; label: string }[] = [
      { value: '', label: 'Any time' },
      { value: 'd90', label: 'Last 90 days' },
      { value: 'd365', label: 'Last 12 months' },
      ...recent.map((y) => ({ value: `y${y}`, label: y })),
    ]
    if (years.length > recent.length) {
      const cut = recent[recent.length - 1]
      opts.push({ value: `b${cut}`, label: `Before ${cut}` })
    }
    return opts
  }, [rows])

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const today = new Date()
    const since = (days: number) => localIso(new Date(today.getTime() - days * DAY))
    const hireOk = (h: string) => {
      if (!hired) return true
      if (!h) return false
      if (hired === 'd90') return h >= since(90)
      if (hired === 'd365') return h >= since(365)
      if (hired[0] === 'y') return h.startsWith(hired.slice(1))
      if (hired[0] === 'b') return h < `${hired.slice(1)}-01-01`
      return true
    }
    const list = rows.filter((r) => {
      if (dept && r.vertical !== dept) return false
      if (!hireOk(r.hired)) return false
      if (!words.length) return true
      const hay = [r.name, r.title, r.manager, r.node.employee?.full_name].join(' ').toLowerCase()
      return words.every((w) => hay.includes(w))
    })
    const dir = sort.desc ? -1 : 1
    return list.sort((a, b) => {
      if (sort.by === 'name') return dir * a.name.localeCompare(b.name)
      // People with no hire date go last, whichever way the column is sorted.
      if (!a.hired || !b.hired) return Number(!a.hired) - Number(!b.hired)
      return dir * a.hired.localeCompare(b.hired) || a.name.localeCompare(b.name)
    })
  }, [rows, query, dept, hired, sort])

  const sortBy = (by: Sort['by']) =>
    setSort((s) => (s.by === by ? { by, desc: !s.desc } : { by, desc: by === 'hired' }))
  const ariaSort = (by: Sort['by']) =>
    sort.by === by ? (sort.desc ? 'descending' : 'ascending') : undefined
  const arrow = (by: Sort['by']) => (sort.by === by ? (sort.desc ? ' ↓' : ' ↑') : '')

  const filtered = query !== '' || dept !== '' || hired !== ''

  return (
    <div className="elist">
      <div className="camap-bar" role="search">
        <div className="camap-search">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder="Search name, title or manager"
            aria-label="Search the list"
          />
        </div>
        <label className="camap-filter">
          <span>Department</span>
          <select value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="">All departments</option>
            {props.verticals.map((v) => (
              <option key={v.key} value={v.name}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label className="camap-filter">
          <span>Hired</span>
          <select value={hired} onChange={(e) => setHired(e.target.value)}>
            {hireOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setQuery('')
              setDept('')
              setHired('')
            }}
          >
            Clear
          </button>
        )}
      </div>

      <section className="card elist-card" aria-label="All employees">
        <table className="elist-table">
          <thead>
            <tr>
              <th scope="col" aria-sort={ariaSort('name')} style={{ width: '26%' }}>
                <button type="button" className="elist-sort" onClick={() => sortBy('name')}>
                  Employee name{arrow('name')}
                </button>
              </th>
              <th scope="col" style={{ width: '24%' }}>Title</th>
              <th scope="col" style={{ width: '20%' }}>Department</th>
              <th scope="col" style={{ width: '16%' }}>Manager</th>
              <th scope="col" aria-sort={ariaSort('hired')} style={{ width: '14%' }}>
                <button type="button" className="elist-sort" onClick={() => sortBy('hired')}>
                  Hire date{arrow('hired')}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={r.id === props.selectedId ? 'is-on' : undefined}>
                <td>
                  <button type="button" className="elist-name" onClick={() => props.onOpen(r.id)}>
                    <Avatar node={r.node} size={28} />
                    <span>{r.name}</span>
                  </button>
                </td>
                <td className="elist-soft">{r.title || '—'}</td>
                <td>
                  <span className="elist-dept">
                    <i className="dot" style={{ background: r.accent }} />
                    {r.vertical}
                  </span>
                </td>
                <td className="elist-soft">{r.manager || '—'}</td>
                <td className="mono elist-date">{r.hired ? formatDate(r.hired) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="muted elist-empty">Nobody matches those filters.</p>}
        <p className="meta elist-count">
          Showing <strong>{shown.length}</strong> of {rows.length} people
        </p>
      </section>
    </div>
  )
}
