const KEYCHAIN_SERVICE = 'auto-email-sender.smtp'

let keytarInstancePromise = null

async function loadKeytar() {
  if (!keytarInstancePromise) {
    keytarInstancePromise = import('keytar')
      .then((module) => module.default ?? module)
      .catch((error) => {
        keytarInstancePromise = null
        throw new Error(
          `Secure credential store is unavailable. Install keytar and reinstall dependencies. ${error?.message || ''}`.trim()
        )
      })
  }

  return keytarInstancePromise
}

function accountKey(accountId) {
  return `smtp:${accountId}`
}

export async function setAccountPassword(accountId, password) {
  const keytar = await loadKeytar()
  await keytar.setPassword(KEYCHAIN_SERVICE, accountKey(accountId), String(password || ''))
}

export async function getAccountPassword(accountId) {
  const keytar = await loadKeytar()
  return keytar.getPassword(KEYCHAIN_SERVICE, accountKey(accountId))
}

export async function deleteAccountPassword(accountId) {
  const keytar = await loadKeytar()
  await keytar.deletePassword(KEYCHAIN_SERVICE, accountKey(accountId))
}
