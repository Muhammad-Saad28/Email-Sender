import { useMemo, useState } from 'react'
import Modal from './Modal'

const initialForm = {
  name: '',
  subject: '',
  body: '<h1>Hi {{firstName}}</h1><p>Email body here</p>'
}

function collectVariableKeys(recipients) {
  const set = new Set(['email'])
  if (!Array.isArray(recipients)) {
    return Array.from(set)
  }

  for (const list of recipients) {
    if (!list || typeof list !== 'object') continue

    const rows = Array.isArray(list.recipients) ? list.recipients : []
    for (const row of rows) {
      const variables = row?.variables
      if (!variables || typeof variables !== 'object') continue

      for (const key of Object.keys(variables)) {
        if (key.trim()) set.add(key.trim())
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

function TemplatesTab({ templates, recipients, onAdd, onDelete, onError }) {
  const [form, setForm] = useState(initialForm)
  const [previewTemplate, setPreviewTemplate] = useState(null)
  const [loading, setLoading] = useState(false)

  const safeTemplates = useMemo(
    () => (Array.isArray(templates) ? templates.filter(Boolean) : []),
    [templates]
  )
  const variableKeys = useMemo(() => collectVariableKeys(recipients), [recipients])

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))

  const appendToken = (token, target = 'body') => {
    const wrapped = `{{${token}}}`
    setForm((prev) => ({ ...prev, [target]: `${prev[target] || ''}${wrapped}` }))
  }

  const handleAdd = async (event) => {
    event.preventDefault()
    if (!form.name || !form.subject || !form.body) {
      onError('Name, subject, and body are required')
      return
    }

    try {
      setLoading(true)
      await onAdd(form)
      setForm(initialForm)
    } catch (error) {
      onError(error?.message || 'Failed to add template')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await onDelete(id)
    } catch (error) {
      onError(error?.message || 'Failed to delete template')
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-gray-800">Email Templates</h2>
        <p className="mt-1 text-sm text-gray-500">Create and manage reusable subject/body combinations.</p>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Name</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Subject</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {safeTemplates.map((template, index) => (
                <tr key={template.id || `template-${index}`}>
                  <td className="px-3 py-2">{String(template.name || `Template ${index + 1}`)}</td>
                  <td className="px-3 py-2">{String(template.subject || '')}</td>
                  <td className="flex gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setPreviewTemplate(template)}
                      className="rounded bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-200"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(template.id)}
                      className="rounded bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-200"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {!safeTemplates.length && (
                <tr>
                  <td className="px-3 py-4 text-gray-500" colSpan={3}>
                    No templates found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800">Add Template</h3>

        <div className="mt-3 rounded border border-gray-200 bg-gray-50 p-3">
          <p className="text-sm font-semibold text-gray-700">Variable Helper</p>
          <p className="mt-1 text-xs text-gray-500">
            Click a token to insert it. Use in subject or body, for example `Hello <code>{'{{firstName}}'}</code>`.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {variableKeys.map((key) => (
              <div key={key} className="flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-1">
                <span className="text-xs text-gray-700">{`{{${key}}}`}</span>
                <button
                  type="button"
                  onClick={() => appendToken(key, 'subject')}
                  className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-700 hover:bg-blue-200"
                >
                  Subject
                </button>
                <button
                  type="button"
                  onClick={() => appendToken(key, 'body')}
                  className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700 hover:bg-indigo-200"
                >
                  Body
                </button>
              </div>
            ))}
            {!variableKeys.length && <p className="text-xs text-gray-500">No recipient variables detected yet.</p>}
          </div>
        </div>

        <form className="mt-4 space-y-3" onSubmit={handleAdd}>
          <input
            className="w-full rounded border border-gray-300 px-3 py-2"
            placeholder="Template Name"
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
          />
          <input
            className="w-full rounded border border-gray-300 px-3 py-2"
            placeholder="Subject"
            value={form.subject}
            onChange={(e) => setField('subject', e.target.value)}
          />
          <textarea
            className="min-h-56 w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm"
            placeholder="<h1>Hello</h1><p>Write HTML body</p>"
            value={form.body}
            onChange={(e) => setField('body', e.target.value)}
          />
          <p className="text-xs text-gray-500">
            If you remove HTML tags, email still sends as plain text content inside HTML mode.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Adding...' : 'Add Template'}
          </button>
        </form>
      </section>

      {previewTemplate && (
        <Modal title={`Preview: ${String(previewTemplate.name || 'Template')}`} onClose={() => setPreviewTemplate(null)}>
          <div className="rounded border border-gray-200 p-4">
            <p className="mb-3 text-sm text-gray-500">
              <span className="font-semibold">Subject:</span> {String(previewTemplate.subject || '')}
            </p>
            <div
              className="prose max-w-none"
              dangerouslySetInnerHTML={{ __html: String(previewTemplate.body || '') }}
            />
          </div>
        </Modal>
      )}
    </div>
  )
}

export default TemplatesTab
