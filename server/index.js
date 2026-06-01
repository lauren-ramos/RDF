import cors from 'cors'
import express from 'express'
import multer from 'multer'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { createClient } from '@supabase/supabase-js'

const CLOUDMETADADOS_URL = 'https://apiccgf.cloudmetadados.com.br'
const APP_TIMEZONE = 'America/Sao_Paulo'
const PORT = Number(process.env.PORT) || 3001
const STORAGE_BUCKET = 'diario-registros'
const AUTH_TABLE = 'app_users'
const AUTH_TOKEN_TTL_SECONDS =
  Number(process.env.AUTH_SESSION_TTL_SECONDS) || 60 * 60 * 24 * 30

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distPath = path.resolve(__dirname, '../dist')
const upload = multer({ storage: multer.memoryStorage() })

function getAuthSecret() {
  const secret = process.env.AUTH_SESSION_SECRET

  if (!secret) {
    throw new Error('Configure AUTH_SESSION_SECRET para habilitar autenticacao de login.')
  }

  return secret
}

function toBase64Url(value) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function fromBase64Url(value) {
  const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/')
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  return Buffer.from(`${normalized}${pad}`, 'base64').toString('utf8')
}

function signToken(payload) {
  const secret = getAuthSecret()
  const header = { alg: 'HS256', typ: 'JWT' }
  const encodedHeader = toBase64Url(JSON.stringify(header))
  const encodedPayload = toBase64Url(JSON.stringify(payload))
  const content = `${encodedHeader}.${encodedPayload}`
  const signature = crypto
    .createHmac('sha256', secret)
    .update(content)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')

  return `${content}.${signature}`
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') {
    return null
  }

  const secret = getAuthSecret()
  const [encodedHeader, encodedPayload, signature] = token.split('.')

  if (!encodedHeader || !encodedPayload || !signature) {
    return null
  }

  const content = `${encodedHeader}.${encodedPayload}`
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(content)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')

  if (signature !== expectedSignature) {
    return null
  }

  try {
    const payload = JSON.parse(fromBase64Url(encodedPayload))
    const now = Math.floor(Date.now() / 1000)

    if (!payload?.sub || !payload?.exp || payload.exp <= now) {
      return null
    }

    return payload
  } catch {
    return null
  }
}

function extractBearerToken(request) {
  const authorization = request.headers.authorization ?? ''
  const [scheme, token] = authorization.split(' ')
  if (scheme !== 'Bearer' || !token) {
    return null
  }

  return token
}

async function requireAuth(request, response, next) {
  try {
    const token = extractBearerToken(request)
    const session = verifyToken(token)

    if (!session) {
      response.status(401).json({
        success: false,
        error: 'Sessao invalida ou expirada.',
      })
      return
    }

    request.auth = session
    next()
  } catch (error) {
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro de autenticacao.',
    })
  }
}

function createSupabaseAdminClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Configure NEXT_PUBLIC_SUPABASE_URL (ou SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY para usar o Supabase.',
    )
  }

  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  })
}

function getTodayInTimezone(timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  return formatter.format(new Date())
}

function formatarHora(horaRaw) {
  if (horaRaw === undefined || horaRaw === null) {
    return null
  }

  const horaStr = String(horaRaw).padStart(4, '0')
  return `${horaStr.slice(0, 2)}:${horaStr.slice(2, 4)}`
}

function isValidPunchHour(horaRaw) {
  if (horaRaw === undefined || horaRaw === null) {
    return false
  }

  const numericValue = Number(horaRaw)

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return false
  }

  const horaStr = String(Math.trunc(numericValue)).padStart(4, '0')
  const hours = Number(horaStr.slice(0, 2))
  const minutes = Number(horaStr.slice(2, 4))

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return false
  }

  return !(hours === 0 && minutes === 0)
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value ?? ''),
  )
}

function parsePayloadField(value) {
  if (!value) {
    return {}
  }

  if (typeof value === 'string') {
    return JSON.parse(value)
  }

  return value
}

function sanitizeFileName(fileName) {
  return String(fileName ?? 'foto')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
}

async function uploadRegistroPhotos(supabase, registroId, files) {
  if (!Array.isArray(files) || files.length === 0) {
    return []
  }

  const photos = []

  for (const file of files) {
    const safeName = sanitizeFileName(file.originalname)
    const storagePath = `${registroId}/${Date.now()}-${safeName}`

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, file.buffer, {
        contentType: file.mimetype,
        upsert: false,
      })

    if (uploadError) {
      throw new Error(uploadError.message)
    }

    const { data: publicUrlData } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(storagePath)

    photos.push({
      registro_id: registroId,
      storage_path: storagePath,
      public_url: publicUrlData.publicUrl,
      file_name: file.originalname,
      content_type: file.mimetype,
      size_bytes: file.size,
    })
  }

  const { data, error } = await supabase
    .from('diario_registro_fotos')
    .insert(photos)
    .select('*')

  if (error) {
    throw new Error(error.message)
  }

  return data
}

async function deleteRegistroPhotos(supabase, storagePaths) {
  if (!Array.isArray(storagePaths) || storagePaths.length === 0) {
    return
  }

  const sanitizedPaths = storagePaths.filter(Boolean)

  if (sanitizedPaths.length === 0) {
    return
  }

  const { error: tableError } = await supabase
    .from('diario_registro_fotos')
    .delete()
    .in('storage_path', sanitizedPaths)

  if (tableError) {
    throw new Error(tableError.message)
  }

  const { error: storageError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .remove(sanitizedPaths)

  if (storageError) {
    throw new Error(storageError.message)
  }
}

async function listRegistroPhotos(supabase, registroId) {
  const { data, error } = await supabase
    .from('diario_registro_fotos')
    .select('*')
    .eq('registro_id', registroId)
    .order('created_at', { ascending: true })

  if (error) {
    throw new Error(error.message)
  }

  return data
}

function extractListPayload(payload) {
  if (Array.isArray(payload)) {
    return payload
  }

  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.dados)) {
      return payload.dados
    }

    if (Array.isArray(payload.items)) {
      return payload.items
    }
  }

  return []
}

async function fetchCloudmetadadosPage(
  token,
  relativePath,
  query = {},
  page = 1,
  pageSize = 1000,
) {
  const response = await fetch(
    `${CLOUDMETADADOS_URL}/${relativePath}?${new URLSearchParams({
      ...query,
      pagina: String(page),
      tamanhoPagina: String(pageSize),
    })}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    },
  )

  if (!response.ok) {
    const body = await response.text()
    throw new Error(
      `Falha ao consultar ${relativePath} (${response.status}): ${body}`,
    )
  }

  const payload = await response.json()
  return extractListPayload(payload)
}

async function fetchAllCloudmetadados(token, relativePath, query = {}) {
  const allRows = []
  let page = 1
  const pageSize = 1000
  const maxPages = 500
  const seenPageSignatures = new Set()

  while (true) {
    const rows = await fetchCloudmetadadosPage(
      token,
      relativePath,
      query,
      page,
      pageSize,
    )

    if (rows.length === 0) {
      break
    }

    // Safety guard: if API ignores pagination and keeps returning the same full page,
    // stop to prevent infinite loops and gateway timeouts.
    const pageSignature = JSON.stringify(rows)
    if (seenPageSignatures.has(pageSignature)) {
      break
    }
    seenPageSignatures.add(pageSignature)

    allRows.push(...rows)

    page += 1

    if (page > maxPages) {
      break
    }
  }

  return allRows
}

async function loginCloudmetadados() {
  const email = process.env.CLOUDMETADADOS_EMAIL || process.env.EFETIVO_EMAIL
  const senha = process.env.CLOUDMETADADOS_SENHA || process.env.EFETIVO_SENHA

  if (!email || !senha) {
    throw new Error(
      'Configure CLOUDMETADADOS_EMAIL e CLOUDMETADADOS_SENHA para gerar token em /login.',
    )
  }

  const response = await fetch(`${CLOUDMETADADOS_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, senha }),
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(
      `Falha ao gerar token em /login (${response.status}): ${body}`,
    )
  }

  const payload = await response.json()
  const token =
    payload?.token ||
    payload?.accessToken ||
    payload?.access_token ||
    payload?.jwt ||
    null

  if (!token) {
    throw new Error('A API /login nao retornou token de acesso.')
  }

  return String(token)
}

function parseHourToNumber(value) {
  if (value === undefined || value === null || value === '') {
    return null
  }

  if (typeof value === 'string') {
    const trimmed = value.trim()
    const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed)
    if (match) {
      const hours = Number(match[1])
      const minutes = Number(match[2])
      if (
        Number.isInteger(hours) &&
        Number.isInteger(minutes) &&
        hours >= 0 &&
        hours <= 23 &&
        minutes >= 0 &&
        minutes <= 59
      ) {
        return hours * 100 + minutes
      }
      return null
    }
  }

  const numericValue = Number(value)

  if (!Number.isFinite(numericValue)) {
    return null
  }

  const parsed = Math.trunc(numericValue)
  return isValidPunchHour(parsed) ? parsed : null
}

function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === ''
}

async function fetchEfetivoFromCloudmetadados() {
  const fixedToken =
    process.env.CLOUDMETADADOS_TOKEN ||
    process.env.EFETIVO_TOKEN ||
    process.env.CLOUDMETADADOS_BEARER
  const token = fixedToken || (await loginCloudmetadados())
  const unidade = process.env.CLOUDMETADADOS_UNIDADE || ''

  const dataHoje = getTodayInTimezone(APP_TIMEZONE)

  const contratos = await fetchAllCloudmetadados(token, 'colaborador/contratos', {
    ...(unidade ? { unidade } : {}),
  })

  const contratosAtivos = contratos.filter(
    (item) =>
      item &&
      isBlank(item.dataAvisoPrevio) &&
      isBlank(item.dataRescisao) &&
      isBlank(item.motivoRescisao) &&
      isBlank(item.codMotivoRescisao) &&
      isBlank(item.descricaoMotivoRescisao) &&
      isBlank(item.descricaoRescisaoEsocial) &&
      isBlank(item.descricaoRescisaoRais),
  )

  const contratosAtivosMap = new Map()
  for (const item of contratosAtivos) {
    const contrato = String(item.contrato ?? '').trim()
    if (!contrato || contratosAtivosMap.has(contrato)) {
      continue
    }
    contratosAtivosMap.set(contrato, {
      nome: item.nome ?? '',
      pis: item.pis ?? item.cpf ?? '',
    })
  }

  const marcacoes = await fetchAllCloudmetadados(
    token,
    'frequencia/marcacoesAgrupadas',
    {
      ...(unidade ? { unidade } : {}),
      dataInicial: dataHoje,
      dataFinal: dataHoje,
    },
  )

  const horasPorContrato = new Map()

  for (const registro of marcacoes) {
    const contrato = String(registro?.contrato ?? '').trim()
    if (!contrato || !contratosAtivosMap.has(contrato)) {
      continue
    }

    const marcacoesDoDia = Array.isArray(registro?.marcacoes)
      ? registro.marcacoes
      : []

    for (const marcacao of marcacoesDoDia) {
      const hora = parseHourToNumber(marcacao?.hora)
      if (hora === null) {
        continue
      }

      if (!horasPorContrato.has(contrato)) {
        horasPorContrato.set(contrato, [])
      }

      horasPorContrato.get(contrato).push(hora)
    }
  }

  const presentesHoje = Array.from(horasPorContrato.entries())
    .map(([contrato, horas]) => {
      const dadosContrato = contratosAtivosMap.get(contrato) ?? { nome: '', pis: '' }
      const horasOrdenadas = [...horas].sort((a, b) => a - b)

      return {
        id: contrato,
        nome: dadosContrato.nome,
        pis: String(dadosContrato.pis ?? ''),
        dataSyncPonto: dataHoje,
        batida1: formatarHora(horasOrdenadas[0]),
        batida2: formatarHora(horasOrdenadas[1]),
        batida3: formatarHora(horasOrdenadas[2]),
        batida4: formatarHora(horasOrdenadas[3]),
        batida5: formatarHora(horasOrdenadas[4]),
        batida6: formatarHora(horasOrdenadas[5]),
      }
    })
    .filter((pessoa) => Boolean(pessoa.batida1))
    .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR'))

  return {
    date: dataHoje,
    totalAtivos: contratosAtivosMap.size,
    totalPresentes: presentesHoje.length,
    unidade: unidade || null,
    presentesHoje,
  }
}

async function replaceRegistroPecas(supabase, registroId, selectedPieces) {
  const { error: deleteError } = await supabase
    .from('diario_registro_pecas')
    .delete()
    .eq('registro_id', registroId)

  if (deleteError) {
    throw new Error(deleteError.message)
  }

  if (!Array.isArray(selectedPieces) || selectedPieces.length === 0) {
    return
  }

  const parseExternalPieceId = (value) => {
    if (value === undefined || value === null) {
      return null
    }

    const normalized = String(value).trim()
    if (!/^\d+$/.test(normalized)) {
      return null
    }

    const asNumber = Number(normalized)
    if (!Number.isSafeInteger(asNumber)) {
      return null
    }

    return asNumber
  }

  const pecas = selectedPieces.map((piece, index) => ({
    registro_id: registroId,
    ordem: index + 1,
    id_peca_externa: parseExternalPieceId(piece.idPeca),
    obra: piece.obra,
    sigla: piece.sigla,
    codigo_peca: piece.codigo,
    produto: piece.produto,
    secao: piece.secao,
    descricao: piece.descricao,
    quantidade: Number(piece.quantidade) || 0,
    volume: Number(piece.volume) || 0,
    setor_api: piece.setorApi,
    status_api: piece.statusApi,
    data_programada: piece.dataProgramada,
    forma_subdivisao: piece.formaSubdivisao,
  }))

  const { error: insertError } = await supabase
    .from('diario_registro_pecas')
    .insert(pecas)

  if (insertError) {
    throw new Error(insertError.message)
  }
}

async function replaceRegistroEfetivo(supabase, registroId, crewMembers) {
  const { error: deleteError } = await supabase
    .from('diario_registro_efetivo')
    .delete()
    .eq('registro_id', registroId)

  if (deleteError) {
    throw new Error(deleteError.message)
  }

  if (!Array.isArray(crewMembers) || crewMembers.length === 0) {
    return
  }

  const equipe = crewMembers.map((nome, index) => ({
    registro_id: registroId,
    ordem: index + 1,
    nome_colaborador: nome,
  }))

  const { error: insertError } = await supabase
    .from('diario_registro_efetivo')
    .insert(equipe)

  if (insertError) {
    throw new Error(insertError.message)
  }
}

const app = express()

app.use(
  cors({
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
)
app.options('/{*path}', cors())
app.use(express.json())

app.get('/api/health', (_request, response) => {
  response.json({ ok: true })
})

app.post('/api/auth/login', async (request, response) => {
  try {
    const supabase = createSupabaseAdminClient()
    const username = String(request.body?.username ?? '').trim().toLowerCase()
    const password = String(request.body?.password ?? '')

    if (!username || !password) {
      response.status(400).json({
        success: false,
        error: 'Informe usuario e senha.',
      })
      return
    }

    const { data: user, error } = await supabase
      .from(AUTH_TABLE)
      .select('id, username, password_hash, name, active')
      .eq('username', username)
      .maybeSingle()

    if (error) {
      throw new Error(error.message)
    }

    if (!user || user.active === false) {
      response.status(401).json({
        success: false,
        error: 'Usuario ou senha invalidos.',
      })
      return
    }

    const storedHash = String(user.password_hash ?? '')
    const looksLikeBcryptHash = /^\$2[aby]\$\d{2}\$/.test(storedHash)
    const isPasswordValid = looksLikeBcryptHash
      ? await bcrypt.compare(password, storedHash)
      : password === storedHash

    if (!isPasswordValid) {
      response.status(401).json({
        success: false,
        error: 'Usuario ou senha invalidos.',
      })
      return
    }

    // Migra senha legada em texto puro para hash bcrypt no primeiro login valido.
    if (!looksLikeBcryptHash) {
      const passwordHash = await bcrypt.hash(password, 10)
      const { error: updatePasswordError } = await supabase
        .from(AUTH_TABLE)
        .update({ password_hash: passwordHash })
        .eq('id', user.id)

      if (updatePasswordError) {
        throw new Error(updatePasswordError.message)
      }
    }

    const now = Math.floor(Date.now() / 1000)
    const payload = {
      sub: String(user.id),
      username: user.username,
      name: user.name ?? user.username,
      iat: now,
      exp: now + AUTH_TOKEN_TTL_SECONDS,
    }
    const token = signToken(payload)

    response.json({
      success: true,
      session: {
        token,
        user: {
          id: payload.sub,
          username: payload.username,
          name: payload.name,
        },
      },
    })
  } catch (error) {
    console.error('Erro na rota /api/auth/login:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.post('/api/auth/register', async (request, response) => {
  try {
    const supabase = createSupabaseAdminClient()
    const username = String(request.body?.username ?? '').trim().toLowerCase()
    const name = String(request.body?.name ?? '').trim()
    const password = String(request.body?.password ?? '')

    if (!username || !name || !password) {
      response.status(400).json({
        success: false,
        error: 'Informe nome, usuario e senha.',
      })
      return
    }

    if (password.length < 6) {
      response.status(400).json({
        success: false,
        error: 'A senha deve ter pelo menos 6 caracteres.',
      })
      return
    }

    const { data: existingUser, error: existingUserError } = await supabase
      .from(AUTH_TABLE)
      .select('id')
      .eq('username', username)
      .maybeSingle()

    if (existingUserError) {
      throw new Error(existingUserError.message)
    }

    if (existingUser) {
      response.status(409).json({
        success: false,
        error: 'Este usuario ja existe.',
      })
      return
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const { data: createdUser, error: createError } = await supabase
      .from(AUTH_TABLE)
      .insert({
        username,
        name,
        password_hash: passwordHash,
        active: true,
      })
      .select('id, username, name')
      .single()

    if (createError) {
      throw new Error(createError.message)
    }

    response.status(201).json({
      success: true,
      user: createdUser,
      message: 'Usuario criado com sucesso.',
    })
  } catch (error) {
    console.error('Erro na rota /api/auth/register:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.get('/api/auth/me', requireAuth, async (request, response) => {
  response.json({
    success: true,
    user: {
      id: request.auth.sub,
      username: request.auth.username,
      name: request.auth.name,
    },
  })
})

app.post('/api/auth/logout', (_request, response) => {
  response.json({
    success: true,
    message: 'Logout concluido.',
  })
})

app.get('/api/pecas', async (_request, response) => {
  try {
    const hojeLabel = (() => {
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
    })()

    const normalizeText = (value) =>
      String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\./g, '')
        .replace(/\s+/g, '')
        .toLowerCase()
        .replace('de', '')

    const quadroResponse = await fetch(
      'https://programacao-de-fabrica.vercel.app/api/quadro',
    )

    if (!quadroResponse.ok) {
      const body = await quadroResponse.text()
      throw new Error(
        `Falha ao consultar quadro (${quadroResponse.status}): ${body}`,
      )
    }

    const quadroPayload = await quadroResponse.json()
    const pecas = Array.isArray(quadroPayload?.pecas) ? quadroPayload.pecas : []

    const hojeNorm = normalizeText(hojeLabel)
    const dados = pecas
      .filter(
        (piece) =>
          normalizeText(piece?.status) === 'programado' &&
          normalizeText(piece?.data) === hojeNorm,
      )
      .map((piece, index) => ({
        id: `${piece?.obra ?? 'obra'}-${piece?.peca ?? 'peca'}-${piece?.data ?? 'data'}-${index}`,
        nome: piece?.peca ?? '',
        vol: Number(piece?.volume) || 0,
        data: piece?.data ?? '',
        sub: piece?.forma ?? '',
        status: piece?.status ?? '',
        setor: piece?.setor ?? '',
        qtd: 1,
        secao: '',
        produto: '',
        sigla: '',
        obra: piece?.obra ?? '',
        peca_nome: piece?.peca ?? '',
      }))

    response.json({ dados })
  } catch (error) {
    console.error('Erro na rota /api/pecas:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})


app.get('/api/efetivo', async (_request, response) => {
  try {
    const efetivo = await fetchEfetivoFromCloudmetadados()

    response.json({
      success: true,
      date: efetivo.date,
      unidade: efetivo.unidade,
      totalAtivos: efetivo.totalAtivos,
      totalPresentes: efetivo.totalPresentes,
      presentesHoje: efetivo.presentesHoje,
      message: `Consulta concluida. ${efetivo.totalPresentes} pessoa(s) com entrada registrada em ${efetivo.date}.`,
    })
  } catch (error) {
    console.error('Erro na rota /api/efetivo:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.post('/api/registros', requireAuth, upload.array('photos'), async (request, response) => {
  try {
    const supabase = createSupabaseAdminClient()
    const {
      date,
      shift,
      sector,
      lead,
      downtime,
      status,
      safety,
      quality,
      note,
      action,
      crewMembers,
      selectedPieces,
      createdAt,
    } = parsePayloadField(request.body?.payload)

    if (!date || !shift || !sector || !lead) {
      response.status(400).json({
        success: false,
        error: 'Campos obrigatórios ausentes para salvar o registro.',
      })
      return
    }

    const { data: registro, error: registroError } = await supabase
      .from('diario_registros')
      .insert({
        data_registro: date,
        turno: shift,
        setor: sector,
        responsavel: lead,
        parada_minutos: Number(downtime) || 0,
        status_registro: status,
        seguranca: safety,
        qualidade: quality,
        observacoes: note,
        acao_imediata: action,
        criado_em_app: createdAt ?? new Date().toISOString(),
      })
      .select('id')
      .single()

    if (registroError) {
      throw new Error(registroError.message)
    }

    const registroId = registro.id

    await replaceRegistroPecas(supabase, registroId, selectedPieces)
    await replaceRegistroEfetivo(supabase, registroId, crewMembers)
    const photos = await uploadRegistroPhotos(supabase, registroId, request.files)

    response.status(201).json({
      success: true,
      id: registroId,
      photos,
      message: 'Registro salvo com sucesso no Supabase.',
    })
  } catch (error) {
    console.error('Erro na rota /api/registros:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.put('/api/registros/:id', requireAuth, upload.array('photos'), async (request, response) => {
  try {
    const supabase = createSupabaseAdminClient()
    const registroId = request.params.id
    const {
      date,
      shift,
      sector,
      lead,
      downtime,
      status,
      safety,
      quality,
      note,
      action,
      crewMembers,
      selectedPieces,
      createdAt,
      removedPhotoPaths,
    } = parsePayloadField(request.body?.payload)

    if (!registroId || !date || !shift || !sector || !lead) {
      response.status(400).json({
        success: false,
        error: 'Campos obrigatórios ausentes para atualizar o registro.',
      })
      return
    }

    if (!isUuid(registroId)) {
      response.status(400).json({
        success: false,
        error: 'ID inválido para atualizar registro.',
      })
      return
    }

    const { error: updateError } = await supabase
      .from('diario_registros')
      .update({
        data_registro: date,
        turno: shift,
        setor: sector,
        responsavel: lead,
        parada_minutos: Number(downtime) || 0,
        status_registro: status,
        seguranca: safety,
        qualidade: quality,
        observacoes: note,
        acao_imediata: action,
        criado_em_app: createdAt ?? new Date().toISOString(),
      })
      .eq('id', registroId)

    if (updateError) {
      throw new Error(updateError.message)
    }

    await replaceRegistroPecas(supabase, registroId, selectedPieces)
    await replaceRegistroEfetivo(supabase, registroId, crewMembers)
    await deleteRegistroPhotos(supabase, removedPhotoPaths)
    await uploadRegistroPhotos(supabase, registroId, request.files)
    const photos = await listRegistroPhotos(supabase, registroId)

    response.json({
      success: true,
      id: registroId,
      photos,
      message: 'Registro atualizado com sucesso no Supabase.',
    })
  } catch (error) {
    console.error('Erro na rota PUT /api/registros/:id:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.delete('/api/registros/:id', requireAuth, async (request, response) => {
  try {
    const supabase = createSupabaseAdminClient()
    const registroId = request.params.id

    if (!registroId) {
      response.status(400).json({
        success: false,
        error: 'ID do registro não informado para exclusão.',
      })
      return
    }

    if (!isUuid(registroId)) {
      response.status(400).json({
        success: false,
        error: 'ID inválido para exclusão.',
      })
      return
    }

    const photos = await listRegistroPhotos(supabase, registroId)
    await deleteRegistroPhotos(
      supabase,
      photos.map((photo) => photo.storage_path),
    )

    const { error } = await supabase
      .from('diario_registros')
      .delete()
      .eq('id', registroId)

    if (error) {
      throw new Error(error.message)
    }

    response.json({
      success: true,
      id: registroId,
      message: 'Registro apagado com sucesso.',
    })
  } catch (error) {
    console.error('Erro na rota DELETE /api/registros/:id:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.use(express.static(distPath))

app.get('/{*path}', (_request, response) => {
  response.sendFile(path.join(distPath, 'index.html'))
})

if (process.env.VERCEL !== '1') {
  app.listen(PORT, () => {
    console.log(`Servidor ativo em http://localhost:${PORT}`)
  })
}

export default app



