import { useMemo, useState } from 'react'
import Modal from './Modal'

const initialForm = {
  name: '',
  email: '',
  password: '',
  smtp: 'smtp.gmail.com',
  port: '587',
  secure: false
}

function AccountsTab({ accounts, onAdd, onUpdate, onDelete, onTest, onError }) {
  const [form, setForm] = useState(initialForm)
  const [editForm, setEditForm] = useState(null)
  const [loading, setLoading] = useState(false)
  const safeAccounts = useMemo(
    () => (Array.isArray(accounts) ? accounts.filter((item) => item && typeof item === 'object') : []),
    [accounts]
  )

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))
  const setEditField = (key, value) => setEditForm((prev) => ({ ...prev, [key]: value }))

  const handleAdd = async (event) => {
    event.preventDefault()
    if (!form.name || !form.email || !form.password || !form.smtp || !form.port) {
      onError('Please fill all account fields')
      return
    }

    try {
      setLoading(true)
      await onAdd({
        ...form,
        port: Number(form.port),
        secure: Boolean(form.secure)
      })
      setForm(initialForm)
    } catch (error) {
      onError(error?.message || 'Failed to add account')
    } finally {
      setLoading(false)
    }
  }

  const handleEdit = (account) => {
    setEditForm({
      id: account.id,
      name: account.name,
      email: account.email,
      password: '',
      smtp: account.smtp,
      port: String(account.port),
      secure: Boolean(account.secure)
    })
  }

  const handleEditSave = async (event) => {
    event.preventDefault()
    if (!editForm?.name || !editForm?.email || !editForm?.smtp || !editForm?.port) {
      onError('Please fill all required account fields')
      return
    }

    try {
      setLoading(true)
      await onUpdate({
        ...editForm,
        port: Number(editForm.port),
        secure: Boolean(editForm.secure)
      })
      setEditForm(null)
    } catch (error) {
      onError(error?.message || 'Failed to update account')
    } finally {
      setLoading(false)
    }
  }

  const handleTest = async (id) => {
    try {
      await onTest(id)
    } catch (error) {
      onError(error?.message || 'SMTP test failed')
    }
  }

  const handleDelete = async (id) => {
    try {
      await onDelete(id)
    } catch (error) {
      onError(error?.message || 'Failed to delete account')
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-gray-800">SMTP Accounts</h2>
        <p className="mt-1 text-sm text-gray-500">Manage sender accounts used for campaign delivery.</p>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Name</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Email</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">SMTP</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Port</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {safeAccounts.map((account, index) => (
                <tr key={account.id || `account-${index}`}>
                  <td className="px-3 py-2">{String(account.name || `Account ${index + 1}`)}</td>
                  <td className="px-3 py-2">{String(account.email || '')}</td>
                  <td className="px-3 py-2">{String(account.smtp || '')}</td>
                  <td className="px-3 py-2">{String(account.port ?? '')}</td>
                  <td className="flex gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => void handleTest(account.id)}
                      className="rounded bg-sky-100 px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-200"
                    >
                      Test
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(account)}
                      className="rounded bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(account.id)}
                      className="rounded bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-200"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {!safeAccounts.length && (
                <tr>
                  <td className="px-3 py-4 text-gray-500" colSpan={5}>
                    No accounts found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800">Add Account</h3>
        <form className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2" onSubmit={handleAdd}>
          <input
            className="rounded border border-gray-300 px-3 py-2"
            placeholder="Name"
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
          />
          <input
            className="rounded border border-gray-300 px-3 py-2"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setField('email', e.target.value)}
          />
          <input
            className="rounded border border-gray-300 px-3 py-2"
            placeholder="App Password"
            value={form.password}
            onChange={(e) => setField('password', e.target.value)}
          />
          <input
            className="rounded border border-gray-300 px-3 py-2"
            placeholder="SMTP Host"
            value={form.smtp}
            onChange={(e) => setField('smtp', e.target.value)}
          />
          <input
            className="rounded border border-gray-300 px-3 py-2"
            placeholder="Port"
            type="number"
            value={form.port}
            onChange={(e) => setField('port', e.target.value)}
          />
          <label className="flex items-center gap-2 rounded border border-gray-300 px-3 py-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.secure}
              onChange={(e) => setField('secure', e.target.checked)}
            />
            Use Secure SMTP
          </label>

          <button
            type="submit"
            disabled={loading}
            className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Saving...' : 'Add Account'}
          </button>
        </form>
      </section>

      {editForm && (
        <Modal title="Edit Account" onClose={() => setEditForm(null)}>
          <form className="grid grid-cols-1 gap-4 md:grid-cols-2" onSubmit={handleEditSave}>
            <input
              className="rounded border border-gray-300 px-3 py-2"
              placeholder="Name"
              value={editForm.name}
              onChange={(e) => setEditField('name', e.target.value)}
            />
            <input
              className="rounded border border-gray-300 px-3 py-2"
              placeholder="Email"
              value={editForm.email}
              onChange={(e) => setEditField('email', e.target.value)}
            />
            <input
              className="rounded border border-gray-300 px-3 py-2"
              placeholder="New App Password (optional)"
              value={editForm.password}
              onChange={(e) => setEditField('password', e.target.value)}
            />
            <input
              className="rounded border border-gray-300 px-3 py-2"
              placeholder="SMTP Host"
              value={editForm.smtp}
              onChange={(e) => setEditField('smtp', e.target.value)}
            />
            <input
              className="rounded border border-gray-300 px-3 py-2"
              placeholder="Port"
              type="number"
              value={editForm.port}
              onChange={(e) => setEditField('port', e.target.value)}
            />
            <label className="flex items-center gap-2 rounded border border-gray-300 px-3 py-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={editForm.secure}
                onChange={(e) => setEditField('secure', e.target.checked)}
              />
              Use Secure SMTP
            </label>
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

export default AccountsTab
