/** Turns every failure into {"error": "a sentence the app can show"}. */
function errors(error, req, res, next) {
  if (res.headersSent) return next(error)
  // status is set on our own Problems, and by Express when a request is not valid JSON or is too large.
  const known = error.status >= 400 && error.status < 500
  if (!known) console.error(`${req.method} ${req.path} failed:`, error)
  const message = error.name === "Error" && known ? error.message : null
  res.status(known ? error.status : 500).json({
    error: message ?? (known ? "The server could not read that request." : "Something went wrong on the server. Please try again."),
  })
}

module.exports = errors
