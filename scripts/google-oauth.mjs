import http from 'node:http'

const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET
const redirectUri = 'http://localhost:4102/callback'

if (!clientId || !clientSecret) {
  console.error('Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET first.')
  process.exit(1)
}

const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
authUrl.searchParams.set('client_id', clientId)
authUrl.searchParams.set('redirect_uri', redirectUri)
authUrl.searchParams.set('response_type', 'code')
authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive')
authUrl.searchParams.set('access_type', 'offline')
authUrl.searchParams.set('prompt', 'consent')

console.log('Open this URL in your browser and grant access:')
console.log(authUrl.toString())

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:4102`)
  const code = url.searchParams.get('code')
  res.setHeader('Content-Type', 'text/plain')
  if (!code) {
    res.end('Missing code. Try again.')
    return
  }
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    })
    const tokens = await response.json()
    if (!tokens.refresh_token) {
      res.end('No refresh token returned. Re-run with prompt=consent.')
      console.error('TOKEN_ERROR', JSON.stringify(tokens))
      return
    }
    res.end('Success. You can close this tab.')
    console.log('REFRESH_TOKEN', tokens.refresh_token)
    server.close()
  } catch (error) {
    res.end('Token exchange failed.')
    console.error(error)
  }
})

server.listen(4102, '127.0.0.1', () => console.log('Waiting for OAuth callback on http://localhost:4102/callback'))
