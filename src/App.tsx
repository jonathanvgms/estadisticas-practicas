import { useState, useEffect, useMemo } from 'react'
import Papa from 'papaparse'
import './App.css'

const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1f9BnDP-DRbrYpt9WcPnGnxXPn6107Je4OMhMZwWqj28/gviz/tq?tqx=out:csv&sheet=Asistencia'

const HOURS_MAP: Record<string, number> = { P: 3, T: 1.5, A: 0, '-': 0 }

const MONTHS = [
  'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre',
] as const

const BIMESTRES: { label: string; months: MonthName[] }[] = [
  { label: '1er Bimestre', months: ['Marzo', 'Abril'] },
  { label: '2do Bimestre', months: ['Mayo', 'Junio', 'Julio'] },
  { label: '3er Bimestre', months: ['Agosto', 'Septiembre'] },
  { label: '4to Bimestre', months: ['Octubre', 'Noviembre'] },
]

type MonthName = (typeof MONTHS)[number]

interface MonthData {
  p: number
  t: number
  a: number
  dash: number
  hours: number
}

interface AttendanceEntry {
  date: string
  month: MonthName | null
  value: string
  hours: number
}

interface Student {
  num: number
  apellido: string
  nombre: string
  totalP: number
  totalT: number
  totalA: number
  totalDash: number
  totalClasses: number
  totalHours: number
  maxPossibleHours: number
  attendanceRate: number
  monthlyData: Partial<Record<MonthName, MonthData>>
  attendance: AttendanceEntry[]
}

interface DateInfo {
  index: number
  date: string
  month: MonthName | null
}

interface SheetData {
  students: Student[]
  dates: DateInfo[]
}

interface Stats {
  totalHoursAll: number
  avgHours: number
  avgRate: number
  best: Student
  worst: Student
  totalStudents: number
  totalClasses: number
}

type SortOption = 'name' | 'hours-desc' | 'hours-asc' | 'rate'

const MONTH_NUM_MAP: Record<number, MonthName> = {
  3: 'Marzo', 4: 'Abril', 5: 'Mayo', 6: 'Junio', 7: 'Julio',
  8: 'Agosto', 9: 'Septiembre', 10: 'Octubre', 11: 'Noviembre',
}

function getMonth(dateStr: string): MonthName | null {
  const parts = dateStr.split('/')
  const monthNum = parseInt(parts[1], 10)
  return MONTH_NUM_MAP[monthNum] ?? null
}

function parseSheetData(csvText: string): SheetData {
  const parsed = Papa.parse<string[]>(csvText, { header: false })
  const rows = parsed.data

  if (rows.length < 3) return { students: [], dates: [] }

  const dateRow = rows[1]
  const dates: DateInfo[] = []
  for (let i = 3; i < dateRow.length; i++) {
    const d = dateRow[i]?.trim()
    if (d && d.includes('/')) {
      dates.push({ index: i, date: d, month: getMonth(d) })
    }
  }

  const students: Student[] = []
  for (let r = 2; r < rows.length; r++) {
    const row = rows[r]
    const num = row[0]?.trim()
    const apellido = row[1]?.trim()
    const nombre = row[2]?.trim()

    if (!apellido || !nombre) continue

    const attendance: AttendanceEntry[] = []
    let totalP = 0, totalT = 0, totalA = 0, totalDash = 0
    const monthlyData: Partial<Record<MonthName, MonthData>> = {}

    for (const { index, date, month } of dates) {
      const val = (row[index] || '').trim().toUpperCase()
      if (!val) continue

      const hours = HOURS_MAP[val] ?? 0
      attendance.push({ date, month, value: val, hours })

      if (val === 'P') totalP++
      else if (val === 'T') totalT++
      else if (val === 'A') totalA++
      else if (val === '-') totalDash++

      if (month) {
        if (!monthlyData[month]) {
          monthlyData[month] = { p: 0, t: 0, a: 0, dash: 0, hours: 0 }
        }
        const md = monthlyData[month]!
        if (val === 'P') { md.p++; md.hours += 3 }
        else if (val === 'T') { md.t++; md.hours += 1.5 }
        else if (val === 'A') md.a++
        else if (val === '-') md.dash++
      }
    }

    const totalClasses = totalP + totalT + totalA
    const totalHours = totalP * 3 + totalT * 1.5
    const maxPossibleHours = totalClasses * 3
    const attendanceRate = totalClasses > 0
      ? ((totalP + totalT) / totalClasses) * 100
      : 0

    students.push({
      num: parseInt(num, 10) || r - 1,
      apellido,
      nombre,
      totalP,
      totalT,
      totalA,
      totalDash,
      totalClasses,
      totalHours,
      maxPossibleHours,
      attendanceRate,
      monthlyData,
      attendance,
    })
  }

  return { students, dates }
}

function App() {
  const [data, setData] = useState<SheetData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<SortOption>('name')

  useEffect(() => {
    fetch(SHEET_URL)
      .then((res) => {
        if (!res.ok) throw new Error('Error al cargar datos')
        return res.text()
      })
      .then((csvText) => {
        const parsed = parseSheetData(csvText)
        setData(parsed)
        setLoading(false)
      })
      .catch((err: Error) => {
        setError(err.message)
        setLoading(false)
      })
  }, [])

  const sortedStudents = useMemo((): Student[] => {
    if (!data?.students) return []
    const list = [...data.students]
    switch (sortBy) {
      case 'name':
        return list.sort((a, b) => a.apellido.localeCompare(b.apellido))
      case 'hours-desc':
        return list.sort((a, b) => b.totalHours - a.totalHours)
      case 'hours-asc':
        return list.sort((a, b) => a.totalHours - b.totalHours)
      case 'rate':
        return list.sort((a, b) => b.attendanceRate - a.attendanceRate)
      default:
        return list
    }
  }, [data, sortBy])

  const stats = useMemo((): Stats | null => {
    if (!data?.students?.length) return null
    const s = data.students
    const totalHoursAll = s.reduce((sum, st) => sum + st.totalHours, 0)
    const avgHours = totalHoursAll / s.length
    const avgRate = s.reduce((sum, st) => sum + st.attendanceRate, 0) / s.length
    const best = s.reduce((a, b) => (a.totalHours > b.totalHours ? a : b))
    const worst = s.reduce((a, b) => (a.totalHours < b.totalHours ? a : b))
    const totalClasses = data.dates.length

    return { totalHoursAll, avgHours, avgRate, best, worst, totalStudents: s.length, totalClasses }
  }, [data])

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
        <p>Cargando datos de asistencia...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="error">
        <h2>Error</h2>
        <p>{error}</p>
      </div>
    )
  }

  return (
    <>
      <header className="app-header">
        <h1>Asistencia - Estadisticas</h1>
        <p>P = 3hs | T = 1.5hs | A = 0hs | - = 0hs</p>
      </header>

      <div className="main-layout">
        <div className="main-left">
          <div className="table-container">
            <div className="table-header">
              <h2>Detalle por alumno</h2>
              <div className="sort-buttons">
                <button className={`sort-btn ${sortBy === 'name' ? 'active' : ''}`} onClick={() => setSortBy('name')}>Nombre</button>
                <button className={`sort-btn ${sortBy === 'hours-desc' ? 'active' : ''}`} onClick={() => setSortBy('hours-desc')}>Mas horas</button>
                <button className={`sort-btn ${sortBy === 'hours-asc' ? 'active' : ''}`} onClick={() => setSortBy('hours-asc')}>Menos horas</button>
                <button className={`sort-btn ${sortBy === 'rate' ? 'active' : ''}`} onClick={() => setSortBy('rate')}>% Asistencia</button>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Alumno</th>
                  <th>Horas totales</th>
                  {BIMESTRES.map((bim) => (
                    <th key={bim.label}>{bim.label}</th>
                  ))}
                  <th>Detalle</th>
                  <th>% Asistencia</th>
                </tr>
              </thead>
              <tbody>
                {sortedStudents.map((st) => (
                  <tr key={st.num}>
                    <td>{st.num}</td>
                    <td>
                      <div className="student-name">{st.nombre}</div>
                      <div className="student-surname">{st.apellido}</div>
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--accent)' }}>
                      {st.totalHours}hs
                    </td>
                    {BIMESTRES.map((bim) => {
                      const hsConcurridas = bim.months.reduce((sum, m) => sum + (st.monthlyData[m]?.hours ?? 0), 0)
                      const totalClasesBim = bim.months.reduce((sum, m) => {
                        const md = st.monthlyData[m]
                        return sum + (md ? md.p + md.t + md.a : 0)
                      }, 0)
                      const hsTotales = totalClasesBim * 3
                      const calif = hsTotales > 0 ? (hsConcurridas / hsTotales) * 100 : null
                      return (
                        <td key={bim.label} style={{ textAlign: 'center' }}>
                          {calif !== null ? (
                            <>
                              <div style={{ fontWeight: 600, color: calif >= 75 ? 'var(--accent-green)' : calif >= 50 ? 'var(--accent-yellow)' : 'var(--accent-red)' }}>
                                {calif.toFixed(2)}%
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                {hsConcurridas}/{hsTotales}hs
                              </div>
                            </>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>-</span>
                          )}
                        </td>
                      )
                    })}
                    <td>
                      <div className="stats-row">
                        <span className="stat-item">
                          <span className="badge badge-p">P</span> {st.totalP}
                        </span>
                        <span className="stat-item">
                          <span className="badge badge-t">T</span> {st.totalT}
                        </span>
                        <span className="stat-item">
                          <span className="badge badge-a">A</span> {st.totalA}
                        </span>
                      </div>
                    </td>
                    <td style={{ fontWeight: 600, color: st.attendanceRate >= 75 ? 'var(--accent-green)' : st.attendanceRate >= 50 ? 'var(--accent-yellow)' : 'var(--accent-red)' }}>
                      {st.attendanceRate.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="main-right">
          {stats && (
            <div className="summary-cards">
              <div className="card">
                <div className="card-label">Total alumnos</div>
                <div className="card-value blue">{stats.totalStudents}</div>
              </div>
              <div className="card">
                <div className="card-label">Clases registradas</div>
                <div className="card-value purple">{stats.totalClasses}</div>
              </div>
              <div className="card">
                <div className="card-label">Promedio horas</div>
                <div className="card-value green">{stats.avgHours.toFixed(1)}hs</div>
                <div className="card-sub">por alumno</div>
              </div>
              <div className="card">
                <div className="card-label">Asistencia promedio</div>
                <div className="card-value yellow">{stats.avgRate.toFixed(2)}%</div>
              </div>
              <div className="card">
                <div className="card-label">Mejor asistencia</div>
                <div className="card-value green">{stats.best.totalHours}hs</div>
                <div className="card-sub">{stats.best.nombre} {stats.best.apellido}</div>
              </div>
              <div className="card">
                <div className="card-label">Menor asistencia</div>
                <div className="card-value red">{stats.worst.totalHours}hs</div>
                <div className="card-sub">{stats.worst.nombre} {stats.worst.apellido}</div>
              </div>
            </div>
          )}

          <div className="table-container month-section">
            <h2>Desglose por bimestre</h2>
            <div className="month-grid">
              {BIMESTRES.map((bim) => {
                const totalP = bim.months.reduce((sum, m) => sum + sortedStudents.reduce((s, st) => s + (st.monthlyData[m]?.p ?? 0), 0), 0)
                const totalT = bim.months.reduce((sum, m) => sum + sortedStudents.reduce((s, st) => s + (st.monthlyData[m]?.t ?? 0), 0), 0)
                const totalA = bim.months.reduce((sum, m) => sum + sortedStudents.reduce((s, st) => s + (st.monthlyData[m]?.a ?? 0), 0), 0)
                const totalHours = bim.months.reduce((sum, m) => sum + sortedStudents.reduce((s, st) => s + (st.monthlyData[m]?.hours ?? 0), 0), 0)
                const totalEntries = totalP + totalT + totalA
                if (totalEntries === 0) return null
                const rate = ((totalP + totalT) / totalEntries) * 100

                return (
                  <div key={bim.label} className="month-card">
                    <h3>{bim.label}</h3>
                    <div className="month-stat">
                      <span className="month-stat-label">Meses</span>
                      <span style={{ color: 'var(--text-muted)' }}>{bim.months.join(', ')}</span>
                    </div>
                    <div className="month-stat">
                      <span className="month-stat-label">Presentes (P)</span>
                      <span style={{ color: 'var(--accent-green)' }}>{totalP}</span>
                    </div>
                    <div className="month-stat">
                      <span className="month-stat-label">Tarde (T)</span>
                      <span style={{ color: 'var(--accent-yellow)' }}>{totalT}</span>
                    </div>
                    <div className="month-stat">
                      <span className="month-stat-label">Ausentes (A)</span>
                      <span style={{ color: 'var(--accent-red)' }}>{totalA}</span>
                    </div>
                    <div className="month-stat" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.5rem', marginTop: '0.3rem' }}>
                      <span className="month-stat-label">Total horas</span>
                      <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{totalHours}hs</span>
                    </div>
                    <div className="month-stat">
                      <span className="month-stat-label">% Asistencia</span>
                      <span style={{ fontWeight: 600, color: rate >= 75 ? 'var(--accent-green)' : rate >= 50 ? 'var(--accent-yellow)' : 'var(--accent-red)' }}>
                        {rate.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export default App
