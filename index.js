try {
  const StaticmanAPI = require('./server')
  const api = new StaticmanAPI()

  api.start(port => {
    console.log('Staticman API running on port', port)
  })
} catch (e) {
  console.error('Stasiekman could not start; review its runtime configuration and port.')
  process.exitCode = 1
}
