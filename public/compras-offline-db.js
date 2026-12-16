/* Shared by the page and its service worker. */
(() => {
  const name = 'cab-compras'
  const syncTag = 'cab-compras-subir'
  let connection
  let localLock = Promise.resolve()
  const request = (req) => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const database = () => {
    connection ??= new Promise((resolve, reject) => {
      const open = indexedDB.open(name, 2)
      let blocked = false
      open.onblocked = () => {
        blocked = true
        connection = undefined
        reject(new Error('Otra pestaña está usando una versión anterior del libro de compras.'))
      }
      open.onupgradeneeded = (event) => {
        const db = open.result
        if (event.oldVersion === 0) {
          db.createObjectStore('records', { keyPath: 'id' })
          db.createObjectStore('pending', { keyPath: 'sequence', autoIncrement: true })
          db.createObjectStore('meta')
          db.createObjectStore('periods', { keyPath: ['desde', 'hasta'] })
        }
        if (!db.objectStoreNames.contains('suppliers')) db.createObjectStore('suppliers', { keyPath: 'key' })
      }
      open.onsuccess = () => {
        const db = open.result
        if (blocked) {
          db.close()
          return
        }
        db.onversionchange = () => { db.close(); connection = undefined }
        resolve(db)
      }
      open.onerror = () => { connection = undefined; reject(open.error) }
    })
    return connection
  }

  const transaction = async (names, mode, action) => {
    const db = await database()
    const tx = db.transaction(names, mode)
    const finished = new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error || new Error('No se pudo guardar en el dispositivo.'))
    })
    try {
      const result = await action(...names.map((store) => tx.objectStore(store)))
      await finished
      return result
    } catch (error) {
      try { tx.abort() } catch {}
      await finished.catch(() => {})
      throw error
    }
  }

  const exclusive = (action) => {
    if (globalThis.navigator?.locks) return navigator.locks.request(name, action)
    const next = localLock.then(action)
    localLock = next.catch(() => {})
    return next
  }

  const notify = () => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(name)
    channel.postMessage('change')
    channel.close()
  }

  const session = () => transaction(['meta'], 'readonly', (store) => request(store.get('expiresAt')))
  const setSession = async (expiresAt) => {
    await transaction(['meta'], 'readwrite', (store) => request(store.put(expiresAt, 'expiresAt')))
    notify()
  }

  const operationDate = (row) => row.fechaOperacion || row.fecha
  const within = (row, range) => operationDate(row) >= range.desde && operationDate(row) <= range.hasta
  const supplier = ({ rif, proveedor }) => ({ key: rif.replace(/[ .-]/g, '').toUpperCase(), rif, proveedor })
  const read = (range) => transaction(['records', 'pending', 'periods', 'suppliers'], 'readonly', async (records, pending, periods, suppliers) => {
    const [saved, queue, cached, catalog] = await Promise.all([
      request(records.getAll()), request(pending.getAll()), request(periods.getAll()), request(suppliers.getAll())
    ])
    const providers = new Map()
    for (const row of [...saved, ...catalog, ...queue.filter(({ kind }) => kind !== 'delete').map(({ snapshot }) => snapshot)]) {
      const entry = supplier(row)
      if (entry.key && entry.proveedor) providers.set(entry.key, entry)
    }
    const visible = new Map(saved.filter((row) => within(row, range)).map((row) => [row.id, row]))
    for (const entry of queue) {
      if (entry.kind === 'delete' || !within(entry.snapshot, range)) visible.delete(entry.id)
      else visible.set(entry.id, entry.snapshot)
    }
    return {
      queue,
      records: [...visible.values()].sort((a, b) => operationDate(a).localeCompare(operationDate(b))),
      suppliers: [...providers.values()].sort((a, b) => a.proveedor.localeCompare(b.proveedor, 'es')),
      complete: cached.some(({ desde, hasta }) => desde <= range.desde && hasta >= range.hasta)
    }
  })

  const enqueue = async (entry) => {
    await transaction(['pending', 'records'], 'readwrite', async (pending, records) => {
      const existing = (await request(pending.getAll())).filter(({ id }) => id === entry.id)
      const previous = existing[existing.length - 1]
      const saved = entry.kind !== 'create' && !previous ? await request(records.get(entry.id)) : null
      const revision = entry.revision || saved?.revision
      if (entry.kind !== 'create' && !previous && !revision) {
        throw new Error('Vuelve a consultar la compra antes de modificarla.')
      }
      await request(pending.add({
        ...entry,
        operationId: crypto.randomUUID(),
        revision,
        after: previous?.operationId
      }))
    })
    notify()
  }

  const discard = (id) => exclusive(async () => {
    await transaction(['pending'], 'readwrite', async (pending) => {
      const queue = await request(pending.getAll())
      for (const entry of queue) if (entry.id === id) pending.delete(entry.sequence)
    })
    notify()
  })

  const fetchWithTimeout = (url, options) => fetch(url, {
    ...options, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(10000)
  })

  const refresh = ({ desde, hasta }) => exclusive(async () => {
    const range = { desde, hasta }
    const params = new URLSearchParams(range)
    const catalog = fetchWithTimeout('/api/compras/proveedores')
      .then((response) => response.ok ? response.json() : null).catch(() => null)
    const response = await fetchWithTimeout('/api/compras/reporte?' + params)
    if (response.status === 401) await setSession(null)
    if (!response.ok) return response.status
    const report = await response.json()
    const providers = await catalog
    await transaction(['records', 'periods', 'suppliers'], 'readwrite', async (records, periods, suppliers) => {
      const previous = await request(records.getAll())
      for (const row of previous) if (within(row, range)) records.delete(row.id)
      for (const row of report.compras) records.put(row)
      if (Array.isArray(providers)) {
        for (const row of providers) suppliers.put(supplier(row))
      }
      periods.put(range)
    })
    return 200
  })

  const synchronize = () => exclusive(async () => {
    if (!(await session() > Date.now())) return 'locked'
    const queue = await transaction(['pending'], 'readonly', (store) => request(store.getAll()))
    const blocked = new Set()
    for (const entry of queue) {
      const recoverLegacyRevision = entry.problem === 'Cambio pendiente inválido.'
        && typeof entry.revision === 'string' && entry.revision.length === 8 && !entry.legacyRetried
      if (entry.problem && !recoverLegacyRevision) blocked.add(entry.id)
      if (blocked.has(entry.id)) continue
      const { operationId, id, kind, revision, after, compra } = entry
      let response
      try {
        response = await fetchWithTimeout('/api/compras/sincronizar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ operationId, id, kind, revision, after, compra })
        })
      } catch {
        return 'retry'
      }
      if (response.status === 401) {
        await setSession(null)
        return 'locked'
      }
      if (!response.ok) {
        if (![400, 404, 409, 422].includes(response.status)) return 'retry'
        const error = await response.json().catch(() => ({}))
        await transaction(['pending'], 'readwrite', (pending) => request(pending.put({
          ...entry,
          legacyRetried: recoverLegacyRevision || entry.legacyRetried,
          problem: error.message || 'El servidor no pudo aplicar este cambio.'
        })))
        blocked.add(id)
        notify()
        continue
      }
      const result = await response.json()
      await transaction(['records', 'pending', 'suppliers'], 'readwrite', (records, pending, suppliers) => {
        if (kind === 'delete') records.delete(id)
        else {
          records.put({ ...entry.snapshot, revision: result.revision })
          const provider = supplier(entry.snapshot)
          if (provider.key && provider.proveedor) suppliers.put(provider)
        }
        pending.delete(entry.sequence)
      })
      notify()
    }
    return 'done'
  })

  globalThis.comprasOffline = { name, syncTag, session, setSession, read, enqueue, discard, refresh, synchronize }
})()
