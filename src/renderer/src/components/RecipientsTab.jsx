import { useMemo, useState } from 'react'
import Papa from 'papaparse'
import Modal from './Modal'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase()
}

function toUniqueRecipients(values) {
  const map = new Map()
  for (const item of values) {
    const email = normalizeEmail(item.email)
    if (!EMAIL_REGEX.test(email)) continue
    const variables = typeof item.variables === 'object' && item.variables ? item.variables : {}
    if (!map.has(email)) {
      map.set(email, { email, variables })
    } else {
      const current = map.get(email)
      map.set(email, { email, variables: { ...current.variables, ...variables } })
    }
  }
  return Array.from(map.values())
}

function extractRecipientsFromCsv(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const rows = results.data || []
          const firstRow = rows[0] || {}
          const headers = Object.keys(firstRow)
          const emailHeader = headers.find((header) => header.toLowerCase().includes('email'))

          const parsed = rows
            .map((row) => {
              const variables = {}
              let email = ''

              for (const key of Object.keys(row)) {
                const value = String(row[key] || '').trim()
                if (!value) continue

                if (!email && key === emailHeader) {
                  email = value
                  continue
                }

                if (!email && EMAIL_REGEX.test(value)) {
                  email = value
                  continue
                }

                variables[key] = value
              }

              return { email, variables }
            })
            .filter((row) => EMAIL_REGEX.test(normalizeEmail(row.email)))

          resolve(toUniqueRecipients(parsed))
        } catch (error) {
          reject(error)
        }
      },
      error: (error) => reject(error)
    })
  })
}

function listToRecipients(list) {
  if (!list || typeof list !== 'object') return []
  if (Array.isArray(list.recipients) && list.recipients.length > 0) {
    return toUniqueRecipients(list.recipients)
  }
  return toUniqueRecipients((list.emails || []).map((email) => ({ email, variables: {} })))
}

function recipientsToTextarea(recipients) {
  return recipients.map((row) => row.email).join('\n')
}

function RecipientsTab({ recipients, onAdd, onUpdate, onDelete, onError }) {
  const [listName, setListName] = useState('')
  const [manualEmails, setManualEmails] = useState('')
  const [csvRecipients, setCsvRecipients] = useState([])
  const [loading, setLoading] = useState(false)
  const [viewList, setViewList] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const safeRecipients = useMemo(
    () => (Array.isArray(recipients) ? recipients.filter((item) => item && typeof item === 'object') : []),
    [recipients]
  )

  const handleCsvUpload = async (event, isEdit = false) => {
    const [file] = event.target.files || []
    if (!file) return

    try {
      const parsed = await extractRecipientsFromCsv(file)
      if (isEdit) {
        setEditForm((prev) => {
          const merged = toUniqueRecipients([...(prev?.csvRecipients || []), ...parsed])
          return { ...prev, csvRecipients: merged }
        })
      } else {
        setCsvRecipients(parsed)
      }
    } catch (error) {
      onError(error?.message || 'Failed to parse CSV')
    }
  }

  const handleAddList = async (event) => {
    event.preventDefault()
    if (!listName.trim()) {
      onError('List name is required')
      return
    }

    const pastedRecipients = manualEmails
      .split('\n')
      .map((email) => normalizeEmail(email))
      .filter(Boolean)
      .map((email) => ({ email, variables: {} }))

    const mergedRecipients = toUniqueRecipients([...pastedRecipients, ...csvRecipients])
    if (!mergedRecipients.length) {
      onError('Please add valid emails in text area or CSV')
      return
    }

    try {
      setLoading(true)
      await onAdd({
        listName: listName.trim(),
        recipients: mergedRecipients
      })
      setListName('')
      setManualEmails('')
      setCsvRecipients([])
    } catch (error) {
      onError(error?.message || 'Failed to add recipient list')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await onDelete(id)
    } catch (error) {
      onError(error?.message || 'Failed to delete recipient list')
    }
  }

  const openEdit = (list) => {
    const normalizedRecipients = listToRecipients(list)
    setEditForm({
      id: list.id,
      listName: list.listName,
      manualEmails: recipientsToTextarea(normalizedRecipients),
      csvRecipients: []
    })
  }

  const saveEdit = async (event) => {
    event.preventDefault()
    if (!editForm?.listName?.trim()) {
      onError('List name is required')
      return
    }

    const manualRecipients = editForm.manualEmails
      .split('\n')
      .map((email) => normalizeEmail(email))
      .filter(Boolean)
      .map((email) => ({ email, variables: {} }))

    const merged = toUniqueRecipients([...manualRecipients, ...(editForm.csvRecipients || [])])
    if (!merged.length) {
      onError('Please provide at least one valid email')
      return
    }

    try {
      setLoading(true)
      await onUpdate({
        id: editForm.id,
        listName: editForm.listName.trim(),
        recipients: merged
      })
      setEditForm(null)
    } catch (error) {
      onError(error?.message || 'Failed to update recipient list')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-gray-800">Recipient Lists</h2>
        <p className="mt-1 text-sm text-gray-500">Manage named groups of recipient email addresses.</p>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">List Name</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Email Count</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {safeRecipients.map((list, index) => (
                <tr key={list.id || `list-${index}`}>
                  <td className="px-3 py-2">{String(list.listName || `List ${index + 1}`)}</td>
                  <td className="px-3 py-2">{list.emails?.length || 0}</td>
                  <td className="flex gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setViewList(list)}
                      className="rounded bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-200"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(list)}
                      className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(list.id)}
                      className="rounded bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-200"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {!safeRecipients.length && (
                <tr>
                  <td className="px-3 py-4 text-gray-500" colSpan={3}>
                    No recipient lists found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800">Add Recipient List</h3>
        <form className="mt-4 space-y-4" onSubmit={handleAddList}>
          <input
            className="w-full rounded border border-gray-300 px-3 py-2"
            placeholder="List Name"
            value={listName}
            onChange={(e) => setListName(e.target.value)}
          />

          <textarea
            className="min-h-48 w-full rounded border border-gray-300 px-3 py-2"
            placeholder="Paste one email per line..."
            value={manualEmails}
            onChange={(e) => setManualEmails(e.target.value)}
          />

          <div className="rounded border border-dashed border-gray-300 p-4">
            <p className="mb-2 text-sm font-medium text-gray-700">
              Upload CSV (supports personalization columns)
            </p>
            <input type="file" accept=".csv" onChange={(e) => void handleCsvUpload(e)} />
            <p className="mt-2 text-xs text-gray-500">
              {csvRecipients.length} valid recipient row(s) parsed from CSV
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Saving...' : 'Add List'}
          </button>
        </form>
      </section>

      {viewList && (
        <Modal title={`Recipient Emails: ${viewList.listName}`} onClose={() => setViewList(null)}>
          <ul className="space-y-2 text-sm text-gray-700">
            {listToRecipients(viewList).map((row) => (
              <li key={row.email} className="rounded border border-gray-200 px-3 py-2">
                {row.email}
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {editForm && (
        <Modal title={`Edit List: ${editForm.listName}`} onClose={() => setEditForm(null)}>
          <form className="space-y-4" onSubmit={saveEdit}>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={editForm.listName}
              onChange={(e) => setEditForm((prev) => ({ ...prev, listName: e.target.value }))}
            />
            <textarea
              className="min-h-52 w-full rounded border border-gray-300 px-3 py-2"
              value={editForm.manualEmails}
              onChange={(e) => setEditForm((prev) => ({ ...prev, manualEmails: e.target.value }))}
            />
            <div className="rounded border border-dashed border-gray-300 p-4">
              <p className="mb-2 text-sm font-medium text-gray-700">Upload additional CSV rows</p>
              <input type="file" accept=".csv" onChange={(e) => void handleCsvUpload(e, true)} />
              <p className="mt-2 text-xs text-gray-500">
                {editForm.csvRecipients.length} new row(s) staged from CSV
              </p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? 'Updating...' : 'Save Changes'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default RecipientsTab
