/** Something the user can understand and act on. Sent to the app as {"error": message}. */
class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

module.exports = Problem
