'use strict'

const GitHub = require('../lib/GitHub')

// Limit provider requests for a single connect operation.
const MAX_INVITATION_PAGES = 100

module.exports = async (req, res) => {
  const github = await new GitHub({
    username: req.params.username,
    repository: req.params.repository,
    branch: req.params.branch,
    version: req.params.version
  })

  // Use the exact credential mode selected by the GitHub adapter.
  if (github.authMode === 'app') {
    return res.send('OK!')
  }

  const target = req.params.username + '/' + req.params.repository
  for (let page = 1; page <= MAX_INVITATION_PAGES; page++) {
    const { data, hasNextPage } = await github.api.repos.listInvitationsForAuthenticatedUser({ page })
    const invitation = Array.isArray(data) && data.find(candidate =>
      candidate && candidate.repository && typeof candidate.repository.full_name === 'string' &&
      candidate.repository.full_name.toLowerCase() === target.toLowerCase() &&
      Number.isSafeInteger(candidate.id) && candidate.id > 0
    )

    if (invitation) {
      try {
        await github.api.repos.acceptInvitation({ invitation_id: invitation.id })
        return res.send('OK!')
      } catch (err) {
        return res.status(500).send('Error')
      }
    }

    if (!hasNextPage || !Array.isArray(data)) {
      return res.status(404).send('Invitation not found')
    }
  }

  // The search was incomplete, not an authoritative 404.
  return res.status(503).send('Invitation search exceeded page limit')
}
