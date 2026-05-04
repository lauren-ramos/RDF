import cors from 'cors'
import express from 'express'
import multer from 'multer'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const RHID_URL = 'https://www.rhid.com.br/v2/api.svc'
const APP_TIMEZONE = 'America/Sao_Paulo'
const PORT = Number(process.env.PORT) || 3001
const STORAGE_BUCKET = 'diario-registros'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distPath = path.resolve(__dirname, '../dist')
const upload = multer({ storage: multer.memoryStorage() })

function createSupabasePecasClient() {
  const supabaseUrl = process.env.PECAS_SUPABASE_URL
  const supabaseKey = process.env.PECAS_SUPABASE_KEY

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Configure PECAS_SUPABASE_URL e PECAS_SUPABASE_KEY para buscar peças.',
    )
  }

  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  })
}

function createSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Configure NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para usar o Supabase.',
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

async function loginRhId() {
  const response = await fetch(`${RHID_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.RHID_EMAIL,
      password: process.env.RHID_PASSWORD,
      domain: process.env.RHID_DOMAIN,
    }),
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(`Falha no login da RHID (${response.status}): ${body}`)
  }

  const { accessToken } = await response.json()

  if (!accessToken) {
    throw new Error('A RHID não retornou accessToken no login.')
  }

  return accessToken
}

async function fetchActivePeople(accessToken) {
  const todosFuncionarios = []
  let start = 0
  const length = 100

  while (true) {
    const response = await fetch(
      `${RHID_URL}/person?start=${start}&length=${length}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    )

    if (!response.ok) {
      const body = await response.text()
      throw new Error(
        `Falha ao buscar pessoas na RHID (${response.status}): ${body}`,
      )
    }

    const payload = await response.json()
    const records = payload.records || []

    if (records.length === 0) {
      break
    }

    todosFuncionarios.push(...records)

    if (records.length < length) {
      break
    }

    start += length
  }

  return todosFuncionarios.filter((funcionario) => funcionario.status === 1)
}

async function fetchTodaysPunches(accessToken, pessoasAtivas, dataHoje) {
  const pessoasComBatida = []

  for (let index = 0; index < pessoasAtivas.length; index += 20) {
    const lote = pessoasAtivas.slice(index, index + 20)

    const promessas = lote.map(async (funcionario) => {
      try {
        const response = await fetch(
          `${RHID_URL}/apuracao_ponto?dataIni=${dataHoje}&dataFinal=${dataHoje}&idPerson=${funcionario.id}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        )

        if (!response.ok) {
          const body = await response.text()
          throw new Error(
            `Falha ao buscar ponto (${response.status}): ${body}`,
          )
        }

        const text = await response.text()
        const payload = JSON.parse(text)
        const registro = typeof payload === 'string' ? JSON.parse(payload)[0] : payload[0]
        const batidas = registro?.listAfdtManutencao || []
        const batidasValidas = batidas.filter(
          (batida) => batida && isValidPunchHour(batida.hora),
        )

        if (batidasValidas.length === 0) {
          return
        }

        const horarios = batidasValidas
          .map((batida) => Number(batida.hora))
          .sort((left, right) => left - right)

        pessoasComBatida.push({
          id: funcionario.id,
          nome: funcionario.name,
          pis: funcionario.pis ? String(funcionario.pis) : '',
          dataSyncPonto: dataHoje,
          batida1: formatarHora(horarios[0]),
          batida2: formatarHora(horarios[1]),
          batida3: formatarHora(horarios[2]),
          batida4: formatarHora(horarios[3]),
          batida5: formatarHora(horarios[4]),
          batida6: formatarHora(horarios[5]),
        })
      } catch (error) {
        console.error(`Erro ao buscar ponto do ID ${funcionario.id}:`, error)
      }
    })

    await Promise.all(promessas)
  }

  return pessoasComBatida
    .filter((pessoa) => Boolean(pessoa.batida1))
    .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR'))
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

  const pecas = selectedPieces.map((piece, index) => ({
    registro_id: registroId,
    ordem: index + 1,
    id_peca_externa: piece.idPeca,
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

app.use(cors())
app.use(express.json())

app.get('/api/health', (_request, response) => {
  response.json({ ok: true })
})

app.get('/api/pecas', async (_request, response) => {
  try {
    const supabase = createSupabasePecasClient()
    const { data, error } = await supabase
      .from('pecas')
      .select('id, nome, vol, data, sub, status, setor, qtd, secao, produto, sigla, obra, peca_nome')
      .eq('setor', 'concretagem')
      .eq('status', 'Programado')
      .order('nome', { ascending: true })

    if (error) {
      throw new Error(error.message)
    }

    response.json({ dados: data ?? [] })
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
    if (
      !process.env.RHID_EMAIL ||
      !process.env.RHID_PASSWORD ||
      !process.env.RHID_DOMAIN
    ) {
      response.status(500).json({
        success: false,
        error:
          'Configure RHID_EMAIL, RHID_PASSWORD e RHID_DOMAIN antes de usar /api/efetivo.',
      })
      return
    }

    const accessToken = await loginRhId()
    const pessoasAtivas = await fetchActivePeople(accessToken)
    const dataHoje = getTodayInTimezone(APP_TIMEZONE)
    const presentesHoje = await fetchTodaysPunches(
      accessToken,
      pessoasAtivas,
      dataHoje,
    )

    response.json({
      success: true,
      date: dataHoje,
      totalAtivos: pessoasAtivas.length,
      totalPresentes: presentesHoje.length,
      presentesHoje,
      message: `Consulta concluida. ${presentesHoje.length} pessoa(s) com entrada registrada em ${dataHoje}.`,
    })
  } catch (error) {
    console.error('Erro na rota /api/efetivo:', error)
    response.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Erro desconhecido',
    })
  }
})

app.post('/api/registros', upload.array('photos'), async (request, response) => {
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

app.put('/api/registros/:id', upload.array('photos'), async (request, response) => {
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

app.delete('/api/registros/:id', async (request, response) => {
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

app.listen(PORT, () => {
  console.log(`Servidor ativo em http://localhost:${PORT}`)
})
