import { createApp } from './http/create-app'

/** Closed to everyone until the real database and sign-in are connected (PR 11). */
export default createApp(
  {},
  {
    webOrigin: 'http://localhost:5173',
    identify: () => Promise.resolve({ kind: 'stranger' }),
    can: () => Promise.resolve(false),
    report: () => {
      // Error reporting arrives with the first deployment.
    },
  },
)
