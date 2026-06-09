import { useEffect, useMemo, useState } from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { ChevronDown, ChevronRight, ChevronUp, CirclePlus, Funnel } from 'lucide-react'
import './App.css'

const STORAGE_KEY = 'diario-fabrica-registros'
const localHostnames = new Set(['localhost', '127.0.0.1'])
const runtimeHostname =
  typeof window !== 'undefined' ? window.location.hostname : ''
const defaultLocalApiBaseUrl = localHostnames.has(runtimeHostname)
  ? 'http://127.0.0.1:3001'
  : ''
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? defaultLocalApiBaseUrl
).replace(/\/+$/, '')
const buildApiUrl = (path) => `${API_BASE_URL}${path}`
const API_URL = buildApiUrl('/api/pecas')
const WORKFORCE_API_URL = buildApiUrl('/api/efetivo')
const RECORDS_API_URL = buildApiUrl('/api/registros')
const AUTH_LOGIN_API_URL = buildApiUrl('/api/auth/login')
const AUTH_REGISTER_API_URL = buildApiUrl('/api/auth/register')
const AUTH_ME_API_URL = buildApiUrl('/api/auth/me')
const AUTH_LOGOUT_API_URL = buildApiUrl('/api/auth/logout')
const AUTH_STORAGE_KEY = 'diario-fabrica-auth-session'
const MOBILE_BREAKPOINT = 720

const sectorOrder = [
  'Armação',
  'Acabamento',
  'Concreto',
  'Corte e Dobra',
  'Forma',
]

const initialForm = {
  date: new Date().toISOString().slice(0, 10),
  shift: 'Turno A',
  sector: 'Armação',
  lead: '',
  downtime: '0',
  status: 'Em andamento',
  safety: 'Sem ocorrências',
  quality: 'Dentro do padrão',
  note: '',
  action: '',
  selectedPieces: [],
  crewMembers: [],
  existingPhotos: [],
  newPhotos: [],
  removedPhotoPaths: [],
}

function getTodayProgramLabel() {
  const now = new Date()
  const day = String(now.getDate()).padStart(2, '0')
  const month = [
    'jan',
    'fev',
    'mar',
    'abr',
    'mai',
    'jun',
    'jul',
    'ago',
    'set',
    'out',
    'nov',
    'dez',
  ][now.getMonth()]

  return `${day}/${month}`
}

function normalizeProgramDate(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\./g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .replace('de', '')
}

function normalizeStatus(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

function normalizeWorker(worker) {
  return {
    id: worker.id,
    nome: worker.nome ?? '',
    pis: worker.pis ?? '',
    dataSyncPonto: worker.dataSyncPonto ?? worker.data_sync_ponto ?? '',
    batida1: worker.batida1 ?? worker.batida_1 ?? null,
    batida2: worker.batida2 ?? worker.batida_2 ?? null,
    batida3: worker.batida3 ?? worker.batida_3 ?? null,
    batida4: worker.batida4 ?? worker.batida_4 ?? null,
    batida5: worker.batida5 ?? worker.batida_5 ?? null,
    batida6: worker.batida6 ?? worker.batida_6 ?? null,
  }
}

function normalizePiece(piece) {
  return {
    idPeca: piece.id,
    obra: piece.obra,
    sigla: piece.sigla,
    codigo: piece.peca_nome,
    produto: piece.produto,
    secao: piece.secao,
    descricao: piece.nome,
    quantidade: Number(piece.qtd) || 0,
    volume: Number(piece.vol) || 0,
    setorApi: piece.setor,
    statusApi: piece.status,
    dataProgramada: piece.data,
    formaSubdivisao: piece.sub,
  }
}

function normalizeSavedPiece(piece) {
  if (!piece) {
    return null
  }

  if ('idPeca' in piece) {
    return {
      idPeca: piece.idPeca,
      obra: piece.obra ?? '-',
      sigla: piece.sigla ?? '-',
      codigo: piece.codigo ?? piece.peca ?? '-',
      produto: piece.produto ?? '-',
      secao: piece.secao ?? '-',
      descricao: piece.descricao ?? piece.descricao_completa ?? '-',
      quantidade: Number(piece.quantidade) || 0,
      volume: Number(piece.volume) || Number(piece.volume_m3_peso_kg) || 0,
      setorApi: piece.setorApi ?? piece.setor ?? '-',
      statusApi: piece.statusApi ?? piece.status ?? '-',
      dataProgramada: piece.dataProgramada ?? piece.data_programada ?? '-',
      formaSubdivisao:
        piece.formaSubdivisao ?? piece.forma_subdivisao ?? '-',
    }
  }

  if ('id_peca' in piece) {
    return normalizePiece(piece)
  }

  return null
}

function normalizeSavedPhoto(photo) {
  if (!photo) {
    return null
  }

  return {
    id: photo.id ?? photo.storagePath ?? photo.storage_path ?? `photo-${Date.now()}`,
    storagePath: photo.storagePath ?? photo.storage_path ?? '',
    publicUrl: photo.publicUrl ?? photo.public_url ?? '',
    fileName: photo.fileName ?? photo.file_name ?? 'foto',
    contentType: photo.contentType ?? photo.content_type ?? '',
    sizeBytes: Number(photo.sizeBytes ?? photo.size_bytes) || 0,
  }
}

function normalizeSavedEntry(entry) {
  const normalizedPieces = Array.isArray(entry.selectedPieces)
    ? entry.selectedPieces.map(normalizeSavedPiece).filter(Boolean)
    : []
  const normalizedPhotos = Array.isArray(entry.photos)
    ? entry.photos.map(normalizeSavedPhoto).filter(Boolean)
    : []

  return {
    id: entry.id ?? Date.now(),
    date: entry.date ?? new Date().toISOString().slice(0, 10),
    shift: entry.shift ?? 'Turno A',
    sector: entry.sector ?? 'Armação',
    lead: entry.lead ?? '',
    downtime: Number(entry.downtime) || 0,
    status:
      entry.status === 'Concluido' ? 'Concluído' : entry.status ?? 'Em andamento',
    safety: entry.safety ?? 'Sem ocorrências',
    quality: entry.quality ?? 'Dentro do padrão',
    note: entry.note ?? '',
    action: entry.action ?? '',
    crewMembers: Array.isArray(entry.crewMembers) ? entry.crewMembers : [],
    selectedPieces: normalizedPieces,
    photos: normalizedPhotos,
    createdAt: entry.createdAt ?? new Date().toISOString(),
  }
}

function entryToForm(entry) {
  return {
    date: entry.date ?? new Date().toISOString().slice(0, 10),
    shift: entry.shift ?? 'Turno A',
    sector: entry.sector ?? 'Armação',
    lead: entry.lead ?? '',
    downtime: String(Number(entry.downtime) || 0),
    status: entry.status ?? 'Em andamento',
    safety: entry.safety ?? 'Sem ocorrências',
    quality: entry.quality ?? 'Dentro do padrão',
    note: entry.note ?? '',
    action: entry.action ?? '',
    selectedPieces: Array.isArray(entry.selectedPieces)
      ? entry.selectedPieces.map(normalizeSavedPiece).filter(Boolean)
      : [],
    crewMembers: Array.isArray(entry.crewMembers) ? entry.crewMembers : [],
    existingPhotos: Array.isArray(entry.photos)
      ? entry.photos.map(normalizeSavedPhoto).filter(Boolean)
      : [],
    newPhotos: [],
    removedPhotoPaths: [],
  }
}

function mergePieces(primaryPieces, secondaryPieces) {
  const merged = new Map()

  for (const piece of [...primaryPieces, ...secondaryPieces]) {
    if (!piece) {
      continue
    }

    const normalized = normalizeSavedPiece(piece)

    if (normalized) {
      merged.set(normalized.idPeca, normalized)
    }
  }

  return Array.from(merged.values())
}

function mergeWorkers(primaryWorkers, secondaryWorkers) {
  const merged = new Map()

  for (const worker of [...primaryWorkers, ...secondaryWorkers]) {
    if (!worker?.nome) {
      continue
    }

    merged.set(worker.nome, normalizeWorker(worker))
  }

  return Array.from(merged.values())
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value ?? ''),
  )
}

function loadStoredEntries() {
  const saved = window.localStorage.getItem(STORAGE_KEY)

  if (!saved) {
    return []
  }

  try {
    const parsed = JSON.parse(saved)

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.map(normalizeSavedEntry)
  } catch {
    return []
  }
}

async function parseJsonResponse(response, fallbackMessage) {
  const raw = await response.text()

  if (!raw) {
    return null
  }

  try {
    return JSON.parse(raw)
  } catch {
    const isHtmlResponse = /<!doctype html>|<html/i.test(raw)
    const detail = isHtmlResponse
      ? 'A API respondeu HTML em vez de JSON. Verifique VITE_API_BASE_URL e se o backend está ativo.'
      : 'A API retornou um conteúdo inválido para JSON.'

    throw new Error(`${fallbackMessage} ${detail}`)
  }
}

function loadStoredAuthSession() {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)

  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw)
    if (!parsed?.token || !parsed?.user?.username) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function persistAuthSession(session) {
  if (!session) {
    window.localStorage.removeItem(AUTH_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session))
}

function getStoredAuthToken() {
  return loadStoredAuthSession()?.token ?? ''
}

async function authorizedFetch(url, options = {}) {
  const token = getStoredAuthToken()
  const headers = new Headers(options.headers ?? {})

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  return fetch(url, {
    ...options,
    headers,
  })
}

async function loadEntriesFromDatabase() {
  const response = await authorizedFetch(RECORDS_API_URL)

  if (!response.ok) {
    const payload = await parseJsonResponse(
      response,
      `Falha ao carregar registros (${response.status}).`,
    ).catch(() => null)
    throw new Error(payload?.error ?? `Falha ao carregar registros (${response.status})`)
  }

  const payload = await parseJsonResponse(
    response,
    'Falha ao interpretar resposta de registros.',
  ).catch(() => null)
  const rawEntries = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.registros)
      ? payload.registros
      : Array.isArray(payload?.data)
        ? payload.data
        : []

  return rawEntries.map(normalizeSavedEntry)
}



function formatDate(date) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${date}T00:00:00`))
}

function formatTimestamp(date) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date))
}

function formatNumber(value) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)
}

function statusTone(status) {
  return status.toLowerCase().replaceAll(' ', '-')
}

function entryPieceCount(entry) {
  return entry.selectedPieces.reduce(
    (sum, piece) => sum + Number(piece.quantidade || 0),
    0,
  )
}

function entryVolume(entry) {
  return entry.selectedPieces.reduce(
    (sum, piece) => sum + Number(piece.volume || 0),
    0,
  )
}

function filterEntries(entries, filters) {
  return entries
    .filter((entry) => {
      const matchesDate =
        filters.date === '' || entry.date === filters.date
      const matchesSector =
        filters.sector === 'Todos' || entry.sector === filters.sector
      const matchesShift =
        filters.shift === 'Todos' || entry.shift === filters.shift
      const matchesStatus =
        filters.status === 'Todos' || entry.status === filters.status
      const pieceText = entry.selectedPieces
        .map((piece) => `${piece.codigo} ${piece.obra} ${piece.descricao}`)
        .join(' ')
      const matchesQuery =
        filters.query.trim() === '' ||
        `${entry.sector} ${entry.lead} ${entry.note} ${entry.action} ${pieceText}`
          .toLowerCase()
          .includes(filters.query.toLowerCase())

      return matchesDate && matchesSector && matchesShift && matchesStatus && matchesQuery
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
}

function buildSectorGroups(entries) {
  const groups = {}

  for (const entry of entries) {
    if (!groups[entry.sector]) {
      groups[entry.sector] = {
        sector: entry.sector,
        entries: [],
        pieceCount: 0,
        volume: 0,
        downtime: 0,
        alerts: 0,
        lastCreatedAt: entry.createdAt,
        crewMembers: new Set(),
      }
    }

    const group = groups[entry.sector]
    group.entries.push(entry)
    group.pieceCount += entryPieceCount(entry)
    group.volume += entryVolume(entry)
    group.downtime += Number(entry.downtime)
    group.alerts += normalizeStatus(entry.status) === 'concluido' ? 0 : 1

    for (const member of entry.crewMembers) {
      group.crewMembers.add(member)
    }

    if (new Date(entry.createdAt) > new Date(group.lastCreatedAt)) {
      group.lastCreatedAt = entry.createdAt
    }
  }

  return Object.values(groups)
    .map((group) => ({
      ...group,
      crewCount: group.crewMembers.size,
    }))
    .sort((left, right) => {
      const orderDifference =
        sectorOrder.indexOf(left.sector) - sectorOrder.indexOf(right.sector)

      if (orderDifference !== 0) {
        return orderDifference
      }

      return left.sector.localeCompare(right.sector)
    })
}

function buildDateGroups(entries) {
  const groups = {}

  for (const entry of entries) {
    if (!groups[entry.date]) {
      groups[entry.date] = []
    }

    groups[entry.date].push(entry)
  }

  return Object.entries(groups)
    .sort((left, right) => new Date(right[0]) - new Date(left[0]))
    .map(([date, dateEntries]) => ({
      date,
      entries: dateEntries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    }))
}

function DesktopDashboardPage({ entries, filters, onFilterChange, onDeleteEntry }) {
  const filteredEntries = filterEntries(entries, filters)
  const sectorGroups = buildSectorGroups(filteredEntries)
  const [selectedSectorState, setSelectedSectorState] = useState('')
  const [expandedDates, setExpandedDates] = useState({})
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false)

  const selectedSector = selectedSectorState
  const isAllSectorsSelected = selectedSector === ''
  const activeSector = isAllSectorsSelected
    ? null
    : sectorGroups.find((group) => group.sector === selectedSector)
  const dateGroups = activeSector ? buildDateGroups(activeSector.entries) : []
  const summaryEntries = isAllSectorsSelected
    ? filteredEntries
    : activeSector
      ? activeSector.entries
      : []

  const totalPieces = summaryEntries.reduce(
    (sum, entry) => sum + entryPieceCount(entry),
    0,
  )
  const totalVolume = summaryEntries.reduce(
    (sum, entry) => sum + entryVolume(entry),
    0,
  )
  const totalCrew = new Set(
    summaryEntries.flatMap((entry) => entry.crewMembers),
  ).size
  const attentionCount = summaryEntries.filter(
    (entry) => normalizeStatus(entry.status) !== 'concluido',
  ).length
  const openItems = attentionCount
  const totalSummaryRecords = summaryEntries.length

  function toggleDate(date) {
    const dateKey = activeSector ? `${activeSector.sector}-${date}` : date
    setExpandedDates((current) => ({
      ...current,
      [dateKey]: !current[dateKey],
    }))
  }

  function openFilterModal() {
    setIsFilterModalOpen(true)
  }

  function closeFilterModal() {
    setIsFilterModalOpen(false)
  }

  function handleSelectSectorFromChip(sector) {
    setSelectedSectorState(sector)

    const targetGroup = sectorGroups.find((group) => group.sector === sector)
    if (!targetGroup) {
      return
    }

    const targetDates = buildDateGroups(targetGroup.entries).map((group) => group.date)
    setExpandedDates((current) => {
      const next = { ...current }
      for (const date of targetDates) {
        next[`${sector}-${date}`] = false
      }
      return next
    })
  }

  function handleSelectSectorFromSummary(group) {
    setSelectedSectorState(group.sector)
    const firstDate = buildDateGroups(group.entries)[0]?.date

    if (!firstDate) {
      return
    }

    const firstDateKey = `${group.sector}-${firstDate}`
    setExpandedDates((current) => ({
      ...current,
      [firstDateKey]: true,
    }))
  }

  return (
    <main className="app-layout dashboard-layout mockup-dashboard">
      <section className="mockup-shell">
        <header className="mockup-header">
          <h1>Diário de Fábrica</h1>
          <div className="mockup-header-line" />
        </header>

        <section className="mockup-sensory-card">
          <h3>Painel sensorial</h3>
          <div className="mockup-sensory-stats">
            <h2>Operação organizada por setor, peças executadas e equipe alocada.</h2>
            <p>Cada bloco resume o que entrou no diário e abre os registros por data com peças, efetivo, qualidade e segurança.</p>
          </div>
        </section>

        <section className="mockup-filter-row">
          <label className="mockup-filter-card">
              <span>Peças registradas</span>
              <strong>{totalPieces}</strong>
              <small>{formatNumber(totalVolume)} m3 vinculados aos lançamentos</small>
          </label>

          <label className="mockup-filter-card">
            <span>Efetivo mobilizado</span>
            <strong>{totalCrew}</strong>
            <small>Pessoas diferentes envolvidas nos registros</small>
          </label>
          <label className="mockup-filter-card">
            <span>Registros em acompanhamento</span>
            <strong>{openItems}</strong>
            <small>{totalSummaryRecords} registros totais no painel</small>
          </label>

          <label className="mockup-filter-card-attention">
            <span>Pontos de atenção</span>
            <strong>{attentionCount}</strong>
            <small>Registros fora do status concluído</small>
          </label>

        </section>

        <section className="mockup-operations">
          <div className="mockup-operations-head">
            <div className="mockup-title-wrap">
              <h2>Blocos Operacionais</h2>
              <span className="mockup-title-underline" />
            </div>
            <div className="mockup-head-actions">
              <NavLink to="/formulario" className="mockup-new-entry">
                <CirclePlus size={16} strokeWidth={2.2} />
                Novo registro
              </NavLink>
              <button
                type="button"
                className="mockup-filter-button"
                onClick={openFilterModal}
                aria-label="Abrir filtros"
              >
                <Funnel className="mockup-filter-icon" size={20} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>

          {isFilterModalOpen ? (
            <div className="mockup-filter-overlay" onClick={closeFilterModal}>
              <div
                className="mockup-filter-modal"
                role="dialog"
                aria-modal="true"
                aria-label="Filtros do painel"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mockup-filter-modal-header">
                  <h3>Filtros</h3>
                  <button type="button" className="mockup-filter-close" onClick={closeFilterModal}>
                    Fechar
                  </button>
                </div>

                <div className="mockup-filter-grid">
                  <label className="filter-field">
                    <span>Data</span>
                    <input
                      type="date"
                      name="date"
                      value={filters.date}
                      onChange={onFilterChange}
                    />
                  </label>

                  <label className="filter-field">
                    <span>Setor</span>
                    <select name="sector" value={filters.sector} onChange={onFilterChange}>
                      <option>Todos</option>
                      {sectorOrder.map((sector) => (
                        <option key={sector}>{sector}</option>
                      ))}
                    </select>
                  </label>

                  <label className="filter-field">
                    <span>Turno</span>
                    <select name="shift" value={filters.shift} onChange={onFilterChange}>
                      <option>Todos</option>
                      <option>Turno A</option>
                      <option>Turno B</option>
                      <option>Turno C</option>
                    </select>
                  </label>

                  <label className="filter-field">
                    <span>Status</span>
                    <select name="status" value={filters.status} onChange={onFilterChange}>
                      <option>Todos</option>
                      <option>Concluído</option>
                      <option>Em andamento</option>
                      <option>Atenção</option>
                      <option>Parado</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>
          ) : null}

          

          <label className="mockup-search-field">
            <span>Busca</span>
            <input
              type="search"
              name="query"
              value={filters.query}
              onChange={onFilterChange}
              placeholder="Buscar por setor, líder, peça ou obra"
            />
          </label>

          <div className="mockup-chip-row" role="tablist" aria-label="Setores">
            <button
              type="button"
              className={`mockup-chip ${isAllSectorsSelected ? 'active' : ''}`}
              onClick={() => setSelectedSectorState('')}
            >
              Tudo
            </button>
            {sectorOrder.map((sector) => (
              <button
                key={sector}
                type="button"
                className={`mockup-chip ${selectedSector === sector ? 'active' : ''}`}
                onClick={() => handleSelectSectorFromChip(sector)}
              >
                {sector}
              </button>
            ))}
            <ChevronRight className="mockup-chip-next" size={34} strokeWidth={2.6} aria-hidden="true" />
          </div>

          {isAllSectorsSelected ? (
            <div className="mockup-track">
              {sectorGroups.map((group) => (
                <article
                  className="mockup-sector-summary"
                  key={group.sector}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectSectorFromSummary(group)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      handleSelectSectorFromSummary(group)
                    }
                  }}
                >
                  <div className="mockup-sector-summary-top">
                    <h3>{group.sector}</h3>
                    <span
                      className={`mockup-alert-pill ${group.alerts > 0 ? 'atencao' : 'ok'}`}
                    >
                      {group.alerts > 0 ? `${group.alerts} alerta(s)` : 'Estável'}
                    </span>
                  </div>

                  <strong>{group.entries.length}</strong>
                  <p className="mockup-sector-summary-copy">Registros vinculados ao setor</p>

                  <div className="mockup-sector-summary-meta">
                    <span>{group.pieceCount} peça(s)</span>
                    <span>{formatNumber(group.volume)} m3</span>
                    <span>{group.crewCount} no efetivo</span>
                  </div>

                  <div className="mockup-sector-summary-meta">
                    <span>{group.entries.length} registro(s)</span>
                    <span>{group.downtime} min parada</span>
                  </div>

                  <small>Atualizado em {formatTimestamp(group.lastCreatedAt)}</small>
                </article>
              ))}
            </div>
          ) : activeSector ? (
            <section className="mockup-sector-detail">
              <div className="mockup-sector-detail-head">
                <div>
                  <p className="mockup-sector-kicker">Detalhe do setor</p>
                  <h3>{activeSector.sector}</h3>
                </div>
                <span className="mockup-sector-badge">{dateGroups.length} data(s)</span>
              </div>

              <div className="mockup-track">
              {dateGroups.map((group) => {
                const dateKey = activeSector
                  ? `${activeSector.sector}-${group.date}`
                  : group.date
                const isExpanded = expandedDates[dateKey] ?? false

                const groupPieces = group.entries.reduce(
                  (sum, entry) => sum + entryPieceCount(entry),
                  0,
                )
                const groupVolume = group.entries.reduce(
                  (sum, entry) => sum + entryVolume(entry),
                  0,
                )
                const groupCrew = new Set(
                  group.entries.flatMap((entry) => entry.crewMembers),
                ).size

                return (
                  <article className="mockup-operation-card" key={group.date}>
                    <button
                      type="button"
                      className="mockup-card-toggle"
                      onClick={() => toggleDate(group.date)}
                    >
                      <h3>{formatDate(group.date)}</h3>
                      <span className="mockup-card-toggle-icon">
                        {isExpanded ? (
                          <ChevronUp size={18} strokeWidth={2.4} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={18} strokeWidth={2.4} aria-hidden="true" />
                        )}
                        {isExpanded ? 'Fechar' : 'Abrir'}
                      </span>
                    </button>

                    <p>{group.entries.length} registro(s)</p>
                    <p>{groupPieces} peça(s)</p>
                    <p>{formatNumber(groupVolume)} m3</p>
                    <p>{groupCrew} no efetivo</p>

                    {isExpanded ? (
                      <div className="mockup-card-expanded">
                        {group.entries.map((entry) => (
                          <div className="mockup-entry" key={entry.id}>
                            <div className="mockup-entry-top">
                              <strong>
                                {entry.shift} · {entry.lead}
                              </strong>
                              <span className={`status-pill ${statusTone(entry.status)}`}>
                                {entry.status}
                              </span>
                            </div>
                            <p className="mockup-entry-time">
                              Lançado em {formatTimestamp(entry.createdAt)}
                            </p>
                            <small>
                              {entryPieceCount(entry)} peça(s) ·{' '}
                              {formatNumber(entryVolume(entry))} m3 · Parada {entry.downtime} min
                            </small>

                            <div className="piece-chip-list">
                              {entry.selectedPieces.map((piece) => (
                                <span className="piece-chip" key={piece.idPeca}>
                                  {piece.codigo} · {piece.obra}
                                </span>
                              ))}
                            </div>

                            <p className="record-note">{entry.note}</p>

                            <div className="record-stats">
                              <span>Qualidade: {entry.quality}</span>
                              <span>Segurança: {entry.safety}</span>
                              <span>Efetivo: {entry.crewMembers.join(', ')}</span>
                            </div>

                            <div className="action-box">
                              <strong>Ação imediata</strong>
                              <p>{entry.action}</p>
                            </div>
                            <div className="record-actions">
                              <NavLink
                                to={`/formulario?editar=${entry.id}`}
                                className="secondary-link"
                              >
                                Editar
                              </NavLink>
                              <button
                                type="button"
                                className="danger-button"
                                onClick={() => onDeleteEntry(entry)}
                              >
                                Apagar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </article>
                )
              })}
              </div>
            </section>
          ) : (
            <div className="empty-state">
              <p>Nenhum registro encontrado com os filtros atuais.</p>
            </div>
          )}

          
        </section>
      </section>
    </main>
  )
}

function DesktopFormPage({
  form,
  onFormChange,
  onSubmit,
  availablePieces,
  availableWorkers,
  piecesLoading,
  piecesError,
  workersLoading,
  workersError,
  workersSummary,
  onTogglePiece,
  onToggleCrewMember,
  onRemoveCrewMember,
  onAddPhotos,
  onRemoveExistingPhoto,
  onRemoveNewPhoto,
  submitError,
  submitSuccess,
  submittingRecord,
  isEditing,
}) {
  const [pieceSearch, setPieceSearch] = useState('')
  const [workerSearch, setWorkerSearch] = useState('')
  const todayProgramLabel = getTodayProgramLabel()

  const pieceOptions = useMemo(
    () => mergePieces(form.selectedPieces, availablePieces),
    [form.selectedPieces, availablePieces],
  )
  const workerOptions = useMemo(
    () =>
      mergeWorkers(
        form.crewMembers.map((member, index) => ({
          id: `selected-${index}-${member}`,
          nome: member,
        })),
        availableWorkers,
      ),
    [form.crewMembers, availableWorkers],
  )

  const filteredPieces = useMemo(() => {
    return pieceOptions.filter((piece) => {
      if (pieceSearch.trim() === '') {
        return true
      }

      return `${piece.codigo} ${piece.obra} ${piece.descricao} ${piece.produto} ${piece.sigla}`
        .toLowerCase()
        .includes(pieceSearch.toLowerCase())
    })
  }, [pieceOptions, pieceSearch])
  const filteredWorkers = useMemo(() => {
    return workerOptions.filter((worker) => {
      if (workerSearch.trim() === '') {
        return true
      }

      return `${worker.nome} ${worker.pis}`
        .toLowerCase()
        .includes(workerSearch.toLowerCase())
    })
  }, [workerOptions, workerSearch])

  return (
    <section className="panel entry-form">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Lançamento de diário</p>
          <h2>{isEditing ? 'Editar registro' : 'Registrar novo turno'}</h2>
        </div>
        <span className="panel-badge">
          {isEditing ? 'Edição completa' : 'API + equipe + setor'}
        </span>
      </div>

      <div className="form-intro">
        <div className="intro-band" />
        <p>
          {isEditing
            ? 'Ajuste setor, peças, efetivo e apontamentos para corrigir o registro.'
            : 'Selecione as peças da programação, informe o efetivo participante e vincule o registro ao setor executante.'}
        </p>
      </div>

      {submitError ? <p className="form-error">{submitError}</p> : null}
      {submitSuccess ? <p className="form-success">{submitSuccess}</p> : null}

      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <label>
            Data
            <input
              type="date"
              name="date"
              value={form.date}
              onChange={onFormChange}
              required
            />
          </label>

          <label>
            Turno
            <select name="shift" value={form.shift} onChange={onFormChange}>
              <option>Turno A</option>
              <option>Turno B</option>
              <option>Turno C</option>
            </select>
          </label>

          <label>
            Setor
            <select name="sector" value={form.sector} onChange={onFormChange}>
              {sectorOrder.map((sector) => (
                <option key={sector}>{sector}</option>
              ))}
            </select>
          </label>

          <label>
            Responsável
            <input
              type="text"
              name="lead"
              value={form.lead}
              onChange={onFormChange}
              placeholder="Nome do líder"
              required
            />
          </label>

          <label>
            Parada (min)
            <input
              type="number"
              min="0"
              name="downtime"
              value={form.downtime}
              onChange={onFormChange}
              required
            />
          </label>

          <label>
            Status
            <select name="status" value={form.status} onChange={onFormChange}>
              <option>Em andamento</option>
              <option>Concluído</option>
              <option>Atenção</option>
              <option>Parado</option>
            </select>
          </label>

          <label>
            Segurança
            <select name="safety" value={form.safety} onChange={onFormChange}>
              <option>Sem ocorrências</option>
              <option>Desvio comportamental</option>
              <option>Incidente registrado</option>
            </select>
          </label>

          <label>
            Qualidade
            <select name="quality" value={form.quality} onChange={onFormChange}>
              <option>Dentro do padrão</option>
              <option>Revisão solicitada</option>
              <option>Retrabalho</option>
            </select>
          </label>

          <section className="full-width selector-panel">
            <div className="selector-header">
              <div>
                <p className="panel-kicker">Peças da API</p>
                <h3>Selecionar peças programadas para hoje</h3>
              </div>
              <span className="panel-badge">
                {form.selectedPieces.length} selecionada(s)
              </span>
            </div>

            <span className="mobile-section-chip">Peças</span>

            <input
              className="mobile-search-input"
              type="search"
              value={pieceSearch}
              onChange={(event) => setPieceSearch(event.target.value)}
              placeholder="Buscar por código, obra, descrição ou produto"
            />

            <p className="hint-text">
              Exibindo peças programadas em {todayProgramLabel} e as que já
              estavam vinculadas ao registro.
            </p>

            {piecesLoading ? <p className="hint-text">Carregando peças da API...</p> : null}
            {piecesError ? <p className="form-error">{piecesError}</p> : null}

            <div className="selected-piece-list">
              {form.selectedPieces.map((piece) => (
                <span className="piece-chip selected" key={piece.idPeca}>
                  {piece.codigo} · {piece.obra}
                </span>
              ))}
            </div>

            <div className="mobile-list-heading">
              <strong>Peças</strong>
            </div>

            <div className="piece-picker">
              {filteredPieces.length === 0 ? (
                <p className="empty-picker">
                  Nenhuma peça programada para hoje foi encontrada.
                </p>
              ) : null}

              {filteredPieces.map((piece) => {
                const isChecked = form.selectedPieces.some(
                  (selected) => selected.idPeca === piece.idPeca,
                )

                return (
                  <label className={`piece-option ${isChecked ? 'checked' : ''}`} key={piece.idPeca}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onTogglePiece(piece)}
                    />
                    <div>
                      <strong>
                        {piece.codigo} · {piece.obra}
                      </strong>
                      <p>{piece.descricao}</p>
                      <small>
                        {piece.produto} · {piece.dataProgramada} · {formatNumber(piece.volume)} m3
                      </small>
                    </div>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="full-width selector-panel">
            <div className="selector-header">
              <div>
                <p className="panel-kicker">Efetivo</p>
                <h3>Selecionar equipe presente hoje</h3>
              </div>
              <span className="panel-badge">{form.crewMembers.length} pessoa(s)</span>
            </div>

            <span className="mobile-section-chip">Pessoas</span>

            <div className="crew-layout">
              <input
                className="mobile-search-input"
                type="search"
                value={workerSearch}
                onChange={(event) => setWorkerSearch(event.target.value)}
                placeholder="Buscar por nome ou PIS"
              />

              <p className="hint-text">
                Exibindo somente colaboradores com entrada registrada hoje.
              </p>

              {workersSummary.totalPresentes > 0 ? (
                <p className="hint-text">
                  {workersSummary.totalPresentes} pessoa(s) presente(s) hoje
                  {workersSummary.totalAtivos > 0
                    ? ` de ${workersSummary.totalAtivos} colaborador(es) ativo(s)`
                    : ''}
                  .
                </p>
              ) : null}

              {workersLoading ? (
                <p className="hint-text">Carregando efetivo da API...</p>
              ) : null}
              {workersError ? <p className="form-error">{workersError}</p> : null}

              <div className="mobile-list-heading">
                <strong>Pessoas presentes</strong>
                <span>
                  {workersSummary.totalAtivos > 0
                    ? `${workersSummary.totalPresentes}/${workersSummary.totalAtivos}`
                    : workersSummary.totalPresentes}
                </span>
              </div>

              <div className="crew-tags">
                {form.crewMembers.map((member) => (
                  <button
                    key={member}
                    type="button"
                    className="crew-tag"
                    onClick={() => onRemoveCrewMember(member)}
                  >
                    {member}
                  </button>
                ))}
              </div>

              <div className="worker-picker">
                {filteredWorkers.length === 0 ? (
                  <p className="empty-picker">
                    Nenhum colaborador presente hoje foi encontrado.
                  </p>
                ) : null}

                {filteredWorkers.slice(0, 30).map((worker) => {
                  const isSelected = form.crewMembers.includes(worker.nome)

                  return (
                    <button
                      key={worker.id}
                      type="button"
                      className={`worker-option ${isSelected ? 'checked' : ''}`}
                      onClick={() => onToggleCrewMember(worker.nome)}
                    >
                      <strong>{worker.nome}</strong>
                      <span>
                        {worker.batida1 ? `Entrada ${worker.batida1}` : 'Sem horário'}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          <label className="full-width selector-panel">
            <p className="panel-kicker">Observação</p>
            
            <textarea
              name="note"
              value={form.note}
              onChange={onFormChange}
              placeholder="Descreva o que aconteceu no turno."
              rows="4"
              required
            />
          </label>

          <label className="full-width selector-panel">
            <p className="panel-kicker">Ação imediata</p>
            <textarea
              name="action"
              value={form.action}
              onChange={onFormChange}
              placeholder="Informe o plano de resposta, se houver."
              rows="3"
            />
          </label>

          <section className="full-width selector-panel">
            <div className="selector-header">
              <div>
                <p className="panel-kicker">Registro fotográfico</p>
                <h3>Adicionar fotos do diário</h3>
              </div>
              <span className="panel-badge">
                {form.existingPhotos.length + form.newPhotos.length} foto(s)
              </span>
            </div>

            <label className="upload-field">
              <span>Selecionar imagens</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={onAddPhotos}
              />
            </label>

            <p className="hint-text">
              {isEditing
                ? 'Você pode manter, remover ou adicionar novas fotos ao registro.'
                : 'Adicione fotos para documentar a execução, qualidade ou ocorrências do turno.'}
            </p>

            <div className="photo-grid">
              {form.existingPhotos.map((photo) => (
                <article className="photo-card" key={photo.id}>
                  <img
                    className="photo-thumb"
                    src={photo.publicUrl}
                    alt={photo.fileName}
                  />
                  <div className="photo-meta">
                    <strong>{photo.fileName}</strong>
                    <span>{formatNumber(photo.sizeBytes / 1024)} KB</span>
                  </div>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => onRemoveExistingPhoto(photo)}
                  >
                    Remover foto
                  </button>
                </article>
              ))}

              {form.newPhotos.map((photo) => (
                <article className="photo-card" key={photo.localId}>
                  <img
                    className="photo-thumb"
                    src={photo.previewUrl}
                    alt={photo.fileName}
                  />
                  <div className="photo-meta">
                    <strong>{photo.fileName}</strong>
                    <span>{formatNumber(photo.sizeBytes / 1024)} KB</span>
                  </div>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => onRemoveNewPhoto(photo.localId)}
                  >
                    Remover foto
                  </button>
                </article>
              ))}

              {form.existingPhotos.length === 0 && form.newPhotos.length === 0 ? (
                <p className="empty-picker">
                  Nenhuma foto adicionada ao registro.
                </p>
              ) : null}
            </div>
          </section>
        </div>

        <button className="primary-button" type="submit" disabled={submittingRecord}>
          {submittingRecord
            ? 'Salvando registro...'
            : isEditing
              ? 'Atualizar registro'
              : 'Registrar no diário'}
        </button>
      </form>
    </section>
  )
}


function DesktopFormLayout(props) {
  const [searchParams] = useSearchParams()
  const isEditing = Boolean(searchParams.get('editar'))

  return (
    <main className="form-screen">
      <section className="form-screen-header">
        <div className="form-screen-title-block">
          <p className="eyebrow">Diário de Fábrica</p>
          <h1>{isEditing ? 'Editar registro' : 'Formulário de produção'}</h1>
          <p className="form-screen-text">
            {isEditing
              ? 'Tela dedicada para corrigir completamente um registro já lançado.'
              : 'Tela dedicada para celular, sem elementos do dashboard competindo com o preenchimento.'}
          </p>
        </div>

        <NavLink to="/dashboard" className="back-link">
          Voltar ao dashboard
        </NavLink>
      </section>

      <div className="form-screen-body">
        <DesktopFormPage {...props} isEditing={isEditing} />
      </div>
    </main>
  )
}

// ===== MOBILE: COMPONENTES DE INTERFACE =====
function MobileFormPage({
  form,
  onFormChange,
  onSubmit,
  availablePieces,
  availableWorkers,
  piecesLoading,
  piecesError,
  workersLoading,
  workersError,
  workersSummary,
  onTogglePiece,
  onToggleCrewMember,
  onRemoveCrewMember,
  onAddPhotos,
  onRemoveExistingPhoto,
  onRemoveNewPhoto,
  submitError,
  submitSuccess,
  submittingRecord,
  isEditing,
}) {
  const [pieceSearch, setPieceSearch] = useState('')
  const [workerSearch, setWorkerSearch] = useState('')
  const todayProgramLabel = getTodayProgramLabel()

  const pieceOptions = useMemo(
    () => mergePieces(form.selectedPieces, availablePieces),
    [form.selectedPieces, availablePieces],
  )
  const workerOptions = useMemo(
    () =>
      mergeWorkers(
        form.crewMembers.map((member, index) => ({
          id: `selected-${index}-${member}`,
          nome: member,
        })),
        availableWorkers,
      ),
    [form.crewMembers, availableWorkers],
  )

  const filteredPieces = useMemo(() => {
    return pieceOptions.filter((piece) => {
      if (pieceSearch.trim() === '') {
        return true
      }

      return `${piece.codigo} ${piece.obra} ${piece.descricao} ${piece.produto} ${piece.sigla}`
        .toLowerCase()
        .includes(pieceSearch.toLowerCase())
    })
  }, [pieceOptions, pieceSearch])
  const filteredWorkers = useMemo(() => {
    return workerOptions.filter((worker) => {
      if (workerSearch.trim() === '') {
        return true
      }

      return `${worker.nome} ${worker.pis}`
        .toLowerCase()
        .includes(workerSearch.toLowerCase())
    })
  }, [workerOptions, workerSearch])

  return (
    <main className="panel entry-form mobile-form-page">
      <div className="mobile-dashboard">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <p className="eyebrow">Diário de Fábrica</p>
          </div>
        </aside>
      </div>
      <NavLink to="/dashboard" className="back-link mobile-form-back">
        ← Voltar ao dashboard
      </NavLink>
      
      <h1 className="mobile-form-title-box">{isEditing ? 'Editar registro' : 'Formulário'}</h1>

      {submitError ? <p className="form-error">{submitError}</p> : null}
      {submitSuccess ? <p className="form-success">{submitSuccess}</p> : null}

      <form onSubmit={onSubmit} className="mobile-form-shell">
        <div className="form-intro mobile-form-intro">
          <p className="mobile-intro-kicker">Formulário</p>
          <h2>{isEditing ? 'Editar registro' : 'Registrar novo turno'}</h2>
          <div className="intro-band" />
          <p>
            {isEditing
              ? 'Ajuste setor, peças, efetivo e apontamentos para corrigir o registro.'
              : 'Selecione as peças da programação, informe o efetivo participante e vincule o registro ao setor executante.'}
          </p>
        </div>

        <div className="form-grid">
          <label>
            Data
            <input
              type="date"
              name="date"
              value={form.date}
              onChange={onFormChange}
              required
            />
          </label>

          <label>
            Turno
            <select name="shift" value={form.shift} onChange={onFormChange}>
              <option>Turno A</option>
              <option>Turno B</option>
              <option>Turno C</option>
            </select>
          </label>

          <label>
            Setor
            <select name="sector" value={form.sector} onChange={onFormChange}>
              {sectorOrder.map((sector) => (
                <option key={sector}>{sector}</option>
              ))}
            </select>
          </label>

          <label>
            Responsável
            <input
              type="text"
              name="lead"
              value={form.lead}
              onChange={onFormChange}
              placeholder="Nome do líder"
              required
            />
          </label>

          <label>
            Parada (min)
            <input
              type="number"
              min="0"
              name="downtime"
              value={form.downtime}
              onChange={onFormChange}
              required
            />
          </label>

          <label>
            Status
            <select name="status" value={form.status} onChange={onFormChange}>
              <option>Em andamento</option>
              <option>Concluído</option>
              <option>Atenção</option>
              <option>Parado</option>
            </select>
          </label>

          <label>
            Segurança
            <select name="safety" value={form.safety} onChange={onFormChange}>
              <option>Sem ocorrências</option>
              <option>Desvio comportamental</option>
              <option>Incidente registrado</option>
            </select>
          </label>

          <label>
            Qualidade
            <select name="quality" value={form.quality} onChange={onFormChange}>
              <option>Dentro do padrão</option>
              <option>Revisão solicitada</option>
              <option>Retrabalho</option>
            </select>
          </label>

          <section className="full-width selector-panel">
            <div className="selector-header">
              <div>
                <p className="panel-kicker">Peças da API</p>
                <h3>Selecionar peças programadas para hoje</h3>
              </div>
              <span className="panel-badge">
                {form.selectedPieces.length} selecionada(s)
              </span>
            </div>

            <input
              type="search"
              value={pieceSearch}
              onChange={(event) => setPieceSearch(event.target.value)}
              placeholder="Buscar por código, obra, descrição ou produto"
            />

            <p className="hint-text">
              Exibindo peças programadas em {todayProgramLabel} e as que já
              estavam vinculadas ao registro.
            </p>

            {piecesLoading ? <p className="hint-text">Carregando peças da API...</p> : null}
            {piecesError ? <p className="form-error">{piecesError}</p> : null}

            <div className="selected-piece-list">
              {form.selectedPieces.map((piece) => (
                <span className="piece-chip selected" key={piece.idPeca}>
                  {piece.codigo} · {piece.obra}
                </span>
              ))}
            </div>

            <div className="piece-picker">
              {filteredPieces.length === 0 ? (
                <p className="empty-picker">
                  Nenhuma peça programada para hoje foi encontrada.
                </p>
              ) : null}

              {filteredPieces.map((piece) => {
                const isChecked = form.selectedPieces.some(
                  (selected) => selected.idPeca === piece.idPeca,
                )

                return (
                  <label className={`piece-option ${isChecked ? 'checked' : ''}`} key={piece.idPeca}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onTogglePiece(piece)}
                    />
                    <div>
                      <strong>
                        {piece.codigo} · {piece.obra}
                      </strong>
                      <p>{piece.descricao}</p>
                      <small>
                        {piece.produto} · {piece.dataProgramada} · {formatNumber(piece.volume)} m3
                      </small>
                    </div>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="full-width selector-panel">
            <div className="selector-header">
              <div>
                <p className="panel-kicker">Efetivo</p>
                <h3>Selecionar equipe presente hoje</h3>
              </div>
              <span className="panel-badge">{form.crewMembers.length} pessoa(s)</span>
            </div>

            <div className="crew-layout">
              <input
                type="search"
                value={workerSearch}
                onChange={(event) => setWorkerSearch(event.target.value)}
                placeholder="Buscar por nome ou PIS"
              />

              <p className="hint-text">
                Exibindo somente colaboradores com entrada registrada hoje.
              </p>

              {workersSummary.totalPresentes > 0 ? (
                <p className="hint-text">
                  {workersSummary.totalPresentes} pessoa(s) presente(s) hoje
                  {workersSummary.totalAtivos > 0
                    ? ` de ${workersSummary.totalAtivos} colaborador(es) ativo(s)`
                    : ''}
                  .
                </p>
              ) : null}

              {workersLoading ? (
                <p className="hint-text">Carregando efetivo da API...</p>
              ) : null}
              {workersError ? <p className="form-error">{workersError}</p> : null}

              <div className="crew-tags">
                {form.crewMembers.map((member) => (
                  <button
                    key={member}
                    type="button"
                    className="crew-tag"
                    onClick={() => onRemoveCrewMember(member)}
                  >
                    {member}
                  </button>
                ))}
              </div>

              <div className="worker-picker">
                {filteredWorkers.length === 0 ? (
                  <p className="empty-picker">
                    Nenhum colaborador presente hoje foi encontrado.
                  </p>
                ) : null}

                {filteredWorkers.slice(0, 30).map((worker) => {
                  const isSelected = form.crewMembers.includes(worker.nome)

                  return (
                    <button
                      key={worker.id}
                      type="button"
                      className={`worker-option ${isSelected ? 'checked' : ''}`}
                      onClick={() => onToggleCrewMember(worker.nome)}
                    >
                      <strong>{worker.nome}</strong>
                      <span>
                        {worker.batida1 ? `Entrada ${worker.batida1}` : 'Sem horário'}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          <label className="full-width">
            <p className="panel-kicker">Observações</p>
            <textarea
              name="note"
              value={form.note}
              onChange={onFormChange}
              placeholder="Descreva o que aconteceu no turno."
              rows="4"
              required
            />
          </label>

          <label className="full-width">
            <p className="panel-kicker">Ação imediata</p>
            <textarea
              name="action"
              value={form.action}
              onChange={onFormChange}
              placeholder="Informe o plano de resposta, se houver."
              rows="3"
            />
          </label>

          <section className="full-width selector-panel">
            <div className="selector-header">
              <div>
                <p className="panel-kicker">Registro fotográfico</p>
                <h3>Adicionar fotos do diário</h3>
              </div>
              <span className="panel-badge">
                {form.existingPhotos.length + form.newPhotos.length} foto(s)
              </span>
            </div>

            <label className="upload-field">
              <span>Selecionar imagens</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={onAddPhotos}
              />
            </label>

            <p className="hint-text">
              {isEditing
                ? 'Você pode manter, remover ou adicionar novas fotos ao registro.'
                : 'Adicione fotos para documentar a execução, qualidade ou ocorrências do turno.'}
            </p>

            <div className="photo-grid">
              {form.existingPhotos.map((photo) => (
                <article className="photo-card" key={photo.id}>
                  <img
                    className="photo-thumb"
                    src={photo.publicUrl}
                    alt={photo.fileName}
                  />
                  <div className="photo-meta">
                    <strong>{photo.fileName}</strong>
                    <span>{formatNumber(photo.sizeBytes / 1024)} KB</span>
                  </div>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => onRemoveExistingPhoto(photo)}
                  >
                    Remover foto
                  </button>
                </article>
              ))}

              {form.newPhotos.map((photo) => (
                <article className="photo-card" key={photo.localId}>
                  <img
                    className="photo-thumb"
                    src={photo.previewUrl}
                    alt={photo.fileName}
                  />
                  <div className="photo-meta">
                    <strong>{photo.fileName}</strong>
                    <span>{formatNumber(photo.sizeBytes / 1024)} KB</span>
                  </div>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => onRemoveNewPhoto(photo.localId)}
                  >
                    Remover foto
                  </button>
                </article>
              ))}

              {form.existingPhotos.length === 0 && form.newPhotos.length === 0 ? (
                <p className="empty-picker">
                  Nenhuma foto adicionada ao registro.
                </p>
              ) : null}
            </div>
          </section>
        </div>

        <button className="primary-button" type="submit" disabled={submittingRecord}>
          {submittingRecord
            ? 'Salvando registro...'
            : isEditing
              ? 'Atualizar registro'
              : 'Registrar no diário'}
        </button>
      </form>
    </main>
  )
}


function MobileDashboardLayout({ entries, filters, onFilterChange, onDeleteEntry }) {
  const filteredEntries = filterEntries(entries, filters)
  const sectorGroups = buildSectorGroups(filteredEntries)
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false)
  const totalPieces = filteredEntries.reduce(
    (sum, entry) => sum + entryPieceCount(entry),
    0,
  )
  const totalCrew = new Set(
    filteredEntries.flatMap((entry) => entry.crewMembers),
  ).size
  const attentionCount = filteredEntries.filter(
    (entry) => normalizeStatus(entry.status) !== 'concluido',
  ).length
  const activeSector =
    filters.sector === 'Todos'
      ? null
      : sectorGroups.find((group) => group.sector === filters.sector)
  const dateGroups = activeSector ? buildDateGroups(activeSector.entries) : []

  function handleChipFilter(value) {
    onFilterChange({
      target: {
        name: 'sector',
        value,
      },
    })
  }

  function openFilterModal() {
    setIsFilterModalOpen(true)
  }

  function closeFilterModal() {
    setIsFilterModalOpen(false)
  }

  function handleAllCardClick(sector) {
    handleChipFilter(sector)
  }

  return (
    <main className="app-layout dashboard-layout dashboard-layout-mobile">
      <div className="mobile-dashboard">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <p className="eyebrow">Diário de Fábrica</p>
          </div>
        </aside>
        <section className="mobile-kpis">
          <article className="mobile-kpi-card">
            <span>Peças Registradas</span>
            <strong>{totalPieces}</strong>
          </article>
          <article className="mobile-kpi-card">
            <span>Efetivo Mobilizado</span>
            <strong>{totalCrew}</strong>
          </article>
          <article className="mobile-kpi-card-attention">
            <span>Pontos de Atenção</span>
            <strong>{attentionCount}</strong>
          </article>
        </section>

        <nav className="sidebar-nav" aria-label="Navegação mobile">
          <NavLink
            to="/formulario"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <div>
              <span className="nav-title">Novo formulário</span>
            </div>
          </NavLink>
        </nav>

        <section className="mobile-dashboard-head">
          <h2>Dashboard</h2>
          <button
            type="button"
            className="mobile-filter-icon"
            aria-label="Abrir filtros"
            onClick={openFilterModal}
          >
            <span />
          </button>
        </section>

        {isFilterModalOpen ? (
          <div className="mobile-filter-overlay" onClick={closeFilterModal}>
            <section
              className="mobile-filter-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Filtros do dashboard"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mobile-filter-modal-header">
                <h3 className="mobile-filter-modal-title">Filtros</h3>
                <button
                  type="button"
                  className="mobile-filter-close"
                  onClick={closeFilterModal}
                >
                  Fechar
                </button>
              </div>

              <div className="mobile-filter-grid">
                <label className="filter-field">
                  <span>Data</span>
                  <input
                    type="date"
                    name="date"
                    value={filters.date}
                    onChange={onFilterChange}
                  />
                </label>

                <label className="filter-field">
                  <span>Setor</span>
                  <select
                    name="sector"
                    value={filters.sector}
                    onChange={onFilterChange}
                  >
                    <option>Todos</option>
                    {sectorOrder.map((sector) => (
                      <option key={sector}>{sector}</option>
                    ))}
                  </select>
                </label>

                <label className="filter-field">
                  <span>Turno</span>
                  <select
                    name="shift"
                    value={filters.shift}
                    onChange={onFilterChange}
                  >
                    <option>Todos</option>
                    <option>Turno A</option>
                    <option>Turno B</option>
                    <option>Turno C</option>
                  </select>
                </label>

                <label className="filter-field">
                  <span>Status</span>
                  <select
                    name="status"
                    value={filters.status}
                    onChange={onFilterChange}
                  >
                    <option>Todos</option>
                    <option>Concluído</option>
                    <option>Em andamento</option>
                    <option>Atenção</option>
                    <option>Parado</option>
                  </select>
                </label>
              </div>
            </section>
          </div>
        ) : null}

        <section className="mobile-chips">
          <button
            type="button"
            className={`mobile-chip ${filters.sector === 'Todos' ? 'active' : ''}`}
            onClick={() => handleChipFilter('Todos')}
          >
            Tudo
          </button>
          {sectorOrder.map((sector) => (
            <button
              key={sector}
              type="button"
              className={`mobile-chip ${filters.sector === sector ? 'active' : ''}`}
              onClick={() => handleChipFilter(sector)}
            >
              {sector}
            </button>
          ))}
        </section>


        <section className="mobile-sector-list">
          <label className="filter-field filter-search-mobile">
            <span>Busca</span>
            <input
              type="search"
              name="query"
              value={filters.query}
              onChange={onFilterChange}
              placeholder="Buscar por setor, líder, peça ou obra"
            />
          </label>

          {filters.sector === 'Todos'
            ? sectorGroups.map((group) => (
                <button
                  type="button"
                  className="mobile-sector-card mobile-sector-card-button"
                  key={group.sector}
                  onClick={() => handleAllCardClick(group.sector)}
                >
                  <div className="mobile-sector-top">
                    <span className="sector-name">{group.sector}</span>
                    <span
                      className={`status-pill mobile-status-pill ${
                        group.alerts > 0 ? 'atencao' : 'concluido'
                      }`}
                    >
                      {group.alerts > 0 ? `${group.alerts} alerta(s)` : 'Estável'}
                    </span>
                  </div>

                  <p className="mobile-record-total">
                    <strong>{group.entries.length}</strong> Registro(s)
                  </p>

                  <div className="sector-meta">
                    <span>{group.pieceCount} peça(s)</span>
                    <span>{formatNumber(group.volume)} m3</span>
                    <span>{group.crewCount} no efetivo</span>
                  </div>

                  <div className="sector-meta">
                    <span>{group.entries.length} registro(s)</span>
                    <span>{group.downtime} min parada</span>
                  </div>
                  <small>Atualizado em {formatTimestamp(group.lastCreatedAt)}</small>
                </button>
              ))
            : null}

          {filters.sector !== 'Todos' && activeSector ? (
            <section className="panel sector-detail mobile-sector-detail">
              <div className="panel-heading compact">
                <div>
                  <p className="panel-kicker">Detalhe do setor</p>
                  <h2>{activeSector.sector}</h2>
                </div>
                <div className="mobile-sector-meta">
                  <span className="panel-badge">{dateGroups.length} data(s)</span>
                </div>
              </div>

              <div className="date-stack">
                {dateGroups.map((group) => {
                  return (
                    <div className="record-list" key={group.date}>
                      {group.entries.map((entry) => (
                        <article className="record-card" key={entry.id}>
                          <div className="record-header">
                            <div>
                              <h3>
                                {entry.shift} · {entry.lead}
                              </h3>
                              <p className="timeline-date">
                                Lançado em {formatTimestamp(entry.createdAt)}
                              </p>
                            </div>
                            <span className={`status-pill ${statusTone(entry.status)}`}>
                              {entry.status}
                            </span>
                          </div>

                          <div className="record-stats">
                            <span>{entryPieceCount(entry)} peça(s)</span>
                            <span>{formatNumber(entryVolume(entry))} m3</span>
                            <span>{entry.crewMembers.length} no efetivo</span>
                            <span>Parada: {entry.downtime} min </span>
                          </div>

                          <div className="piece-chip-list">
                            {entry.selectedPieces.map((piece) => (
                              <span className="piece-chip" key={piece.idPeca}>
                                {piece.codigo} · {piece.obra}
                              </span>
                            ))}
                          </div>

                          <p className="record-note">{entry.note}</p>

                          <div className="record-stats-bottom">
                            <span>Qualidade: {entry.quality}</span>
                            <span>Segurança: {entry.safety}</span>
                            <span>Efetivo: {entry.crewMembers.join(', ')}</span>
                          </div>

                          <div className="action-box">
                            <strong>Ação imediata</strong>
                            <p>{entry.action}</p>
                          </div>

                          <div className="record-actions">
                            <NavLink
                              to={`/formulario?editar=${entry.id}`}
                              className="secondary-link"
                            >
                              Editar registro
                            </NavLink>
                            <button
                              type="button"
                              className="danger-button"
                              onClick={() => onDeleteEntry(entry)}
                            >
                              Apagar diário
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}
        </section>
      </div>
    </main>
  )
}


// ===== DESKTOP: LOGICA E ROTAS =====
function DesktopAppShell() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [entries, setEntries] = useState(loadStoredEntries)
  const [form, setForm] = useState(initialForm)
  const [filters, setFilters] = useState({
    date: '',
    sector: 'Todos',
    shift: 'Todos',
    status: 'Todos',
    query: '',
  })
  const [availablePieces, setAvailablePieces] = useState([])
  const [availableWorkers, setAvailableWorkers] = useState([])
  const [piecesLoading, setPiecesLoading] = useState(true)
  const [piecesError, setPiecesError] = useState('')
  const [workersLoading, setWorkersLoading] = useState(true)
  const [workersError, setWorkersError] = useState('')
  const [workersSummary, setWorkersSummary] = useState({
    totalPresentes: 0,
    totalAtivos: 0,
  })
  const [submitError, setSubmitError] = useState('')
  const [submitSuccess, setSubmitSuccess] = useState('')
  const [submittingRecord, setSubmittingRecord] = useState(false)
  const editingEntryId = searchParams.get('editar')
  const editingEntry = useMemo(
    () =>
      editingEntryId
        ? entries.find((entry) => String(entry.id) === String(editingEntryId))
        : null,
    [editingEntryId, entries],
  )

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  }, [entries])

  useEffect(() => {
    let isMounted = true

    async function loadEntries() {
      try {
        const nextEntries = await loadEntriesFromDatabase()
        if (isMounted) {
          setEntries(nextEntries)
        }
      } catch {
        // Mantem cache local quando a API estiver indisponivel.
      }
    }

    loadEntries()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (editingEntry) {
      setForm(entryToForm(editingEntry))
      setSubmitError('')
      setSubmitSuccess('')
      return
    }

    if (editingEntryId) {
      setSubmitError('Registro para edição não encontrado.')
      setSubmitSuccess('')
      return
    }

    setForm(initialForm)
    setSubmitError('')
  }, [editingEntry, editingEntryId])

  useEffect(() => {
    let isMounted = true

    async function loadPieces() {
      try {
        setPiecesLoading(true)
        const response = await fetch(API_URL)

        if (!response.ok) {
          throw new Error(`Falha ao carregar API: ${response.status}`)
        }

        const payload = await parseJsonResponse(
          response,
          'Falha ao interpretar resposta de peças.',
        )
        const todayProgramLabel = getTodayProgramLabel()
        const nextPieces = Array.isArray(payload.dados)
          ? payload.dados
              .map(normalizePiece)
              .filter(
                (piece) =>
                  normalizeStatus(piece.statusApi) === 'programado' &&
                  normalizeProgramDate(piece.dataProgramada) ===
                  normalizeProgramDate(todayProgramLabel),
              )
          : []

        if (isMounted) {
          if (nextPieces.length > 0) {
            setAvailablePieces(nextPieces)
            setPiecesError('')
          } else {
            setAvailablePieces([])
            setPiecesError(
              `Nenhuma peça programada para hoje (${todayProgramLabel}) foi encontrada na API.`,
            )
          }
        }
      } catch {
        if (isMounted) {
          setAvailablePieces([])
          setPiecesError(
            'Não foi possível atualizar a lista da API agora.',
          )
        }
      } finally {
        if (isMounted) {
          setPiecesLoading(false)
        }
      }
    }

    loadPieces()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    async function loadWorkers() {
      try {
        setWorkersLoading(true)
        const response = await fetch(WORKFORCE_API_URL)

        if (!response.ok) {
          const payload = await parseJsonResponse(
            response,
            `Falha ao carregar efetivo (${response.status}).`,
          ).catch(() => null)
          throw new Error(payload?.error ?? `Falha ao carregar efetivo (${response.status})`)
        }

        const payload = await parseJsonResponse(
          response,
          'Falha ao interpretar resposta de efetivo.',
        )
        const nextWorkers = Array.isArray(payload.presentesHoje)
          ? payload.presentesHoje.map(normalizeWorker)
          : []

        if (isMounted) {
          setAvailableWorkers(nextWorkers)
          setWorkersSummary({
            totalPresentes: Number(payload.totalPresentes) || nextWorkers.length,
            totalAtivos: Number(payload.totalAtivos) || 0,
          })
          setWorkersError('')
        }
      } catch (error) {
        if (isMounted) {
          setAvailableWorkers([])
          setWorkersSummary({
            totalPresentes: 0,
            totalAtivos: 0,
          })
          setWorkersError(
            error instanceof Error
              ? error.message
              : 'Não foi possível carregar o efetivo da API.',
          )
        }
      } finally {
        if (isMounted) {
          setWorkersLoading(false)
        }
      }
    }

    loadWorkers()

    return () => {
      isMounted = false
    }
  }, [])

  function handleFormChange(event) {
    const { name, value } = event.target
    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => ({ ...current, [name]: value }))
  }

  function handleFilterChange(event) {
    const { name, value } = event.target
    setFilters((current) => ({ ...current, [name]: value }))
  }

  function handleTogglePiece(piece) {
    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => {
      const exists = current.selectedPieces.some(
        (selected) => selected.idPeca === piece.idPeca,
      )

      return {
        ...current,
        selectedPieces: exists
          ? current.selectedPieces.filter(
              (selected) => selected.idPeca !== piece.idPeca,
            )
          : [...current.selectedPieces, piece],
      }
    })
  }

  function handleToggleCrewMember(member) {
    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => {
      return {
        ...current,
        crewMembers: current.crewMembers.includes(member)
          ? current.crewMembers.filter((item) => item !== member)
          : [...current.crewMembers, member],
      }
    })
  }

  function handleRemoveCrewMember(member) {
    setSubmitSuccess('')
    setForm((current) => ({
      ...current,
      crewMembers: current.crewMembers.filter((item) => item !== member),
    }))
  }

  function handleAddPhotos(event) {
    const files = Array.from(event.target.files ?? [])

    if (files.length === 0) {
      return
    }

    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => ({
      ...current,
      newPhotos: [
        ...current.newPhotos,
        ...files.map((file) => ({
          localId: crypto.randomUUID(),
          file,
          previewUrl: URL.createObjectURL(file),
          fileName: file.name,
          sizeBytes: file.size,
        })),
      ],
    }))

    event.target.value = ''
  }

  function handleRemoveExistingPhoto(photo) {
    setSubmitSuccess('')
    setForm((current) => ({
      ...current,
      existingPhotos: current.existingPhotos.filter((item) => item.id !== photo.id),
      removedPhotoPaths: photo.storagePath
        ? [...current.removedPhotoPaths, photo.storagePath]
        : current.removedPhotoPaths,
    }))
  }

  function handleRemoveNewPhoto(localId) {
    setSubmitSuccess('')
    setForm((current) => {
      const target = current.newPhotos.find((photo) => photo.localId === localId)

      if (target) {
        URL.revokeObjectURL(target.previewUrl)
      }

      return {
        ...current,
        newPhotos: current.newPhotos.filter((photo) => photo.localId !== localId),
      }
    })
  }

  function revokeNewPhotoPreviews(photos) {
    for (const photo of photos) {
      URL.revokeObjectURL(photo.previewUrl)
    }
  }

  useEffect(() => {
    return () => {
      revokeNewPhotoPreviews(form.newPhotos)
    }
  }, [form.newPhotos])

  async function handleDeleteEntry(entry) {
    const confirmed = window.confirm(
      `Apagar o diário de ${entry.lead} em ${formatDate(entry.date)}? Esta ação não pode ser desfeita.`,
    )

    if (!confirmed) {
      return
    }

    try {
      if (!isUuid(entry.id)) {
        setEntries((current) =>
          current.filter((currentEntry) => currentEntry.id !== entry.id),
        )

        if (editingEntry && editingEntry.id === entry.id) {
          navigate('/dashboard')
        }

        return
      }

      const response = await authorizedFetch(`${RECORDS_API_URL}/${entry.id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error ?? `Falha ao apagar registro (${response.status})`)
      }

      setEntries((current) =>
        current.filter((currentEntry) => currentEntry.id !== entry.id),
      )

      if (editingEntry && editingEntry.id === entry.id) {
        navigate('/dashboard')
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Não foi possível apagar o registro.',
      )
      setSubmitSuccess('')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (form.selectedPieces.length === 0) {
      setSubmitError('Selecione ao menos uma peça da API antes de salvar.')
      setSubmitSuccess('')
      return
    }

    if (form.crewMembers.length === 0) {
      setSubmitError('Informe pelo menos uma pessoa no efetivo participante.')
      setSubmitSuccess('')
      return
    }

    setSubmittingRecord(true)

    const isPersistedEntry = editingEntry ? isUuid(editingEntry.id) : false
    const draftEntry = {
      id: editingEntry?.id ?? Date.now(),
      date: form.date,
      shift: form.shift,
      sector: form.sector,
      lead: form.lead.trim(),
      downtime: Number(form.downtime),
      status: form.status,
      safety: form.safety,
      quality: form.quality,
      note: form.note.trim(),
      action: form.action.trim(),
      crewMembers: form.crewMembers,
      selectedPieces: form.selectedPieces,
      photos: form.existingPhotos,
      createdAt: editingEntry?.createdAt ?? new Date().toISOString(),
    }

    try {
      const formData = new FormData()
      formData.append(
        'payload',
        JSON.stringify({
          ...draftEntry,
          removedPhotoPaths: form.removedPhotoPaths,
        }),
      )

      for (const photo of form.newPhotos) {
        formData.append('photos', photo.file)
      }

      const response = await authorizedFetch(
        editingEntry && isPersistedEntry
          ? `${RECORDS_API_URL}/${editingEntry.id}`
          : RECORDS_API_URL,
        {
          method: editingEntry && isPersistedEntry ? 'PUT' : 'POST',
          body: formData,
        },
      )

      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error ?? `Falha ao salvar registro (${response.status})`)
      }

      const payload = await response.json().catch(() => null)
      const persistedEntry = {
        ...draftEntry,
        id: payload?.id ?? draftEntry.id,
        photos: Array.isArray(payload?.photos)
          ? payload.photos.map(normalizeSavedPhoto).filter(Boolean)
          : draftEntry.photos,
      }

      setEntries((current) =>
        editingEntry
          ? current.map((entry) =>
              entry.id === editingEntry.id ? persistedEntry : entry,
            )
          : [persistedEntry, ...current],
      )
      setSubmitError('')
      setSubmitSuccess(
        editingEntry
          ? 'Registro atualizado com sucesso.'
          : 'Formulário enviado com sucesso.',
      )

      if (editingEntry) {
        revokeNewPhotoPreviews(form.newPhotos)
        navigate('/dashboard')
      } else {
        revokeNewPhotoPreviews(form.newPhotos)
        setForm({
          ...initialForm,
          date: form.date,
          shift: form.shift,
          sector: form.sector,
        })
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Não foi possível salvar o registro no banco.',
      )
      setSubmitSuccess('')
    } finally {
      setSubmittingRecord(false)
    }
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/dashboard"
        element={
          <DesktopDashboardPage
            entries={entries}
            filters={filters}
            onFilterChange={handleFilterChange}
            onDeleteEntry={handleDeleteEntry}
          />
        }
      />
      <Route
        path="/formulario"
        element={
          <DesktopFormLayout
            form={form}
            onFormChange={handleFormChange}
            onSubmit={handleSubmit}
            availablePieces={availablePieces}
            availableWorkers={availableWorkers}
            piecesLoading={piecesLoading}
            piecesError={piecesError}
            workersLoading={workersLoading}
            workersError={workersError}
            workersSummary={workersSummary}
            onTogglePiece={handleTogglePiece}
            onToggleCrewMember={handleToggleCrewMember}
            onRemoveCrewMember={handleRemoveCrewMember}
            onAddPhotos={handleAddPhotos}
            onRemoveExistingPhoto={handleRemoveExistingPhoto}
            onRemoveNewPhoto={handleRemoveNewPhoto}
            submitError={submitError}
            submitSuccess={submitSuccess}
            submittingRecord={submittingRecord}
            isEditing={Boolean(editingEntryId)}
          />
        }
      />
    </Routes>
  )
}

// ===== MOBILE: LOGICA E ROTAS =====
function MobileAppShell() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [entries, setEntries] = useState(loadStoredEntries)
  const [form, setForm] = useState(initialForm)
  const [filters, setFilters] = useState({
    date: '',
    sector: 'Todos',
    shift: 'Todos',
    status: 'Todos',
    query: '',
  })
  const [availablePieces, setAvailablePieces] = useState([])
  const [availableWorkers, setAvailableWorkers] = useState([])
  const [piecesLoading, setPiecesLoading] = useState(true)
  const [piecesError, setPiecesError] = useState('')
  const [workersLoading, setWorkersLoading] = useState(true)
  const [workersError, setWorkersError] = useState('')
  const [workersSummary, setWorkersSummary] = useState({
    totalPresentes: 0,
    totalAtivos: 0,
  })
  const [submitError, setSubmitError] = useState('')
  const [submitSuccess, setSubmitSuccess] = useState('')
  const [submittingRecord, setSubmittingRecord] = useState(false)
  const editingEntryId = searchParams.get('editar')
  const editingEntry = useMemo(
    () =>
      editingEntryId
        ? entries.find((entry) => String(entry.id) === String(editingEntryId))
        : null,
    [editingEntryId, entries],
  )

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  }, [entries])

  useEffect(() => {
    let isMounted = true

    async function loadEntries() {
      try {
        const nextEntries = await loadEntriesFromDatabase()
        if (isMounted) {
          setEntries(nextEntries)
        }
      } catch {
        // Mantem cache local quando a API estiver indisponivel.
      }
    }

    loadEntries()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (editingEntry) {
      setForm(entryToForm(editingEntry))
      setSubmitError('')
      setSubmitSuccess('')
      return
    }

    if (editingEntryId) {
      setSubmitError('Registro para edição não encontrado.')
      setSubmitSuccess('')
      return
    }

    setForm(initialForm)
    setSubmitError('')
  }, [editingEntry, editingEntryId])

  useEffect(() => {
    let isMounted = true

    async function loadPieces() {
      try {
        setPiecesLoading(true)
        const response = await fetch(API_URL)

        if (!response.ok) {
          throw new Error(`Falha ao carregar API: ${response.status}`)
        }

        const payload = await parseJsonResponse(
          response,
          'Falha ao interpretar resposta de peças.',
        )
        const todayProgramLabel = getTodayProgramLabel()
        const nextPieces = Array.isArray(payload.dados)
          ? payload.dados
              .map(normalizePiece)
              .filter(
                (piece) =>
                  normalizeStatus(piece.statusApi) === 'programado' &&
                  normalizeProgramDate(piece.dataProgramada) ===
                  normalizeProgramDate(todayProgramLabel),
              )
          : []

        if (isMounted) {
          if (nextPieces.length > 0) {
            setAvailablePieces(nextPieces)
            setPiecesError('')
          } else {
            setAvailablePieces([])
            setPiecesError(
              `Nenhuma peça programada para hoje (${todayProgramLabel}) foi encontrada na API.`,
            )
          }
        }
      } catch {
        if (isMounted) {
          setAvailablePieces([])
          setPiecesError(
            'Não foi possível atualizar a lista da API agora.',
          )
        }
      } finally {
        if (isMounted) {
          setPiecesLoading(false)
        }
      }
    }

    loadPieces()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    async function loadWorkers() {
      try {
        setWorkersLoading(true)
        const response = await fetch(WORKFORCE_API_URL)

        if (!response.ok) {
          const payload = await parseJsonResponse(
            response,
            `Falha ao carregar efetivo (${response.status}).`,
          ).catch(() => null)
          throw new Error(payload?.error ?? `Falha ao carregar efetivo (${response.status})`)
        }

        const payload = await parseJsonResponse(
          response,
          'Falha ao interpretar resposta de efetivo.',
        )
        const nextWorkers = Array.isArray(payload.presentesHoje)
          ? payload.presentesHoje.map(normalizeWorker)
          : []

        if (isMounted) {
          setAvailableWorkers(nextWorkers)
          setWorkersSummary({
            totalPresentes: Number(payload.totalPresentes) || nextWorkers.length,
            totalAtivos: Number(payload.totalAtivos) || 0,
          })
          setWorkersError('')
        }
      } catch (error) {
        if (isMounted) {
          setAvailableWorkers([])
          setWorkersSummary({
            totalPresentes: 0,
            totalAtivos: 0,
          })
          setWorkersError(
            error instanceof Error
              ? error.message
              : 'Não foi possível carregar o efetivo da API.',
          )
        }
      } finally {
        if (isMounted) {
          setWorkersLoading(false)
        }
      }
    }

    loadWorkers()

    return () => {
      isMounted = false
    }
  }, [])

  function handleFormChange(event) {
    const { name, value } = event.target
    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => ({ ...current, [name]: value }))
  }

  function handleFilterChange(event) {
    const { name, value } = event.target
    setFilters((current) => ({ ...current, [name]: value }))
  }

  function handleTogglePiece(piece) {
    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => {
      const exists = current.selectedPieces.some(
        (selected) => selected.idPeca === piece.idPeca,
      )

      return {
        ...current,
        selectedPieces: exists
          ? current.selectedPieces.filter(
              (selected) => selected.idPeca !== piece.idPeca,
            )
          : [...current.selectedPieces, piece],
      }
    })
  }

  function handleToggleCrewMember(member) {
    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => {
      return {
        ...current,
        crewMembers: current.crewMembers.includes(member)
          ? current.crewMembers.filter((item) => item !== member)
          : [...current.crewMembers, member],
      }
    })
  }

  function handleRemoveCrewMember(member) {
    setSubmitSuccess('')
    setForm((current) => ({
      ...current,
      crewMembers: current.crewMembers.filter((item) => item !== member),
    }))
  }

  function handleAddPhotos(event) {
    const files = Array.from(event.target.files ?? [])

    if (files.length === 0) {
      return
    }

    setSubmitError('')
    setSubmitSuccess('')
    setForm((current) => ({
      ...current,
      newPhotos: [
        ...current.newPhotos,
        ...files.map((file) => ({
          localId: crypto.randomUUID(),
          file,
          previewUrl: URL.createObjectURL(file),
          fileName: file.name,
          sizeBytes: file.size,
        })),
      ],
    }))

    event.target.value = ''
  }

  function handleRemoveExistingPhoto(photo) {
    setSubmitSuccess('')
    setForm((current) => ({
      ...current,
      existingPhotos: current.existingPhotos.filter((item) => item.id !== photo.id),
      removedPhotoPaths: photo.storagePath
        ? [...current.removedPhotoPaths, photo.storagePath]
        : current.removedPhotoPaths,
    }))
  }

  function handleRemoveNewPhoto(localId) {
    setSubmitSuccess('')
    setForm((current) => {
      const target = current.newPhotos.find((photo) => photo.localId === localId)

      if (target) {
        URL.revokeObjectURL(target.previewUrl)
      }

      return {
        ...current,
        newPhotos: current.newPhotos.filter((photo) => photo.localId !== localId),
      }
    })
  }

  function revokeNewPhotoPreviews(photos) {
    for (const photo of photos) {
      URL.revokeObjectURL(photo.previewUrl)
    }
  }

  useEffect(() => {
    return () => {
      revokeNewPhotoPreviews(form.newPhotos)
    }
  }, [form.newPhotos])

  async function handleDeleteEntry(entry) {
    const confirmed = window.confirm(
      `Apagar o diário de ${entry.lead} em ${formatDate(entry.date)}? Esta ação não pode ser desfeita.`,
    )

    if (!confirmed) {
      return
    }

    try {
      if (!isUuid(entry.id)) {
        setEntries((current) =>
          current.filter((currentEntry) => currentEntry.id !== entry.id),
        )

        if (editingEntry && editingEntry.id === entry.id) {
          navigate('/dashboard')
        }

        return
      }

      const response = await authorizedFetch(`${RECORDS_API_URL}/${entry.id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error ?? `Falha ao apagar registro (${response.status})`)
      }

      setEntries((current) =>
        current.filter((currentEntry) => currentEntry.id !== entry.id),
      )

      if (editingEntry && editingEntry.id === entry.id) {
        navigate('/dashboard')
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Não foi possível apagar o registro.',
      )
      setSubmitSuccess('')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (form.selectedPieces.length === 0) {
      setSubmitError('Selecione ao menos uma peça da API antes de salvar.')
      setSubmitSuccess('')
      return
    }

    if (form.crewMembers.length === 0) {
      setSubmitError('Informe pelo menos uma pessoa no efetivo participante.')
      setSubmitSuccess('')
      return
    }

    setSubmittingRecord(true)

    const isPersistedEntry = editingEntry ? isUuid(editingEntry.id) : false
    const draftEntry = {
      id: editingEntry?.id ?? Date.now(),
      date: form.date,
      shift: form.shift,
      sector: form.sector,
      lead: form.lead.trim(),
      downtime: Number(form.downtime),
      status: form.status,
      safety: form.safety,
      quality: form.quality,
      note: form.note.trim(),
      action: form.action.trim(),
      crewMembers: form.crewMembers,
      selectedPieces: form.selectedPieces,
      photos: form.existingPhotos,
      createdAt: editingEntry?.createdAt ?? new Date().toISOString(),
    }

    try {
      const formData = new FormData()
      formData.append(
        'payload',
        JSON.stringify({
          ...draftEntry,
          removedPhotoPaths: form.removedPhotoPaths,
        }),
      )

      for (const photo of form.newPhotos) {
        formData.append('photos', photo.file)
      }

      const response = await authorizedFetch(
        editingEntry && isPersistedEntry
          ? `${RECORDS_API_URL}/${editingEntry.id}`
          : RECORDS_API_URL,
        {
          method: editingEntry && isPersistedEntry ? 'PUT' : 'POST',
          body: formData,
        },
      )

      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error ?? `Falha ao salvar registro (${response.status})`)
      }

      const payload = await response.json().catch(() => null)
      const persistedEntry = {
        ...draftEntry,
        id: payload?.id ?? draftEntry.id,
        photos: Array.isArray(payload?.photos)
          ? payload.photos.map(normalizeSavedPhoto).filter(Boolean)
          : draftEntry.photos,
      }

      setEntries((current) =>
        editingEntry
          ? current.map((entry) =>
              entry.id === editingEntry.id ? persistedEntry : entry,
            )
          : [persistedEntry, ...current],
      )
      setSubmitError('')
      setSubmitSuccess(
        editingEntry
          ? 'Registro atualizado com sucesso.'
          : 'Formulário enviado com sucesso.',
      )

      if (editingEntry) {
        revokeNewPhotoPreviews(form.newPhotos)
        navigate('/dashboard')
      } else {
        revokeNewPhotoPreviews(form.newPhotos)
        setForm({
          ...initialForm,
          date: form.date,
          shift: form.shift,
          sector: form.sector,
        })
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Não foi possível salvar o registro no banco.',
      )
      setSubmitSuccess('')
    } finally {
      setSubmittingRecord(false)
    }
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/dashboard"
        element={
          <MobileDashboardLayout
            entries={entries}
            filters={filters}
            onFilterChange={handleFilterChange}
            onDeleteEntry={handleDeleteEntry}
          />
        }
      />
      <Route
        path="/formulario"
        element={
          <MobileFormPage
            form={form}
            onFormChange={handleFormChange}
            onSubmit={handleSubmit}
            availablePieces={availablePieces}
            availableWorkers={availableWorkers}
            piecesLoading={piecesLoading}
            piecesError={piecesError}
            workersLoading={workersLoading}
            workersError={workersError}
            workersSummary={workersSummary}
            onTogglePiece={handleTogglePiece}
            onToggleCrewMember={handleToggleCrewMember}
            onRemoveCrewMember={handleRemoveCrewMember}
            onAddPhotos={handleAddPhotos}
            onRemoveExistingPhoto={handleRemoveExistingPhoto}
            onRemoveNewPhoto={handleRemoveNewPhoto}
            submitError={submitError}
            submitSuccess={submitSuccess}
            submittingRecord={submittingRecord}
            isEditing={Boolean(editingEntryId)}
          />
        }
      />
    </Routes>
  )
}


function LoginPage({ onLogin, loadingSession }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')

    try {
      const response = await fetch(AUTH_LOGIN_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      })

      const payload = await parseJsonResponse(
        response,
        'Falha ao interpretar resposta de login.',
      ).catch(() => null)

      if (!response.ok || !payload?.session?.token) {
        throw new Error(payload?.error ?? 'Usuario ou senha invalidos.')
      }

      onLogin(payload.session)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Nao foi possivel autenticar agora.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen">
      <div className="login-bg-orb login-bg-orb-left" aria-hidden="true" />
      <div className="login-bg-orb login-bg-orb-right" aria-hidden="true" />
      <section className="panel login-card">
        <header className="login-header login-reveal login-reveal-1">
          <p className="panel-kicker login-kicker">Diario de Fabrica</p>
          <h1>Acesso ao sistema</h1>
          <p className="form-screen-text">
            Informe usuario e senha para acessar dashboard e formulario.
          </p>
        </header>

        {error ? <p className="form-error login-reveal login-reveal-2">{error}</p> : null}

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="field login-field login-reveal login-reveal-2">
            <span>Usuario</span>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
            />
          </label>

          <label className="field login-field login-reveal login-reveal-3">
            <span>Senha</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>

          <button
            type="submit"
            className="submit-button login-submit login-reveal login-reveal-4"
            disabled={submitting || loadingSession}
          >
            {submitting || loadingSession ? 'Entrando...' : 'Entrar'}
          </button>

          <p className="login-switch login-reveal login-reveal-4">
            Ainda não tem conta? <Link to="/cadastro">Criar cadastro</Link>
          </p>
        </form>
      </section>
    </main>
  )
}

function RegisterPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (password !== confirmPassword) {
      setError('A confirmacao de senha nao confere.')
      return
    }

    setSubmitting(true)

    try {
      const response = await fetch(AUTH_REGISTER_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim(),
          password,
        }),
      })

      const payload = await parseJsonResponse(
        response,
        'Falha ao interpretar resposta de cadastro.',
      ).catch(() => null)

      if (!response.ok) {
        throw new Error(payload?.error ?? 'Nao foi possivel criar o usuario.')
      }

      setSuccess('Cadastro criado com sucesso. Faça login para continuar.')
      setTimeout(() => {
        navigate('/login')
      }, 900)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Nao foi possivel criar o cadastro agora.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen">
      <div className="login-bg-orb login-bg-orb-left" aria-hidden="true" />
      <div className="login-bg-orb login-bg-orb-right" aria-hidden="true" />
      <section className="panel login-card">
        <header className="login-header login-reveal login-reveal-1">
          <p className="panel-kicker login-kicker">Diario de Fabrica</p>
          <h1>Criar cadastro</h1>
          <p className="form-screen-text">Preencha os dados para criar seu acesso.</p>
        </header>

        {error ? <p className="form-error login-reveal login-reveal-2">{error}</p> : null}
        {success ? <p className="form-success login-reveal login-reveal-2">{success}</p> : null}

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="field login-field login-reveal login-reveal-2">
            <span>Nome</span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
            />
          </label>

          <label className="field login-field login-reveal login-reveal-2">
            <span>Usuario</span>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
            />
          </label>

          <label className="field login-field login-reveal login-reveal-3">
            <span>Senha</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>

          <label className="field login-field login-reveal login-reveal-3">
            <span>Confirmar senha</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>

          <button
            type="submit"
            className="submit-button login-submit login-reveal login-reveal-4"
            disabled={submitting}
          >
            {submitting ? 'Criando...' : 'Criar conta'}
          </button>

          <p className="login-switch login-reveal login-reveal-4">
            Já possui conta? <Link to="/login">Entrar</Link>
          </p>
        </form>
      </section>
    </main>
  )
}

// ===== SELETOR DE MODO E APP RAIZ =====
function AppModeRouter({ session, onLogout }) {
  const [isMobile, setIsMobile] = useState(() =>
    window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`).matches,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      `(max-width: ${MOBILE_BREAKPOINT}px)`,
    )
    const handleViewportChange = (event) => {
      setIsMobile(event.matches)
    }

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleViewportChange)

      return () => {
        mediaQuery.removeEventListener('change', handleViewportChange)
      }
    }

    mediaQuery.addListener(handleViewportChange)

    return () => {
      mediaQuery.removeListener(handleViewportChange)
    }
  }, [])

  return (
    <>
      <header className={`auth-strip ${isMobile ? 'auth-strip-mobile' : ''}`}>
        <span>{session?.user?.name ?? session?.user?.username}</span>
        <button type="button" className="auth-logout" onClick={onLogout}>
          Sair
        </button>
      </header>
      {isMobile ? <MobileAppShell /> : <DesktopAppShell />}
    </>
  )
}

function App() {
  const [session, setSession] = useState(() => loadStoredAuthSession())
  const [checkingAuth, setCheckingAuth] = useState(true)

  useEffect(() => {
    let isMounted = true

    async function validateSession() {
      if (!session?.token) {
        if (isMounted) {
          setCheckingAuth(false)
        }
        return
      }

      try {
        const response = await authorizedFetch(AUTH_ME_API_URL)

        if (!response.ok) {
          throw new Error('Sessao expirada.')
        }

        const payload = await parseJsonResponse(
          response,
          'Falha ao validar sessao.',
        )

        if (isMounted) {
          const nextSession = {
            token: session.token,
            user: payload?.user ?? session.user,
          }
          setSession(nextSession)
          persistAuthSession(nextSession)
        }
      } catch {
        if (isMounted) {
          setSession(null)
          persistAuthSession(null)
        }
      } finally {
        if (isMounted) {
          setCheckingAuth(false)
        }
      }
    }

    validateSession()

    return () => {
      isMounted = false
    }
  }, [session?.token])

  function handleLogin(nextSession) {
    setSession(nextSession)
    persistAuthSession(nextSession)
  }

  async function handleLogout() {
    try {
      await authorizedFetch(AUTH_LOGOUT_API_URL, {
        method: 'POST',
      })
    } catch {
      // Mantem logout local mesmo sem resposta da API.
    } finally {
      setSession(null)
      persistAuthSession(null)
    }
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            session ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <LoginPage onLogin={handleLogin} loadingSession={checkingAuth} />
            )
          }
        />
        <Route
          path="/cadastro"
          element={session ? <Navigate to="/dashboard" replace /> : <RegisterPage />}
        />
        <Route
          path="/*"
          element={
            session ? (
              <AppModeRouter session={session} onLogout={handleLogout} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App


